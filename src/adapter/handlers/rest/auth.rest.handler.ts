import { Request, Response, Router } from 'express';
import { AuthPort } from '../../../domain/ports/auth.port';
import telemetry from '../../../infrastructure/telemetry';
import { HTTP_STATUS } from '../../../shared/common/response';
import { RestService, RestServiceRegistration } from '../../../shared/common/route';
import { parseOrThrow } from '../../../shared/validation/parse';
import { loginSchema, logoutSchema, refreshSchema } from '../../../shared/validation/schemas';

/**
 * Thin REST adapter: parse, delegate, shape the response. No business rules here.
 */
export class AuthRestService implements RestService {
  private readonly router: Router = Router();
  readonly prefix = '/auth';

  constructor(private readonly usecase: AuthPort) {
    this.router.post('/login', this.Login.bind(this));
    this.router.post('/refresh', this.Refresh.bind(this));
    this.router.post('/logout', this.Logout.bind(this));
  }

  register(): RestServiceRegistration {
    return { prefix: this.prefix, router: this.router };
  }

  private clientMetadata(req: Request) {
    return { ip: req.ip ?? null, userAgent: req.get('user-agent') ?? null };
  }

  private async Login(req: Request, res: Response) {
    const { span } = telemetry.startSpan('AuthRestService.Login');
    try {
      const body = parseOrThrow(loginSchema, req.body);
      telemetry.setLogRequest(span, { username: body.username });
      const result = await this.usecase.Login(span, body, this.clientMetadata(req));
      telemetry.setLogResponse(span, { user: result.user, expires_in: result.expires_in });
      return res.rest.ok(result);
    } catch (err) {
      telemetry.setRecordException(span, err);
      return res.rest.error(err);
    } finally {
      span.end();
    }
  }

  private async Refresh(req: Request, res: Response) {
    const { span } = telemetry.startSpan('AuthRestService.Refresh');
    try {
      const body = parseOrThrow(refreshSchema, req.body);
      const result = await this.usecase.Refresh(span, body, this.clientMetadata(req));
      telemetry.setLogResponse(span, { expires_in: result.expires_in });
      return res.rest.ok(result);
    } catch (err) {
      telemetry.setRecordException(span, err);
      return res.rest.error(err);
    } finally {
      span.end();
    }
  }

  private async Logout(req: Request, res: Response) {
    const { span } = telemetry.startSpan('AuthRestService.Logout');
    try {
      const body = parseOrThrow(logoutSchema, req.body);
      const result = await this.usecase.Logout(span, body);
      telemetry.setLogResponse(span, result);
      return res.rest.okWithMessage(null, result.message, HTTP_STATUS.OK);
    } catch (err) {
      telemetry.setRecordException(span, err);
      return res.rest.error(err);
    } finally {
      span.end();
    }
  }
}

export default AuthRestService;
