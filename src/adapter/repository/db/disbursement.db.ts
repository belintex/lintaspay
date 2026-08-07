import { Span } from '@opentelemetry/api';
import { and, asc, count, desc, eq, gte, ilike, isNull, lte, sql, SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  ApplyStatusChangeInput,
  DisbursementRecord,
  DisbursementWithActors,
  ListDisbursementsQuery,
  PersistDisbursementInput,
  SoftDeleteResult,
  StatusChangeResult,
} from '../../../domain/entities/disbursement.entity';
import { DisbursementRepositoryDatabase } from '../../../domain/ports/repository/disbursement.repository';
import { db as defaultDb, Database } from '../../../infrastructure/database/client';
import telemetry from '../../../infrastructure/telemetry';
import { DISBURSEMENT_STATUS } from '../../../shared/constant/strings';
import { disbursements, DisbursementsRow, users } from './schema';

const creator = alias(users, 'creator');
const approver = alias(users, 'approver');

const columns = {
  id: disbursements.id,
  recipientName: disbursements.recipientName,
  accountNumber: disbursements.accountNumber,
  bankCode: disbursements.bankCode,
  amount: disbursements.amount,
  adminFee: disbursements.adminFee,
  note: disbursements.note,
  status: disbursements.status,
  statusNote: disbursements.statusNote,
  createdBy: disbursements.createdBy,
  approvedBy: disbursements.approvedBy,
  version: disbursements.version,
  createdAt: disbursements.createdAt,
  updatedAt: disbursements.updatedAt,
  deletedAt: disbursements.deletedAt,
  createdByUsername: creator.username,
  approvedByUsername: approver.username,
};

function mapRow(row: DisbursementsRow): DisbursementRecord {
  return {
    id: row.id,
    recipientName: row.recipientName,
    accountNumber: row.accountNumber,
    bankCode: row.bankCode,
    amount: row.amount,
    adminFee: row.adminFee,
    note: row.note,
    status: row.status,
    statusNote: row.statusNote,
    createdBy: row.createdBy,
    approvedBy: row.approvedBy,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
  };
}

export class DisbursementDB implements DisbursementRepositoryDatabase {
  constructor(private readonly db: Database = defaultDb) {}

