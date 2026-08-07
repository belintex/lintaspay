import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Actor } from '../../domain/entities/actor.entity';
import { PermissionRepositoryDatabase } from '../../domain/ports/repository/permission.repository';
import { HTTP_STATUS } from '../../shared/common/response';
import { ERROR_CODES, isRole, Role, TOKEN_TYPE } from '../../shared/constant/strings';
import { restError } from '../../shared/helpers/rest-error';
import { config } from '../config';
import { enrichLogContext } from '../logger';
import telemetry from '../telemetry';

interface AccessTokenPayload {
  sub?: string;
  username?: string;
  role?: string;
  typ?: string;
  iss?: string;
  exp?: number;
}

function unauthorized(message: string) {
  return restError(HTTP_STATUS.UNAUTHORIZED, message, ERROR_CODES.UNAUTHORIZED);
}

/**
 * Builds JWT auth middleware that also resolves permission codes from the DB
 * so `requirePermission` can authorize without embedding grants in the token.
 */
export function createAuthenticateJWT(permissionRepo: PermissionRepositoryDatabase) {
  return async function authenticateJWT(req: Request, res: Response, next: NextFunction) {
    const { span } = telemetry.startSpan('AuthMiddleware.authenticateJWT');
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        return res.rest.error(unauthorized('AUTH.MISSING_AUTHORIZATION_HEADER'));
      }

      const token = header.slice('Bearer '.length).trim();
      if (!token) {
        return res.rest.error(unauthorized('AUTH.MISSING_AUTHORIZATION_HEADER'));
      }

      let payload: AccessTokenPayload;
      try {
        payload = jwt.verify(token, config.JWT_SECRET, {
          issuer: config.SERVICE_NAME,
        }) as AccessTokenPayload;
      } catch (err) {
        const expired = err instanceof jwt.TokenExpiredError;
        telemetry.setRecordException(span, err);
        return res.rest.error(
          unauthorized(expired ? 'AUTH.TOKEN_HAS_EXPIRED' : 'AUTH.INVALID_TOKEN'),
        );
      }

      // A refresh token must never be accepted as a bearer credential.
      if (payload.typ !== TOKEN_TYPE.ACCESS) {
        return res.rest.error(unauthorized('AUTH.INVALID_TOKEN'));
      }
      if (!payload.sub || !payload.username || !isRole(payload.role)) {
        return res.rest.error(unauthorized('COMMON.INVALID_TOKEN_PAYLOAD'));
      }

      const actor: Actor = {
        id: payload.sub,
        username: payload.username,
        role: payload.role as Role,
      };

      const perms = await permissionRepo.GetPermissionsByUserId(span, actor.id);
      const userPermissions = perms.map((p) => p.code);

      req.actor = actor;
      req.context = {
        ...req.context,
        userId: actor.id,
        username: actor.username,
        role: actor.role,
        userPermissions,
      };
      enrichLogContext({ user: actor.username, user_id: actor.id, role: actor.role });
      telemetry.setAttributes(span, {
        'user.id': actor.id,
        'user.username': actor.username,
        'user.role': actor.role,
        'user.permission_count': userPermissions.length,
      });

      return next();
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  };
}

/** Reads the actor placed on the request by `authenticateJWT`. */
export function requireActor(req: Request): Actor {
  if (!req.actor) {
    throw unauthorized('AUTH.UNAUTHORIZED');
  }
  return req.actor;
}
