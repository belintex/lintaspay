import express, { Express } from 'express';
import { Server } from 'http';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { AuditRecorderPort } from '../domain/ports/audit-recorder.port';
import { HTTP_STATUS } from '../shared/common/response';
import { ERROR_CODES } from '../shared/constant/strings';
import { restError } from '../shared/helpers/rest-error';
import { errorMiddleware } from '../shared/helpers/rest-error';
import { closeRedis, initializeRedis } from './cache/redis';
import { config } from './config';
import { closeDatabase } from './database/client';
import { contextMiddleware, log, loggerMiddleware } from './logger';
import { restMiddleware } from './middleware/rest';
import { openApiDocument } from './openapi';
import { RegisterRoutes } from './rest';
import telemetry from './telemetry';

export function createServer(): { app: Express; auditRecorder: AuditRecorderPort } {
  const app = express();

  // Behind a proxy the client IP arrives in X-Forwarded-For; the rate limiter
  // needs the real address to key unauthenticated requests correctly.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ limit: '1mb', extended: true }));

  // `*` cannot carry credentials; reflect the request Origin instead when needed.
  const allowAll =
    config.CORS_ORIGIN.length === 1 && config.CORS_ORIGIN[0] === '*';
  const corsOrigin = allowAll
    ? config.CORS_CREDENTIALS
      ? true
      : '*'
    : config.CORS_ORIGIN;

  app.use(
    cors({
      origin: corsOrigin,
      credentials: config.CORS_CREDENTIALS,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'Accept',
        'Accept-Language',
        'Idempotency-Key',
        'X-Request-ID',
      ],
      exposedHeaders: ['X-Request-ID', 'X-Idempotent-Replayed'],
    }),
  );
  app.use(helmet({ crossOriginResourcePolicy: false, contentSecurityPolicy: false }));

  app.use(contextMiddleware());
  app.use(restMiddleware);
  app.use(loggerMiddleware());

  app.use(
    '/docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
      swaggerOptions: {
        persistAuthorization: true,
        // Default locale for Try-it-out is English. Keep an explicit `en`/`id`
        // from the parameter picker; otherwise ignore the browser's negotiated list.
        requestInterceptor: (req: { headers?: Record<string, string> }) => {
          if (!req.headers) req.headers = {};
          const current =
            req.headers['Accept-Language'] ?? req.headers['accept-language'] ?? '';
          if (current !== 'en' && current !== 'id') {
            req.headers['Accept-Language'] = 'en';
            delete req.headers['accept-language'];
          }
          return req;
        },
      },
    }),
  );
  app.get('/openapi.json', (_req, res) => res.json(openApiDocument));

  const { router, auditRecorder } = RegisterRoutes();
  app.use('/', router);

  app.use((req, res) => {
    res.rest.error(
      restError(HTTP_STATUS.NOT_FOUND, 'COMMON.ROUTE_NOT_FOUND', ERROR_CODES.NOT_FOUND, {
        path: req.originalUrl,
      }),
    );
  });
  app.use(errorMiddleware);

  return { app, auditRecorder };
}

export async function startServer(port?: number): Promise<Server> {
  // Rate limiting is Redis-only; refuse to listen if Redis cannot be reached.
  await initializeRedis();

  const { app, auditRecorder } = createServer();
  const listenPort = port ?? config.PORT;

  const server = await new Promise<Server>((resolve) => {
    const instance = app.listen(listenPort, () => resolve(instance));
  });

  log.info({ port: listenPort, env: config.NODE_ENV }, 'server listening');
  registerShutdownHooks(server, auditRecorder);

  return server;
}

/**
 * Stop accepting connections, let in-flight audit writes drain, then close the
 * pool. Without this a rolling deploy could drop an audit entry mid-write.
 */
function registerShutdownHooks(server: Server, auditRecorder: AuditRecorderPort): void {
  let shuttingDown = false;

  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info({ signal }, 'shutting down');

    server.close();
    try {
      await auditRecorder.Flush();
      await closeDatabase();
      await closeRedis();
      await telemetry.shutdown();
    } catch (err) {
      log.error({ err }, 'error during shutdown');
    }
    process.exit(0);
  };

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

export default { createServer, startServer };
