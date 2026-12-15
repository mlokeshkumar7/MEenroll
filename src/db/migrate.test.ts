import { describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { AppDB } from './db';

const NAME = 'ME_Customer_Enrolment_DB';

/** Builds a database exactly as the Phase 5 app (schema version 1) created it. */
async function makePhase5Db() {
  await Dexie.delete(NAME);
  const old = new Dexie(NAME);
  old.version(1).stores({
    customers: '++id, &recordNumber, status, categoryId, legalName, tradeName, gstin, iec, mobile, createdAt, updatedAt, agreementEnd, followUpDate',
    categories: '++id, name',
    templates: '++id, code, type, status',
    documentRules: '++id, categoryId, templateId, [categoryId+templateId], sortOrder',
    settings: 'id',
    activityLog: '++id, customerId, at',
  });
  await old.open();
  const docx = new Uint8Array([80, 75, 3, 4, 1, 2, 3]).buffer;
  const cDirect = await old.table('categories').add({ name: 'Direct Exporter', description: '', customFields: [] });
  const cOther = await old.table('categories').add({ name: 'Other', description: '', customFields: [] });
  const t1 = await old.table('templates').add({ name: 'App', code: 'APP-02', type: 'docx', docxBlob: docx, htmlContent: null, status: 'Active', builtIn: true, description: '', updatedAt: 'x', starterVersion: 2, customised: true });
  const t2 = await old.table('templates').add({ name: 'KYC', code: 'KYC-01', type: 'html', docxBlob: null, htmlContent: '<p>mine</p>', status: 'Archived', builtIn: true, description: '', updatedAt: 'x' });
  // the ME kept only two rules for Direct Exporter and changed APP-02 to Optional
  await old.table('documentRules').bulkAdd([
    { categoryId: cDirect, templateId: t1, isMandatory: false, sortOrder: 1 },
    { categoryId: cDirect, templateId: t2, isMandatory: true, sortOrder: 2 },
  ]);
  await old.table('customers').add({ recordNumber: 'CUST-2026-0001', legalName: 'Raydiant', status: 'Draft', categoryId: cOther, gstin: '', iec: '', mobile: '', createdAt: 'a', updatedAt: 'b', agreementEnd: null, followUpDate: null });
  await old.table('settings').put({ id: 1, meName: 'A. Kumar', nextRefSequence: 7, refPrefix: 'IBC/', fieldConfig: { pan: { required: false } }, kycItems: [] });
  old.close();
  return { cDirect, cOther, t1, t2 };
}

describe('Dexie v1 → v2 migration (from a Phase 5 database)', () => {
  it('keeps every existing template, rule, customer, setting and the customised flag', async () => {
    const ids = await makePhase5Db();
    const db2 = new AppDB();
    await db2.open();
    expect(db2.verno).toBe(2);

    const tpls = await db2.templates.toArray();
    expect(tpls.map((t) => [t.code, t.status, t.customised, t.starterVersion])).toEqual([['APP-02', 'Active', true, 2], ['KYC-01', 'Archived', undefined, undefined]]);
    expect(new Uint8Array(tpls[0].docxBlob as ArrayBuffer)).toEqual(new Uint8Array([80, 75, 3, 4, 1, 2, 3]));
    expect(tpls[1].htmlContent).toBe('<p>mine</p>');

    const rules = await db2.documentRules.toArray();
    expect(rules.map((r) => [r.categoryId, r.templateId, r.isMandatory, r.sortOrder])).toEqual([[ids.cDirect, ids.t1, false, 1], [ids.cDirect, ids.t2, true, 2]]);

    expect((await db2.customers.toArray()).map((c) => c.recordNumber)).toEqual(['CUST-2026-0001']);
    const s = await db2.settings.get(1);
    expect(s?.meName).toBe('A. Kumar');
    expect(s?.nextRefSequence).toBe(7);
    expect(s?.fieldConfig).toEqual({ pan: { required: false } });
    db2.close();
  });

  it('records old rules AND the rules the ME had removed as already applied, so an update cannot bring them back', async () => {
    await makePhase5Db();
    const db2 = new AppDB();
    await db2.open();
    const keys = (await db2.appliedRules.toArray()).map((r) => r.key).sort();
    // Direct Exporter had 7 shipped rules (the ME kept 2) and Other had 3: all 10 are "applied".
    expect(keys).toEqual([
      'AGR-01@Direct Exporter', 'AGR-02@Direct Exporter', 'ANX-01@Direct Exporter', 'APP-01@Other', 'APP-02@Direct Exporter',
      'KYC-01@Direct Exporter', 'KYC-01@Other', 'UND-01@Direct Exporter', 'UND-01@Other', 'UND-02@Direct Exporter',
    ].sort());
    expect(await db2.issuedDocuments.count()).toBe(0);
    db2.close();
  });
});
