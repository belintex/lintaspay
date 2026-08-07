import { Span } from '@opentelemetry/api';
import { createHash } from 'crypto';
import { ClaimIdempotencyKeyResult } from '../entities/idempotency.entity';
import { IdempotencyRepositoryDatabase } from '../ports/repository/idempotency.repository';
import { config } from '../../infrastructure/config';
import telemetry from '../../infrastructure/telemetry';
import { HTTP_STATUS } from '../../shared/common/response';
import { ERROR_CODES, IDEMPOTENCY_STATE } from '../../shared/constant/strings';
import { restError } from '../../shared/helpers/rest-error';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type IdempotencyDecision =
  | { action: 'proceed'; claimId: string }
  | { action: 'replay'; status: number; body: unknown };

export type BeginIdempotencyInput = {
  key: string;
  userId: string;
  endpoint: string;
  body: unknown;
};

/**
 * Stable JSON serialization: object keys are sorted so two logically identical
 * payloads hash the same regardless of the order the client sent them in.
 */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value ?? null) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`);
  return `{${entries.join(',')}}`;
}

export function hashRequestBody(body: unknown): string {
  return createHash('sha256').update(canonicalize(body)).digest('hex');
}

export function assertValidIdempotencyKey(key: unknown): string {
  if (typeof key !== 'string' || !UUID_REGEX.test(key.trim())) {
    throw restError(
      HTTP_STATUS.BAD_REQUEST,
      'IDEMPOTENCY.KEY_MUST_BE_A_UUID',
      ERROR_CODES.IDEMPOTENCY_KEY_INVALID,
    );
  }
  return key.trim().toLowerCase();
}

export class IdempotencyService {
  constructor(
    private readonly db: IdempotencyRepositoryDatabase,
    private readonly ttlHours: number = config.IDEMPOTENCY_TTL_HOURS,
  ) {}

  /**
   * Decides what a request carrying an Idempotency-Key should do:
   *   - it won the claim  -> process normally
   *   - a completed claim -> replay the stored response verbatim
   *   - a live claim      -> 409, the original request is still running
   *   - a different body  -> 422, the key was reused for another payload
   */
  async Begin(sp: Span, input: BeginIdempotencyInput): Promise<IdempotencyDecision> {
    const { span } = telemetry.startChildSpan(sp, 'IdempotencyService.Begin');
    try {
      telemetry.setLogRequest(span, {
        key: input.key,
        userId: input.userId,
        endpoint: input.endpoint,
      });
      const key = assertValidIdempotencyKey(input.key);
      const requestHash = hashRequestBody(input.body);

      const claim: ClaimIdempotencyKeyResult = await this.db.Claim(span, {
        key,
        userId: input.userId,
        endpoint: input.endpoint,
        requestHash,
        expiresAt: new Date(Date.now() + this.ttlHours * 60 * 60 * 1000),
      });

      if (claim.outcome === 'claimed') {
        const decision = { action: 'proceed' as const, claimId: claim.record.id };
        telemetry.setLogResponse(span, decision);
        return decision;
      }

      const existing = claim.record;

      // Checked before the state, because a mismatched payload is a client bug
      // regardless of whether the original request has finished.
      if (existing.requestHash !== requestHash) {
        throw restError(
          HTTP_STATUS.UNPROCESSABLE_ENTITY,
          'IDEMPOTENCY.KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
          ERROR_CODES.IDEMPOTENCY_KEY_REUSED,
        );
      }

      if (existing.state === IDEMPOTENCY_STATE.COMPLETED && existing.responseStatus !== null) {
        const decision = {
          action: 'replay' as const,
          status: existing.responseStatus,
          body: existing.responseBody,
        };
        telemetry.setLogResponse(span, { action: decision.action, status: decision.status });
        return decision;
      }

      throw restError(
        HTTP_STATUS.CONFLICT,
        'IDEMPOTENCY.REQUEST_STILL_IN_PROGRESS',
        ERROR_CODES.IDEMPOTENCY_REQUEST_IN_PROGRESS,
      );
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async Complete(sp: Span, claimId: string, status: number, body: unknown): Promise<void> {
    const { span } = telemetry.startChildSpan(sp, 'IdempotencyService.Complete');
    try {
      telemetry.setLogRequest(span, { claimId, status });
      await this.db.Complete(span, { id: claimId, responseStatus: status, responseBody: body });
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  /** Frees the key after a failed request so the client may retry with the same one. */
  async Release(sp: Span, claimId: string): Promise<void> {
    const { span } = telemetry.startChildSpan(sp, 'IdempotencyService.Release');
    try {
      telemetry.setLogRequest(span, { claimId });
      await this.db.Release(span, claimId);
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }
}

export default IdempotencyService;
