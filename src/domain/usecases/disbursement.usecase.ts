import { Span } from '@opentelemetry/api';
import { Actor } from '../entities/actor.entity';
import {
  BatchItemResult,
  CreateDisbursementInput,
  DisbursementResponse,
  DisbursementWithActors,
  ListDisbursementsQuery,
  UpdateDisbursementStatusInput,
} from '../entities/disbursement.entity';
import { buildPaginationMeta, Paginated } from '../entities/pagination.entity';
import { DisbursementPort } from '../ports/disbursement.port';
import { AuditRecorderPort } from '../ports/audit-recorder.port';
import { DisbursementRepositoryDatabase } from '../ports/repository/disbursement.repository';
import { calculateAdminFee } from '../services/admin-fee';
import {
  alreadyFinalizedError,
  assertRequestedStatusAllowed,
  notFoundError,
  notPendingError,
} from '../services/status-transition';
import { getRequestId, log } from '../../infrastructure/logger';
import { config } from '../../infrastructure/config';
import telemetry from '../../infrastructure/telemetry';
import { HTTP_STATUS } from '../../shared/common/response';
import { AUDIT_ACTIONS, AUDIT_ENTITY, ERROR_CODES } from '../../shared/constant/strings';
import { isRestError, restError, toRestError } from '../../shared/helpers/rest-error';

