import { Router } from 'express';
import AuditLogRestService from '../../adapter/handlers/rest/audit-log.rest.handler';
import AuthRestService from '../../adapter/handlers/rest/auth.rest.handler';
import DisbursementRestService from '../../adapter/handlers/rest/disbursement.rest.handler';
import HealthRestService from '../../adapter/handlers/rest/health.rest.handler';
import AuditLogDB from '../../adapter/repository/db/audit-log.db';
import AuthDB from '../../adapter/repository/db/auth.db';
import DisbursementDB from '../../adapter/repository/db/disbursement.db';
import HealthRedis from '../../adapter/repository/cache/health.redis';
import HealthDB from '../../adapter/repository/db/health.db';
import IdempotencyDB from '../../adapter/repository/db/idempotency.db';
import PermissionDB from '../../adapter/repository/db/permission.db';
import { AuditRecorderPort } from '../../domain/ports/audit-recorder.port';
import AuditRecorder from '../../domain/services/audit-recorder';
import IdempotencyService from '../../domain/services/idempotency.service';
import AuditLogUseCase from '../../domain/usecases/audit-log.usecase';
import AuthUseCase from '../../domain/usecases/auth.usecase';
import DisbursementUseCase from '../../domain/usecases/disbursement.usecase';
import HealthUseCase from '../../domain/usecases/health.usecase';
import { createAuthenticateJWT } from '../middleware/auth';
import { idempotencyMiddleware } from '../middleware/idempotency';
import { createDisbursementRateLimit, defaultRateLimit } from '../middleware/rate-limit';
import { requirePermission } from '../middleware/rbac';

export type Wiring = {
  router: Router;
  auditRecorder: AuditRecorderPort;
};

/**
 * Composition root: concrete adapters are constructed here and injected into the
 * usecases through their ports, so no other file depends on both sides.
 */
export function RegisterRoutes(): Wiring {
  const authDb = new AuthDB();
  const permissionDb = new PermissionDB();
  const disbursementDb = new DisbursementDB();
  const auditLogDb = new AuditLogDB();
  const idempotencyDb = new IdempotencyDB();
  const healthDb = new HealthDB();
  const healthRedis = new HealthRedis();

  const auditRecorder = new AuditRecorder(auditLogDb);
  const idempotencyService = new IdempotencyService(idempotencyDb);

  const authUseCase = new AuthUseCase(authDb);
  const disbursementUseCase = new DisbursementUseCase(disbursementDb, auditRecorder);
  const auditLogUseCase = new AuditLogUseCase(auditLogDb);
  const healthUseCase = new HealthUseCase(healthDb, healthRedis);

  const authenticate = createAuthenticateJWT(permissionDb);

  const services = [
    new HealthRestService(healthUseCase),
    new AuthRestService(authUseCase),
    new DisbursementRestService(disbursementUseCase, {
      authenticate,
      requirePermission,
      createRateLimit: createDisbursementRateLimit,
      defaultRateLimit,
      idempotency: idempotencyMiddleware(idempotencyService, 'POST /disbursements'),
      batchIdempotency: idempotencyMiddleware(idempotencyService, 'POST /disbursements/batch'),
    }),
    new AuditLogRestService(auditLogUseCase, {
      authenticate,
      requirePermission,
      defaultRateLimit,
    }),
  ];

  const router = Router();
  for (const service of services) {
    const { prefix, router: serviceRouter } = service.register();
    router.use(prefix, serviceRouter);
  }

  return { router, auditRecorder };
}
