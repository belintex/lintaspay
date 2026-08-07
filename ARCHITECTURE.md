# Keputusan Arsitektur

## 1.1 Idempotensi

Untuk mencegah duplikasi pada `POST /disbursements`, saya mewajibkan client mengirim header `Idempotency-Key` berupa UUID yang dibuat oleh client sendiri. Key ini merepresentasikan satu "intent" bisnis, jadi retry dengan key yang sama harus menghasilkan efek yang sama persis, bukan disbursement baru. Kalau header ini tidak dikirim, request diproses seperti biasa dan tidak ada yang disimpan, sesuai spesifikasi.

State idempotensi disimpan di tabel `idempotency_keys` pada Postgres yang sama dengan data disbursement, bukan di cache seperti Redis, karena ini operasi finansial yang butuh durability dan konsistensi ACID setelah restart maupun di banyak replica. Skema tabel: `key` beserta `user_id` dan `endpoint` (unique constraint gabungan, jadi dua akun tidak bisa saling bentrok), `request_hash` (SHA-256 dari body yang sudah dinormalisasi), `state` (`in_progress`/`completed`), `response_status`, `response_body`, dan `expires_at` (24 jam sejak dibuat).

Alurnya: saat request masuk, saya coba `INSERT` baris baru dengan state `in_progress` dalam satu statement, memanfaatkan unique constraint tadi untuk memutuskan siapa yang menang kalau dua request datang bersamaan. Kalau insert berhasil, request diproses lalu hasilnya ditulis kembali saat response selesai dikirim, bukan sebelumnya, dan state berubah jadi `completed`. Kalau insert gagal karena key sudah ada, saya baca baris existing: kalau `request_hash` beda, itu dianggap penyalahgunaan key dan dibalas `422`; kalau `completed`, response tersimpan langsung dikembalikan dengan header `X-Idempotent-Replayed: true`; kalau masih `in_progress`, dibalas `409` karena request aslinya memang masih berjalan. Kalau request gagal, klaim dilepas supaya client bisa retry dengan key yang sama. Key yang sudah lewat `expires_at` diambil alih oleh request baru alih-alih mengulang response usang.

## 1.2 Konkurensi & Locking

Untuk mencegah race condition saat dua admin menekan Approve secara bersamaan pada `PATCH /disbursements/:id/status`, saya menggunakan pessimistic locking berbasis `SELECT ... FOR UPDATE` dalam satu transaksi database, karena approval memicu pergerakan dana nyata sehingga tidak boleh ada overwrite diam-diam.

Alurnya: repository membuka transaksi, mengunci baris disbursement dengan `SELECT ... FOR UPDATE`, memvalidasi transisi status, menulis, lalu commit. Request approval pertama memegang row lock; request kedua yang datang hampir bersamaan menunggu di database sampai transaksi pertama commit, lalu membaca status `APPROVED` yang baru di-commit dan langsung ditolak dengan `409 DISBURSEMENT_ALREADY_FINALIZED` beserta status terkini, bukan diproses ulang. `UPDATE` juga membawa kondisi `WHERE status = 'PENDING' AND version = :version` sebagai pertahanan kedua, jadi transisi tidak lolos meski lock diabaikan. `DELETE` memakai pendekatan yang sama karena aturan "hanya disbursement PENDING yang boleh dihapus" punya hazard read-check-write identik; audit trail ditulis setelah commit lewat recorder fire-and-forget, sehingga tabel `audit_logs` yang lambat tidak memperpanjang lock.

Saya memilih pessimistic locking dibanding optimistic locking (bandingkan kolom `version`, retry kalau tidak cocok) karena approval jarang terjadi, singkat, dan hanya menyentuh satu baris; jendela contention cuma beberapa milidetik, dan memblokir sebentar lebih murah daripada memindahkan logika retry ke client. Optimistic locking lebih cocok untuk field yang sering diupdate ringan dan non-kritikal, tapi kelemahannya ada di audit trail: untuk mencatat state `before` yang benar, saya harus baca-lalu-tulis tanpa ada perubahan di antaranya, dan itu yang diberikan lock secara gratis. Trade-off-nya: transaksi sengaja dibuat kecil, tanpa network call dan tanpa write audit, supaya tidak memblokir writer lain terlalu lama.

## Di mana refresh token disimpan, dan mengapa

Refresh token adalah string acak opaque 48-byte yang disimpan di Postgres sebagai digest SHA-256, tidak pernah dalam bentuk plaintext. Menyimpannya di database (bukan di memori) membuatnya bertahan setelah restart, bekerja di banyak replica, dan membuat logout menjadi pencabutan yang nyata — bukan sekadar isyarat di sisi klien. Meng-hash-nya berarti dump database tidak bisa diputar ulang terhadap API. Setiap token termasuk dalam `family` rotasi: `/auth/refresh` menerbitkan token baru dan menandai yang lama sebagai rotated dalam update yang dilindungi, sehingga token yang sudah di-rotate jika dipakai lagi terdeteksi sebagai reuse dan seluruh family dicabut. Biayanya: satu round trip database per refresh, yang terjadi sekali setiap 15 menit per sesi.

Access token mengambil trade-off sebaliknya: JWT yang ditandatangani dan diverifikasi tanpa menyentuh database, sehingga jalur panas hampir tanpa biaya. Harganya: pencabutan tidak instan — user yang dinonaktifkan tetap punya access token yang valid sampai kedaluwarsa. Masa hidup 15 menit tepat mengukur ukuran jendela itu, dan itulah alasan lifetime-nya pendek, bukan satu jam yang lebih nyaman.

## Pelapisan (Layering)

```
adapter/handlers/rest   parsing, delegasi, membentuk respons
domain/usecases         orkestrasi dan aturan bisnis
domain/services         aturan murni: admin fee, transisi status, idempotensi
domain/ports            antarmuka yang dibutuhkan domain
adapter/repository/db   implementasi Drizzle dari antarmuka tersebut
infrastructure          server, config, middleware, logging, composition root
```

Usecase menerima `Actor` dan input bertipe, bukan request Express, sehingga domain tidak bergantung pada transport dan setiap aturan bisa diuji unit dengan repository palsu. `infrastructure/rest/index.ts` adalah satu-satunya file yang mengetahui baik port maupun implementasi konkretnya.
