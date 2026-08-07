import { z } from 'zod';
import {
  DISBURSEMENT_STATUS,
  FINAL_STATUSES,
  PAGINATION,
  SORT_ORDERS,
  SORTABLE_DISBURSEMENT_FIELDS,
  AUDIT_ACTIONS,
} from '../constant/strings';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` interpreted in UTC; `endOfDay` makes `date_to` inclusive. */
function dateOnly(endOfDay = false) {
  return z
    .string()
    .regex(DATE_ONLY, 'must be formatted as YYYY-MM-DD')
    .transform((value, ctx) => {
      const parsed = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
      if (Number.isNaN(parsed.getTime())) {
        ctx.addIssue({ code: 'custom', message: 'is not a valid calendar date' });
        return z.NEVER;
      }
      return parsed;
    });
}

const pageQuery = z.coerce.number().int().min(1).default(PAGINATION.DEFAULT_PAGE);
const limitQuery = z.coerce
  .number()
  .int()
  .min(1)
  .max(PAGINATION.MAX_LIMIT)
  .default(PAGINATION.DEFAULT_LIMIT);

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(50),
  password: z.string().min(1).max(200),
});

export const refreshSchema = z.object({
  refresh_token: z.string().min(1).max(500),
});

export const logoutSchema = refreshSchema;

export const createDisbursementSchema = z.object({
  recipient_name: z.string().trim().min(1).max(150),
  account_number: z
    .string()
    .trim()
    .min(1)
    .max(34)
    .regex(/^[0-9A-Za-z-]+$/, 'may only contain letters, digits and dashes'),
  bank_code: z.string().trim().min(1).max(20).toUpperCase(),
  // Kept loose on purpose: the business rules (integer, minimum, tiering) live in
  // the domain service so they are unit tested independently of the transport.
  amount: z.number(),
  note: z.string().trim().max(500).nullish(),
});

export const batchDisbursementSchema = z.object({
  items: z.array(createDisbursementSchema).min(1),
});

export const updateStatusSchema = z.object({
  status: z.enum(FINAL_STATUSES as [string, ...string[]]),
  note: z.string().trim().max(500).nullish(),
});

export const listDisbursementsSchema = z
  .object({
    page: pageQuery,
    limit: limitQuery,
    search: z.string().trim().min(1).max(150).optional(),
    status: z.enum([
      DISBURSEMENT_STATUS.PENDING,
      DISBURSEMENT_STATUS.APPROVED,
      DISBURSEMENT_STATUS.REJECTED,
    ]).optional(),
    date_from: dateOnly().optional(),
    date_to: dateOnly(true).optional(),
    sort_by: z.enum(SORTABLE_DISBURSEMENT_FIELDS).default('created_at'),
    sort_order: z.enum(SORT_ORDERS).default('desc'),
  })
  .refine((q) => !q.date_from || !q.date_to || q.date_from <= q.date_to, {
    message: 'date_from must not be after date_to',
    path: ['date_from'],
  });

export const listAuditLogsSchema = z
  .object({
    page: pageQuery,
    limit: limitQuery,
    // `entity_id` is compared against a uuid column: rejecting a malformed value here
    // turns what would be a Postgres cast error into a plain validation response.
    entity_id: z.uuid('must be a valid UUID').optional(),
    action: z
      .enum([AUDIT_ACTIONS.CREATED, AUDIT_ACTIONS.STATUS_CHANGED, AUDIT_ACTIONS.DELETED])
      .optional(),
    date_from: dateOnly().optional(),
    date_to: dateOnly(true).optional(),
  })
  .refine((q) => !q.date_from || !q.date_to || q.date_from <= q.date_to, {
    message: 'date_from must not be after date_to',
    path: ['date_from'],
  });

export const disbursementIdSchema = z.object({
  id: z.uuid('must be a valid UUID'),
});
