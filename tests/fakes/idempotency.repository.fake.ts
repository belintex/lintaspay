import { Span } from '@opentelemetry/api';
import {
  ClaimIdempotencyKeyInput,
  ClaimIdempotencyKeyResult,
  CompleteIdempotencyKeyInput,
  IdempotencyRecord,
} from '../../src/domain/entities/idempotency.entity';
import { IdempotencyRepositoryDatabase } from '../../src/domain/ports/repository/idempotency.repository';
import { IDEMPOTENCY_STATE } from '../../src/shared/constant/strings';

/**
 * Mirrors the INSERT ... ON CONFLICT behaviour of the real repository: a key is
 * claimable when it is absent or when its 24 hour window has already elapsed,
 * and every other caller receives the record that already owns it.
 */
export class FakeIdempotencyRepository implements IdempotencyRepositoryDatabase {
  readonly rows = new Map<string, IdempotencyRecord>();
  private sequence = 0;

  private compose(input: { userId: string; endpoint: string; key: string }): string {
    return `${input.userId}|${input.endpoint}|${input.key}`;
  }

  seed(record: IdempotencyRecord): void {
    this.rows.set(this.compose(record), record);
  }

  async Claim(_span: Span, input: ClaimIdempotencyKeyInput): Promise<ClaimIdempotencyKeyResult> {
    const composite = this.compose(input);
    const existing = this.rows.get(composite);

    if (existing && existing.expiresAt.getTime() > Date.now()) {
      return { outcome: 'existing', record: existing };
    }

    this.sequence += 1;
    const record: IdempotencyRecord = {
      id: `claim-${this.sequence}`,
      key: input.key,
      userId: input.userId,
      endpoint: input.endpoint,
      requestHash: input.requestHash,
      state: IDEMPOTENCY_STATE.IN_PROGRESS,
      responseStatus: null,
      responseBody: null,
      expiresAt: input.expiresAt,
      createdAt: new Date(),
      completedAt: null,
    };
    this.rows.set(composite, record);

    return { outcome: 'claimed', record };
  }

  async Complete(_span: Span, input: CompleteIdempotencyKeyInput): Promise<void> {
    for (const [composite, record] of this.rows) {
      if (record.id !== input.id) continue;
      this.rows.set(composite, {
        ...record,
        state: IDEMPOTENCY_STATE.COMPLETED,
        responseStatus: input.responseStatus,
        responseBody: input.responseBody,
        completedAt: new Date(),
      });
      return;
    }
  }

  async Release(_span: Span, id: string): Promise<void> {
    for (const [composite, record] of this.rows) {
      if (record.id === id && record.state === IDEMPOTENCY_STATE.IN_PROGRESS) {
        this.rows.delete(composite);
        return;
      }
    }
  }
}
