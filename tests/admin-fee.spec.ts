import { describe, expect, it } from 'vitest';
import {
  AdminFeeRules,
  assertValidAmount,
  calculateAdminFee,
} from '../src/domain/services/admin-fee';
import { HTTP_STATUS } from '../src/shared/common/response';

const rules: AdminFeeRules = {
  minAmount: 10_000,
  thresholdAmount: 5_000_000,
  feeBelowThreshold: 2_500,
  feeAboveThreshold: 5_000,
};

function expectRejected(amount: unknown, messageFragment: string) {
  try {
    calculateAdminFee(amount as number, rules);
    throw new Error(`expected ${String(amount)} to be rejected`);
  } catch (err) {
    const rest = err as { code: number; message: string };
    expect(rest.code).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(rest.message).toContain(messageFragment);
  }
}

describe('calculateAdminFee', () => {
  it('charges the low fee strictly below the threshold', () => {
    expect(calculateAdminFee(10_000, rules)).toBe(2_500);
    expect(calculateAdminFee(1_250_000, rules)).toBe(2_500);
  });

  it('treats the threshold itself as the upper tier', () => {
    // The boundary is where a naive `<=` would silently undercharge.
    expect(calculateAdminFee(4_999_999, rules)).toBe(2_500);
    expect(calculateAdminFee(5_000_000, rules)).toBe(5_000);
    expect(calculateAdminFee(5_000_001, rules)).toBe(5_000);
  });

  it('does not depend on how large the amount gets', () => {
    expect(calculateAdminFee(Number.MAX_SAFE_INTEGER, rules)).toBe(5_000);
  });

  it('honours rules injected from configuration', () => {
    const custom: AdminFeeRules = {
      minAmount: 1_000,
      thresholdAmount: 100_000,
      feeBelowThreshold: 500,
      feeAboveThreshold: 1_500,
    };
    expect(calculateAdminFee(99_999, custom)).toBe(500);
    expect(calculateAdminFee(100_000, custom)).toBe(1_500);
  });
});

describe('assertValidAmount', () => {
  it('accepts the minimum itself', () => {
    expect(assertValidAmount(10_000, rules)).toBe(10_000);
  });

  it('rejects an amount one unit below the minimum', () => {
    expectRejected(9_999, 'AMOUNT_BELOW_MINIMUM');
  });

  it('rejects zero and negative amounts', () => {
    expectRejected(0, 'AMOUNT_BELOW_MINIMUM');
    expectRejected(-50_000, 'AMOUNT_BELOW_MINIMUM');
  });

  it('rejects decimals instead of rounding them', () => {
    expectRejected(10_000.5, 'AMOUNT_MUST_BE_AN_INTEGER');
    expectRejected(25_000.000_1, 'AMOUNT_MUST_BE_AN_INTEGER');
  });

  it('rejects values beyond the safe integer range', () => {
    expectRejected(Number.MAX_SAFE_INTEGER + 2, 'AMOUNT_IS_TOO_LARGE');
  });

  it('rejects non numeric input', () => {
    expectRejected('1250000', 'AMOUNT_MUST_BE_A_NUMBER');
    expectRejected(null, 'AMOUNT_MUST_BE_A_NUMBER');
    expectRejected(undefined, 'AMOUNT_MUST_BE_A_NUMBER');
    expectRejected(Number.NaN, 'AMOUNT_MUST_BE_A_NUMBER');
    expectRejected(Number.POSITIVE_INFINITY, 'AMOUNT_MUST_BE_A_NUMBER');
  });

  it('reports the configured minimum so the client can act on it', () => {
    try {
      assertValidAmount(500, rules);
      throw new Error('expected rejection');
    } catch (err) {
      expect((err as { data: { min_amount: number } }).data.min_amount).toBe(10_000);
    }
  });
});
