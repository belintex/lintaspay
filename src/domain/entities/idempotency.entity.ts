import { IdempotencyState } from '../../shared/constant/strings';

export type IdempotencyRecord = {
  id: string;
  key: string;
  userId: string;
  endpoint: string;
  requestHash: string;
  state: IdempotencyState;
  responseStatus: number | null;
  responseBody: unknown;
  expiresAt: Date;
  createdAt: Date;
  completedAt: Date | null;
};

export type ClaimIdempotencyKeyInput = {
  key: string;
  userId: string;
  endpoint: string;
  requestHash: string;
  expiresAt: Date;
};

/**
 * `claimed` means this request won the race and must do the real work.
 * `existing` means another request already owns the key; the caller inspects
 * its state to decide between replaying, waiting, or rejecting.
 */
export type ClaimIdempotencyKeyResult =
  | { outcome: 'claimed'; record: IdempotencyRecord }
  | { outcome: 'existing'; record: IdempotencyRecord };

export type CompleteIdempotencyKeyInput = {
  id: string;
  responseStatus: number;
  responseBody: unknown;
};
