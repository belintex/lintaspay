import bcrypt from 'bcryptjs';
import { and, eq, sql } from 'drizzle-orm';
import fs from 'fs';
import path from 'path';
import {
  disbursements,
  permissions,
  rolePermissions,
  roles,
  userRoles,
  users,
} from '../../adapter/repository/db/schema';
import { PERMISSIONS, ROLES, Role } from '../../shared/constant/strings';
import { config } from '../config';
import { log } from '../logger';
import { closeDatabase, db, pool } from './client';

/** Path to the SQL demo seed (works for both `src/` via ts-node and `dist/` in Docker). */
const SEED_DUMMY_SQL_PATH = path.join(__dirname, '../../../database/script/seed_dummy.sql');

interface SeedUser {
  username: string;
  password: string;
  role: Role;
}

interface SeedPermission {
  code: string;
  name: string;
  resource: string;
  action: string;
  description: string;
}

interface SeedRole {
  code: Role;
  name: string;
  description: string;
  permissionCodes: string[];
}

const SEED_PERMISSIONS: SeedPermission[] = [
  {
    code: PERMISSIONS.DISBURSEMENTS_READ,
    name: 'Read disbursements',
    resource: 'disbursements',
    action: 'read',
    description: 'List and view disbursement records',
  },
  {
    code: PERMISSIONS.DISBURSEMENTS_CREATE,
    name: 'Create disbursements',
    resource: 'disbursements',
    action: 'create',
    description: 'Create single or batch disbursements',
  },
  {
    code: PERMISSIONS.DISBURSEMENTS_UPDATE_STATUS,
    name: 'Update disbursement status',
    resource: 'disbursements',
    action: 'update_status',
    description: 'Approve or reject pending disbursements',
  },
  {
    code: PERMISSIONS.DISBURSEMENTS_DELETE,
    name: 'Delete disbursements',
    resource: 'disbursements',
    action: 'delete',
    description: 'Soft-delete pending disbursements',
  },
  {
    code: PERMISSIONS.AUDIT_LOGS_READ,
    name: 'Read audit logs',
    resource: 'audit_logs',
    action: 'read',
    description: 'List audit trail entries',
  },
];

const SEED_ROLES: SeedRole[] = [
  {
    code: ROLES.OPERATOR,
    name: 'Operator',
    description: 'Can create and read disbursements',
    permissionCodes: [PERMISSIONS.DISBURSEMENTS_READ, PERMISSIONS.DISBURSEMENTS_CREATE],
  },
  {
    code: ROLES.ADMIN,
    name: 'Admin',
    description: 'Can create, read, and approve/reject disbursements',
    permissionCodes: [
      PERMISSIONS.DISBURSEMENTS_READ,
      PERMISSIONS.DISBURSEMENTS_CREATE,
      PERMISSIONS.DISBURSEMENTS_UPDATE_STATUS,
    ],
  },
  {
    code: ROLES.SUPERADMIN,
    name: 'Superadmin',
    description: 'Full access including delete and audit logs',
    permissionCodes: [
      PERMISSIONS.DISBURSEMENTS_READ,
      PERMISSIONS.DISBURSEMENTS_CREATE,
      PERMISSIONS.DISBURSEMENTS_UPDATE_STATUS,
      PERMISSIONS.DISBURSEMENTS_DELETE,
      PERMISSIONS.AUDIT_LOGS_READ,
    ],
  },
];

const SEED_USERS: SeedUser[] = [
  {
    username: 'superadmin',
    password: process.env.SEED_SUPERADMIN_PASSWORD ?? 'superadmin123',
    role: ROLES.SUPERADMIN,
  },
  {
    username: 'admin',
    password: process.env.SEED_ADMIN_PASSWORD ?? 'admin123',
    role: ROLES.ADMIN,
  },
  {
    username: 'operator',
    password: process.env.SEED_OPERATOR_PASSWORD ?? 'operator123',
    role: ROLES.OPERATOR,
  },
];

/** Idempotent seed of permission catalog. */
export async function seedPermissions(): Promise<Map<string, string>> {
  const codeToId = new Map<string, string>();

  for (const perm of SEED_PERMISSIONS) {
    const [row] = await db
      .insert(permissions)
      .values({
        name: perm.name,
        code: perm.code,
        resource: perm.resource,
        action: perm.action,
        description: perm.description,
      })
      .onConflictDoUpdate({
        target: permissions.code,
        set: {
          name: perm.name,
          resource: perm.resource,
          action: perm.action,
          description: perm.description,
          updatedAt: sql`now()`,
        },
      })
      .returning({ id: permissions.id, code: permissions.code });

    codeToId.set(row.code, row.id);
    log.info({ code: perm.code }, 'seeded permission');
  }

  return codeToId;
}

