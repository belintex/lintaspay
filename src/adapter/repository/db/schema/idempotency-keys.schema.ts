import {
  char,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './users.schema';

export const idempotencyStateEnum = pgEnum('idempotency_state', ['in_progress', 'completed']);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: varchar('key', { length: 100 }).notNull(),
    // Scoping the key per user and per endpoint prevents cross-account collisions.
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: varchar('endpoint', { length: 100 }).notNull(),
    // SHA-256 of the request body: detects a key replayed with a different payload.
    requestHash: char('request_hash', { length: 64 }).notNull(),
    state: idempotencyStateEnum('state').notNull().default('in_progress'),
    responseStatus: integer('response_status'),
    responseBody: jsonb('response_body'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    unique('uq_idempotency_user_endpoint_key').on(table.userId, table.endpoint, table.key),
    index('idx_idempotency_expires_at').on(table.expiresAt),
  ],
);

export type IdempotencyKeysRow = typeof idempotencyKeys.$inferSelect;
export type IdempotencyKeysInsert = typeof idempotencyKeys.$inferInsert;
