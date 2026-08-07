import { Span } from '@opentelemetry/api';
import { WriteAuditLogInput } from '../entities/audit-log.entity';
import { AuditRecorderPort } from '../ports/audit-recorder.port';
import { AuditLogRepositoryDatabase } from '../ports/repository/audit-log.repository';
import { log } from '../../infrastructure/logger';
import telemetry from '../../infrastructure/telemetry';

/**
 * The audit trail is observability, not part of the transaction. `Record` returns
 * immediately and the write happens on the next tick, so a slow or broken
 * audit_logs table can never delay or fail a disbursement. Failures are reported
 * on the server log, which is exactly what the spec asks for.
 */
export class AuditRecorder implements AuditRecorderPort {
  private pending = new Set<Promise<void>>();

  constructor(private readonly db: AuditLogRepositoryDatabase) {}

  Record(sp: Span, input: WriteAuditLogInput): void {
    const { span } = telemetry.startChildSpan(sp, 'AuditRecorder.Record');
    telemetry.setLogRequest(span, {
      entity_id: input.entityId,
      action: input.action,
      actor: input.actor,
    });
    const task = this.write(span, input);
    this.pending.add(task);
    task.finally(() => this.pending.delete(task));
  }

  async Flush(sp?: Span): Promise<void> {
    const { span } = sp
      ? telemetry.startChildSpan(sp, 'AuditRecorder.Flush')
      : telemetry.startSpan('AuditRecorder.Flush');
    try {
      await Promise.allSettled([...this.pending]);
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  private async write(span: Span, input: WriteAuditLogInput): Promise<void> {
    try {
      await this.db.Write(span, input);
    } catch (err) {
      telemetry.setRecordException(span, err);
      log.error(
        {
          err,
          audit: {
            entity_id: input.entityId,
            action: input.action,
            actor: input.actor,
            request_id: input.requestId,
          },
        },
        'failed to write audit log; the primary operation was not affected',
      );
    } finally {
      span.end();
    }
  }
}

export default AuditRecorder;
