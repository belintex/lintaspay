import { Actor } from '../../domain/entities/actor.entity';
import { RequestContext } from '../../infrastructure/logger';
import { APIResponseInterface } from '../common/response';

declare global {
  namespace Express {
    interface Request {
      context: RequestContext;
      /** Set by `authenticateJWT`; absent on public routes. */
      actor?: Actor;
    }
    interface Response {
      rest: APIResponseInterface;
    }
  }
}

export {};
