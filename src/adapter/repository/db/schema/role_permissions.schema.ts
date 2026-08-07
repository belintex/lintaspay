import { index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { permissions } from './permissions.schema';
import { roles } from './roles.schema';

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roleId: uuid('role_id')
      .references(() => roles.id)
      .notNull(),
    permissionId: uuid('permission_id')
      .references(() => permissions.id)
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Second join hop of permission resolution: enter by role, read the permission id
    // straight out of the index.
    index('idx_role_permissions_role_id').on(table.roleId, table.permissionId),
    index('idx_role_permissions_permission_id').on(table.permissionId),
  ],
);

export type RolePermissionsRow = typeof rolePermissions.$inferSelect;
export type RolePermissionsInsert = typeof rolePermissions.$inferInsert;
