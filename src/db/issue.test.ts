import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_SETTINGS, existingNumber, formatReference, issueNumber, saveSettings } from './db';

const base = { documentDate: '2026-12-13' };

beforeEach(async () => {
  await db.delete(); await db.open();
  await db.settings.put({ ...DEFAULT_SETTINGS, refPrefix: 'IBC/ME/2026-27/', nextRefSequence: 5 });
});

describe('formatReference (used by every preview)', () => {
  it('(GUARD) only formats: it never moves the counter', async () => {
    const s = (await db.settings.get(1))!;
    expect(formatReference(s)).toBe('IBC/ME/2026-27/0005');
    expect(formatReference(s)).toBe('IBC/ME/2026-27/0005');
    expect((await db.settings.get(1))!.nextRefSequence).toBe(5);
    expect(await db.issuedDocuments.count()).toBe(0);
  });
});

describe('issueNumber', () => {
  it('issues the next number, advances the counter and stores one row per form', async () => {
    const r = await issueNumber({ customerId: 1, codes: ['APP-02', 'AGR-01'], ...base });
    expect(r).toEqual({ number: 'IBC/ME/2026-27/0005', reused: false, consumed: true });
    expect((await db.settings.get(1))!.nextRefSequence).toBe(6);
    const rows = await db.issuedDocuments.toArray();
    expect(rows.map((x) => [x.customerId, x.code, x.number, x.documentDate])).toEqual([[1, 'APP-02', 'IBC/ME/2026-27/0005', '2026-12-13'], [1, 'AGR-01', 'IBC/ME/2026-27/0005', '2026-12-13']]);
  });

  it('reuses the same number when the same customer regenerates the same forms', async () => {
    await issueNumber({ customerId: 1, codes: ['APP-02', 'AGR-01'], ...base });
    const again = await issueNumber({ customerId: 1, codes: ['APP-02', 'AGR-01'], ...base });
    expect(again).toEqual({ number: 'IBC/ME/2026-27/0005', reused: true, consumed: false });
    expect((await db.settings.get(1))!.nextRefSequence).toBe(6);
    expect(await db.issuedDocuments.count()).toBe(2); // no duplicate rows
  });

  it('issues a new number when asked ("Use a new number")', async () => {
    await issueNumber({ customerId: 1, codes: ['APP-02'], ...base });
    const fresh = await issueNumber({ customerId: 1, codes: ['APP-02'], forceNew: true, ...base });
    expect(fresh.number).toBe('IBC/ME/2026-27/0006');
    expect(await existingNumber(1, ['APP-02'])).toBe('IBC/ME/2026-27/0006');
  });

  it('(GUARD) two different customers never get the same number', async () => {
    const a = await issueNumber({ customerId: 1, codes: ['APP-02'], ...base });
    const b = await issueNumber({ customerId: 2, codes: ['APP-02'], ...base });
    expect(a.number).toBe('IBC/ME/2026-27/0005');
    expect(b.number).toBe('IBC/ME/2026-27/0006');
  });

  it('(GUARD) the counter skips a number that is already held (for example one restored from a backup)', async () => {
    await db.issuedDocuments.add({ customerId: 9, code: 'APP-02', number: 'IBC/ME/2026-27/0005', documentDate: '2026-01-01', issuedAt: 'x' });
    const r = await issueNumber({ customerId: 1, codes: ['APP-02'], ...base });
    expect(r.number).toBe('IBC/ME/2026-27/0006');
    expect((await db.settings.get(1))!.nextRefSequence).toBe(7);
  });

  it('refuses a typed number that belongs to another customer, and leaves the counter alone', async () => {
    await issueNumber({ customerId: 1, codes: ['APP-02'], ...base });
    await expect(issueNumber({ customerId: 2, codes: ['APP-02'], manualRef: 'IBC/ME/2026-27/0005', ...base })).rejects.toThrow(/already issued to another customer/);
    expect((await db.settings.get(1))!.nextRefSequence).toBe(6);
  });

  it('a typed number is stored but does not use up the counter', async () => {
    const r = await issueNumber({ customerId: 3, codes: ['AGR-01'], manualRef: 'SPECIAL/1', ...base });
    expect(r).toMatchObject({ number: 'SPECIAL/1', consumed: false });
    expect((await db.settings.get(1))!.nextRefSequence).toBe(5);
  });

  it('a different form set with no overlap gets its own new number', async () => {
    await issueNumber({ customerId: 1, codes: ['APP-02'], ...base });
    const r = await issueNumber({ customerId: 1, codes: ['DDP-01'], ...base });
    expect(r.number).toBe('IBC/ME/2026-27/0006');
  });

  it('saveSettings keeps working with the counter', async () => {
    await saveSettings({ nextRefSequence: 40 });
    expect((await issueNumber({ customerId: 1, codes: ['APP-02'], ...base })).number).toBe('IBC/ME/2026-27/0040');
  });
});
