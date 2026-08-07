import { describe, expect, it } from 'vitest';
import { Actor } from '../src/domain/entities/actor.entity';
import { buildPaginationMeta } from '../src/domain/entities/pagination.entity';
import { DisbursementUseCase } from '../src/domain/usecases/disbursement.usecase';
import { HTTP_STATUS } from '../src/shared/common/response';
import { DISBURSEMENT_STATUS, ROLES } from '../src/shared/constant/strings';
import { listDisbursementsSchema } from '../src/shared/validation/schemas';
import { FakeAuditRecorder } from './fakes/audit-recorder.fake';
import { FakeDisbursementRepository, makeDisbursement } from './fakes/disbursement.repository.fake';
import { testSpan } from './helpers/span';

const operator: Actor = { id: 'user-operator', username: 'operator', role: ROLES.OPERATOR };

describe('buildPaginationMeta', () => {
  it('rounds the page count up for a partial last page', () => {
    expect(buildPaginationMeta(1, 20, 284)).toEqual({
      page: 1,
      limit: 20,
      total: 284,
      total_pages: 15,
    });
  });

  it('reports zero pages for an empty result rather than one empty page', () => {
    expect(buildPaginationMeta(1, 20, 0).total_pages).toBe(0);
  });

  it('reports a single page when the total exactly fills it', () => {
    expect(buildPaginationMeta(1, 20, 20).total_pages).toBe(1);
  });
});

describe('list query parsing', () => {
  it('applies the documented defaults', () => {
    const parsed = listDisbursementsSchema.parse({});
    expect(parsed).toMatchObject({ page: 1, limit: 20, sort_by: 'created_at', sort_order: 'desc' });
  });

  it('coerces numeric strings coming from the query string', () => {
    expect(listDisbursementsSchema.parse({ page: '3', limit: '50' })).toMatchObject({
      page: 3,
      limit: 50,
    });
  });

  it('refuses a limit above the maximum instead of silently clamping it', () => {
    // Silently clamping would make a client believe it received every row.
    expect(listDisbursementsSchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(listDisbursementsSchema.safeParse({ limit: '100' }).success).toBe(true);
  });

  it('refuses page zero and negative pages', () => {
    expect(listDisbursementsSchema.safeParse({ page: '0' }).success).toBe(false);
    expect(listDisbursementsSchema.safeParse({ page: '-1' }).success).toBe(false);
  });

  it('makes date_to inclusive of the whole day', () => {
    const parsed = listDisbursementsSchema.parse({ date_from: '2026-01-01', date_to: '2026-01-31' });
    expect(parsed.date_from?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(parsed.date_to?.toISOString()).toBe('2026-01-31T23:59:59.999Z');
  });

  it('refuses an inverted date range and a malformed date', () => {
    expect(
      listDisbursementsSchema.safeParse({ date_from: '2026-02-01', date_to: '2026-01-01' }).success,
    ).toBe(false);
    expect(listDisbursementsSchema.safeParse({ date_from: '01-02-2026' }).success).toBe(false);
  });

  it('refuses an unknown status or sort field', () => {
    expect(listDisbursementsSchema.safeParse({ status: 'CANCELLED' }).success).toBe(false);
    expect(listDisbursementsSchema.safeParse({ sort_by: 'recipient_name' }).success).toBe(false);
  });
});

describe('DisbursementUseCase.Create', () => {
  function build() {
    const repo = new FakeDisbursementRepository();
    const audit = new FakeAuditRecorder();
    return { repo, audit, usecase: new DisbursementUseCase(repo, audit) };
  }

  it('starts every disbursement as PENDING with the fee derived from the amount', async () => {
    const { usecase } = build();

    const created = await usecase.Create(testSpan, operator, {
      recipient_name: 'Budi Santoso',
      account_number: '1234567890',
      bank_code: 'BCA',
      amount: 5_000_000,
    });

    expect(created.status).toBe(DISBURSEMENT_STATUS.PENDING);
    expect(created.admin_fee).toBe(5_000);
    expect(created.total_amount).toBe(5_005_000);
  });

  it('does not persist anything when the amount is invalid', async () => {
    const { usecase, repo, audit } = build();

    await expect(
      usecase.Create(testSpan, operator, {
        recipient_name: 'Budi',
        account_number: '1',
        bank_code: 'BCA',
        amount: 9_999,
      }),
    ).rejects.toMatchObject({ code: HTTP_STATUS.BAD_REQUEST });

    expect(repo.rows.size).toBe(0);
    expect(audit.entries).toHaveLength(0);
  });
});

describe('DisbursementUseCase.CreateBatch', () => {
  it('keeps the valid items when one of them is rejected', async () => {
    const repo = new FakeDisbursementRepository();
    const usecase = new DisbursementUseCase(repo, new FakeAuditRecorder());

    const results = await usecase.CreateBatch(testSpan, operator, [
      { recipient_name: 'Valid', account_number: '1', bank_code: 'BCA', amount: 50_000 },
      { recipient_name: 'Invalid', account_number: '2', bank_code: 'BCA', amount: 100 },
      { recipient_name: 'Valid too', account_number: '3', bank_code: 'BNI', amount: 60_000 },
    ]);

    expect(results.map((item) => item.success)).toEqual([true, false, true]);
    expect(results[1]).toMatchObject({ index: 1, success: false });
    expect(repo.rows.size).toBe(2);
  });

  it('refuses a batch larger than the configured maximum', async () => {
    const usecase = new DisbursementUseCase(
      new FakeDisbursementRepository(),
      new FakeAuditRecorder(),
    );
    const items = Array.from({ length: 51 }, (_, i) => ({
      recipient_name: `R${i}`,
      account_number: `${i}`,
      bank_code: 'BCA',
      amount: 50_000,
    }));

    await expect(usecase.CreateBatch(testSpan, operator, items)).rejects.toMatchObject({
      code: HTTP_STATUS.UNPROCESSABLE_ENTITY,
    });
  });
});

describe('DisbursementUseCase.List', () => {
  it('hides soft deleted rows and reports the surviving total', async () => {
    const alive = makeDisbursement({ recipientName: 'Budi Santoso' });
    const gone = makeDisbursement({ recipientName: 'Deleted Person' });
    const repo = new FakeDisbursementRepository([alive, gone]);
    await repo.SoftDelete(testSpan, gone.id);
    const usecase = new DisbursementUseCase(repo, new FakeAuditRecorder());

    const result = await usecase.List(testSpan, {
      page: 1,
      limit: 20,
      sort_by: 'created_at',
      sort_order: 'desc',
    });

    expect(result.meta.total).toBe(1);
    expect(result.data.map((row) => row.recipient_name)).toEqual(['Budi Santoso']);
  });
});
