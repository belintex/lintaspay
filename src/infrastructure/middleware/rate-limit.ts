import { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../../shared/common/response';
import { ERROR_CODES } from '../../shared/constant/strings';
import { restError } from '../../shared/helpers/rest-error';
import { takeRateLimitToken } from '../cache/rate-limit.cache';
import { config } from '../config';
import { log } from '../logger';

/**
 * Quotas are per authenticated user, falling back to the client IP for requests
 * that have not been authenticated yet.
 *
 * Storage: Redis ZSET keys `rate-limit:{profile}:{METHOD:path:identity}`
 * (sliding window via Lua). Redis is required; errors fail closed with 503.
 */

export type RateLimitProfileName = 'CREATE' | 'DEFAULT';

export interface RateLimitProfile {
  name: RateLimitProfileName;
  max: number;
  windowMs: number;
}

export const RL = {
  CREATE: {
    name: 'CREATE' as const,
    max: config.RATE_LIMIT_CREATE_MAX,
    windowMs: config.RATE_LIMIT_WINDOW_MS,
  },
  DEFAULT: {
    name: 'DEFAULT' as const,
    max: config.RATE_LIMIT_DEFAULT_MAX,
    windowMs: config.RATE_LIMIT_WINDOW_MS,
  },
} satisfies Record<RateLimitProfileName, RateLimitProfile>;

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const first =
    typeof xff === 'string'
      ? xff.split(',')[0]?.trim()
      : Array.isArray(xff) && xff.length
        ? String(xff[0]).trim()
        : '';
  return (first || req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function routeTemplate(req: Request): string {
  const base = req.baseUrl || '';
  const routePath = req.route?.path;
  if (typeof routePath === 'string') {
    return `${base}${routePath}`;
  }
  const raw = `${base}${req.path || ''}`;
  return raw
    .replace(
      /\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi,
      '/:id',
    )
    .replace(/\/\d+/g, '/:id');
}

function resolveIdentity(req: Request): string {
  if (req.actor?.id) {
    return `user:${req.actor.id}`;
  }
  return `ip:${getClientIp(req)}`;
}

function buildBucketKey(req: Request): string {
  return `${req.method.toUpperCase()}:${routeTemplate(req)}:${resolveIdentity(req)}`;
}

function rejectTooMany(res: Response, retryAfterSec: number): void {
  res.setHeader('Retry-After', String(retryAfterSec));
  res.rest.error(
    restError(
      HTTP_STATUS.TOO_MANY_REQUESTS,
      'COMMON.TOO_MANY_REQUESTS',
      ERROR_CODES.RATE_LIMITED,
      { retryAfter: retryAfterSec },
    ),
  );
}

function rejectUnavailable(res: Response): void {
  res.rest.error(
    restError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      'COMMON.SERVICE_UNAVAILABLE',
      ERROR_CODES.SERVICE_UNAVAILABLE,
    ),
  );
}

/**
 * Express middleware factory. Pass one of `RL.*` profiles.
 * Redis sliding window only — unavailable Redis fails closed (503).
 */
export function rateLimit(profile: RateLimitProfile) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const bucketKey = buildBucketKey(req);

    void takeRateLimitToken(profile.name, bucketKey, profile.max, profile.windowMs)
      .then(({ allowed, retryAfterSec }) => {
        if (!allowed) {
          rejectTooMany(res, retryAfterSec);
          return;
        }
        next();
      })
      .catch((err) => {
        log.error({ err, profile: profile.name, bucketKey }, 'rate limit redis error');
        rejectUnavailable(res);
      });
  };
}

export const createDisbursementRateLimit = rateLimit(RL.CREATE);
export const defaultRateLimit = rateLimit(RL.DEFAULT);
