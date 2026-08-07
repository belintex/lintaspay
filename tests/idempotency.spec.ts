import { describe, expect, it } from 'vitest';
import {
  assertValidIdempotencyKey,
  canonicalize,
  hashRequestBody,
  IdempotencyService,
} from '../src/domain/services/idempotency.service';
import { HTTP_STATUS } from '../src/shared/common/response';
import { ERROR_CODES, IDEMPOTENCY_STATE } from '../src/shared/constant/strings';
import { FakeIdempotencyRepository } from './fakes/idempotency.repository.fake';
import { testSpan } from './helpers/span';

const KEY = '3f8a1c2e-7b4d-4a9f-8e21-5c6d7e8f9a0b';
const OTHER_KEY = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const USER = 'user-operator';
const ENDPOINT = 'POST /disbursements';
/** Stands in for the id of the disbursement a cached response points at. */
const CREATED_ID = '00000000-0000-4000-8000-000000000001';
const STALE_ID = '00000000-0000-4000-8000-000000000099';

const BODY = {
  recipient_name: 'Budi Santoso',
  account_number: '1234567890',
  bank_code: 'BCA',
  amount: 1_250_000,
};

function build() {
  const repo = new FakeIdempotencyRepository();
  return { repo, service: new IdempotencyService(repo, 24) };
}

async function caught(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (err) {
    return err as { code: number; errorCode?: string };
  }
  throw new Error('expected the call to reject');
}

describe('canonicalize', () => {
  it('is insensitive to the order the client sent the keys in', () => {
    expect(canonicalize({ a: 1, b: 2 })).toBe(canonicalize({ b: 2, a: 1 }));
    expect(hashRequestBody({ a: 1, b: 2 })).toBe(hashRequestBody({ b: 2, a: 1 }));
  });

  it('keeps array order significant', () => {
    expect(hashRequestBody([1, 2])).not.toBe(hashRequestBody([2, 1]));
  });

  it('distinguishes a different value from the same shape', () => {
    expect(hashRequestBody({ ...BODY, amount: 1 })).not.toBe(hashRequestBody(BODY));
  });

  it('treats a missing key and an undefined value as the same payload', () => {
    expect(hashRequestBody({ a: 1 })).toBe(hashRequestBody({ a: 1, b: undefined }));
  });
});

describe('assertValidIdempotencyKey', () => {
  it('accepts a uuid regardless of casing or padding', () => {
    expect(assertValidIdempotencyKey(KEY.toUpperCase())).toBe(KEY);
    expect(assertValidIdempotencyKey(`  ${KEY}  `)).toBe(KEY);
  });

  it('rejects anything that is not a uuid', () => {
    for (const invalid of ['', 'not-a-uuid', '123', KEY.slice(0, -1), null, 42]) {
      const err = (() => {
        try {
          assertValidIdempotencyKey(invalid);
        } catch (e) {
          return e as { code: number; errorCode?: string };
        }
        throw new Error(`expected ${String(invalid)} to be rejected`);
      })();
      expect(err.code).toBe(HTTP_STATUS.BAD_REQUEST);
      expect(err.errorCode).toBe(ERROR_CODES.IDEMPOTENCY_KEY_INVALID);
    }
  });
});

