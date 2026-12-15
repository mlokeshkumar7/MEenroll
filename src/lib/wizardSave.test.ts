import { describe, expect, it } from 'vitest';
import { blankCustomer } from '../db/db';
import { canAutosave, recordSnapshot, toRecord } from './wizardSave';
import type { Category } from '../types';

const cat: Category = { id: 1, name: 'Direct Exporter', description: '', customFields: [{ key: 'natureOfBusiness', label: 'Nature', type: 'text', required: false }] };

describe('wizard saving helpers', () => {
  it('auto-saves only drafts that have a business name', () => {
    expect(canAutosave(blankCustomer('', { legalName: '  ', tradeName: '' }))).toBe(false);
    expect(canAutosave(blankCustomer('', { legalName: 'Raydiant' }))).toBe(true);
    expect(canAutosave(blankCustomer('', { tradeName: 'Ray' }))).toBe(true);
    expect(canAutosave(blankCustomer('X', { legalName: 'Raydiant', status: 'Completed' }))).toBe(false);
  });

  it('the snapshot changes when the ME types, and not when only ids, status or times change', () => {
    const a = blankCustomer('', { legalName: 'Raydiant', mobile: '9876543210' });
    const same = { ...a, id: 5, recordNumber: 'CUST-2026-0005', createdAt: 'x', updatedAt: 'y', status: 'Completed' as const };
    expect(recordSnapshot(same, undefined)).toBe(recordSnapshot(a, undefined));
    expect(recordSnapshot({ ...a, mobile: '9876543211' }, undefined)).not.toBe(recordSnapshot(a, undefined));
  });

  it('trimming a name or a category field does not count as a change; a stray field of another category is ignored', () => {
    const a = blankCustomer('', { legalName: 'Raydiant', dynamicFields: { natureOfBusiness: 'Tea', other: 'junk' } });
    const b = { ...a, legalName: 'Raydiant  ', dynamicFields: { natureOfBusiness: ' Tea ' } };
    expect(recordSnapshot(b, cat)).toBe(recordSnapshot(a, cat));
  });

  it('toRecord stores the trimmed record with the agreement end worked out', () => {
    const r = toRecord(blankCustomer('', { legalName: ' A ', agreementStart: '2026-01-15', agreementTermYears: 2 }), 'Draft', cat, 'NOW');
    expect([r.legalName, r.updatedAt, r.agreementEnd, r.status]).toEqual(['A', 'NOW', '2028-01-14', 'Draft']);
  });
});
