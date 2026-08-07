import { Span } from '@opentelemetry/api';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { CreateRefreshTokenInput, RefreshTokenRecord } from '../../../domain/entities/auth.entity';
import { UserRecord } from '../../../domain/entities/user.entity';
import { AuthRepositoryDatabase } from '../../../domain/ports/repository/auth.repository';
import { db as defaultDb, Database } from '../../../infrastructure/database/client';
import telemetry from '../../../infrastructure/telemetry';
import { refreshTokens, RefreshTokensRow, users, UsersRow } from './schema';

function mapUser(row: UsersRow): UserRecord {
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.passwordHash,
    role: row.role,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapRefreshToken(row: RefreshTokensRow): RefreshTokenRecord {
  return {
    id: row.id,
    userId: row.userId,
    tokenHash: row.tokenHash,
    familyId: row.familyId,
    replacedBy: row.replacedBy,
    revokedAt: row.revokedAt,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
  };
}

export class AuthDB implements AuthRepositoryDatabase {
  constructor(private readonly db: Database = defaultDb) {}

  async FindUserByUsername(sp: Span, username: string): Promise<UserRecord | null> {
    const { span } = telemetry.startChildSpan(sp, 'AuthDB.FindUserByUsername');
    try {
      telemetry.setLogRequest(span, { username });
      const [row] = await this.db.select().from(users).where(eq(users.username, username)).limit(1);
      const result = row ? mapUser(row) : null;
      telemetry.setLogResponse(span, { found: Boolean(result) });
      return result;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async FindUserById(sp: Span, userId: string): Promise<UserRecord | null> {
    const { span } = telemetry.startChildSpan(sp, 'AuthDB.FindUserById');
    try {
      telemetry.setLogRequest(span, { userId });
      const [row] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
      const result = row ? mapUser(row) : null;
      telemetry.setLogResponse(span, { found: Boolean(result) });
      return result;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async CreateRefreshToken(sp: Span, input: CreateRefreshTokenInput): Promise<RefreshTokenRecord> {
    const { span } = telemetry.startChildSpan(sp, 'AuthDB.CreateRefreshToken');
    try {
      telemetry.setLogRequest(span, { userId: input.userId, familyId: input.familyId });
      const [row] = await this.db
        .insert(refreshTokens)
        .values({
          userId: input.userId,
          tokenHash: input.tokenHash,
          familyId: input.familyId,
          expiresAt: input.expiresAt,
          ip: input.ip ?? null,
          userAgent: input.userAgent ?? null,
        })
        .returning();

      return mapRefreshToken(row);
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async FindRefreshTokenByHash(sp: Span, tokenHash: string): Promise<RefreshTokenRecord | null> {
    const { span } = telemetry.startChildSpan(sp, 'AuthDB.FindRefreshTokenByHash');
    try {
      const [row] = await this.db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash))
        .limit(1);
      const result = row ? mapRefreshToken(row) : null;
      telemetry.setLogResponse(span, { found: Boolean(result) });
      return result;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async MarkRefreshTokenRotated(sp: Span, id: string, replacedBy: string): Promise<boolean> {
    const { span } = telemetry.startChildSpan(sp, 'AuthDB.MarkRefreshTokenRotated');
    try {
      telemetry.setLogRequest(span, { id, replacedBy });
      // The `replaced_by IS NULL` guard makes the rotation single-shot even when two
      // requests present the same refresh token at the same instant.
      const rows = await this.db
        .update(refreshTokens)
        .set({ replacedBy, revokedAt: new Date(), revokedReason: 'rotated' })
        .where(
          and(
            eq(refreshTokens.id, id),
            isNull(refreshTokens.replacedBy),
            isNull(refreshTokens.revokedAt),
          ),
        )
        .returning({ id: refreshTokens.id });

      const rotated = rows.length > 0;
      telemetry.setLogResponse(span, { rotated });
      return rotated;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async RevokeRefreshToken(sp: Span, id: string, reason: string): Promise<boolean> {
    const { span } = telemetry.startChildSpan(sp, 'AuthDB.RevokeRefreshToken');
    try {
      telemetry.setLogRequest(span, { id, reason });
      const rows = await this.db
        .update(refreshTokens)
        .set({ revokedAt: new Date(), revokedReason: reason })
        .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)))
        .returning({ id: refreshTokens.id });

      const revoked = rows.length > 0;
      telemetry.setLogResponse(span, { revoked });
      return revoked;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async RevokeRefreshTokenFamily(sp: Span, familyId: string, reason: string): Promise<number> {
    const { span } = telemetry.startChildSpan(sp, 'AuthDB.RevokeRefreshTokenFamily');
    try {
      telemetry.setLogRequest(span, { familyId, reason });
      const rows = await this.db
        .update(refreshTokens)
        .set({ revokedAt: sql`now()`, revokedReason: reason })
        .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)))
        .returning({ id: refreshTokens.id });

      telemetry.setLogResponse(span, { revoked: rows.length });
      return rows.length;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }
}

export default AuthDB;
