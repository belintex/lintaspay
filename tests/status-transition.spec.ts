import { describe, expect, it } from 'vitest';
import { Actor } from '../src/domain/entities/actor.entity';
import {
  assertRequestedStatusAllowed,
  assertTransitionAllowed,
} from '../src/domain/services/status-transition';
import { DisbursementUseCase } from '../src/domain/usecases/disbursement.usecase';
import { HTTP_STATUS } from '../src/shared/common/response';
import { DISBURSEMENT_STATUS, ERROR_CODES, ROLES } from '../src/shared/constant/strings';
import { FakeAuditRecorder } from './fakes/audit-recorder.fake';
import {
  fakeDisbursementId,
  FakeDisbursementRepository,
  makeDisbursement,
} from './fakes/disbursement.repository.fake';
import { testSpan } from './helpers/span';

const admin: Actor = { id: 'user-admin', username: 'admin', role: ROLES.ADMIN };

function caught(fn: () => unknown): { code: number; message: string; errorCode?: string } {
  try {
    fn();
  } catch (err) {
    return err as { code: number; message: string; errorCode?: string };
  }
  throw new Error('expected the call to throw');
}

async function caughtAsync(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (err) {
    return err as { code: number; message: string; errorCode?: string };
  }
  throw new Error('expected the call to reject');
}

describe('assertRequestedStatusAllowed', () => {
  it('accepts the two decisions an admin may make', () => {
    expect(assertRequestedStatusAllowed('APPROVED')).toBe('APPROVED');
    expect(assertRequestedStatusAllowed('REJECTED')).toBe('REJECTED');
  });

  it('refuses to move a disbursement back to PENDING', () => {
    expect(caught(() => assertRequestedStatusAllowed('PENDING')).code).toBe(
      HTTP_STATUS.BAD_REQUEST,
    );
  });

  it('refuses unknown, lowercase and non string statuses', () => {
    expect(caught(() => assertRequestedStatusAllowed('CANCELLED')).code).toBe(
      HTTP_STATUS.BAD_REQUEST,
    );
    expect(caught(() => assertRequestedStatusAllowed('approved')).code).toBe(
      HTTP_STATUS.BAD_REQUEST,
    );
    expect(caught(() => assertRequestedStatusAllowed(null)).code).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(caught(() => assertRequestedStatusAllowed(42)).code).toBe(HTTP_STATUS.BAD_REQUEST);
  });
});

describe('assertTransitionAllowed', () => {
  it('allows both decisions out of PENDING', () => {
    expect(() => assertTransitionAllowed('PENDING', 'APPROVED')).not.toThrow();
    expect(() => assertTransitionAllowed('PENDING', 'REJECTED')).not.toThrow();
  });

  it('rejects any transition out of a final status', () => {
    for (const current of ['APPROVED', 'REJECTED'] as const) {
      for (const next of ['APPROVED', 'REJECTED'] as const) {
        const err = caught(() => assertTransitionAllowed(current, next));
        expect(err.code).toBe(HTTP_STATUS.CONFLICT);
        expect(err.errorCode).toBe(ERROR_CODES.DISBURSEMENT_ALREADY_FINALIZED);
      }
    }
  });

  it('treats re-applying the same status as a conflict, not a no-op', () => {
    // Approving twice must not look successful to the second admin.
    expect(caught(() => assertTransitionAllowed('APPROVED', 'APPROVED')).code).toBe(
      HTTP_STATUS.CONFLICT,
    );
  });
});

