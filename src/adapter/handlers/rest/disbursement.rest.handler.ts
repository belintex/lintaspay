import { Request, RequestHandler, Response, Router } from 'express';
import { DisbursementPort } from '../../../domain/ports/disbursement.port';
import {
  BatchItemResult,
  ListDisbursementsQuery,
} from '../../../domain/entities/disbursement.entity';
import { requireActor } from '../../../infrastructure/middleware/auth';
import telemetry from '../../../infrastructure/telemetry';
import { HTTP_STATUS } from '../../../shared/common/response';
import { RestService, RestServiceRegistration } from '../../../shared/common/route';
import { PERMISSIONS } from '../../../shared/constant/strings';
import { DEFAULT_LOCALE, isLocale, t } from '../../../shared/i18n';
import { parseOrThrow } from '../../../shared/validation/parse';
import {
  batchDisbursementSchema,
  createDisbursementSchema,
  disbursementIdSchema,
  listDisbursementsSchema,
  updateStatusSchema,
} from '../../../shared/validation/schemas';

export type DisbursementRouteGuards = {
  authenticate: RequestHandler;
  requirePermission: (...codes: string[]) => RequestHandler;
  createRateLimit: RequestHandler;
  defaultRateLimit: RequestHandler;
  idempotency: RequestHandler;
  batchIdempotency: RequestHandler;
};

export class DisbursementRestService implements RestService {
  private readonly router: Router = Router();
  readonly prefix = '/disbursements';

  constructor(
    private readonly usecase: DisbursementPort,
    guards: DisbursementRouteGuards,
  ) {
    // Every route below is behind JWT; permission guards narrow access further.
    this.router.use(guards.authenticate);

    this.router.get(
      '/',
      guards.defaultRateLimit,
      guards.requirePermission(PERMISSIONS.DISBURSEMENTS_READ),
      this.List.bind(this),
    );

    this.router.post(
      '/batch',
      guards.createRateLimit,
      guards.requirePermission(PERMISSIONS.DISBURSEMENTS_CREATE),
      guards.batchIdempotency,
      this.CreateBatch.bind(this),
    );

    this.router.post(
      '/',
      guards.createRateLimit,
      guards.requirePermission(PERMISSIONS.DISBURSEMENTS_CREATE),
      guards.idempotency,
      this.Create.bind(this),
    );

    this.router.get(
      '/:id',
      guards.defaultRateLimit,
      guards.requirePermission(PERMISSIONS.DISBURSEMENTS_READ),
      this.GetById.bind(this),
    );

    this.router.patch(
      '/:id/status',
      guards.defaultRateLimit,
      guards.requirePermission(PERMISSIONS.DISBURSEMENTS_UPDATE_STATUS),
      this.UpdateStatus.bind(this),
    );

    this.router.delete(
      '/:id',
      guards.defaultRateLimit,
      guards.requirePermission(PERMISSIONS.DISBURSEMENTS_DELETE),
      this.Delete.bind(this),
    );
  }

  register(): RestServiceRegistration {
    return { prefix: this.prefix, router: this.router };
  }

  private async List(req: Request, res: Response) {
    const { span } = telemetry.startSpan('DisbursementRestService.List');
    try {
      const query = parseOrThrow(listDisbursementsSchema, req.query) as ListDisbursementsQuery;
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

  private async GetById(req: Request, res: Response) {
    const { span } = telemetry.startSpan('DisbursementRestService.GetById');
    try {
      const { id } = parseOrThrow(disbursementIdSchema, req.params);
      telemetry.setLogRequest(span, { id });
      const result = await this.usecase.GetById(span, id);
      telemetry.setLogResponse(span, result);
      return res.rest.ok(result);
    } catch (err) {
      telemetry.setRecordException(span, err);
      return res.rest.error(err);
    } finally {
      span.end();
    }
  }

  private async Create(req: Request, res: Response) {
    const { span } = telemetry.startSpan('DisbursementRestService.Create');
    try {
      const body = parseOrThrow(createDisbursementSchema, req.body);
      telemetry.setLogRequest(span, body);
      const result = await this.usecase.Create(span, requireActor(req), {
        ...body,
        note: body.note ?? null,
      });
      telemetry.setLogResponse(span, result);
      return res.rest.created(result);
    } catch (err) {
      telemetry.setRecordException(span, err);
      return res.rest.error(err);
    } finally {
      span.end();
    }
  }

  private async CreateBatch(req: Request, res: Response) {
    const { span } = telemetry.startSpan('DisbursementRestService.CreateBatch');
    try {
      const body = parseOrThrow(batchDisbursementSchema, req.body);
      telemetry.setLogRequest(span, { item_count: body.items.length });
      const results = await this.usecase.CreateBatch(
        span,
        requireActor(req),
        body.items.map((item) => ({ ...item, note: item.note ?? null })),
      );

      const succeeded = results.filter((item) => item.success).length;
      const failed = results.length - succeeded;

      // 207 whenever the outcome is mixed, so a client cannot mistake a partial
      // batch for a fully successful one by looking at the status code alone.
      const status =
        failed === 0
          ? HTTP_STATUS.CREATED
          : succeeded === 0
            ? HTTP_STATUS.UNPROCESSABLE_ENTITY
            : HTTP_STATUS.MULTI_STATUS;

      telemetry.setLogResponse(span, { total: results.length, succeeded, failed, status });
      return res.status(status).json({
        success: failed === 0,
        data: {
          summary: { total: results.length, succeeded, failed },
          results: this.localizeBatchResults(req, results),
        },
      });
    } catch (err) {
      telemetry.setRecordException(span, err);
      return res.rest.error(err);
    } finally {
      span.end();
    }
  }

  private async UpdateStatus(req: Request, res: Response) {
    const { span } = telemetry.startSpan('DisbursementRestService.UpdateStatus');
    try {
      const { id } = parseOrThrow(disbursementIdSchema, req.params);
      const body = parseOrThrow(updateStatusSchema, req.body);
      telemetry.setLogRequest(span, { id, body });
      const result = await this.usecase.UpdateStatus(span, requireActor(req), id, {
        status: body.status as never,
        note: body.note ?? null,
      });
      telemetry.setLogResponse(span, result);
      return res.rest.ok(result);
    } catch (err) {
      telemetry.setRecordException(span, err);
      return res.rest.error(err);
    } finally {
      span.end();
    }
  }

  private async Delete(req: Request, res: Response) {
    const { span } = telemetry.startSpan('DisbursementRestService.Delete');
    try {
      const { id } = parseOrThrow(disbursementIdSchema, req.params);
      telemetry.setLogRequest(span, { id });
      await this.usecase.Delete(span, requireActor(req), id);
      telemetry.setLogResponse(span, { id });
      return res.rest.okWithMessage({ id }, 'DISBURSEMENT.DELETED_SUCCESSFULLY');
    } catch (err) {
      telemetry.setRecordException(span, err);
      return res.rest.error(err);
    } finally {
      span.end();
    }
  }

  /** Per-item errors carry message keys; they are translated at the boundary. */
  private localizeBatchResults(req: Request, results: BatchItemResult[]) {
    const locale = isLocale(req.context?.locale) ? req.context.locale : DEFAULT_LOCALE;
    return results.map((item) =>
      item.success ? item : { ...item, error: t(item.error, locale) },
    );
  }
}

export default DisbursementRestService;
