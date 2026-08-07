import { Span } from '@opentelemetry/api';
import { CreateRefreshTokenInput, RefreshTokenRecord } from '../../entities/auth.entity';
import { UserRecord } from '../../entities/user.entity';

export interface AuthRepositoryDatabase {
  FindUserByUsername(span: Span, username: string): Promise<UserRecord | null>;
  FindUserById(span: Span, userId: string): Promise<UserRecord | null>;

  CreateRefreshToken(span: Span, input: CreateRefreshTokenInput): Promise<RefreshTokenRecord>;
  FindRefreshTokenByHash(span: Span, tokenHash: string): Promise<RefreshTokenRecord | null>;
  /**
   * Marks the token as used and points it at its successor in one guarded update.
   * Returns false when the token was already consumed, which is how token reuse
   * is detected without a second round trip.
   */
  MarkRefreshTokenRotated(span: Span, id: string, replacedBy: string): Promise<boolean>;
  RevokeRefreshToken(span: Span, id: string, reason: string): Promise<boolean>;
  RevokeRefreshTokenFamily(span: Span, familyId: string, reason: string): Promise<number>;
}
