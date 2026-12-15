// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { blankCustomer, db, DEFAULT_SETTINGS } from '../db/db';
import { buildBackup, parseBackup, restoreBackup } from './backup';
import { hashBytes, syncForms, type FileLoader, type ManifestForm } from './formSync';
import { renderHtml, sampleData, sanitizeHtml } from './docgen';
import { makeDocx } from '../test/docxFixture';

const V1 = makeDocx(['a {{legal_name}}']).slice().buffer as ArrayBuffer;

async function populate() {
  const cat = await db.categories.add({ name: 'Direct Exporter', description: '', customFields: [] });
  const t = await db.templates.add({ name: 'App', code: 'APP-02', type: 'docx', docxBlob: V1, htmlContent: null, status: 'Active', builtIn: true, description: '', updatedAt: 'x', manifestHash: 'abc', customised: true, previousDocx: V1, previousHash: 'old' });
  await db.documentRules.add({ categoryId: cat, templateId: t, isMandatory: false, sortOrder: 1 });
  await db.appliedRules.bulkAdd([{ key: 'APP-02@Direct Exporter', at: 'x' }, { key: 'AGR-01@Direct Exporter', at: 'x' }]);
  const c = await db.customers.add(blankCustomer('CUST-2026-0001', { legalName: 'Raydiant', categoryId: cat }));
  await db.issuedDocuments.add({ customerId: c, code: 'APP-02', number: 'IBC/0001', documentDate: '2026-12-13', issuedAt: 'x' });
  return { cat, t, c };
}
beforeEach(async () => { await db.delete(); await db.open(); await db.settings.put({ ...DEFAULT_SETTINGS }); });

describe('backup schema 2', () => {
  it('round-trips applied rules, issued numbers and the customised/hash flags (but not the local Undo copy)', async () => {
    await populate();
    const file = JSON.stringify(await buildBackup());
    const parsed = parseBackup(file);
    expect(parsed.ok).toBe(true); if (!parsed.ok) return;
    expect(parsed.data.schemaVersion).toBe(2);
    await db.delete(); await db.open();
    await restoreBackup(parsed.data, 'replace');
    const t = (await db.templates.toArray())[0];
    expect([t.manifestHash, t.customised, t.previousDocx]).toEqual(['abc', true, undefined]);
    expect((await db.appliedRules.toArray()).map((a) => a.key).sort()).toEqual(['AGR-01@Direct Exporter', 'APP-02@Direct Exporter']);
    expect((await db.issuedDocuments.toArray()).map((d) => [d.code, d.number])).toEqual([['APP-02', 'IBC/0001']]);
  });
});

describe('restoring an older (schema 1) backup', () => {
  it('(GUARD) treats the standard rules as already applied, so a later sync cannot re-add a rule the ME had removed', async () => {
    await populate(); // APP-02 is the only rule on Direct Exporter; the ME had removed the other six
    const b = await buildBackup();
    const old = { ...b, schemaVersion: 1 } as Record<string, unknown>; delete old.appliedRules; delete old.issuedDocuments;
    const parsed = parseBackup(JSON.stringify(old));
    expect(parsed.ok && parsed.data.schemaVersion).toBe(1);
    if (!parsed.ok) return;
    await db.delete(); await db.open();
    await restoreBackup(parsed.data, 'replace');
    expect((await db.appliedRules.toArray()).map((a) => a.key)).toContain('AGR-01@Direct Exporter'); // legacy rule, removed by the ME
    // an app update now ships AGR-01 for Direct Exporter: it is created as a form but its rule is NOT re-added
    const body = makeDocx(['agr']).slice().buffer as ArrayBuffer;
    const form: ManifestForm = { code: 'AGR-01', name: 'Agr', file: 'agr.docx', type: 'docx', description: '', version: await hashBytes(body), categories: [{ name: 'Direct Exporter', mandatory: true, order: 2 }] };
    const load: FileLoader = async () => body;
    const r = await syncForms({ schema: 1, forms: [form] }, load);
    expect(r.installed).toEqual(['AGR-01']);
    expect(r.rulesAdded).toEqual([]);
    expect(await db.documentRules.count()).toBe(1);
  });
});

describe('merge restore', () => {
  it('brings issued numbers across for new customers and refuses a number another customer already holds', async () => {
    await populate();
    const b = await buildBackup();
    await db.delete(); await db.open(); await db.settings.put({ ...DEFAULT_SETTINGS });
    const other = await db.customers.add(blankCustomer('CUST-2026-0099', { legalName: 'Someone else' }));
    await db.issuedDocuments.add({ customerId: other, code: 'AGR-01', number: 'IBC/0001', documentDate: '2026-01-01', issuedAt: 'x' });
    await restoreBackup(b, 'merge');
    expect((await db.customers.count())).toBe(2);
    const rows = await db.issuedDocuments.toArray();
    expect(rows.filter((r) => r.number === 'IBC/0001').map((r) => r.customerId)).toEqual([other]); // no sharing
  });
});

describe('restored HTML templates are sanitised when shown', () => {
  it('a hostile template inside a backup cannot run script or load remote content', async () => {
    const hostile = '<img src=x onerror=alert(1)><a href="jav&#9;ascript:alert(1)">x</a><style>@import url(https://evil.example/a.css)</style><p>{{legal_name}}</p>';
    await populate();
    const b = await buildBackup();
    b.templates.push({ id: 99, code: 'EVIL-01', name: 'Evil', type: 'html', status: 'Active', builtIn: false, description: '', updatedAt: 'x', htmlContent: hostile, docxBase64: null });
    const parsed = parseBackup(JSON.stringify(b));
    expect(parsed.ok).toBe(true); if (!parsed.ok) return;
    await db.delete(); await db.open();
    await restoreBackup(parsed.data, 'replace');
    const t = (await db.templates.where('code').equals('EVIL-01').first())!;
    const shown = sanitizeHtml(renderHtml(t.htmlContent!, sampleData()));
    expect(shown).not.toMatch(/onerror|javascript|jav\sascript|evil\.example|@import/i);
    expect(shown).toContain('<p>');
  });
});
