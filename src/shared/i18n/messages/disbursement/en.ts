export const en = {
  'DISBURSEMENT.NOT_FOUND': 'Disbursement {id} was not found',
  'DISBURSEMENT.AMOUNT_MUST_BE_A_NUMBER': 'amount must be a number',
  'DISBURSEMENT.AMOUNT_MUST_BE_AN_INTEGER': 'amount must be a whole number, not a decimal',
  'DISBURSEMENT.AMOUNT_IS_TOO_LARGE': 'amount exceeds the maximum value this API can represent',
  'DISBURSEMENT.AMOUNT_BELOW_MINIMUM': 'amount must be at least {min_amount}',
  'DISBURSEMENT.STATUS_MUST_BE_APPROVED_OR_REJECTED':
    'status must be one of: {allowed}',
  'DISBURSEMENT.ALREADY_FINALIZED':
    'This disbursement is already {current_status} and can no longer be changed',
  'DISBURSEMENT.ONLY_PENDING_CAN_BE_DELETED':
    'Only a PENDING disbursement can be deleted, this one is {current_status}',
  'DISBURSEMENT.DELETED_SUCCESSFULLY': 'Disbursement soft-deleted successfully',
  'DISBURSEMENT.BATCH_TOO_LARGE': 'A batch may contain at most {max_items} items',
};
