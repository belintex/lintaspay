import { Span } from '@opentelemetry/api';
import { and, eq, lt, or, sql } from 'drizzle-orm';
import {
  ClaimIdempotencyKeyInput,
  ClaimIdempotencyKeyResult,
  CompleteIdempotencyKeyInput,
  IdempotencyRecord,
} from '../../../domain/entities/idempotency.entity';
import { IdempotencyRepositoryDatabase } from '../../../domain/ports/repository/idempotency.repository';
import { db as defaultDb, Database } from '../../../infrastructure/database/client';
import telemetry from '../../../infrastructure/telemetry';
import { IDEMPOTENCY_STATE } from '../../../shared/constant/strings';
import { idempotencyKeys, IdempotencyKeysRow } from './schema';

function mapRow(row: IdempotencyKeysRow): IdempotencyRecord {
  return {
    id: row.id,
    key: row.key,
    userId: row.userId,
    endpoint: row.endpoint,
    requestHash: row.requestHash,
    state: row.state,
    responseStatus: row.responseStatus,
    responseBody: row.responseBody,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

export class IdempotencyDB implements IdempotencyRepositoryDatabase {
  constructor(private readonly db: Database = defaultDb) {}

  /**
   * A single INSERT decides the race. Postgres serializes concurrent inserts on
   * the unique constraint, so exactly one caller receives a row back and becomes
   * the owner of the key; everyone else falls through to the existing record.
   *
   * A key whose 24 hour window already elapsed is taken over by the new request
   * instead of replaying a stale response.
   */
  async Claim(sp: Span, input: ClaimIdempotencyKeyInput): Promise<ClaimIdempotencyKeyResult> {
    const { span } = telemetry.startChildSpan(sp, 'IdempotencyDB.Claim');
    try {
      telemetry.setLogRequest(span, {
        key: input.key,
        userId: input.userId,
        endpoint: input.endpoint,
      });
      const [claimed] = await this.db
        .insert(idempotencyKeys)
        .values({
          key: input.key,
          userId: input.userId,
          endpoint: input.endpoint,
          requestHash: input.requestHash,
          state: IDEMPOTENCY_STATE.IN_PROGRESS,
          expiresAt: input.expiresAt,
        })
        .onConflictDoUpdate({
          target: [idempotencyKeys.userId, idempotencyKeys.endpoint, idempotencyKeys.key],
          set: {
            requestHash: input.requestHash,
            state: IDEMPOTENCY_STATE.IN_PROGRESS,
            responseStatus: null,
            responseBody: null,
            completedAt: null,
            createdAt: sql`now()`,
            expiresAt: input.expiresAt,
          },
          setWhere: lt(idempotencyKeys.expiresAt, sql`now()`),
        })
        .returning();

      if (claimed) {
        const result = { outcome: 'claimed' as const, record: mapRow(claimed) };
        telemetry.setLogResponse(span, { outcome: result.outcome });
        return result;
      }

      const [existing] = await this.db
        .select()
        .from(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.userId, input.userId),
            eq(idempotencyKeys.endpoint, input.endpoint),
            eq(idempotencyKeys.key, input.key),
          ),
        )
        .limit(1);

      // Losing the insert race and then not finding the row would mean it was
      // deleted in between; treating that as a claim would risk a duplicate write,
      // so it is reported as still in progress.
      if (!existing) {
        const result = {
          outcome: 'existing' as const,
          record: {
            id: '',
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
          },
        };
        telemetry.setLogResponse(span, { outcome: result.outcome, missing: true });
        return result;
      }

      const result = { outcome: 'existing' as const, record: mapRow(existing) };
      telemetry.setLogResponse(span, { outcome: result.outcome, state: existing.state });
      return result;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async Complete(sp: Span, input: CompleteIdempotencyKeyInput): Promise<void> {
    const { span } = telemetry.startChildSpan(sp, 'IdempotencyDB.Complete');
    try {
      telemetry.setLogRequest(span, { id: input.id, responseStatus: input.responseStatus });
      await this.db
        .update(idempotencyKeys)
        .set({
          state: IDEMPOTENCY_STATE.COMPLETED,
          responseStatus: input.responseStatus,
          responseBody: input.responseBody ?? null,
          completedAt: sql`now()`,
        })
        .where(eq(idempotencyKeys.id, input.id));
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async Release(sp: Span, id: string): Promise<void> {
    const { span } = telemetry.startChildSpan(sp, 'IdempotencyDB.Release');
    try {
      telemetry.setLogRequest(span, { id });
      // Only an unfinished claim is released, so a completed response is never lost.
      await this.db
        .delete(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.id, id),
            or(
              eq(idempotencyKeys.state, IDEMPOTENCY_STATE.IN_PROGRESS),
              sql`${idempotencyKeys.completedAt} IS NULL`,
            ),
          ),
        );
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }
}

export default IdempotencyDB;
