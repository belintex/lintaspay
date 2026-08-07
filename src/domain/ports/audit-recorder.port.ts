import { Span } from '@opentelemetry/api';
import { WriteAuditLogInput } from '../entities/audit-log.entity';

/**
 * Fire-and-forget audit sink. Implementations must never throw and must never
 * make the caller wait: a broken audit trail must not fail a disbursement.
 */
export interface AuditRecorderPort {
  Record(span: Span, input: WriteAuditLogInput): void;
  /** Drains pending writes; used by tests and graceful shutdown. */
  Flush(span?: Span): Promise<void>;
}