describe('IdempotencyService', () => {
  it('lets the first request proceed', async () => {
    const { service } = build();

    const decision = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });

    expect(decision).toEqual({ action: 'proceed', claimId: 'claim-1' });
  });

  it('replays the stored response for an identical retry', async () => {
    const { service } = build();
    const first = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });
    if (first.action !== 'proceed') throw new Error('expected to proceed');
    await service.Complete(testSpan, first.claimId, 201, { success: true, data: { id: CREATED_ID } });

    const second = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });

    expect(second).toEqual({
      action: 'replay',
      status: 201,
      body: { success: true, data: { id: CREATED_ID } },
    });
  });

  it('replays regardless of the order of the keys in the retried body', async () => {
    const { service } = build();
    const first = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });
    if (first.action !== 'proceed') throw new Error('expected to proceed');
    await service.Complete(testSpan, first.claimId, 201, { id: CREATED_ID });

    const reordered = {
      amount: BODY.amount,
      bank_code: BODY.bank_code,
      account_number: BODY.account_number,
      recipient_name: BODY.recipient_name,
    };
    const second = await service.Begin(testSpan, {
      key: KEY,
      userId: USER,
      endpoint: ENDPOINT,
      body: reordered,
    });

    expect(second.action).toBe('replay');
  });

  it('rejects the same key used for a different payload', async () => {
    const { service } = build();
    const first = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });
    if (first.action !== 'proceed') throw new Error('expected to proceed');
    await service.Complete(testSpan, first.claimId, 201, { id: CREATED_ID });

    const err = await caught(() =>
      service.Begin(testSpan, {
        key: KEY,
        userId: USER,
        endpoint: ENDPOINT,
        body: { ...BODY, amount: 9_999_999 },
      }),
    );

    expect(err.code).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect(err.errorCode).toBe(ERROR_CODES.IDEMPOTENCY_KEY_REUSED);
  });

  it('reports a conflict while the original request is still running', async () => {
    const { service } = build();
    await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });

    const err = await caught(() =>
      service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY }),
    );

    expect(err.code).toBe(HTTP_STATUS.CONFLICT);
    expect(err.errorCode).toBe(ERROR_CODES.IDEMPOTENCY_REQUEST_IN_PROGRESS);
  });

  it('reports the payload mismatch even while the original is in flight', async () => {
    const { service } = build();
    await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });

    const err = await caught(() =>
      service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: { ...BODY, amount: 1 } }),
    );

    expect(err.errorCode).toBe(ERROR_CODES.IDEMPOTENCY_KEY_REUSED);
  });

  it('treats a key whose 24 hour window elapsed as a brand new one', async () => {
    const { repo, service } = build();
    repo.seed({
      id: 'claim-expired',
      key: KEY,
      userId: USER,
      endpoint: ENDPOINT,
      requestHash: hashRequestBody(BODY),
      state: IDEMPOTENCY_STATE.COMPLETED,
      responseStatus: 201,
      responseBody: { id: STALE_ID },
      expiresAt: new Date(Date.now() - 60_000),
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      completedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });

    const decision = await service.Begin(testSpan, {
      key: KEY,
      userId: USER,
      endpoint: ENDPOINT,
      body: BODY,
    });

    expect(decision.action).toBe('proceed');
  });

  it('scopes keys per user so two accounts cannot collide', async () => {
    const { service } = build();
    const first = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });
    if (first.action !== 'proceed') throw new Error('expected to proceed');
    await service.Complete(testSpan, first.claimId, 201, { id: CREATED_ID });

    const other = await service.Begin(testSpan, {
      key: KEY,
      userId: 'user-admin',
      endpoint: ENDPOINT,
      body: BODY,
    });

    expect(other.action).toBe('proceed');
  });

  it('scopes keys per endpoint', async () => {
    const { service } = build();
    await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });

    const batch = await service.Begin(testSpan, {
      key: KEY,
      userId: USER,
      endpoint: 'POST /disbursements/batch',
      body: BODY,
    });

    expect(batch.action).toBe('proceed');
  });

  it('frees the key after a failed request so the client may retry it', async () => {
    const { service } = build();
    const first = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });
    if (first.action !== 'proceed') throw new Error('expected to proceed');

    await service.Release(testSpan, first.claimId);
    const retry = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });

    expect(retry.action).toBe('proceed');
  });

  it('never releases a claim that already stored a response', async () => {
    const { service } = build();
    const first = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });
    if (first.action !== 'proceed') throw new Error('expected to proceed');
    await service.Complete(testSpan, first.claimId, 201, { id: CREATED_ID });

    await service.Release(testSpan, first.claimId);
    const retry = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });

    expect(retry.action).toBe('replay');
  });

  it('keeps distinct keys independent', async () => {
    const { service } = build();
    const first = await service.Begin(testSpan, { key: KEY, userId: USER, endpoint: ENDPOINT, body: BODY });
    const second = await service.Begin(testSpan, {
      key: OTHER_KEY,
      userId: USER,
      endpoint: ENDPOINT,
      body: BODY,
    });

    expect(first.action).toBe('proceed');
    expect(second.action).toBe('proceed');
  });
});
