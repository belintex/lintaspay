import { AuditAction } from '../../shared/constant/strings';

export type AuditLogRecord = {
  id: string;
  entityType: string;
  entityId: string;
  action: AuditAction;
  actorId: string | null;
  actor: string;
  before: unknown;
  after: unknown;
  requestId: string | null;
  createdAt: Date;
};

export type AuditLogResponse = {
  id: string;
  entity_type: string;
  entity_id: string;
  action: AuditAction;
  actor: string;
  actor_id: string | null;
  before: unknown;
  after: unknown;
  request_id: string | null;
  created_at: string;
};

export type WriteAuditLogInput = {
  entityType: string;
  entityId: string;
  action: AuditAction;
  actorId: string | null;
  actor: string;
  before: unknown;
  after: unknown;
  requestId: string | null;
};

export type ListAuditLogsQuery = {
  page: number;
  limit: number;
  entity_id?: string;
  action?: AuditAction;
  date_from?: Date;
  date_to?: Date;
};
