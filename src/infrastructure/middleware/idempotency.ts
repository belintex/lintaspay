import { NextFunction, Request, Response } from 'express';
import { IdempotencyService } from '../../domain/services/idempotency.service';
import { HTTP_STATUS } from '../../shared/common/response';
import { ERROR_CODES, HEADERS } from '../../shared/constant/strings';
import { restError } from '../../shared/helpers/rest-error';
import { log } from '../logger';
import telemetry from '../telemetry';

/**
 * Wraps a write endpoint with the claim-then-fill protocol.
 *
 * Without the header the request is processed normally and nothing is stored,
 * which is exactly the "no guarantee" behaviour the spec describes.
 *
 * The stored response is written when the response finishes rather than before
 * it is flushed. A duplicate that arrives inside that short window sees the
 * claim still in progress and gets a 409, which is the correct answer for a
 * request that is genuinely still being processed.
 */
export function idempotencyMiddleware(service: IdempotencyService, endpoint: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const rawKey = req.header(HEADERS.IDEMPOTENCY_KEY);
    if (rawKey === undefined) {
      return next();
    }

    const actor = req.actor;
    if (!actor) {
      return res.rest.error(
        restError(HTTP_STATUS.UNAUTHORIZED, 'AUTH.UNAUTHORIZED', ERROR_CODES.UNAUTHORIZED),
      );
    }

    let claimId: string;
    const { span } = telemetry.startSpan('IdempotencyMiddleware.Begin');
    try {
      telemetry.setLogRequest(span, { endpoint, key: rawKey, userId: actor.id });
      const decision = await service.Begin(span, {
        key: rawKey,
        userId: actor.id,
        endpoint,
        body: req.body,
      });

      if (decision.action === 'replay') {
        telemetry.setLogResponse(span, { action: 'replay', status: decision.status });
        res.setHeader(HEADERS.IDEMPOTENT_REPLAYED, 'true');
        return res.status(decision.status).json(decision.body);
      }

      claimId = decision.claimId;
      telemetry.setLogResponse(span, { action: 'proceed', claimId });
    } catch (err) {
      telemetry.setRecordException(span, err);
      return res.rest.error(err);
    } finally {
      span.end();
    }

    let capturedBody: unknown;
    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      capturedBody = body;
      return originalJson(body);
    };

    res.on('finish', () => {
      const succeeded = res.statusCode >= 200 && res.statusCode < 300;
      const { span: settleSpan } = telemetry.startSpan(
        succeeded ? 'IdempotencyMiddleware.Complete' : 'IdempotencyMiddleware.Release',
      );

      // Only a successful outcome is worth replaying. A failed request releases
      // the key so the client can retry the very same key once it fixes the cause.
      const settle = succeeded
        ? service.Complete(settleSpan, claimId, res.statusCode, capturedBody)
        : service.Release(settleSpan, claimId);

      settle
        .catch((err) => {
          telemetry.setRecordException(settleSpan, err);
          log.error(
            { err, claim_id: claimId, endpoint, succeeded },
            'failed to settle idempotency claim',
          );
        })
        .finally(() => settleSpan.end());
    });

    return next();
  };
}
