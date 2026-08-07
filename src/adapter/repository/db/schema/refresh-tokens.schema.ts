import { char, index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.schema';

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // SHA-256 of the opaque token. The plaintext never touches the database.
    tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
    // Rotation chain identifier: reusing any token of a family revokes the whole family.
    familyId: uuid('family_id').notNull(),
    replacedBy: uuid('replaced_by'),
    userAgent: varchar('user_agent', { length: 255 }),
    ip: varchar('ip', { length: 64 }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: text('revoked_reason'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_refresh_tokens_user_id').on(table.userId),
    index('idx_refresh_tokens_family_id').on(table.familyId),
    index('idx_refresh_tokens_expires_at').on(table.expiresAt),
  ],
);

export type RefreshTokensRow = typeof refreshTokens.$inferSelect;
export type RefreshTokensInsert = typeof refreshTokens.$inferInsert;
