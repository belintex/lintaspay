import { Locale } from '../locales';
import { en as authEn } from './auth/en';
import { id as authId } from './auth/id';
import { en as commonEn } from './common/en';
import { id as commonId } from './common/id';
import { en as disbursementEn } from './disbursement/en';
import { id as disbursementId } from './disbursement/id';
import { en as idempotencyEn } from './idempotency/en';
import { id as idempotencyId } from './idempotency/id';
import { en as rbacEn } from './rbac/en';
import { id as rbacId } from './rbac/id';

const enCatalog = { ...commonEn, ...authEn, ...disbursementEn, ...idempotencyEn, ...rbacEn };
const idCatalog = { ...commonId, ...authId, ...disbursementId, ...idempotencyId, ...rbacId };

export type MessageKey = keyof typeof enCatalog;

// The Indonesian catalog is typed against the English one, so a missing or
// misspelled translation is a compile error rather than a silent fallback.
export const catalogs: Record<Locale, Record<MessageKey, string>> = {
  en: enCatalog,
  id: idCatalog,
};

export function isMessageKey(value: string): value is MessageKey {
  return Object.prototype.hasOwnProperty.call(enCatalog, value);
}
