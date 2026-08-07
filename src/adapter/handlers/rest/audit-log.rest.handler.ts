import { Request, RequestHandler, Response, Router } from 'express';
import { ListAuditLogsQuery } from '../../../domain/entities/audit-log.entity';
import { AuditLogPort } from '../../../domain/ports/audit-log.port';
import telemetry from '../../../infrastructure/telemetry';
import { RestService, RestServiceRegistration } from '../../../shared/common/route';
import { PERMISSIONS } from '../../../shared/constant/strings';
import { parseOrThrow } from '../../../shared/validation/parse';
import { listAuditLogsSchema } from '../../../shared/validation/schemas';

export type AuditLogRouteGuards = {
  authenticate: RequestHandler;
  requirePermission: (...codes: string[]) => RequestHandler;
  defaultRateLimit: RequestHandler;
};

export class AuditLogRestService implements RestService {
  private readonly router: Router = Router();
  readonly prefix = '/audit-logs';

  constructor(
    private readonly usecase: AuditLogPort,
    guards: AuditLogRouteGuards,
  ) {
    this.router.get(
      '/',
      guards.authenticate,
      guards.requirePermission(PERMISSIONS.AUDIT_LOGS_READ),
      guards.defaultRateLimit,
      this.List.bind(this),
    );
  }

  register(): RestServiceRegistration {
    return { prefix: this.prefix, router: this.router };
  }

  private async List(req: Request, res: Response) {
    const { span } = telemetry.startSpan('AuditLogRestService.List');
    try {
      const query = parseOrThrow(listAuditLogsSchema, req.query) as ListAuditLogsQuery;
      telemetry.setLogRequest(span, query);
      const result = await this.usecase.List(span, query);
      telemetry.setLogResponse(span, { meta: result.meta });
      return res.rest.okWithMeta(result.data, result.meta);
    } catch (err) {
      telemetry.setRecordException(span, err);
      return res.rest.error(err);
    } finally {
      span.end();
    }
  }
}

export default AuditLogRestService;
