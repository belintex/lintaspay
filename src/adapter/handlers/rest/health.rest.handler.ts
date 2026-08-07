import { Request, Response, Router } from 'express';
import { HealthPort } from '../../../domain/ports/health.port';
import telemetry from '../../../infrastructure/telemetry';
import { HTTP_STATUS } from '../../../shared/common/response';
import { RestService, RestServiceRegistration } from '../../../shared/common/route';

export class HealthRestService implements RestService {
  private readonly router: Router = Router();
  readonly prefix = '/health';

  constructor(private readonly usecase: HealthPort) {
    this.router.get('/', this.Check.bind(this));
  }

  register(): RestServiceRegistration {
    return { prefix: this.prefix, router: this.router };
  }

  /**
   * Public on purpose: orchestrators probe this before a token exists. It reports
   * 503 when the database or Redis is unreachable so a broken instance is pulled
   * out of the load balancer instead of serving failing requests.
   */
  private async Check(_req: Request, res: Response) {
    const { span } = telemetry.startSpan('HealthRestService.Check');
    try {
      const report = await this.usecase.Check(span);
      telemetry.setLogResponse(span, report);
      const healthy = report.status === 'ok';
      const status = healthy ? HTTP_STATUS.OK : HTTP_STATUS.SERVICE_UNAVAILABLE;

      return res.status(status).json({ success: healthy, data: report });
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }
}

export default HealthRestService;
