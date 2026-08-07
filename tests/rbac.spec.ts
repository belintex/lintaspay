import { describe, expect, it, vi } from 'vitest';
import { requireMinRole, requirePermission } from '../src/infrastructure/middleware/rbac';
import { HTTP_STATUS } from '../src/shared/common/response';
import {
  ERROR_CODES,
  hasAtLeastRole,
  PERMISSIONS,
  ROLES,
} from '../src/shared/constant/strings';

type CapturedError = { code: number; errorCode?: string };

function invokePermission(userPermissions: string[] | undefined, ...required: string[]) {
  const errors: CapturedError[] = [];
  const req = {
    context: userPermissions === undefined ? {} : { userPermissions },
  };
  const res = { rest: { error: (err: CapturedError) => errors.push(err) } };
  const next = vi.fn();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  requirePermission(...required)(req as any, res as any, next);

  return { allowed: next.mock.calls.length === 1, error: errors[0] };
}

function invokeMinRole(role: string | undefined, minimum: Parameters<typeof requireMinRole>[0]) {
  const errors: CapturedError[] = [];
  const req = role ? { actor: { id: 'u', username: role, role } } : {};
  const res = { rest: { error: (err: CapturedError) => errors.push(err) } };
  const next = vi.fn();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  requireMinRole(minimum)(req as any, res as any, next);

  return { allowed: next.mock.calls.length === 1, error: errors[0] };
}

describe('role hierarchy helpers', () => {
  it('lets a higher role satisfy a lower requirement', () => {
    expect(hasAtLeastRole(ROLES.SUPERADMIN, ROLES.OPERATOR)).toBe(true);
    expect(hasAtLeastRole(ROLES.SUPERADMIN, ROLES.ADMIN)).toBe(true);
    expect(hasAtLeastRole(ROLES.ADMIN, ROLES.OPERATOR)).toBe(true);
  });

  it('does not let a lower role satisfy a higher requirement', () => {
    expect(hasAtLeastRole(ROLES.OPERATOR, ROLES.ADMIN)).toBe(false);
    expect(hasAtLeastRole(ROLES.ADMIN, ROLES.SUPERADMIN)).toBe(false);
  });
});

describe('requirePermission', () => {
  it('permits a caller that holds the required permission', () => {
    expect(
      invokePermission(
        [PERMISSIONS.DISBURSEMENTS_READ, PERMISSIONS.DISBURSEMENTS_CREATE],
        PERMISSIONS.DISBURSEMENTS_CREATE,
      ).allowed,
    ).toBe(true);
  });

  it('permits when any of the required permissions is present', () => {
    expect(
      invokePermission(
        [PERMISSIONS.DISBURSEMENTS_DELETE],
        PERMISSIONS.DISBURSEMENTS_UPDATE_STATUS,
        PERMISSIONS.DISBURSEMENTS_DELETE,
      ).allowed,
    ).toBe(true);
  });

  it('blocks an operator from updating status', () => {
    const { allowed, error } = invokePermission(
      [PERMISSIONS.DISBURSEMENTS_READ, PERMISSIONS.DISBURSEMENTS_CREATE],
      PERMISSIONS.DISBURSEMENTS_UPDATE_STATUS,
    );
    expect(allowed).toBe(false);
    expect(error.code).toBe(HTTP_STATUS.FORBIDDEN);
    expect(error.errorCode).toBe(ERROR_CODES.FORBIDDEN);
  });

  it('blocks an admin from deleting or reading audit logs', () => {
    const adminPerms = [
      PERMISSIONS.DISBURSEMENTS_READ,
      PERMISSIONS.DISBURSEMENTS_CREATE,
      PERMISSIONS.DISBURSEMENTS_UPDATE_STATUS,
    ];
    expect(invokePermission(adminPerms, PERMISSIONS.DISBURSEMENTS_DELETE).allowed).toBe(false);
    expect(invokePermission(adminPerms, PERMISSIONS.AUDIT_LOGS_READ).allowed).toBe(false);
  });

  it('permits superadmin on delete and audit routes', () => {
    const superPerms = Object.values(PERMISSIONS);
    expect(invokePermission(superPerms, PERMISSIONS.DISBURSEMENTS_DELETE).allowed).toBe(true);
    expect(invokePermission(superPerms, PERMISSIONS.AUDIT_LOGS_READ).allowed).toBe(true);
  });

  it('answers 401 when permissions were never loaded', () => {
    const { allowed, error } = invokePermission(undefined, PERMISSIONS.DISBURSEMENTS_READ);
    expect(allowed).toBe(false);
    expect(error.code).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  it('answers 403 for an empty permission list (authenticated but ungranted)', () => {
    const { allowed, error } = invokePermission([], PERMISSIONS.DISBURSEMENTS_READ);
    expect(allowed).toBe(false);
    expect(error.code).toBe(HTTP_STATUS.FORBIDDEN);
  });
});

describe('requireMinRole (legacy)', () => {
  it('still enforces role rank when used', () => {
    expect(invokeMinRole(ROLES.ADMIN, ROLES.ADMIN).allowed).toBe(true);
    expect(invokeMinRole(ROLES.OPERATOR, ROLES.ADMIN).allowed).toBe(false);
    expect(invokeMinRole(undefined, ROLES.ADMIN).error.code).toBe(HTTP_STATUS.UNAUTHORIZED);
  });
});
