import { Span } from '@opentelemetry/api';
import { and, eq } from 'drizzle-orm';
import { UserPermissionCode } from '../../../domain/entities/permission.entity';
import { PermissionRepositoryDatabase } from '../../../domain/ports/repository/permission.repository';
import { db as defaultDb, Database } from '../../../infrastructure/database/client';
import telemetry from '../../../infrastructure/telemetry';
import { permissions, rolePermissions, roles, userRoles } from './schema';

export class PermissionDB implements PermissionRepositoryDatabase {
  constructor(private readonly db: Database = defaultDb) {}

  async GetPermissionsByUserId(sp: Span, userId: string): Promise<UserPermissionCode[]> {
    const { span } = telemetry.startChildSpan(sp, 'PermissionDB.GetPermissionsByUserId');
    try {
      telemetry.setLogRequest(span, { userId });

      const response = await this.db
        .select({ code: permissions.code })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
        .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
        .where(and(eq(userRoles.userId, userId), eq(userRoles.isActive, true), eq(roles.isActive, true)));

      telemetry.setLogResponse(span, { count: response.length });
      return response;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }
}

export default PermissionDB;
