import { sql } from 'drizzle-orm';
import { boolean, index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { roles } from './roles.schema';
import { users } from './users.schema';

export const userRoles = pgTable(
  'user_roles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    roleId: uuid('role_id')
      .references(() => roles.id, { onDelete: 'cascade' })
      .notNull(),
    assignedBy: uuid('assigned_by').references(() => users.id),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Permission resolution runs on every authenticated request and starts here.
    // Carrying `role_id` makes the first join hop index-only; the partial predicate
    // matches the query and keeps revoked assignments out of the index.
    index('idx_user_roles_user_id_active')
      .on(table.userId, table.roleId)
      .where(sql`is_active`),
    // Referencing side of the cascading foreign key, so deleting a role does not
    // have to scan the whole table.
    index('idx_user_roles_role_id').on(table.roleId),
  ],
);

export type UserRolesRow = typeof userRoles.$inferSelect;
export type UserRolesInsert = typeof userRoles.$inferInsert;
