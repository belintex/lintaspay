import { Span } from '@opentelemetry/api';
import { AuditLogResponse, ListAuditLogsQuery } from '../entities/audit-log.entity';
import { Paginated } from '../entities/pagination.entity';

export interface AuditLogPort {
  List(span: Span, query: ListAuditLogsQuery): Promise<Paginated<AuditLogResponse>>;
}