/** Idempotent seed of roles and their permission mappings. */
export async function seedRoles(permissionIds: Map<string, string>): Promise<Map<string, string>> {
  const codeToId = new Map<string, string>();

  for (const role of SEED_ROLES) {
    const [row] = await db
      .insert(roles)
      .values({
        name: role.name,
        code: role.code,
        description: role.description,
        isSystemRole: true,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: roles.code,
        set: {
          name: role.name,
          description: role.description,
          isSystemRole: true,
          isActive: true,
          updatedAt: sql`now()`,
        },
      })
      .returning({ id: roles.id, code: roles.code });

    codeToId.set(row.code, row.id);

    for (const permCode of role.permissionCodes) {
      const permissionId = permissionIds.get(permCode);
      if (!permissionId) {
        throw new Error(`missing permission id for ${permCode}`);
      }

      const existing = await db
        .select({ id: rolePermissions.id })
        .from(rolePermissions)
        .where(
          and(eq(rolePermissions.roleId, row.id), eq(rolePermissions.permissionId, permissionId)),
        )
        .limit(1);

      if (existing.length === 0) {
        await db.insert(rolePermissions).values({
          roleId: row.id,
          permissionId,
        });
      }
    }

    log.info({ code: role.code, permissions: role.permissionCodes.length }, 'seeded role');
  }

  return codeToId;
}

/** Idempotent: re-running only refreshes the role/password of existing accounts. */
export async function seedUsers(roleIds: Map<string, string>): Promise<void> {
  for (const seed of SEED_USERS) {
    const passwordHash = await bcrypt.hash(seed.password, config.BCRYPT_ROUNDS);
    const roleId = roleIds.get(seed.role);
    if (!roleId) {
      throw new Error(`missing role id for ${seed.role}`);
    }

    const [user] = await db
      .insert(users)
      .values({
        username: seed.username,
        passwordHash,
        role: seed.role,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: users.username,
        set: { passwordHash, role: seed.role, isActive: true, updatedAt: sql`now()` },
      })
      .returning({ id: users.id });

    const existingAssignment = await db
      .select({ id: userRoles.id })
      .from(userRoles)
      .where(eq(userRoles.userId, user.id))
      .limit(1);

    if (existingAssignment.length === 0) {
      await db.insert(userRoles).values({
        userId: user.id,
        roleId,
        isActive: true,
      });
    } else {
      await db
        .update(userRoles)
        .set({ roleId, isActive: true, updatedAt: sql`now()` })
        .where(eq(userRoles.userId, user.id));
    }

    log.info({ username: seed.username, role: seed.role }, 'seeded user');
  }
}

/**
 * Applies `database/script/seed_dummy.sql` (users, RBAC, disbursements,
 * idempotency_keys, audit_logs). Controlled by `SEED_DUMMY`:
 * - `if_empty` (default): run only when `disbursements` has no rows
 * - `true` / `1` / `always`: always run (TRUNCATE + reload)
 * - `false` / `0` / `never`: skip
 */
export async function seedDummyData(): Promise<boolean> {
  const mode = (process.env.SEED_DUMMY ?? 'if_empty').trim().toLowerCase();
  if (mode === 'false' || mode === '0' || mode === 'never') {
    log.info({ mode }, 'skipping dummy SQL seed');
    return false;
  }

  const force = mode === 'true' || mode === '1' || mode === 'always';
  if (!force) {
    const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(disbursements);
    if ((row?.count ?? 0) > 0) {
      log.info({ count: row.count }, 'skipping dummy SQL seed; disbursements already present');
      return false;
    }
  }

  if (!fs.existsSync(SEED_DUMMY_SQL_PATH)) {
    throw new Error(`dummy seed file not found: ${SEED_DUMMY_SQL_PATH}`);
  }

  const sqlText = fs.readFileSync(SEED_DUMMY_SQL_PATH, 'utf8');
  log.info({ path: SEED_DUMMY_SQL_PATH, force }, 'applying dummy SQL seed');
  await pool.query(sqlText);
  log.info('dummy SQL seed applied');
  return true;
}

export async function seedAll(): Promise<void> {
  await seedDummyData();
  // Idempotent upsert after dummy SQL (or alone) so SEED_* password overrides still apply.
  const permissionIds = await seedPermissions();
  const roleIds = await seedRoles(permissionIds);
  await seedUsers(roleIds);
}

async function main(): Promise<void> {
  await seedAll();
  await closeDatabase();
}

if (require.main === module) {
  main().catch((err) => {
    log.fatal({ err }, 'seed failed');
    process.exit(1);
  });
}
