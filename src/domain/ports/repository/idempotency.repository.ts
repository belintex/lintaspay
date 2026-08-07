import { Span } from '@opentelemetry/api';
import {
  ClaimIdempotencyKeyInput,
  ClaimIdempotencyKeyResult,
  CompleteIdempotencyKeyInput,
} from '../../entities/idempotency.entity';

export interface IdempotencyRepositoryDatabase {
  /** Atomic claim via INSERT ... ON CONFLICT DO NOTHING. */
  Claim(span: Span, input: ClaimIdempotencyKeyInput): Promise<ClaimIdempotencyKeyResult>;
  Complete(span: Span, input: CompleteIdempotencyKeyInput): Promise<void>;
  /** Releases a claim whose request failed, so the client may retry with the same key. */
  Release(span: Span, id: string): Promise<void>;
}
