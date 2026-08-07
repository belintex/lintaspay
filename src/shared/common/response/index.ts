import { Response } from 'express';
import { ErrorCode } from '../../constant/strings';
import { PaginationMeta } from '../../../domain/entities/pagination.entity';

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  MULTI_STATUS: 207,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type HTTP_STATUS = (typeof HTTP_STATUS)[keyof typeof HTTP_STATUS];

export interface RestError {
  /** HTTP status code. */
  code: HTTP_STATUS;
  /** i18n message key, or a literal message when no key matches. */
  message: string;
  /** Stable machine readable code so clients branch on behaviour, not on prose. */
  errorCode?: ErrorCode;
  /** Interpolation params for the message and/or extra detail for the client. */
  data?: unknown;
}

export interface APIResponseInterface {
  ok: <T = unknown>(data: T, status?: HTTP_STATUS) => Response;
  okWithMessage: <T = unknown>(data: T, message?: string, status?: HTTP_STATUS) => Response;
  okWithMeta: <T = unknown>(data: T[], meta: PaginationMeta) => Response;
  created: <T = unknown>(data: T) => Response;
  noContent: () => Response;
  error: (err: RestError | Error | unknown) => Response;
}
