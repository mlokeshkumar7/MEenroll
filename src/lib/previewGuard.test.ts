import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_SETTINGS, issueNumber, previewNumber } from '../db/db';

beforeEach(async () => { await db.delete(); await db.open(); await db.settings.put({ ...DEFAULT_SETTINGS, refPrefix: 'R/', nextRefSequence: 12 }); });

describe('(GUARD) previews never consume a number', () => {
  it('previewNumber can be called any number of times without moving the counter or recording anything', async () => {
    const a = await previewNumber(1, ['APP-02']);
    const b = await previewNumber(1, ['APP-02']);
    const c = await previewNumber(2, ['APP-02', 'AGR-01'], { forceNew: true });
    expect([a.number, b.number, c.number]).toEqual(['R/0012', 'R/0012', 'R/0012']);
    expect((await db.settings.get(1))!.nextRefSequence).toBe(12);
    expect(await db.issuedDocuments.count()).toBe(0);
  });

  it('the preview shows the number already issued to this customer, and the next one for a new customer, without changing anything', async () => {
    await issueNumber({ customerId: 1, codes: ['APP-02'], documentDate: '2026-12-14' });
    expect(await previewNumber(1, ['APP-02'])).toEqual({ number: 'R/0012', reused: true });
    expect(await previewNumber(2, ['APP-02'])).toEqual({ number: 'R/0013', reused: false });
    expect(await previewNumber(1, ['APP-02'], { forceNew: true })).toEqual({ number: 'R/0013', reused: false });
    expect((await db.settings.get(1))!.nextRefSequence).toBe(13);
    expect(await db.issuedDocuments.count()).toBe(1);
  });

  it('a preview agrees with what issueNumber then hands out', async () => {
    const p = await previewNumber(7, ['AGR-01']);
    const r = await issueNumber({ customerId: 7, codes: ['AGR-01'], documentDate: '2026-12-14' });
    expect(r.number).toBe(p.number);
  });
});
