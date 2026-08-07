import { Role } from '../../shared/constant/strings';

/**
 * The authenticated caller, resolved from the access token by the auth middleware.
 * Usecases depend on this instead of the Express request so the domain layer stays
 * transport agnostic.
 */
export type Actor = {
  id: string;
  username: string;
  role: Role;
};
