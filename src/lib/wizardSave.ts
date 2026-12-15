import { computeAgreementEnd } from '../db/db';
import type { Category, Customer } from '../types';

/** A draft can be auto-saved once there is a business name. Completed records are only saved when the ME says so. */
export const canAutosave = (f: Customer): boolean => f.status === 'Draft' && !!(f.legalName.trim() || f.tradeName.trim());

/** The record as it will be stored: names trimmed, only this category's own fields kept, agreement end worked out. */
export function toRecord(f: Customer, status: Customer['status'], cat: Category | undefined, now: string): Customer {
  const dyn = Object.fromEntries((cat?.customFields ?? []).map((cf) => [cf.key, (f.dynamicFields[cf.key] ?? '').trim()]));
  return {
    ...f, status, dynamicFields: dyn, updatedAt: now,
    legalName: f.legalName.trim(), tradeName: f.tradeName.trim(),
    agreementEnd: computeAgreementEnd(f.agreementStart, f.agreementTermYears),
  };
}

/** A string that changes exactly when something the ME typed changes (ignores ids, status and timestamps). */
export function recordSnapshot(f: Customer, cat: Category | undefined): string {
  const { id: _id, recordNumber: _rn, createdAt: _c, updatedAt: _u, status: _s, lastDocGeneratedAt: _l, ...rest } = toRecord(f, f.status, cat, '');
  return JSON.stringify(rest);
}
