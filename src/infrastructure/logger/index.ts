import pino from 'pino';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { Locale, parseAcceptLanguage } from '../../shared/i18n';
import { HEADERS } from '../../shared/constant/strings';
import { config } from '../config';
import { getLogContext, LogContext, runWithLogContext } from './context';

const baseLogger = pino({
  level: config.LOG_LEVEL,
  base: { service: config.SERVICE_NAME },
  timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
  formatters: {
    level(label) {
      return { level: label };
    },
  },
  // Every log line inherits the request_id (and actor, once known) of the request
  // that is currently executing, without threading a logger through every call.
  mixin() {
    const ctx = getLogContext();
    if (!ctx) return {};
    return { request_id: ctx.request_id, user: ctx.user };
  },
});

export const log = baseLogger;

export interface RequestContext extends Record<string, unknown> {
  requestId: string;
  correlationId: string;
  locale: Locale;
  /** Populated by the auth middleware once the access token is verified. */
  userId?: string;
  username?: string;
  role?: string;
  /** Permission codes loaded from DB after JWT verification. */
  userPermissions?: string[];
}

export function createRequestContext(req: Request): RequestContext {
  return {
    requestId: req.headers['x-request-id']?.toString() || randomUUID(),
    correlationId: req.headers['x-correlation-id']?.toString() || randomUUID(),
    locale: parseAcceptLanguage(req.headers['accept-language']?.toString()),
    userAgent: req.headers['user-agent'],
    ip: req.ip,
  };
}

/**
 * Opens the async-local scope for the request and echoes the request id back so
 * a client can quote it when reporting a problem.
 */
export function contextMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const context = createRequestContext(req);
    req.context = context;
    res.setHeader(HEADERS.REQUEST_ID, context.requestId);

    const span = trace.getActiveSpan();
    if (span) {
      span.setAttributes({
        'request.id': context.requestId,
        'correlation.id': context.correlationId,
        'request.locale': context.locale,
      });
    }

    const logContext: LogContext = {
      request_id: context.requestId,
      method: req.method,
      path: req.originalUrl,
    };
    runWithLogContext(logContext, () => next());
  };
}

/** Emits one structured access log per request in the format required by the spec. */
export function loggerMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const startedAt = process.hrtime.bigint();

    res.on('finish', () => {
      const latencyMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      const span = trace.getActiveSpan();

      if (span) {
        span.setAttributes({
          'http.duration_ms': Math.round(latencyMs * 100) / 100,
          'http.status_code': res.statusCode,
        });
        if (res.statusCode >= 400) {
          span.setStatus({
            code: SpanStatusCode.ERROR,
            message: `HTTP ${res.statusCode}`,
          });
        }
      }

      baseLogger[level](
        {
          method: req.method,
          path: req.originalUrl,
          status_code: res.statusCode,
          latency_ms: Math.round(latencyMs * 100) / 100,
        },
        'request completed',
      );
    });

    next();
  };
}

export { enrichLogContext, getLogContext, getRequestId, runWithLogContext } from './context';
export type { LogContext } from './context';
