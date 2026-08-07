import { sql } from 'drizzle-orm';
import { index, jsonb, pgEnum, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const auditActionEnum = pgEnum('audit_action', ['created', 'status_changed', 'deleted']);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: varchar('id', { length: 20 })
      .primaryKey()
      .default(sql`'LOG-' || lpad(nextval('audit_log_id_seq')::text, 6, '0')`),
    entityType: varchar('entity_type', { length: 50 }).notNull().default('disbursement'),
    // Intentionally no foreign key: the audit trail must survive independently of
    // the rows it describes, and a constraint failure must never break a write.
    entityId: uuid('entity_id').notNull(),
    action: auditActionEnum('action').notNull(),
    actorId: uuid('actor_id'),
    actor: varchar('actor', { length: 50 }).notNull(),
    before: jsonb('before'),
    after: jsonb('after'),
    requestId: varchar('request_id', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Listing always orders by (created_at DESC, id DESC); carrying the tie breaker
    // into every index keeps the paginated read a plain index scan. `nullsFirst()`
    // matches how Postgres reads a bare `ORDER BY col DESC`, without which the index
    // describes a different ordering and the planner sorts the page regardless.
    index('idx_audit_logs_entity_id').on(
      table.entityId,
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    index('idx_audit_logs_action').on(
      table.action,
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    index('idx_audit_logs_created_at').on(
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
  ],
);

export type AuditLogsRow = typeof auditLogs.$inferSelect;
export type AuditLogsInsert = typeof auditLogs.$inferInsert;
