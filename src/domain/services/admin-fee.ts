import { config } from '../../infrastructure/config';
import { HTTP_STATUS } from '../../shared/common/response';
import { ERROR_CODES } from '../../shared/constant/strings';
import { restError } from '../../shared/helpers/rest-error';

export type AdminFeeRules = {
  minAmount: number;
  thresholdAmount: number;
  feeBelowThreshold: number;
  feeAboveThreshold: number;
};

export function defaultAdminFeeRules(): AdminFeeRules {
  return {
    minAmount: config.DISBURSEMENT_MIN_AMOUNT,
    thresholdAmount: config.ADMIN_FEE_THRESHOLD_AMOUNT,
    feeBelowThreshold: config.ADMIN_FEE_BELOW_THRESHOLD,
    feeAboveThreshold: config.ADMIN_FEE_ABOVE_THRESHOLD,
  };
}

/**
 * Guards the amount before it reaches the database. Floats are rejected rather
 * than rounded: silently changing the value of a money transfer is never a safe
 * default, and the caller deserves to know its payload was wrong.
 */
export function assertValidAmount(
  amount: unknown,
  rules: AdminFeeRules = defaultAdminFeeRules(),
): number {
  if (typeof amount !== 'number' || Number.isNaN(amount) || !Number.isFinite(amount)) {
    throw restError(
      HTTP_STATUS.BAD_REQUEST,
      'DISBURSEMENT.AMOUNT_MUST_BE_A_NUMBER',
      ERROR_CODES.VALIDATION_ERROR,
    );
  }
  if (!Number.isInteger(amount)) {
    throw restError(
      HTTP_STATUS.BAD_REQUEST,
      'DISBURSEMENT.AMOUNT_MUST_BE_AN_INTEGER',
      ERROR_CODES.VALIDATION_ERROR,
    );
  }
  if (!Number.isSafeInteger(amount)) {
    throw restError(
      HTTP_STATUS.BAD_REQUEST,
      'DISBURSEMENT.AMOUNT_IS_TOO_LARGE',
      ERROR_CODES.VALIDATION_ERROR,
    );
  }
  if (amount < rules.minAmount) {
    throw restError(
      HTTP_STATUS.BAD_REQUEST,
      'DISBURSEMENT.AMOUNT_BELOW_MINIMUM',
      ERROR_CODES.VALIDATION_ERROR,
      { min_amount: rules.minAmount },
    );
  }
  return amount;
}

/**
 * Flat fee tiers. The threshold itself belongs to the upper tier, matching the
 * spec wording "2500 if amount < 5.000.000, 5000 if amount >= 5.000.000".
 */
export function calculateAdminFee(
  amount: number,
  rules: AdminFeeRules = defaultAdminFeeRules(),
): number {
  assertValidAmount(amount, rules);
  return amount < rules.thresholdAmount ? rules.feeBelowThreshold : rules.feeAboveThreshold;
}