/** Snapshot stored in the audit trail: the fields that describe a state change. */
function auditSnapshot(row: {
  status: string;
  approvedBy: string | null;
  statusNote?: string | null;
  deletedAt?: Date | null;
}) {
  return {
    status: row.status,
    approved_by: row.approvedBy,
    status_note: row.statusNote ?? null,
    deleted_at: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export function toDisbursementResponse(row: DisbursementWithActors): DisbursementResponse {
  return {
    id: row.id,
    recipient_name: row.recipientName,
    account_number: row.accountNumber,
    bank_code: row.bankCode,
    amount: row.amount,
    admin_fee: row.adminFee,
    total_amount: row.amount + row.adminFee,
    note: row.note,
    status: row.status,
    status_note: row.statusNote,
    created_by: row.createdByUsername,
    approved_by: row.approvedByUsername,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
    deleted_at: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export class DisbursementUseCase implements DisbursementPort {
  constructor(
    private readonly db: DisbursementRepositoryDatabase,
    private readonly audit: AuditRecorderPort,
  ) {}

  async Create(
    sp: Span,
    actor: Actor,
    input: CreateDisbursementInput,
  ): Promise<DisbursementResponse> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementUseCase.Create');
    try {
      telemetry.setLogRequest(span, { actor: actor.username, input });
      // Throws on a non-integer, negative, or below-minimum amount before any write.
      const adminFee = calculateAdminFee(input.amount);

      const created = await this.db.Create(span, {
        recipientName: input.recipient_name,
        accountNumber: input.account_number,
        bankCode: input.bank_code,
        amount: input.amount,
        adminFee,
        note: input.note ?? null,
        createdBy: actor.id,
      });

      this.audit.Record(span, {
        entityType: AUDIT_ENTITY.DISBURSEMENT,
        entityId: created.id,
        action: AUDIT_ACTIONS.CREATED,
        actorId: actor.id,
        actor: actor.username,
        before: null,
        after: {
          ...auditSnapshot(created),
          recipient_name: created.recipientName,
          amount: created.amount,
          admin_fee: created.adminFee,
        },
        requestId: getRequestId() ?? null,
      });

      const response = toDisbursementResponse(created);
      telemetry.setLogResponse(span, response);
      return response;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  /**
   * Partial success by design: one invalid item must not discard the valid ones.
   * Items are processed sequentially so the per-item error maps to its index.
   */
  async CreateBatch(
    sp: Span,
    actor: Actor,
    items: CreateDisbursementInput[],
  ): Promise<BatchItemResult[]> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementUseCase.CreateBatch');
    try {
      telemetry.setLogRequest(span, { actor: actor.username, item_count: items.length });
      if (items.length > config.BATCH_MAX_ITEMS) {
        throw restError(
          HTTP_STATUS.UNPROCESSABLE_ENTITY,
          'DISBURSEMENT.BATCH_TOO_LARGE',
          ERROR_CODES.VALIDATION_ERROR,
          { max_items: config.BATCH_MAX_ITEMS },
        );
      }

      const results: BatchItemResult[] = [];
      for (const [index, item] of items.entries()) {
        try {
          results.push({ index, success: true, data: await this.Create(span, actor, item) });
        } catch (err) {
          if (!isRestError(err)) {
            // An unexpected failure is reported as a generic item error; the detail
            // stays in the server log rather than in the response body.
            log.error({ err, index }, 'batch item failed unexpectedly');
          }
          const mapped = toRestError(err);
          results.push({
            index,
            success: false,
            error: mapped.message,
            code: mapped.errorCode ?? ERROR_CODES.INTERNAL_ERROR,
          });
        }
      }

      telemetry.setLogResponse(span, {
        total: results.length,
        succeeded: results.filter((r) => r.success).length,
      });
      return results;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async List(sp: Span, query: ListDisbursementsQuery): Promise<Paginated<DisbursementResponse>> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementUseCase.List');
    try {
      telemetry.setLogRequest(span, query);
      const { rows, total } = await this.db.List(span, query);
      const response = {
        data: rows.map(toDisbursementResponse),
        meta: buildPaginationMeta(query.page, query.limit, total),
      };
      telemetry.setLogResponse(span, { meta: response.meta });
      return response;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async GetById(sp: Span, id: string): Promise<DisbursementResponse> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementUseCase.GetById');
    try {
      telemetry.setLogRequest(span, { id });
      const row = await this.db.FindById(span, id);
      if (!row) {
        throw notFoundError(id);
      }
      const response = toDisbursementResponse(row);
      telemetry.setLogResponse(span, response);
      return response;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async UpdateStatus(
    sp: Span,
    actor: Actor,
    id: string,
    input: UpdateDisbursementStatusInput,
  ): Promise<DisbursementResponse> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementUseCase.UpdateStatus');
    try {
      telemetry.setLogRequest(span, { id, actor: actor.username, input });
      const status = assertRequestedStatusAllowed(input.status);

      // The repository locks the row, so the check below reflects the state that
      // the winning transaction actually observed, not a stale read.
      const result = await this.db.ApplyStatusChange(span, {
        id,
        status,
        statusNote: input.note ?? null,
        approvedBy: actor.id,
      });

      if (result.outcome === 'not_found') {
        throw notFoundError(id);
      }
      if (result.outcome === 'already_final') {
        // Reached when a concurrent request won the row lock and finalized first.
        throw alreadyFinalizedError(result.current.status, status);
      }

      this.audit.Record(span, {
        entityType: AUDIT_ENTITY.DISBURSEMENT,
        entityId: id,
        action: AUDIT_ACTIONS.STATUS_CHANGED,
        actorId: actor.id,
        actor: actor.username,
        before: auditSnapshot(result.before),
        after: auditSnapshot(result.after),
        requestId: getRequestId() ?? null,
      });

      const refreshed = await this.db.FindById(span, id);
      if (!refreshed) {
        throw notFoundError(id);
      }
      const response = toDisbursementResponse(refreshed);
      telemetry.setLogResponse(span, response);
      return response;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async Delete(sp: Span, actor: Actor, id: string): Promise<void> {
    const { span } = telemetry.startChildSpan(sp, 'DisbursementUseCase.Delete');
    try {
      telemetry.setLogRequest(span, { id, actor: actor.username });
      const result = await this.db.SoftDelete(span, id);

      if (result.outcome === 'not_found') {
        throw notFoundError(id);
      }
      if (result.outcome === 'not_pending') {
        throw notPendingError(result.current.status);
      }

      this.audit.Record(span, {
        entityType: AUDIT_ENTITY.DISBURSEMENT,
        entityId: id,
        action: AUDIT_ACTIONS.DELETED,
        actorId: actor.id,
        actor: actor.username,
        before: auditSnapshot(result.before),
        after: { ...auditSnapshot(result.before), deleted_at: new Date().toISOString() },
        requestId: getRequestId() ?? null,
      });
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }
}

export default DisbursementUseCase;