  async Create(sp: Span, input: PersistDisbursementInput): Promise<DisbursementWithActors> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementDB.Create');
    try {
      telemetry.setLogRequest(span, {
        recipientName: input.recipientName,
        amount: input.amount,
        createdBy: input.createdBy,
      });
      const [row] = await this.db
        .insert(disbursements)
        .values({
          recipientName: input.recipientName,
          accountNumber: input.accountNumber,
          bankCode: input.bankCode,
          amount: input.amount,
          adminFee: input.adminFee,
          note: input.note,
          createdBy: input.createdBy,
          status: DISBURSEMENT_STATUS.PENDING,
        })
        .returning();

      const created = await this.FindById(span, row.id);
      // The row was just inserted in the same connection, so it is always visible.
      return created as DisbursementWithActors;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async FindById(sp: Span, id: string): Promise<DisbursementWithActors | null> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementDB.FindById');
    try {
      telemetry.setLogRequest(span, { id });
      const [row] = await this.db
        .select(columns)
        .from(disbursements)
        .leftJoin(creator, eq(creator.id, disbursements.createdBy))
        .leftJoin(approver, eq(approver.id, disbursements.approvedBy))
        .where(and(eq(disbursements.id, id), isNull(disbursements.deletedAt)))
        .limit(1);

      telemetry.setLogResponse(span, { found: Boolean(row) });
      return row ?? null;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async List(
    sp: Span,
    query: ListDisbursementsQuery,
  ): Promise<{ rows: DisbursementWithActors[]; total: number }> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementDB.List');
    try {
      telemetry.setLogRequest(span, query);
      const filters = this.buildFilters(query);
      const where = and(...filters);

      const sortColumn =
        query.sort_by === 'amount' ? disbursements.amount : disbursements.createdAt;
      const orderBy: SQL[] =
        query.sort_order === 'asc'
          ? [asc(sortColumn), asc(disbursements.id)]
          : [desc(sortColumn), desc(disbursements.id)];

      const offset = (query.page - 1) * query.limit;

      // Both statements share the same predicate; running them in parallel keeps the
      // paginated response to a single round trip's worth of latency.
      const [rows, [totals]] = await Promise.all([
        this.db
          .select(columns)
          .from(disbursements)
          .leftJoin(creator, eq(creator.id, disbursements.createdBy))
          .leftJoin(approver, eq(approver.id, disbursements.approvedBy))
          .where(where)
          .orderBy(...orderBy)
          .limit(query.limit)
          .offset(offset),
        this.db.select({ value: count() }).from(disbursements).where(where),
      ]);

      const result = { rows, total: Number(totals?.value ?? 0) };
      telemetry.setLogResponse(span, { total: result.total, returned: rows.length });
      return result;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  /**
   * Two admins approving at once are serialized here. The row is locked with
   * SELECT ... FOR UPDATE, so the second transaction blocks until the first
   * commits and then observes the already finalized status instead of
   * overwriting it.
   */
  async ApplyStatusChange(sp: Span, input: ApplyStatusChangeInput): Promise<StatusChangeResult> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementDB.ApplyStatusChange');
    try {
      telemetry.setLogRequest(span, input);
      const result = await this.db.transaction(async (tx) => {
        const [locked] = await tx
          .select()
          .from(disbursements)
          .where(and(eq(disbursements.id, input.id), isNull(disbursements.deletedAt)))
          .limit(1)
          .for('update');

        if (!locked) {
          return { outcome: 'not_found' as const };
        }

        const before = mapRow(locked);
        if (before.status !== DISBURSEMENT_STATUS.PENDING) {
          return { outcome: 'already_final' as const, current: before };
        }

        // Second line of defence: even if the lock were bypassed, the predicate
        // guarantees the update only applies to a row that is still PENDING.
        const [updated] = await tx
          .update(disbursements)
          .set({
            status: input.status,
            statusNote: input.statusNote,
            approvedBy: input.approvedBy,
            version: sql`${disbursements.version} + 1`,
            updatedAt: sql`now()`,
          })
          .where(
            and(
              eq(disbursements.id, input.id),
              eq(disbursements.status, DISBURSEMENT_STATUS.PENDING),
              eq(disbursements.version, before.version),
              isNull(disbursements.deletedAt),
            ),
          )
          .returning();

        if (!updated) {
          return { outcome: 'already_final' as const, current: before };
        }

        return { outcome: 'updated' as const, before, after: mapRow(updated) };
      });

      telemetry.setLogResponse(span, { outcome: result.outcome });
      return result;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async SoftDelete(sp: Span, id: string): Promise<SoftDeleteResult> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementDB.SoftDelete');
    try {
      telemetry.setLogRequest(span, { id });
      const result = await this.db.transaction(async (tx) => {
        const [locked] = await tx
          .select()
          .from(disbursements)
          .where(and(eq(disbursements.id, id), isNull(disbursements.deletedAt)))
          .limit(1)
          .for('update');

        if (!locked) {
          return { outcome: 'not_found' as const };
        }

        const before = mapRow(locked);
        if (before.status !== DISBURSEMENT_STATUS.PENDING) {
          return { outcome: 'not_pending' as const, current: before };
        }

        const [deleted] = await tx
          .update(disbursements)
          .set({
            deletedAt: sql`now()`,
            updatedAt: sql`now()`,
            version: sql`${disbursements.version} + 1`,
          })
          .where(
            and(
              eq(disbursements.id, id),
              eq(disbursements.status, DISBURSEMENT_STATUS.PENDING),
              isNull(disbursements.deletedAt),
            ),
          )
          .returning({ id: disbursements.id });

        if (!deleted) {
          return { outcome: 'not_pending' as const, current: before };
        }

        return { outcome: 'deleted' as const, before };
      });

      telemetry.setLogResponse(span, { outcome: result.outcome });
      return result;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  private buildFilters(query: ListDisbursementsQuery): SQL[] {
    // Soft deleted rows are invisible to every read path.
    const filters: SQL[] = [isNull(disbursements.deletedAt) as SQL];

    if (query.status) {
      filters.push(eq(disbursements.status, query.status));
    }
    if (query.search) {
      // ILIKE '%term%' is served by the trigram index on recipient_name.
      const escaped = query.search.replace(/[%_\\]/g, (char) => `\\${char}`);
      filters.push(ilike(disbursements.recipientName, `%${escaped}%`));
    }
    if (query.date_from) {
      filters.push(gte(disbursements.createdAt, query.date_from));
    }
    if (query.date_to) {
      filters.push(lte(disbursements.createdAt, query.date_to));
    }

    return filters;
  }
}

export default DisbursementDB;
