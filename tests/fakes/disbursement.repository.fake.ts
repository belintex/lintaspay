import { Span } from '@opentelemetry/api';
import {
  ApplyStatusChangeInput,
  DisbursementWithActors,
  ListDisbursementsQuery,
  PersistDisbursementInput,
  SoftDeleteResult,
  StatusChangeResult,
} from '../../src/domain/entities/disbursement.entity';
import { DisbursementRepositoryDatabase } from '../../src/domain/ports/repository/disbursement.repository';
import {
  DISBURSEMENT_STATUS,
  DisbursementStatus,
} from '../../src/shared/constant/strings';

let sequence = 0;

/** Shaped like a v4 uuid so it survives the same validation the real ids go through. */
export function fakeDisbursementId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

export function makeDisbursement(
  overrides: Partial<DisbursementWithActors> = {},
): DisbursementWithActors {
  sequence += 1;
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: fakeDisbursementId(sequence),
    recipientName: 'Budi Santoso',
    accountNumber: '1234567890',
    bankCode: 'BCA',
    amount: 1_250_000,
    adminFee: 2_500,
    note: null,
    status: DISBURSEMENT_STATUS.PENDING,
    statusNote: null,
    createdBy: 'user-operator',
    approvedBy: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    createdByUsername: 'operator',
    approvedByUsername: null,
    ...overrides,
  };
}

/**
 * In-memory stand-in for the Postgres repository. `ApplyStatusChange` reproduces
 * the same guarded semantics as the real SQL: the transition only applies while
 * the row is still PENDING, everything else reports the outcome instead of
 * mutating. `simulateLostRace` lets a test act as the transaction that lost.
 */
export class FakeDisbursementRepository implements DisbursementRepositoryDatabase {
  readonly rows = new Map<string, DisbursementWithActors>();
  simulateLostRace = false;

  constructor(seed: DisbursementWithActors[] = []) {
    for (const row of seed) this.rows.set(row.id, row);
  }

  async Create(_span: Span, input: PersistDisbursementInput): Promise<DisbursementWithActors> {
    const row = makeDisbursement({
      recipientName: input.recipientName,
      accountNumber: input.accountNumber,
      bankCode: input.bankCode,
      amount: input.amount,
      adminFee: input.adminFee,
      note: input.note,
      createdBy: input.createdBy,
    });
    this.rows.set(row.id, row);
    return row;
  }

  async FindById(_span: Span, id: string): Promise<DisbursementWithActors | null> {
    const row = this.rows.get(id);
    if (!row || row.deletedAt) return null;
    return row;
  }

  async List(
    _span: Span,
    query: ListDisbursementsQuery,
  ): Promise<{ rows: DisbursementWithActors[]; total: number }> {
    let rows = [...this.rows.values()].filter((row) => !row.deletedAt);

    if (query.status) rows = rows.filter((row) => row.status === query.status);
    if (query.search) {
      const needle = query.search.toLowerCase();
      rows = rows.filter((row) => row.recipientName.toLowerCase().includes(needle));
    }
    if (query.date_from) rows = rows.filter((row) => row.createdAt >= query.date_from!);
    if (query.date_to) rows = rows.filter((row) => row.createdAt <= query.date_to!);

    const direction = query.sort_order === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const left = query.sort_by === 'amount' ? a.amount : a.createdAt.getTime();
      const right = query.sort_by === 'amount' ? b.amount : b.createdAt.getTime();
      return left === right ? 0 : (left < right ? -1 : 1) * direction;
    });

    const offset = (query.page - 1) * query.limit;
    return { rows: rows.slice(offset, offset + query.limit), total: rows.length };
  }

  async ApplyStatusChange(_span: Span, input: ApplyStatusChangeInput): Promise<StatusChangeResult> {
    const row = this.rows.get(input.id);
    if (!row || row.deletedAt) {
      return { outcome: 'not_found' };
    }

    // Stands in for "another transaction committed while we waited on the lock".
    if (this.simulateLostRace) {
      return {
        outcome: 'already_final',
        current: { ...row, status: DISBURSEMENT_STATUS.APPROVED as DisbursementStatus },
      };
    }

    if (row.status !== DISBURSEMENT_STATUS.PENDING) {
      return { outcome: 'already_final', current: row };
    }

    const before = { ...row };
    const after: DisbursementWithActors = {
      ...row,
      status: input.status,
      statusNote: input.statusNote,
      approvedBy: input.approvedBy,
      approvedByUsername: 'admin',
      version: row.version + 1,
      updatedAt: new Date(),
    };
    this.rows.set(row.id, after);

    return { outcome: 'updated', before, after };
  }

  async SoftDelete(_span: Span, id: string): Promise<SoftDeleteResult> {
    const row = this.rows.get(id);
    if (!row || row.deletedAt) {
      return { outcome: 'not_found' };
    }
    if (row.status !== DISBURSEMENT_STATUS.PENDING) {
      return { outcome: 'not_pending', current: row };
    }

    const before = { ...row };
    this.rows.set(id, { ...row, deletedAt: new Date() });
    return { outcome: 'deleted', before };
  }
}
