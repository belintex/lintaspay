export const id = {
  'DISBURSEMENT.NOT_FOUND': 'Disbursement {id} tidak ditemukan',
  'DISBURSEMENT.AMOUNT_MUST_BE_A_NUMBER': 'amount harus berupa angka',
  'DISBURSEMENT.AMOUNT_MUST_BE_AN_INTEGER': 'amount harus bilangan bulat, bukan desimal',
  'DISBURSEMENT.AMOUNT_IS_TOO_LARGE': 'amount melebihi nilai maksimum yang didukung API ini',
  'DISBURSEMENT.AMOUNT_BELOW_MINIMUM': 'amount minimal {min_amount}',
  'DISBURSEMENT.STATUS_MUST_BE_APPROVED_OR_REJECTED': 'status harus salah satu dari: {allowed}',
  'DISBURSEMENT.ALREADY_FINALIZED':
    'Disbursement ini sudah berstatus {current_status} dan tidak dapat diubah lagi',
  'DISBURSEMENT.ONLY_PENDING_CAN_BE_DELETED':
    'Hanya disbursement berstatus PENDING yang bisa dihapus, status saat ini {current_status}',
  'DISBURSEMENT.DELETED_SUCCESSFULLY': 'Disbursement berhasil di-soft-delete',
  'DISBURSEMENT.BATCH_TOO_LARGE': 'Satu batch maksimal berisi {max_items} item',
};
