import {
  DisbursementSortField,
  DisbursementStatus,
  SortOrder,
} from '../../shared/constant/strings';

export type DisbursementRecord = {
  id: string;
  recipientName: string;
  accountNumber: string;
  bankCode: string;
  amount: number;
  adminFee: number;
  note: string | null;
  status: DisbursementStatus;
  statusNote: string | null;
  createdBy: string;
  approvedBy: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};

/** Wire format: snake_case, resolved actor usernames, no internal version column. */
export type DisbursementResponse = {
  id: string;
  recipient_name: string;
  account_number: string;
  bank_code: string;
  amount: number;
  admin_fee: number;
  total_amount: number;
  note: string | null;
  status: DisbursementStatus;
  status_note: string | null;
  created_by: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type CreateDisbursementInput = {
  recipient_name: string;
  account_number: string;
  bank_code: string;
  amount: number;
  note?: string | null;
};

export type UpdateDisbursementStatusInput = {
  status: DisbursementStatus;
  note?: string | null;
};

export type ListDisbursementsQuery = {
  page: number;
  limit: number;
  search?: string;
  status?: DisbursementStatus;
  date_from?: Date;
  date_to?: Date;
  sort_by: DisbursementSortField;
  sort_order: SortOrder;
};

export type PersistDisbursementInput = {
  recipientName: string;
  accountNumber: string;
  bankCode: string;
  amount: number;
  adminFee: number;
  note: string | null;
  createdBy: string;
};

export type ApplyStatusChangeInput = {
  id: string;
  status: DisbursementStatus;
  statusNote: string | null;
  approvedBy: string;
};

/**
 * Outcome of a guarded status transition. `before` is the row as it was seen
 * under the row lock, so the audit trail records the true previous state.
 */
export type StatusChangeResult =
  | { outcome: 'updated'; before: DisbursementRecord; after: DisbursementRecord }
  | { outcome: 'not_found' }
  | { outcome: 'already_final'; current: DisbursementRecord };

export type SoftDeleteResult =
  | { outcome: 'deleted'; before: DisbursementRecord }
  | { outcome: 'not_found' }
  | { outcome: 'not_pending'; current: DisbursementRecord };

/** Actor usernames joined in for the response payload. */
export type DisbursementWithActors = DisbursementRecord & {
  createdByUsername: string | null;
  approvedByUsername: string | null;
};

export type BatchItemResult =
  | { index: number; success: true; data: DisbursementResponse }
  | { index: number; success: false; error: string; code: string };
