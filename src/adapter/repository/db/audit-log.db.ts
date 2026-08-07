import { Span } from '@opentelemetry/api';
import { and, count, desc, eq, gte, lte, SQL } from 'drizzle-orm';
import {
  AuditLogRecord,
  ListAuditLogsQuery,
  WriteAuditLogInput,
} from '../../../domain/entities/audit-log.entity';
import { AuditLogRepositoryDatabase } from '../../../domain/ports/repository/audit-log.repository';
import { db as defaultDb, Database } from '../../../infrastructure/database/client';
import telemetry from '../../../infrastructure/telemetry';
import { auditLogs, AuditLogsRow } from './schema';

function mapRow(row: AuditLogsRow): AuditLogRecord {
  return {
    id: row.id,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    actorId: row.actorId,
    actor: row.actor,
    before: row.before,
    after: row.after,
    requestId: row.requestId,
    createdAt: row.createdAt,
  };
}

export class AuditLogDB implements AuditLogRepositoryDatabase {
  constructor(private readonly db: Database = defaultDb) {}

  async Write(sp: Span, input: WriteAuditLogInput): Promise<void> {
    const { span } = telemetry.startChildSpan(sp, 'AuditLogDB.Write');
    try {
      telemetry.setLogRequest(span, {
        entityId: input.entityId,
        action: input.action,
        actor: input.actor,
      });
      await this.db.insert(auditLogs).values({
        entityType: input.entityType,
        entityId: input.entityId,
        action: input.action,
        actorId: input.actorId,
        actor: input.actor,
        before: input.before ?? null,
        after: input.after ?? null,
        requestId: input.requestId,
      });
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }

  async List(
    sp: Span,
    query: ListAuditLogsQuery,
  ): Promise<{ rows: AuditLogRecord[]; total: number }> {
    const { span } = telemetry.startChildSpan(sp, 'AuditLogDB.List');
    try {
      telemetry.setLogRequest(span, query);
      const filters: SQL[] = [];
      if (query.entity_id) filters.push(eq(auditLogs.entityId, query.entity_id));
      if (query.action) filters.push(eq(auditLogs.action, query.action));
      if (query.date_from) filters.push(gte(auditLogs.createdAt, query.date_from));
      if (query.date_to) filters.push(lte(auditLogs.createdAt, query.date_to));

      const where = filters.length > 0 ? and(...filters) : undefined;
      const offset = (query.page - 1) * query.limit;

      const [rows, [totals]] = await Promise.all([
        this.db
          .select()
          .from(auditLogs)
          .where(where)
          .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
          .limit(query.limit)
          .offset(offset),
        this.db.select({ value: count() }).from(auditLogs).where(where),
      ]);

      const result = { rows: rows.map(mapRow), total: Number(totals?.value ?? 0) };
      telemetry.setLogResponse(span, { total: result.total, returned: result.rows.length });
      return result;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }
}

export default AuditLogDB;
