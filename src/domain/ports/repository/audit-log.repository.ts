import { Span } from '@opentelemetry/api';
import {
  AuditLogRecord,
  ListAuditLogsQuery,
  WriteAuditLogInput,
} from '../../entities/audit-log.entity';

export interface AuditLogRepositoryDatabase {
  Write(span: Span, input: WriteAuditLogInput): Promise<void>;
  List(
    span: Span,
    query: ListAuditLogsQuery,
  ): Promise<{ rows: AuditLogRecord[]; total: number }>;
}
