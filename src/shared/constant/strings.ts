export const ROLES = {
  SUPERADMIN: 'superadmin',
  ADMIN: 'admin',
  OPERATOR: 'operator',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

/**
 * Higher rank inherits every permission of the lower ranks:
 * operator < admin < superadmin.
 * Kept for login identity / JWT claims; route authorization uses PERMISSIONS.
 */
export const ROLE_RANK: Record<Role, number> = {
  [ROLES.OPERATOR]: 1,
  [ROLES.ADMIN]: 2,
  [ROLES.SUPERADMIN]: 3,
};

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && value in ROLE_RANK;
}

export function hasAtLeastRole(actual: Role, required: Role): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}

/** Granular permission codes checked by `requirePermission` on protected routes. */
export const PERMISSIONS = {
  DISBURSEMENTS_READ: 'disbursements.read',
  DISBURSEMENTS_CREATE: 'disbursements.create',
  DISBURSEMENTS_UPDATE_STATUS: 'disbursements.update_status',
  DISBURSEMENTS_DELETE: 'disbursements.delete',
  AUDIT_LOGS_READ: 'audit_logs.read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const DISBURSEMENT_STATUS = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;

export type DisbursementStatus =
  (typeof DISBURSEMENT_STATUS)[keyof typeof DISBURSEMENT_STATUS];

/** Statuses an admin is allowed to move a disbursement into. */
export const FINAL_STATUSES: DisbursementStatus[] = [
  DISBURSEMENT_STATUS.APPROVED,
  DISBURSEMENT_STATUS.REJECTED,
];

export const AUDIT_ACTIONS = {
  CREATED: 'created',
  STATUS_CHANGED: 'status_changed',
  DELETED: 'deleted',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export const AUDIT_ENTITY = {
  DISBURSEMENT: 'disbursement',
} as const;

export const IDEMPOTENCY_STATE = {
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
} as const;

export type IdempotencyState = (typeof IDEMPOTENCY_STATE)[keyof typeof IDEMPOTENCY_STATE];

export const TOKEN_TYPE = {
  ACCESS: 'access',
} as const;

export const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,
} as const;

export const SORTABLE_DISBURSEMENT_FIELDS = ['created_at', 'amount'] as const;
export type DisbursementSortField = (typeof SORTABLE_DISBURSEMENT_FIELDS)[number];

export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export const HEADERS = {
  IDEMPOTENCY_KEY: 'idempotency-key',
  IDEMPOTENT_REPLAYED: 'X-Idempotent-Replayed',
  REQUEST_ID: 'X-Request-ID',
} as const;

/**
 * Machine readable error codes returned alongside the localized message so
 * clients can branch on behaviour without parsing prose.
 */
export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  DISBURSEMENT_ALREADY_FINALIZED: 'DISBURSEMENT_ALREADY_FINALIZED',
  DISBURSEMENT_NOT_PENDING: 'DISBURSEMENT_NOT_PENDING',
  IDEMPOTENCY_KEY_INVALID: 'IDEMPOTENCY_KEY_INVALID',
  IDEMPOTENCY_KEY_REUSED: 'IDEMPOTENCY_KEY_REUSED',
  IDEMPOTENCY_REQUEST_IN_PROGRESS: 'IDEMPOTENCY_REQUEST_IN_PROGRESS',
  RATE_LIMITED: 'RATE_LIMITED',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
