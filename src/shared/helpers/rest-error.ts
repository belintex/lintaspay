import { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS, RestError } from '../common/response';
import { ERROR_CODES, ErrorCode } from '../constant/strings';

const SAFE_INTERNAL_MESSAGE = 'COMMON.INTERNAL_ERROR';

export function isRestError(err: unknown): err is RestError {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as Record<string, unknown>;
  const code = candidate.code;
  const message = candidate.message;
  return (
    typeof code === 'number' &&
    Number.isInteger(code) &&
    code >= 100 &&
    code <= 599 &&
    typeof message === 'string' &&
    message.length > 0
  );
}

export function restError(
  code: HTTP_STATUS,
  message: string,
  errorCode?: ErrorCode,
  data?: unknown,
): RestError {
  const err: RestError = { code, message };
  if (errorCode !== undefined) err.errorCode = errorCode;
  if (data !== undefined) err.data = data;
  return err;
}

/**
 * Anything that is not already a RestError is an unexpected failure: it is
 * collapsed into a generic 500 so internal details never leak to the client.
 */
export function toRestError(err: unknown): RestError {
  if (isRestError(err)) return err;
  return restError(HTTP_STATUS.INTERNAL_SERVER_ERROR, SAFE_INTERNAL_MESSAGE, ERROR_CODES.INTERNAL_ERROR);
}

/** Default HTTP status to error code mapping for errors raised without one. */
export function defaultErrorCode(status: number): ErrorCode {
  switch (status) {
    case HTTP_STATUS.BAD_REQUEST:
    case HTTP_STATUS.UNPROCESSABLE_ENTITY:
      return ERROR_CODES.VALIDATION_ERROR;
    case HTTP_STATUS.UNAUTHORIZED:
      return ERROR_CODES.UNAUTHORIZED;
    case HTTP_STATUS.FORBIDDEN:
      return ERROR_CODES.FORBIDDEN;
    case HTTP_STATUS.NOT_FOUND:
      return ERROR_CODES.NOT_FOUND;
    case HTTP_STATUS.CONFLICT:
      return ERROR_CODES.CONFLICT;
    case HTTP_STATUS.TOO_MANY_REQUESTS:
      return ERROR_CODES.RATE_LIMITED;
    case HTTP_STATUS.SERVICE_UNAVAILABLE:
      return ERROR_CODES.SERVICE_UNAVAILABLE;
    default:
      return ERROR_CODES.INTERNAL_ERROR;
  }
}

/**
 * Express identifies an error handler by its four-parameter signature, so `_req`
 * must stay in place even though it is unused.
 */
export function errorMiddleware(err: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    return next(err);
  }
  return res.rest.error(err);
}
