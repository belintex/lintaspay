import { Span } from '@opentelemetry/api';
import {
  ClientMetadata,
  LoginRequest,
  LoginResponse,
  LogoutRequest,
  RefreshRequest,
  TokenPair,
} from '../entities/auth.entity';

export interface AuthPort {
  Login(span: Span, input: LoginRequest, meta: ClientMetadata): Promise<LoginResponse>;
  Refresh(span: Span, input: RefreshRequest, meta: ClientMetadata): Promise<TokenPair>;
  Logout(span: Span, input: LogoutRequest): Promise<{ message: string }>;
}
