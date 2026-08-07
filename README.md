# Disbursement API

Layanan disbursement yang dibangun untuk mengatasi tiga masalah yang muncul seiring meningkatnya volume transaksi: request duplikat dari klien yang tidak stabil, race condition saat approval, dan jejak audit yang tidak lengkap.

- Pembuatan disbursement bersifat idempoten berdasarkan header `Idempotency-Key`, didukung oleh Postgres
- Approval aman terhadap konkurensi melalui `SELECT ... FOR UPDATE`
- Soft delete, sehingga data disbursement tidak pernah benar-benar terhapus
- Jejak audit tersimpan di tabel terpisah dan tidak pernah bisa menggagalkan operasi yang dicatatnya
- Log JSON terstruktur dengan `request_id` yang diteruskan ke setiap layer

Alasan di balik desain idempotensi dan locking ada di [ARCHITECTURE.md](ARCHITECTURE.md).

## Stack

| Aspek | Pilihan | Alasan |
|---|---|---|
| Runtime | Node.js 22 + TypeScript | Diminta oleh spec; strict mode diaktifkan |
| HTTP | Express 4 | Permukaan API kecil, tanpa "sihir" framework di antara request dan usecase |
| Database | PostgreSQL 16 | Row lock, partial index, dan `ON CONFLICT` menjadi dasar desain konkurensi dan idempotensi |
| ORM | Drizzle ORM + drizzle-kit | SQL bertipe yang tetap SQL: `FOR UPDATE`, `ON CONFLICT ... WHERE`, dan partial index bisa diekspresikan tanpa turun ke string mentah |
| Validasi | Zod | Memvalidasi input yang tidak tepercaya di batas sistem, sehingga usecase hanya berisi aturan bisnis |
| Logging | Pino + `AsyncLocalStorage` | Log JSON dengan overhead rendah; async store meneruskan `request_id` tanpa harus melewatkan logger ke setiap pemanggilan |
| Tes | Vitest | Menjalankan TypeScript langsung, tanpa langkah build antara menulis dan menjalankan tes |
| Rate limit | Redis sliding window (Lua ZSET) | Kuota per user; Redis wajib (tanpa fallback memori) |
| Docs | swagger-ui-express | Menyajikan dokumen OpenAPI 3 yang ditulis manual di `/docs` |
| Tracing | OpenTelemetry (OTLP) | Di luar spec — lihat [§ Penambahan di luar spec](#penambahan-di-luar-spec) |
| i18n | Katalog pesan id/en sendiri | Di luar spec — lihat [§ Penambahan di luar spec](#penambahan-di-luar-spec) |
| Keamanan HTTP | Helmet + CORS terkonfigurasi | Di luar spec — lihat [§ Penambahan di luar spec](#penambahan-di-luar-spec) |

## Menjalankan

### Dengan Docker (tidak perlu apa pun lagi)

```bash
cp .env.example .env          # opsional: override JWT_SECRET
docker compose up --build
```

API tersedia di <http://localhost:3000>. Compose menunggu health check database, lalu entrypoint menjalankan migrasi dan seeding (users/RBAC + `seed_dummy.sql` bila tabel `disbursements` masih kosong) sebelum server berjalan.

### Secara lokal

Membutuhkan PostgreSQL 14 atau versi lebih baru yang dapat diakses.

```bash
cp .env.example .env          # set DATABASE_URL dan JWT_SECRET
npm install
createdb disbursement         # atau: psql -c 'CREATE DATABASE disbursement'
npm run db:migrate
npm run db:seed
npm run dev
```

| Script | Fungsi |
|---|---|
| `npm run dev` | Server development dengan reload |
| `npm run build` / `npm start` | Compile ke `dist/` lalu menjalankannya |
| `npm run db:generate` | Regenerasi SQL migrasi dari skema Drizzle |
| `npm run db:migrate` | Terapkan migrasi yang tertunda |
| `npm run db:seed` | Seed users/RBAC; muat `seed_dummy.sql` jika `disbursements` kosong (`SEED_DUMMY`) |
| `npm test` | Unit test |
| `./scripts/smoke-test.sh` | Cek end-to-end terhadap instance yang berjalan (butuh `curl` dan `jq`) |

### User seed

| Username | Password | Role |
|---|---|---|
| `superadmin` | `superadmin123` | superadmin |
| `admin` | `admin123` | admin |
| `admin2` | `admin123` | admin |
| `operator` | `operator123` | operator |

Password dapat di-override melalui variabel lingkungan `SEED_*`.

## Permissions (RBAC)

Otorisasi route menggunakan permission code (`resource.action`), bukan tingkatan role.
Role pada kolom `users.role` tetap dipakai untuk identitas JWT/login; hak akses sebenarnya
diambil dari `user_roles → role_permissions → permissions` pada setiap request yang sudah terautentikasi.

| Permission | operator | admin | superadmin |
|---|---|---|---|
| `disbursements.read` | ya | ya | ya |
| `disbursements.create` | ya | ya | ya |
| `disbursements.update_status` | tidak | ya | ya |
| `disbursements.delete` | tidak | tidak | ya |
| `audit_logs.read` | tidak | tidak | ya |

## Endpoint

Semua route kecuali `/auth/*`, `/health`, dan `/docs` membutuhkan `Authorization: Bearer <access_token>`.

| Method | Path | Permission | Catatan |
|---|---|---|---|
| POST | `/auth/login` | — | Mengembalikan access token 15 menit dan refresh token 7 hari |
| POST | `/auth/refresh` | — | Merotasi refresh token; reuse mencabut seluruh family |
| POST | `/auth/logout` | — | Mencabut refresh token; idempoten |
| GET | `/disbursements` | `disbursements.read` | `page`, `limit` (maks. 100), `search`, `status`, `date_from`, `date_to`, `sort_by`, `sort_order` |
| GET | `/disbursements/:id` | `disbursements.read` | |
| POST | `/disbursements` | `disbursements.create` | Menghormati `Idempotency-Key`; maks. 30 req/menit per user |
| POST | `/disbursements/batch` | `disbursements.create` | Sukses parsial, `207` jika hasilnya campuran |
| PATCH | `/disbursements/:id/status` | `disbursements.update_status` | `APPROVED` atau `REJECTED`; aman terhadap konkurensi |
| DELETE | `/disbursements/:id` | `disbursements.delete` | Soft delete, hanya PENDING |
| GET | `/audit-logs` | `audit_logs.read` | `entity_id`, `action`, `date_from`, `date_to`, pagination |
| GET | `/health` | — | `503` jika database atau Redis tidak terjangkau; tanpa rate limit (lihat [§ Trade-off yang diketahui](#trade-off-yang-diketahui)) |
| GET | `/docs` | — | Swagger UI (`/openapi.json` untuk dokumen mentah) |

### Format respons

Sukses:

```json
{ "success": true, "data": { }, "meta": { "page": 1, "limit": 20, "total": 284, "total_pages": 15 } }
```

Gagal — `code` adalah string stabil yang dapat dibaca mesin sehingga klien dapat mengambil keputusan berdasarkan kode tersebut, bukan teks bebas; `request_id` sama dengan nilai header `X-Request-ID` dan log server:

```json
{
  "success": false,
  "error": "This disbursement is already APPROVED and can no longer be changed",
  "code": "DISBURSEMENT_ALREADY_FINALIZED",
  "request_id": "550e8400-e29b-41d4-a716-446655440000",
  "details": { "current_status": "APPROVED", "requested_status": "REJECTED" }
}
```

Pesan error dilokalkan; kirim header `Accept-Language: id` untuk mendapatkan bahasa Indonesia.

### Kode status

| Kode | Kapan |
|---|---|
| 200 / 201 | Baca, update, soft delete / create |
| 207 | Batch di mana sebagian item berhasil dan sebagian gagal |
| 400 | Nilai secara format benar tetapi melanggar aturan bisnis (`amount` di bawah 10000, mengandung desimal, atau `Idempotency-Key` salah format) |
| 401 | Access token hilang, salah format, atau kedaluwarsa |
| 403 | Sudah terautentikasi tetapi permission tidak mencukupi |
| 404 | Id tidak ditemukan, atau disbursement sudah soft-delete |
| 409 | Sudah difinalisasi (termasuk oleh request bersamaan), menghapus baris non-PENDING, atau request duplikat yang masih berjalan |
| 422 | Validasi skema gagal, atau `Idempotency-Key` dipakai ulang dengan payload berbeda |
| 429 | Rate limit terlampaui |
| 503 | Database atau Redis tidak terjangkau (hanya `/health`) |

## Contoh

Login lalu buat disbursement:

```bash
TOKEN=$(curl -s -X POST localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"operator","password":"operator123"}' | jq -r .data.access_token)

curl -s -X POST localhost:3000/disbursements \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"recipient_name":"Budi Santoso","account_number":"1234567890","bank_code":"BCA","amount":1250000,"note":"Pembayaran supplier"}'
```

Memanggil ulang dengan key yang sama akan mengembalikan body yang identik ditambah header `X-Idempotent-Replayed: true`, dan baris kedua tidak akan dibuat.

Approve sebagai admin:

```bash
curl -s -X PATCH localhost:3000/disbursements/d5b00001-0000-4000-8000-000000000001/status \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"status":"APPROVED","note":"Sudah diverifikasi"}'
```

## Skema database

Satu migrasi awal membuat tabel-tabel inti: [database/migrations/0000_init.sql](database/migrations/0000_init.sql).
RBAC ditambahkan di [database/migrations/0001_rbac.sql](database/migrations/0001_rbac.sql).

### `users`

`id uuid pk`, `username varchar(50) unique`, `password_hash`, `role user_role`,
`is_active`, timestamps. Username dinormalisasi menjadi huruf kecil oleh aplikasi, sehingga constraint `UNIQUE` biasa sudah cukup memberi keunikan case-insensitive tanpa perlu ekstensi `citext`.
Kolom `role` tetap dipertahankan untuk klaim JWT; otorisasi route menggunakan tabel permission di bawah.
Tidak ada index sekunder tambahan: setiap lookup dilakukan lewat primary key atau `username`, dan keduanya sudah memiliki index unik. Index pada `role` sengaja tidak dibuat karena kolom itu tidak pernah menjadi predikat filter dan hanya memiliki tiga nilai berbeda, sehingga Postgres akan mengabaikannya.

### `refresh_tokens`

`id uuid pk`, `user_id fk`, `token_hash char(64) unique`, `family_id uuid`,
`replaced_by`, `revoked_at`, `revoked_reason`, `expires_at`. Hanya digest SHA-256 yang disimpan. `family_id` mengelompokkan rantai rotasi sehingga penggunaan ulang salah satu tautan akan mencabut semuanya.

Ketiga index-nya diindeks dengan alasan yang berbeda-beda, bukan sekadar "index semua foreign key":

- `family_id` — dipakai langsung oleh reuse detection: `UPDATE ... WHERE family_id = :id AND revoked_at IS NULL` saat mencabut seluruh family. Tanpa index ini, deteksi pencurian token akan sequential scan seluruh tabel setiap kali refresh terjadi.
- `user_id` — belum ada query yang memfilternya hari ini, tapi kolom ini FK ke `users` (agar `ON DELETE CASCADE` tidak perlu full scan tabel ini saat user dihapus) dan menjadi fondasi wajar untuk fitur berikutnya yang jamak diminta: "lihat/cabut semua sesi aktif milik satu user".
- `expires_at` — juga belum dipakai query aplikasi mana pun hari ini; disiapkan lebih dulu untuk job pembersihan berkala (`DELETE ... WHERE expires_at < now()`) yang belum dijadwalkan, sama seperti `idempotency_keys` di bawah.

### `disbursements`

```
id              uuid pk         DEFAULT gen_random_uuid()
recipient_name  varchar(150)    account_number varchar(34)   bank_code varchar(20)
amount          bigint          admin_fee      bigint        note      text
status          disbursement_status  DEFAULT 'PENDING'       status_note text
created_by      uuid fk         approved_by    uuid fk       version   integer
created_at      timestamptz     updated_at     timestamptz   deleted_at timestamptz
```

Primary key menggunakan UUID yang dibangkitkan oleh database. Id berurutan (`DSB-000001`) akan membocorkan volume transaksi kepada siapa pun yang memegang satu id, mudah ditebak lewat endpoint `GET /disbursements/:id`, dan mengikat setiap insert ke satu counter bersama. UUID menghilangkan ketiga masalah itu, dengan konsekuensi yang harus dibayar di sisi index (lihat di bawah).

Constraint dan index:

- `CHECK (amount >= 10000)` dan `CHECK (admin_fee >= 0)` menjaga aturan tetap berlaku meski write melewati jalur di luar API.
- `CHECK` yang mengikat `approved_by` ke status non-PENDING, sehingga baris yang sudah difinalisasi selalu mencatat siapa yang memfinalisasinya.
- Setiap index bersifat partial pada `WHERE deleted_at IS NULL`: baris soft-delete tidak membengkakkan index.
- Endpoint daftar mengurutkan dengan `id` sebagai tie-breaker. UUID acak tidak memiliki urutan bawaan yang sejalan dengan `created_at`, sehingga tie-breaker itu perlu ikut disertakan pada setiap index sort — kalau tidak, Postgres tetap harus menyortir ulang setiap halaman setelah membacanya. Hasilnya: `(created_at DESC, id DESC)`, `(status, created_at DESC, id DESC)`, `(amount DESC, id DESC)`, dan `(status, amount DESC, id DESC)`. Satu index dapat melayani dua arah sort sekaligus, karena `sort_order=asc` cukup dibaca terbalik (mundur). Keempatnya juga ditulis dengan urutan kolom sesuai kombinasi filter yang benar-benar dipakai endpoint `GET /disbursements` (`status` lalu `created_at`/`amount`), bukan asal disusun — index yang urutan kolomnya salah tidak akan terpakai meski nama kolomnya sama.
- Keempat index di atas dibuat dengan `DESC NULLS FIRST`, bukan default Postgres (`DESC NULLS LAST`). Ini bukan kosmetik: `ORDER BY created_at DESC` tanpa keterangan NULL berarti `DESC NULLS FIRST` secara implisit, jadi index dengan urutan NULL yang berbeda dianggap punya urutan lain oleh planner, dan Postgres tetap melakukan sort manual walau index-nya ada dan dipakai untuk scan.
- Index GIN trigram pada `recipient_name` agar filter `search` dengan `ILIKE '%term%'` bisa memanfaatkan index, bukan sequential scan.
- Tidak ada index pada `created_by`. Kolom itu hanya di-join ke `users.id` (sudah primary key) dan tidak pernah menjadi predikat filter, sementara aplikasi belum memiliki jalur hapus user yang akan memicu pengecekan `ON DELETE RESTRICT`. Index pada kolom ini hanya akan menambah biaya tulis. Kalau nanti ada fitur filter "disbursement milik saya", index inilah yang pertama kali perlu ditambahkan.
- `version` dinaikkan pada setiap mutasi dan digunakan untuk menjaga integritas update status.

### `idempotency_keys`

`UNIQUE (user_id, endpoint, key)` berfungsi sebagai mekanisme, bukan sekadar constraint: insert yang berhasil menjadi pemilik key tersebut, dan index unik itu sekaligus menjadi satu-satunya jalur baca saat key yang sama dipakai ulang — tidak perlu index tambahan untuk lookup ini. Kolom lainnya: `request_hash char(64)`, `state idempotency_state`, `response_status`, `response_body jsonb`, dan `expires_at`.

`expires_at` diindeks terpisah karena dipakai untuk dua kebutuhan yang berbeda dari lookup key di atas: menentukan apakah baris yang sudah kedaluwarsa boleh diambil alih oleh request baru (predikat `WHERE expires_at < now()` pada `ON CONFLICT DO UPDATE`), dan sebagai basis job pembersihan berkala yang belum dijadwalkan (lihat [§ Trade-off yang diketahui](#trade-off-yang-diketahui)) — index-nya disiapkan lebih dulu daripada job-nya, sama seperti `refresh_tokens.expires_at` di atas.

### `audit_logs`

`id varchar(20) pk` (`LOG-000001`), `entity_type`, `entity_id uuid`, `action`,
`actor_id`, `actor`, `before jsonb`, `after jsonb`, `request_id`, `created_at`.
Diindeks pada `(entity_id, created_at DESC, id DESC)`, `(action, created_at DESC, id DESC)`, dan `(created_at DESC, id DESC)` — sama seperti `disbursements`, tie-breaker `id` ikut disertakan karena listing selalu mengurutkan dengannya, dan ketiganya juga memakai `DESC NULLS FIRST` dengan alasan yang sama (lihat § `disbursements` di atas).

Primary key-nya tetap berurutan (`LOG-000001`) karena audit log hanya ditulis lalu dibaca secara berurutan waktu; tidak ada pihak yang menebak id-nya dan tidak ada endpoint lookup per-id. Sebaliknya, `entity_id` bertipe `uuid` agar cocok dengan primary key `disbursements` yang baru, sehingga filter `?entity_id=` menjadi perbandingan uuid langsung tanpa perlu cast.

Sengaja **tidak ada foreign key** ke `disbursements`: jejak audit harus tetap bertahan lebih lama daripada baris yang digambarkannya, dan pelanggaran constraint tidak boleh sampai menggagalkan penulisan audit.

### `roles` / `permissions` / `role_permissions` / `user_roles`

- `roles` — katalog role (`code` unik: `superadmin`, `admin`, `operator`), `is_system_role`.
- `permissions` — grant granular (`code` unik seperti `disbursements.read`, plus `resource` / `action`).
- `role_permissions` — relasi many-to-many antara role dan permission.
- `user_roles` — menetapkan role ke user (`is_active`, opsional `expires_at`).

Resolusi permission (`user_roles → roles → role_permissions → permissions`) berjalan pada setiap request yang sudah terautentikasi, sehingga kedua kolom join-nya diindeks: `user_roles(user_id, role_id) WHERE is_active` dan `role_permissions(role_id, permission_id)`. Kolom kedua pada masing-masing index memungkinkan hop berikutnya membaca id tujuan langsung dari index, tanpa menyentuh heap. `user_roles(role_id)` dan `role_permissions(permission_id)` melengkapi sisi referensi foreign key.

Constraint yang sengaja belum ditambahkan di junction:

- Tidak ada `UNIQUE (user_id, role_id)` di `user_roles`, dan tidak ada `UNIQUE (role_id, permission_id)` di `role_permissions`.
- Index yang ada di atas adalah index biasa untuk join — mencegah scan penuh saat resolve permission, tetapi **tidak** menolak baris duplikat.

Ini tidak ditambahkan sekarang karena kedua tabel hanya ditulis oleh `npm run db:seed` (seed sudah cek exist sebelum insert), dan tidak ada endpoint runtime yang assign/revoke role atau permission. Jalur panas hanya membaca. Duplikat bukan hazard nyata di lingkup soal ini.

Kalau nanti ada API manajemen RBAC atau seed yang bisa berjalan paralel, UNIQUE pair di kedua junction itulah yang pertama perlu ditambahkan — jaring pengaman di DB, bukan hanya di logika aplikasi. FK `role_permissions` juga belum menulis `onDelete` eksplisit (default Postgres: `RESTRICT`); cukup diperjelas saat migrasi berikutnya jika perilaku hapus role/permission perlu diikat.

## Logging

Setiap request mendapat `request_id` (atau memakai ulang nilai `X-Request-ID` yang masuk), yang disertakan kembali pada header respons dan disimpan dalam konteks `AsyncLocalStorage`. Pino menyisipkannya ke setiap baris log yang dihasilkan selama request tersebut — handler, usecase, maupun repository — tanpa perlu logger yang diteruskan secara eksplisit ke setiap pemanggilan:

```json
{"level":"info","timestamp":"2026-08-07T12:58:57.464Z","service":"disbursement-api","request_id":"6b8e33d4-b8fb-49a6-b4b9-147093bf707b","user":"operator","method":"POST","path":"/disbursements","status_code":201,"latency_ms":9.45,"msg":"request completed"}
```

## Tes

```bash
npm test
```

74 unit test mencakup logika yang berisiko tinggi, menggunakan repository palsu (fake) yang mengimplementasikan port yang sama dengan adapter Drizzle, sehingga pengujian tidak memerlukan database:

- **Admin fee** — batas tier di 4.999.999 / 5.000.000 / 5.000.001, minimum di 9.999 / 10.000, desimal ditolak (bukan dibulatkan), integer tidak aman, dan input non-numerik.
- **Transisi status** — kedua keputusan dari status PENDING, setiap transisi keluar dari status final, penerapan ulang status yang sama diperlakukan sebagai konflik (bukan no-op), target ilegal ditolak sebelum repository disentuh, id yang tidak dikenal maupun sudah soft-delete, serta simulasi race pada row-lock yang harus menghasilkan `409` tanpa menulis entri audit.
- **Idempotensi** — replay retry yang identik, replay ketika body retry memiliki urutan key yang berbeda, `422` pada ketidakcocokan payload (termasuk saat request asli masih berjalan), `409` saat masih in progress, key yang sudah melewati jendela 24 jam diperlakukan sebagai baru, scoping per-user dan per-endpoint, serta semantik pelepasan klaim setelah kegagalan.
- **Audit recorder** — sink yang rusak tidak throw, tidak memblokir, dan tidak mencegah perubahan status berhasil.
- **RBAC** — pengecekan permission code (`requirePermission`), termasuk `401` jika permission belum termuat dan `403` jika grant tidak mencukupi.

`./scripts/smoke-test.sh` menambahkan 42 asersi end-to-end terhadap instance yang sedang berjalan, termasuk pengujian konkurensi nyata: enam approval yang dikirim bersamaan pada disbursement yang sama, dengan ekspektasi tepat satu `200` dan lima `409`.

## Penambahan di luar spec

Bagian wajib dan lima fitur bonus yang disebut spec (`batch`, rate limit, health check, Docker, Swagger) sudah dipenuhi. Di luar itu ada beberapa penambahan yang sepenuhnya inisiatif sendiri, tidak diminta di brief soal. Sesuai FAQ soal ("boleh pakai library tambahan, selama bisa jelaskan alasan dan trade-off-nya"), didaftar di sini alih-alih disembunyikan di kode:

- **RBAC granular** (`roles`, `permissions`, `role_permissions`, `user_roles`) alih-alih mengecek nama role langsung di kode. Spec cukup dipenuhi dengan `if role >= admin`; empat tabel ini membuat izin (`disbursements.update_status`, dst.) bisa diubah lewat data — role baru atau exception per-user tidak perlu redeploy. Kolom `users.role` tetap dipertahankan persis seperti spec, untuk klaim JWT dan supaya seed cocok 1:1 dengan tabel di soal. Trade-off: satu join tambahan (sudah diindeks, lihat [§ Skema database](#skema-database)) di setiap request terautentikasi — murni over-engineering untuk lingkup 3 role statis di soal ini; kalau tujuannya cuma memenuhi spec apa adanya, `switch (role)` di middleware sudah cukup dan tanpa query tambahan.
- **Refresh token rotation + reuse detection** (`family_id`, `replaced_by`). Spec hanya minta tukar-lalu-cabut; di sini setiap pemakaian refresh token menerbitkan token baru dan mematikan yang lama, dan memakai ulang token yang sudah mati mencabut seluruh family sekaligus (sinyal token itu dicuri atau diduplikasi). Trade-off: satu baris baru per refresh (bukan overwrite di tempat), dan retry ganda dari client yang belum sempat menyimpan token baru ikut ter-revoke oleh mekanisme ini — false positive yang sengaja diterima demi menutup celah pencurian token selama sisa masa hidup 7 harinya.
- **OpenTelemetry tracing** (ekspor OTLP, instrumentasi HTTP + Express). Spec hanya minta log JSON dengan `request_id`; trace ditambahkan supaya begitu ada banyak layer, pertanyaan "di mana waktu habis" terjawab tanpa menyusun ulang ratusan baris log secara manual. Trade-off: enam paket `@opentelemetry/*` tambahan dan overhead pembuatan span per request; dimatikan total saat `NODE_ENV=test` supaya unit test tidak butuh collector, dan kalau tidak ada collector yang mendengarkan di `OTEL_EXPORTER_OTLP_ENDPOINT`, ekspor gagal diam-diam tanpa pernah membuat request itu sendiri gagal.
- **Pesan dwibahasa (id/en)** lewat header `Accept-Language`, bukan teks bahasa Inggris yang di-hardcode. Soal ini sendiri seluruhnya berbahasa Indonesia, jadi pesan default berbahasa Indonesia terasa lebih pas untuk reviewer; `code` (`DISBURSEMENT_ALREADY_FINALIZED`, dst.) tetap stabil dalam bahasa Inggris karena itu yang dipakai klien untuk percabangan logika, bukan teks yang ditampilkan. Trade-off: setiap pesan ditulis dua kali dan menambah satu lapisan tidak langsung (key → teks) yang tidak dibutuhkan spec sama sekali.
- **Helmet + CORS terkonfigurasi** (`CORS_ORIGIN`, `CORS_CREDENTIALS`). Spec tidak menyinggung keduanya; ditambahkan karena API semacam ini realistiknya diakses dari dashboard berbasis browser, bukan hanya `curl`. Trade-off: kombinasi `CORS_ORIGIN=*` dengan `CORS_CREDENTIALS=true` sengaja tidak "diperbaiki" otomatis oleh aplikasi — browser akan menolaknya sendiri, supaya salah konfigurasi kelihatan sejak awal, bukan disamarkan.
- **Kolom `version` mendampingi row lock** pada update status, bukan pengganti. Spec minta pilih salah satu (optimistic *atau* pessimistic locking, jelaskan trade-off-nya); di sini pessimistic (`SELECT ... FOR UPDATE`, lihat [ARCHITECTURE.md](ARCHITECTURE.md)) tetap jadi mekanisme utama, dan `version` di predikat `WHERE` hanyalah jaring pengaman kalau suatu saat ada jalur tulis yang lupa lewat repository/lock ini. Trade-off: satu kolom dan satu predikat yang, selama semua tulisan memang lewat kode yang benar, tidak pernah benar-benar terpicu — asuransi murah, bukan mekanisme inti, dan tidak mengubah jawaban di ARCHITECTURE.md.

## Trade-off yang diketahui

- **Rate limit memakai Redis** (sliding window ZSET) tanpa fallback ke memori. Proses boot akan gagal jika Redis tidak dapat terhubung; error Redis saat request menghasilkan `503`. `/health` turut menandai instance sebagai unhealthy agar load balancer menarik traffic darinya.
- **`/health` tidak di-rate-limit.** Endpoint ini dipakai probe load balancer/orchestrator secara berkala dari IP infrastruktur, bersifat publik tanpa autentikasi (bucket rate limit jatuh ke IP), dan rate limiter sendiri fail-closed ke `503` saat Redis bermasalah — sehingga membatasinya akan membuat probe mendapat `429`/`503` dan salah menandai instance unhealthy padahal aplikasi masih sehat.
- **Access token tidak dapat dicabut sebelum kedaluwarsa.** Ini disengaja, agar jalur panas (hot path) tidak pernah perlu melakukan query ke database. Masa hidup 15 menit membatasi jendela paparan risikonya.
- **Respons idempoten disimpan setelah respons selesai dikirim**, bukan sebelum di-flush, sehingga request duplikat yang datang dalam jendela waktu tersebut akan menerima `409` alih-alih hasil replay. Lihat [ARCHITECTURE.md](ARCHITECTURE.md) untuk alasannya.
- **Baris idempotensi yang sudah kedaluwarsa tidak dibersihkan secara terjadwal.** Baris tersebut diambil alih secara langsung saat key yang sama dipakai kembali; `DELETE ... WHERE expires_at < now()` yang berjalan berkala akan menjadi langkah berikutnya untuk deployment jangka panjang.
- **Nilai uang disimpan sebagai `bigint` dalam satuan terkecil** dan ditangani sebagai number JavaScript. Aman digunakan hingga 9.007.199.254.740.991 dan divalidasi sesuai batas itu — jauh di atas nilai disbursement realistis mana pun — tetapi sistem yang perlu menangani nilai lebih besar sebaiknya memakai tipe desimal.
- **Pagination memakai `OFFSET`** karena spesifikasi meminta parameter `page`. Kinerjanya menurun pada halaman yang sangat dalam; keyset pagination akan menjadi perbaikan berikutnya jika itu terbukti menjadi masalah nyata.