describe('DisbursementUseCase.UpdateStatus', () => {
  function build(seed = [makeDisbursement()]) {
    const repo = new FakeDisbursementRepository(seed);
    const audit = new FakeAuditRecorder();
    return { repo, audit, usecase: new DisbursementUseCase(repo, audit), id: seed[0].id };
  }

  it('approves a pending disbursement and records who did it', async () => {
    const { usecase, id, audit } = build();

    const result = await usecase.UpdateStatus(testSpan, admin, id, {
      status: DISBURSEMENT_STATUS.APPROVED,
      note: 'verified',
    });

    expect(result.status).toBe('APPROVED');
    expect(result.approved_by).toBe('admin');
    expect(audit.entries).toHaveLength(1);
    expect(audit.entries[0].action).toBe('status_changed');
    expect(audit.entries[0].before).toMatchObject({ status: 'PENDING' });
    expect(audit.entries[0].after).toMatchObject({ status: 'APPROVED' });
  });

  it('returns 409 when the disbursement is already final', async () => {
    const { usecase, id } = build([makeDisbursement({ status: DISBURSEMENT_STATUS.APPROVED })]);

    const err = await caughtAsync(() =>
      usecase.UpdateStatus(testSpan, admin, id, { status: DISBURSEMENT_STATUS.REJECTED }),
    );

    expect(err.code).toBe(HTTP_STATUS.CONFLICT);
    expect(err.errorCode).toBe(ERROR_CODES.DISBURSEMENT_ALREADY_FINALIZED);
  });

  it('returns 409 to the request that lost the row lock', async () => {
    // The repository reports that a concurrent transaction finalized the row
    // first, which is exactly what SELECT ... FOR UPDATE surfaces in production.
    const { usecase, repo, audit, id } = build();
    repo.simulateLostRace = true;

    const err = await caughtAsync(() =>
      usecase.UpdateStatus(testSpan, admin, id, { status: DISBURSEMENT_STATUS.APPROVED }),
    );

    expect(err.code).toBe(HTTP_STATUS.CONFLICT);
    expect(audit.entries).toHaveLength(0);
  });

  it('does not write an audit entry when the transition is refused', async () => {
    const { usecase, audit, id } = build([
      makeDisbursement({ status: DISBURSEMENT_STATUS.REJECTED }),
    ]);

    await caughtAsync(() =>
      usecase.UpdateStatus(testSpan, admin, id, { status: DISBURSEMENT_STATUS.APPROVED }),
    );

    expect(audit.entries).toHaveLength(0);
  });

  it('rejects an illegal target status before touching the repository', async () => {
    const { usecase, repo, id } = build();

    const err = await caughtAsync(() =>
      usecase.UpdateStatus(testSpan, admin, id, { status: 'PENDING' as never }),
    );

    expect(err.code).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(repo.rows.get(id)?.status).toBe('PENDING');
  });

  it('returns 404 for an unknown id', async () => {
    const { usecase } = build();

    const err = await caughtAsync(() =>
      usecase.UpdateStatus(testSpan, admin, fakeDisbursementId(999999), {
        status: DISBURSEMENT_STATUS.APPROVED,
      }),
    );

    expect(err.code).toBe(HTTP_STATUS.NOT_FOUND);
  });

  it('returns 404 for a soft deleted disbursement', async () => {
    const { usecase, id, repo } = build();
    await repo.SoftDelete(testSpan, id);

    const err = await caughtAsync(() =>
      usecase.UpdateStatus(testSpan, admin, id, { status: DISBURSEMENT_STATUS.APPROVED }),
    );

    expect(err.code).toBe(HTTP_STATUS.NOT_FOUND);
  });
});

describe('DisbursementUseCase.Delete', () => {
  it('soft deletes a pending disbursement without removing the row', async () => {
    const seed = makeDisbursement();
    const repo = new FakeDisbursementRepository([seed]);
    const audit = new FakeAuditRecorder();
    const usecase = new DisbursementUseCase(repo, audit);

    await usecase.Delete(testSpan, { id: 'u', username: 'superadmin', role: ROLES.SUPERADMIN }, seed.id);

    expect(repo.rows.get(seed.id)?.deletedAt).toBeInstanceOf(Date);
    expect(await repo.FindById(testSpan, seed.id)).toBeNull();
    expect(audit.entries[0].action).toBe('deleted');
  });

  it('refuses to delete a disbursement that is no longer pending', async () => {
    const seed = makeDisbursement({ status: DISBURSEMENT_STATUS.APPROVED });
    const repo = new FakeDisbursementRepository([seed]);
    const usecase = new DisbursementUseCase(repo, new FakeAuditRecorder());

    const err = await caughtAsync(() =>
      usecase.Delete(testSpan, { id: 'u', username: 'superadmin', role: ROLES.SUPERADMIN }, seed.id),
    );

    expect(err.code).toBe(HTTP_STATUS.CONFLICT);
    expect(err.errorCode).toBe(ERROR_CODES.DISBURSEMENT_NOT_PENDING);
    expect(repo.rows.get(seed.id)?.deletedAt).toBeNull();
  });
});
