import { Span } from '@opentelemetry/api';
import { UserPermissionCode } from '../../entities/permission.entity';

export interface PermissionRepositoryDatabase {
  GetPermissionsByUserId(span: Span, userId: string): Promise<UserPermissionCode[]>;
}
