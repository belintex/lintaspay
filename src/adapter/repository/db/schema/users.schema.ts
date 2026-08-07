import { boolean, pgEnum, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['superadmin', 'admin', 'operator']);

// Lookups are only ever by primary key or by username, both already covered by a
// unique index, so the table carries no secondary index of its own.
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Stored lowercase by the application so a plain UNIQUE constraint is enough
  // to guarantee case-insensitive uniqueness without the citext extension.
  username: varchar('username', { length: 50 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  role: userRoleEnum('role').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type UsersRow = typeof users.$inferSelect;
export type UsersInsert = typeof users.$inferInsert;
