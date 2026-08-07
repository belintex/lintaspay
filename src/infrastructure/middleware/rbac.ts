import { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../../shared/common/response';
import { ERROR_CODES, hasAtLeastRole, PERMISSIONS, Role } from '../../shared/constant/strings';
import { restError } from '../../shared/helpers/rest-error';

/** Maps permission codes to human-readable i18n keys (never expose raw codes like disbursements.update_status). */
const FORBIDDEN_MESSAGE_BY_PERMISSION: Record<string, string> = {
  [PERMISSIONS.DISBURSEMENTS_READ]: 'RBAC.FORBIDDEN.DISBURSEMENTS_READ',
  [PERMISSIONS.DISBURSEMENTS_CREATE]: 'RBAC.FORBIDDEN.DISBURSEMENTS_CREATE',
  [PERMISSIONS.DISBURSEMENTS_UPDATE_STATUS]: 'RBAC.FORBIDDEN.DISBURSEMENTS_UPDATE_STATUS',
  [PERMISSIONS.DISBURSEMENTS_DELETE]: 'RBAC.FORBIDDEN.DISBURSEMENTS_DELETE',
  [PERMISSIONS.AUDIT_LOGS_READ]: 'RBAC.FORBIDDEN.AUDIT_LOGS_READ',
};

function forbidden(required: string) {
  return restError(HTTP_STATUS.FORBIDDEN, 'AUTH.INSUFFICIENT_ROLE', ERROR_CODES.FORBIDDEN, {
    required_role: required,
  });
}

function forbiddenPermission(required: string[]) {
  const message =
    (required[0] && FORBIDDEN_MESSAGE_BY_PERMISSION[required[0]]) || 'AUTH.FORBIDDEN';
  return restError(HTTP_STATUS.FORBIDDEN, message, ERROR_CODES.FORBIDDEN, {
    required_permissions: required,
  });
}

/**
 * Roles are hierarchical (operator < admin < superadmin), so a route declares the
 * lowest role that may reach it instead of enumerating every allowed role.
 * Prefer `requirePermission` for new route protection.
 */
export function requireMinRole(minimum: Role) {
  return (req: Request, res: Response, next: NextFunction) => {
    const actor = req.actor;
    if (!actor) {
      return res.rest.error(
        restError(HTTP_STATUS.UNAUTHORIZED, 'AUTH.UNAUTHORIZED', ERROR_CODES.UNAUTHORIZED),
      );
    }
    if (!hasAtLeastRole(actor.role, minimum)) {
      return res.rest.error(forbidden(minimum));
    }
    return next();
  };
}

/**
 * Checks that the authenticated caller holds at least one of the given permission
 * codes (populated on `req.context.userPermissions` by `authenticateJWT`).
 */
export function requirePermission(...permission: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const permissions = req.context?.userPermissions;

    if (!Array.isArray(permissions)) {
      return res.rest.error(
        restError(
          HTTP_STATUS.UNAUTHORIZED,
          'AUTH.MISSING_PERMISSIONS_OR_UNAUTHENTICATED',
          ERROR_CODES.UNAUTHORIZED,
        ),
      );
    }

    if (!permissions.some((p) => permission.includes(p))) {
      return res.rest.error(forbiddenPermission(permission));
    }

    return next();
  };
}

export default requirePermission;
