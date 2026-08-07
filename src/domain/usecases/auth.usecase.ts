import { Span } from '@opentelemetry/api';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes, randomUUID } from 'crypto';
import {
  AccessTokenClaims,
  ClientMetadata,
  LoginRequest,
  LoginResponse,
  LogoutRequest,
  RefreshRequest,
  RefreshTokenRecord,
  TokenPair,
} from '../entities/auth.entity';
import { toUserResponse, UserRecord } from '../entities/user.entity';
import { AuthPort } from '../ports/auth.port';
import { AuthRepositoryDatabase } from '../ports/repository/auth.repository';
import { config } from '../../infrastructure/config';
import { log } from '../../infrastructure/logger';
import telemetry from '../../infrastructure/telemetry';
import { HTTP_STATUS } from '../../shared/common/response';
import { ERROR_CODES, TOKEN_TYPE } from '../../shared/constant/strings';
import { restError } from '../../shared/helpers/rest-error';

const REFRESH_TOKEN_BYTES = 48;

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

/** Refresh tokens are stored as a digest so a database dump cannot be replayed. */
export function hashRefreshToken(plain: string): string {
  return createHash('sha256').update(plain).digest('hex');
}

function invalidCredentials() {
  return restError(
    HTTP_STATUS.UNAUTHORIZED,
    'AUTH.INVALID_CREDENTIALS',
    ERROR_CODES.UNAUTHORIZED,
  );
}

function invalidRefreshToken() {
  return restError(
    HTTP_STATUS.UNAUTHORIZED,
    'AUTH.INVALID_OR_EXPIRED_REFRESH_TOKEN',
    ERROR_CODES.UNAUTHORIZED,
  );
}

export class AuthUseCase implements AuthPort {
  constructor(private readonly db: AuthRepositoryDatabase) {}

  async Login(sp: Span, input: LoginRequest, meta: ClientMetadata): Promise<LoginResponse> {
    const { span } = telemetry.startChildSpan(sp, 'AuthUseCase.Login');
    try {
      telemetry.setLogRequest(span, { username: input.username });
      const username = normalizeUsername(input.username);
      const user = await this.db.FindUserByUsername(span, username);

      // Hash a throwaway value when the user does not exist so the response time
      // does not reveal which usernames are registered.
      if (!user) {
        await bcrypt.compare(input.password, '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv');
        throw invalidCredentials();
      }

      const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
      if (!passwordMatches) {
        throw invalidCredentials();
      }
      if (!user.isActive) {
        throw restError(HTTP_STATUS.FORBIDDEN, 'AUTH.USER_IS_NOT_ACTIVE', ERROR_CODES.FORBIDDEN);
      }

      const { pair } = await this.issueTokenPair(span, user, randomUUID(), meta);
      const response = { ...pair, user: toUserResponse(user) };
      telemetry.setLogResponse(span, { user: response.user, expires_in: response.expires_in });
      return response;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async Refresh(sp: Span, input: RefreshRequest, meta: ClientMetadata): Promise<TokenPair> {
    const { span } = telemetry.startChildSpan(sp, 'AuthUseCase.Refresh');
    try {
      const stored = await this.db.FindRefreshTokenByHash(span, hashRefreshToken(input.refresh_token));
      if (!stored) {
        throw invalidRefreshToken();
      }

      // A token that was already rotated means someone is replaying a stolen copy.
      // The safe response is to invalidate the whole rotation chain.
      if (stored.revokedAt || stored.replacedBy) {
        const revoked = await this.db.RevokeRefreshTokenFamily(span, stored.familyId, 'reuse_detected');
        log.warn(
          { family_id: stored.familyId, user_id: stored.userId, revoked },
          'refresh token reuse detected, family revoked',
        );
        throw invalidRefreshToken();
      }

      if (stored.expiresAt.getTime() <= Date.now()) {
        throw invalidRefreshToken();
      }

      const user = await this.db.FindUserById(span, stored.userId);
      if (!user || !user.isActive) {
        await this.db.RevokeRefreshTokenFamily(span, stored.familyId, 'user_inactive');
        throw invalidRefreshToken();
      }

      const tokens = await this.issueTokenPair(span, user, stored.familyId, meta);

      // Guarded update: if a parallel refresh already consumed this token, only one
      // of them wins and the loser's freshly issued family is revoked again.
      const rotated = await this.db.MarkRefreshTokenRotated(span, stored.id, tokens.refreshTokenId);
      if (!rotated) {
        await this.db.RevokeRefreshTokenFamily(span, stored.familyId, 'concurrent_rotation');
        throw invalidRefreshToken();
      }

      telemetry.setLogResponse(span, { expires_in: tokens.pair.expires_in });
      return tokens.pair;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async Logout(sp: Span, input: LogoutRequest): Promise<{ message: string }> {
    const { span } = telemetry.startChildSpan(sp, 'AuthUseCase.Logout');
    try {
      const stored = await this.db.FindRefreshTokenByHash(span, hashRefreshToken(input.refresh_token));

      // Logout is idempotent: an unknown or already revoked token still reports
      // success so a client can safely retry without leaking token validity.
      if (stored && !stored.revokedAt) {
        await this.db.RevokeRefreshToken(span, stored.id, 'logout');
      }

      const response = { message: 'AUTH.LOGGED_OUT_SUCCESSFULLY' };
      telemetry.setLogResponse(span, response);
      return response;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  private async issueTokenPair(
    sp: Span,
    user: UserRecord,
    familyId: string,
    meta: ClientMetadata,
  ): Promise<{ pair: TokenPair; refreshTokenId: string }> {
    const { span } = telemetry.startChildSpan(sp, 'AuthUseCase.issueTokenPair');
    try {
      const accessTtlSeconds = config.ACCESS_TOKEN_TTL_MINUTES * 60;
      const refreshTtlSeconds = config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60;

      const claims: AccessTokenClaims = {
        sub: user.id,
        username: user.username,
        role: user.role,
        typ: TOKEN_TYPE.ACCESS,
        iss: config.SERVICE_NAME,
      };
      const accessToken = jwt.sign(claims, config.JWT_SECRET, { expiresIn: accessTtlSeconds });

      const refreshTokenPlain = randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
      const record: RefreshTokenRecord = await this.db.CreateRefreshToken(span, {
        userId: user.id,
        tokenHash: hashRefreshToken(refreshTokenPlain),
        familyId,
        expiresAt: new Date(Date.now() + refreshTtlSeconds * 1000),
        ip: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
      });

      const pair: TokenPair = {
        access_token: accessToken,
        refresh_token: refreshTokenPlain,
        token_type: 'Bearer',
        expires_in: accessTtlSeconds,
        refresh_expires_in: refreshTtlSeconds,
      };

      return { pair, refreshTokenId: record.id };
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }
}

export default AuthUseCase;
