import { Span } from '@opentelemetry/api';
import {
  AuditLogRecord,
  AuditLogResponse,
  ListAuditLogsQuery,
} from '../entities/audit-log.entity';
import { buildPaginationMeta, Paginated } from '../entities/pagination.entity';
import { AuditLogPort } from '../ports/audit-log.port';
import { AuditLogRepositoryDatabase } from '../ports/repository/audit-log.repository';
import telemetry from '../../infrastructure/telemetry';

function toResponse(row: AuditLogRecord): AuditLogResponse {
  return {
    id: row.id,
    entity_type: row.entityType,
    entity_id: row.entityId,
    action: row.action,
    actor: row.actor,
    actor_id: row.actorId,
    before: row.before,
    after: row.after,
    request_id: row.requestId,
    created_at: row.createdAt.toISOString(),
  };
}

export class AuditLogUseCase implements AuditLogPort {
  constructor(private readonly db: AuditLogRepositoryDatabase) {}

  async List(sp: Span, query: ListAuditLogsQuery): Promise<Paginated<AuditLogResponse>> {
    const { span } = telemetry.startChildSpan(sp, 'AuditLogUseCase.List');
    try {
      telemetry.setLogRequest(span, query);
      const { rows, total } = await this.db.List(span, query);
      const response = {
        data: rows.map(toResponse),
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
}

export default AuditLogUseCase;
