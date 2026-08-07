import { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../../shared/common/response';
import { PaginationMeta } from '../../domain/entities/pagination.entity';
import { defaultErrorCode, isRestError, toRestError } from '../../shared/helpers/rest-error';
import { DEFAULT_LOCALE, extractTranslateParams, isLocale, Locale, t } from '../../shared/i18n';
import { log } from '../logger';

function resolveLocale(req: Request): Locale {
  const ctxLocale = req.context?.locale;
  return isLocale(ctxLocale) ? ctxLocale : DEFAULT_LOCALE;
}

/**
 * Single place where every response is shaped, so the envelope stays identical
 * across all endpoints:
 *   success -> { success: true, data, meta?, message? }
 *   failure -> { success: false, error, code, request_id, details? }
 */
export function restMiddleware(req: Request, res: Response, next: NextFunction) {
  res.rest = {
    ok: (data, status = HTTP_STATUS.OK) => res.status(status).json({ success: true, data }),

    created: (data) => res.status(HTTP_STATUS.CREATED).json({ success: true, data }),

    noContent: () => res.status(HTTP_STATUS.NO_CONTENT).send(),

    okWithMeta: (data: unknown[], meta: PaginationMeta) =>
      res.json({ success: true, data, meta }),

    okWithMessage: (data, message = 'COMMON.SUCCESS', status = HTTP_STATUS.OK) =>
      res.status(status).json({ success: true, message: t(message, resolveLocale(req)), data }),

    error: (err: unknown) => {
      const mapped = toRestError(err);
      const status =
        typeof mapped.code === 'number' && mapped.code >= 100 && mapped.code <= 599
          ? mapped.code
          : HTTP_STATUS.INTERNAL_SERVER_ERROR;

      // Unexpected failures are only visible in the server log, never in the response.
      if (!isRestError(err) || status >= HTTP_STATUS.INTERNAL_SERVER_ERROR) {
        log.error({ err }, 'request failed');
      }

      const locale = resolveLocale(req);
      const params = extractTranslateParams(mapped.data);
      const message = t(mapped.message, locale, params);

      const payload: Record<string, unknown> = {
        success: false,
        error: message,
        code: mapped.errorCode ?? defaultErrorCode(status),
        request_id: req.context?.requestId,
      };
      if (mapped.data !== undefined) {
        payload.details = mapped.data;
      }

      return res.status(status).json(payload);
    },
  };

  next();
}
