import { HTTP_STATUS } from '../../shared/common/response';
import {
  DISBURSEMENT_STATUS,
  DisbursementStatus,
  ERROR_CODES,
  FINAL_STATUSES,
} from '../../shared/constant/strings';
import { restError } from '../../shared/helpers/rest-error';

export function isFinalStatus(status: DisbursementStatus): boolean {
  return status !== DISBURSEMENT_STATUS.PENDING;
}

/** Only APPROVED and REJECTED may be requested; PENDING is assigned at creation. */
export function assertRequestedStatusAllowed(status: unknown): DisbursementStatus {
  if (typeof status !== 'string' || !FINAL_STATUSES.includes(status as DisbursementStatus)) {
    throw restError(
      HTTP_STATUS.BAD_REQUEST,
      'DISBURSEMENT.STATUS_MUST_BE_APPROVED_OR_REJECTED',
      ERROR_CODES.VALIDATION_ERROR,
      { allowed: FINAL_STATUSES.join(', ') },
    );
  }
  return status as DisbursementStatus;
}

/**
 * Raised both by the pre-flight check and when a concurrent request won the row
 * lock and finalized first, so both paths produce an identical 409 for the client.
 */
export function alreadyFinalizedError(
  current: DisbursementStatus,
  requested: DisbursementStatus,
) {
  return restError(
    HTTP_STATUS.CONFLICT,
    'DISBURSEMENT.ALREADY_FINALIZED',
    ERROR_CODES.DISBURSEMENT_ALREADY_FINALIZED,
    { current_status: current, requested_status: requested },
  );
}

/**
 * A disbursement leaves PENDING exactly once. Every other transition, including
 * re-applying the status it already has, is a conflict rather than a no-op: the
 * caller must know its decision was not the one that took effect.
 */
export function assertTransitionAllowed(
  current: DisbursementStatus,
  next: DisbursementStatus,
): void {
  assertRequestedStatusAllowed(next);

  if (isFinalStatus(current)) {
    throw alreadyFinalizedError(current, next);
  }
}

export function notFoundError(id: string) {
  return restError(
    HTTP_STATUS.NOT_FOUND,
    'DISBURSEMENT.NOT_FOUND',
    ERROR_CODES.NOT_FOUND,
    { id },
  );
}

export function notPendingError(current: DisbursementStatus) {
  return restError(
    HTTP_STATUS.CONFLICT,
    'DISBURSEMENT.ONLY_PENDING_CAN_BE_DELETED',
    ERROR_CODES.DISBURSEMENT_NOT_PENDING,
    { current_status: current },
  );
}
