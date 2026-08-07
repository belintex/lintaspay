import { Span } from '@opentelemetry/api';
import {
  ApplyStatusChangeInput,
  DisbursementWithActors,
  ListDisbursementsQuery,
  PersistDisbursementInput,
  SoftDeleteResult,
  StatusChangeResult,
} from '../../entities/disbursement.entity';

export interface DisbursementRepositoryDatabase {
  Create(span: Span, input: PersistDisbursementInput): Promise<DisbursementWithActors>;
  FindById(span: Span, id: string): Promise<DisbursementWithActors | null>;
  List(
    span: Span,
    query: ListDisbursementsQuery,
  ): Promise<{ rows: DisbursementWithActors[]; total: number }>;

  /**
   * Runs inside a transaction that locks the row with SELECT ... FOR UPDATE, so
   * two concurrent approvals are serialized by the database itself.
   */
  ApplyStatusChange(span: Span, input: ApplyStatusChangeInput): Promise<StatusChangeResult>;

  /** Soft delete: only PENDING rows may be marked, the row itself is never removed. */
  SoftDelete(span: Span, id: string): Promise<SoftDeleteResult>;
}
