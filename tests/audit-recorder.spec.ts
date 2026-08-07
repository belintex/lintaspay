import { Span } from '@opentelemetry/api';
import { describe, expect, it, vi } from 'vitest';
import { AuditLogRecord, WriteAuditLogInput } from '../src/domain/entities/audit-log.entity';
import { AuditLogRepositoryDatabase } from '../src/domain/ports/repository/audit-log.repository';
import { AuditRecorder } from '../src/domain/services/audit-recorder';
import { DisbursementUseCase } from '../src/domain/usecases/disbursement.usecase';
import { ROLES } from '../src/shared/constant/strings';
import {
  fakeDisbursementId,
  FakeDisbursementRepository,
  makeDisbursement,
} from './fakes/disbursement.repository.fake';
import { testSpan } from './helpers/span';

class BrokenAuditRepository implements AuditLogRepositoryDatabase {
  calls = 0;

  async Write(_span: Span, _input: WriteAuditLogInput): Promise<void> {
    this.calls += 1;
    throw new Error('audit_logs table is unavailable');
  }

  async List(_span: Span): Promise<{ rows: AuditLogRecord[]; total: number }> {
    return { rows: [], total: 0 };
  }
}

class SlowAuditRepository implements AuditLogRepositoryDatabase {
  written: WriteAuditLogInput[] = [];

  async Write(_span: Span, input: WriteAuditLogInput): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 25));
    this.written.push(input);
  }

  async List(_span: Span): Promise<{ rows: AuditLogRecord[]; total: number }> {
    return { rows: [], total: 0 };
  }
}

describe('AuditRecorder', () => {
  it('does not throw when the audit sink is broken', async () => {
    const repo = new BrokenAuditRepository();
    const recorder = new AuditRecorder(repo);

    expect(() =>
      recorder.Record(testSpan, {
        entityType: 'disbursement',
        entityId: fakeDisbursementId(1),
        action: 'created',
        actorId: 'u',
        actor: 'operator',
        before: null,
        after: {},
        requestId: 'req-1',
      }),
    ).not.toThrow();

    await recorder.Flush();
    expect(repo.calls).toBe(1);
  });

  it('returns before the write completes', async () => {
    const repo = new SlowAuditRepository();
    const recorder = new AuditRecorder(repo);

    recorder.Record(testSpan, {
      entityType: 'disbursement',
      entityId: fakeDisbursementId(1),
      action: 'created',
      actorId: 'u',
      actor: 'operator',
      before: null,
      after: {},
      requestId: 'req-1',
    });

    // The caller is not blocked: nothing has been persisted yet.
    expect(repo.written).toHaveLength(0);
    await recorder.Flush();
    expect(repo.written).toHaveLength(1);
  });

  it('lets a status change succeed even though every audit write fails', async () => {
    const seed = makeDisbursement();
    const disbursements = new FakeDisbursementRepository([seed]);
    const auditRepo = new BrokenAuditRepository();
    const recorder = new AuditRecorder(auditRepo);
    const usecase = new DisbursementUseCase(disbursements, recorder);

    const result = await usecase.UpdateStatus(
      testSpan,
      { id: 'user-admin', username: 'admin', role: ROLES.ADMIN },
      seed.id,
      { status: 'APPROVED' },
    );

    await recorder.Flush();
    expect(result.status).toBe('APPROVED');
    expect(disbursements.rows.get(seed.id)?.status).toBe('APPROVED');
    expect(auditRepo.calls).toBe(1);
  });

  it('drains every queued write on flush', async () => {
    const repo = new SlowAuditRepository();
    const recorder = new AuditRecorder(repo);
    const entry = (id: string): WriteAuditLogInput => ({
      entityType: 'disbursement',
      entityId: id,
      action: 'created',
      actorId: 'u',
      actor: 'operator',
      before: null,
      after: {},
      requestId: 'req-1',
    });

    recorder.Record(testSpan, entry(fakeDisbursementId(1)));
    recorder.Record(testSpan, entry(fakeDisbursementId(2)));
    recorder.Record(testSpan, entry(fakeDisbursementId(3)));

    await recorder.Flush();
    expect(repo.written).toHaveLength(3);
  });
});

describe('audit payload', () => {
  it('captures the exact before and after state of a status change', async () => {
    const seed = makeDisbursement();
    const disbursements = new FakeDisbursementRepository([seed]);
    const written: WriteAuditLogInput[] = [];
    const recorder = {
      Record: (_span: Span, input: WriteAuditLogInput) => written.push(input),
      Flush: vi.fn(async () => {}),
    };
    const usecase = new DisbursementUseCase(disbursements, recorder);

    await usecase.UpdateStatus(
      testSpan,
      { id: 'user-admin', username: 'admin', role: ROLES.ADMIN },
      seed.id,
      { status: 'REJECTED', note: 'account mismatch' },
    );

    expect(written[0]).toMatchObject({
      entityId: seed.id,
      action: 'status_changed',
      actor: 'admin',
      before: { status: 'PENDING', approved_by: null },
      after: { status: 'REJECTED', approved_by: 'user-admin', status_note: 'account mismatch' },
    });
  });
});
