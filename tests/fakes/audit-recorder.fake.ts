import { Span } from '@opentelemetry/api';
import { WriteAuditLogInput } from '../../src/domain/entities/audit-log.entity';
import { AuditRecorderPort } from '../../src/domain/ports/audit-recorder.port';

export class FakeAuditRecorder implements AuditRecorderPort {
  readonly entries: WriteAuditLogInput[] = [];
  /** When set, mimics an audit sink that is completely broken. */
  throwOnRecord = false;

  Record(_span: Span, input: WriteAuditLogInput): void {
    if (this.throwOnRecord) {
      throw new Error('audit sink unavailable');
    }
    this.entries.push(input);
  }

  async Flush(_span?: Span): Promise<void> {}
}
