import { beforeEach, describe, expect, it } from 'vitest';
import { db, blankCustomer, DEFAULT_SETTINGS } from '../db/db';
import { hashBytes as nodeHash } from '../../scripts/lib/forms.mjs';
import { hashBytes, syncForms, useNewVersion, keepMine, undoUpdate, formUpdateState, type FileLoader, type Manifest, type ManifestForm } from './formSync';
import { makeDocx } from '../test/docxFixture';

const bytes = (u: Uint8Array) => u.slice().buffer as ArrayBuffer;
const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

/** a "server": file name -> content. The loader reads from it, so a test can publish a new version by changing it. */
function makeServer() {
  const files = new Map<string, ArrayBuffer>();
  const loader: FileLoader & { offline: boolean } = Object.assign(async (f: ManifestForm) => {
    if (loader.offline) throw new Error('offline');
    const b = files.get(f.file); if (!b) throw new Error('404'); return b;
  }, { offline: false });
  return { files, loader };
}
async function entry(code: string, file: string, type: 'docx' | 'html', content: ArrayBuffer, cats: [string, boolean, number][]): Promise<ManifestForm> {
  return { code, name: `Form ${code}`, file, type, description: 'd', version: await hashBytes(content), categories: cats.map(([name, mandatory, order]) => ({ name, mandatory, order })) };
}
const manifestOf = (...forms: ManifestForm[]): Manifest => ({ schema: 1, forms });

const V1 = bytes(makeDocx(['Name {{legal_name}}']));
const V2 = bytes(makeDocx(['Name {{legal_name}} and {{gstin}}']));
const HTML1 = enc('<div>{{legal_name}}</div>');

async function seedCategories() {
  const direct = await db.categories.add({ name: 'Direct Exporter', description: '', customFields: [] });
  const other = await db.categories.add({ name: 'Other', description: '', customFields: [] });
  return { direct, other };
}

beforeEach(async () => { await db.delete(); await db.open(); await db.settings.put({ ...DEFAULT_SETTINGS }); });

describe('hashing', () => {
  it('uses the same rule in the app and in the build script (SHA-256, first 16 hex characters)', async () => {
    const data = new Uint8Array([1, 2, 3, 250]);
    expect(await hashBytes(data)).toBe(nodeHash(data));
    expect(await hashBytes('héllo')).toBe(nodeHash(Buffer.from('héllo', 'utf8')));
    expect(await hashBytes(new Uint8Array(0))).toBe('e3b0c44298fc1c14'); // SHA-256 of nothing
  });
});

describe('syncForms: form missing on the device', () => {
  it('creates the form, installs the file and adds its category rules in manifest order', async () => {
    const { direct, other } = await seedCategories();
    const { files, loader } = makeServer();
    files.set('app.docx', V1); files.set('kyc.html', HTML1);
    const m = manifestOf(
      await entry('APP-02', 'app.docx', 'docx', V1, [['Direct Exporter', true, 1], ['Other', false, 2]]),
      await entry('KYC-01', 'kyc.html', 'html', HTML1, [['Direct Exporter', true, 2]]),
    );
    const r = await syncForms(m, loader);
    expect(r.installed).toEqual(['APP-02', 'KYC-01']);
    const t = await db.templates.toArray();
    expect(t.map((x) => [x.code, x.type, x.builtIn, x.status, x.customised, x.manifestHash === m.forms.find((f) => f.code === x.code)!.version])).toEqual([['APP-02', 'docx', true, 'Active', false, true], ['KYC-01', 'html', true, 'Active', false, true]]);
    expect(new Uint8Array(t[0].docxBlob!)).toEqual(new Uint8Array(V1));
    expect(t[1].htmlContent).toBe('<div>{{legal_name}}</div>');
    const rules = (await db.documentRules.toArray()).map((r) => [r.categoryId, r.templateId, r.isMandatory, r.sortOrder]);
    expect(rules).toEqual([[direct, t[0].id, true, 1], [other, t[0].id, false, 1], [direct, t[1].id, true, 2]]);
    expect((await db.appliedRules.toArray()).map((a) => a.key).sort()).toEqual(['APP-02@Direct Exporter', 'APP-02@Other', 'KYC-01@Direct Exporter']);
  });

  it('skips a category that does not exist on the device and never creates it', async () => {
    await db.categories.add({ name: 'Other', description: '', customFields: [] });
    const { files, loader } = makeServer(); files.set('a.docx', V1);
    const r = await syncForms(manifestOf(await entry('APP-02', 'a.docx', 'docx', V1, [['Direct Exporter', true, 1], ['Other', true, 2]])), loader);
    expect(r.rulesAdded).toEqual(['APP-02@Other']);
    expect((await db.categories.toArray()).map((c) => c.name)).toEqual(['Other']);
  });

  it('matches category names ignoring capitals and spaces', async () => {
    await db.categories.add({ name: ' direct exporter ', description: '', customFields: [] });
    const { files, loader } = makeServer(); files.set('a.docx', V1);
    const r = await syncForms(manifestOf(await entry('APP-02', 'a.docx', 'docx', V1, [['Direct Exporter', true, 1]])), loader);
    expect(r.rulesAdded).toEqual(['APP-02@Direct Exporter']);
  });

  it('is a no-op the second time', async () => {
    await seedCategories();
    const { files, loader } = makeServer(); files.set('a.docx', V1);
    const m = manifestOf(await entry('APP-02', 'a.docx', 'docx', V1, [['Other', true, 1]]));
    await syncForms(m, loader);
    const r2 = await syncForms(m, loader);
    expect(r2).toEqual({ installed: [], updated: [], choice: [], clashes: [], failed: [], rulesAdded: [] });
    expect(await db.templates.count()).toBe(1);
    expect(await db.documentRules.count()).toBe(1);
  });

  it('when the download fails: reports it, adds nothing broken, and succeeds on the next try', async () => {
    await seedCategories();
    const { files, loader } = makeServer(); files.set('a.docx', V1);
    const m = manifestOf(await entry('APP-02', 'a.docx', 'docx', V1, [['Other', true, 1]]));
    loader.offline = true;
    const r1 = await syncForms(m, loader);
    expect(r1.failed).toEqual(['APP-02']);
    expect(await db.templates.count()).toBe(0);
    expect(await db.documentRules.count()).toBe(0);
    expect(await db.appliedRules.count()).toBe(0); // so the rule is still added later
    loader.offline = false;
    const r2 = await syncForms(m, loader);
    expect(r2.installed).toEqual(['APP-02']);
    expect(r2.rulesAdded).toEqual(['APP-02@Other']);
  });

  it('fills an existing empty Word slot instead of creating a second form', async () => {
    await seedCategories();
    await db.templates.add({ name: 'Slot', code: 'APP-02', type: 'docx', docxBlob: null, htmlContent: null, status: 'Active', builtIn: true, description: '', updatedAt: 'x' });
    const { files, loader } = makeServer(); files.set('a.docx', V1);
    const r = await syncForms(manifestOf(await entry('APP-02', 'a.docx', 'docx', V1, [])), loader);
    expect(r.installed).toEqual(['APP-02']);
    expect(await db.templates.count()).toBe(1);
    expect((await db.templates.toArray())[0].docxBlob).not.toBeNull();
  });
});

describe('syncForms: form present', () => {
  async function installed() {
    await seedCategories();
    const s = makeServer(); s.files.set('a.docx', V1);
    const m1 = manifestOf(await entry('APP-02', 'a.docx', 'docx', V1, [['Other', true, 1]]));
    await syncForms(m1, s.loader);
    return { ...s, id: (await db.templates.toArray())[0].id! };
  }

  it('replaces silently when the ME never replaced it, and keeps the previous file for Undo', async () => {
    const { files, loader, id } = await installed();
    files.set('a.docx', V2);
    const m2 = manifestOf(await entry('APP-02', 'a.docx', 'docx', V2, [['Other', true, 1]]));
    const r = await syncForms(m2, loader);
    expect(r.updated).toEqual(['APP-02']);
    let t = (await db.templates.get(id))!;
    expect(new Uint8Array(t.docxBlob!)).toEqual(new Uint8Array(V2));
    expect(new Uint8Array(t.previousDocx!)).toEqual(new Uint8Array(V1));
    expect(t.manifestHash).toBe(m2.forms[0].version);
    expect(formUpdateState(t, m2.forms[0])).toBe('none');

    await undoUpdate(id);
    t = (await db.templates.get(id))!;
    expect(new Uint8Array(t.docxBlob!)).toEqual(new Uint8Array(V1));
    expect(t.previousDocx).toBeNull();
    // Undo must stick: the next sync does not push the newer version back silently
    const again = await syncForms(m2, loader);
    expect(again.updated).toEqual([]);
    expect(again.choice).toEqual(['APP-02']);
    expect(new Uint8Array((await db.templates.get(id))!.docxBlob!)).toEqual(new Uint8Array(V1));
  });

  it('never overwrites a form the ME replaced (customised): offers the update instead', async () => {
    const { files, loader, id } = await installed();
    const mine = bytes(makeDocx(['MY OWN {{legal_name}}']));
    await db.templates.update(id, { docxBlob: mine, customised: true });
    files.set('a.docx', V2);
    const m2 = manifestOf(await entry('APP-02', 'a.docx', 'docx', V2, [['Other', true, 1]]));
    const r = await syncForms(m2, loader);
    expect(r.choice).toEqual(['APP-02']); expect(r.updated).toEqual([]);
    const t = (await db.templates.get(id))!;
    expect(new Uint8Array(t.docxBlob!)).toEqual(new Uint8Array(mine));
    expect(formUpdateState(t, m2.forms[0])).toBe('choice');

    // Use new: replaces, and Undo brings the ME's own file back as "customised"
    await useNewVersion(id, m2.forms[0], loader);
    let u = (await db.templates.get(id))!;
    expect(new Uint8Array(u.docxBlob!)).toEqual(new Uint8Array(V2)); expect(u.customised).toBe(false);
    await undoUpdate(id);
    u = (await db.templates.get(id))!;
    expect(new Uint8Array(u.docxBlob!)).toEqual(new Uint8Array(mine)); expect(u.customised).toBe(true);
  });

  it('Keep mine hides the nag for that version only', async () => {
    const { files, loader, id } = await installed();
    await db.templates.update(id, { customised: true });
    files.set('a.docx', V2);
    const m2 = manifestOf(await entry('APP-02', 'a.docx', 'docx', V2, []));
    await keepMine(id, m2.forms[0]);
    expect((await db.templates.get(id))!.heldHash).toBe(m2.forms[0].version);
    const V3 = bytes(makeDocx(['third {{legal_name}}'])); files.set('a.docx', V3);
    const m3 = manifestOf(await entry('APP-02', 'a.docx', 'docx', V3, []));
    expect((await syncForms(m3, loader)).choice).toEqual(['APP-02']);
    expect((await db.templates.get(id))!.heldHash).toBe(m2.forms[0].version); // a newer version is a new question
  });

  it('does not touch an ME-created template that happens to use the same code', async () => {
    await db.templates.add({ name: 'Mine', code: 'APP-02', type: 'html', docxBlob: null, htmlContent: '<p>mine</p>', status: 'Active', builtIn: false, description: '', updatedAt: 'x' });
    const { files, loader } = makeServer(); files.set('a.docx', V1);
    const r = await syncForms(manifestOf(await entry('APP-02', 'a.docx', 'docx', V1, [])), loader);
    expect(r.clashes).toEqual(['APP-02']);
    const t = await db.templates.toArray();
    expect(t).toHaveLength(1); expect(t[0].htmlContent).toBe('<p>mine</p>'); expect(t[0].builtIn).toBe(false);
  });
});

describe('syncForms: devices that existed before manifests (migrated from Phase 5)', () => {
  it('recognises an up-to-date shipped file by its content and just records its version', async () => {
    const { files, loader } = makeServer(); files.set('a.docx', V1);
    await db.templates.add({ name: 'x', code: 'APP-02', type: 'docx', docxBlob: V1, htmlContent: null, status: 'Active', builtIn: true, description: '', updatedAt: 'x', starterVersion: 2 });
    const m = manifestOf(await entry('APP-02', 'a.docx', 'docx', V1, []));
    const r = await syncForms(m, loader);
    expect(r).toEqual({ installed: [], updated: [], choice: [], clashes: [], failed: [], rulesAdded: [] });
    expect((await db.templates.toArray())[0].manifestHash).toBe(m.forms[0].version);
  });

  it('updates silently an older shipped copy the ME never replaced', async () => {
    const { files, loader } = makeServer(); files.set('a.docx', V2);
    await db.templates.add({ name: 'x', code: 'APP-02', type: 'docx', docxBlob: V1, htmlContent: null, status: 'Active', builtIn: true, description: '', updatedAt: 'x', starterVersion: 1, customised: false });
    const r = await syncForms(manifestOf(await entry('APP-02', 'a.docx', 'docx', V2, [])), loader);
    expect(r.updated).toEqual(['APP-02']);
    expect(new Uint8Array((await db.templates.toArray())[0].previousDocx!)).toEqual(new Uint8Array(V1));
  });

  it('asks (never overwrites) when a file of unknown origin differs, and remembers it as the ME’s own', async () => {
    const { files, loader } = makeServer(); files.set('a.docx', V2);
    const mine = bytes(makeDocx(['somebody edited this']));
    await db.templates.add({ name: 'x', code: 'APP-02', type: 'docx', docxBlob: mine, htmlContent: null, status: 'Active', builtIn: true, description: '', updatedAt: 'x' });
    const r = await syncForms(manifestOf(await entry('APP-02', 'a.docx', 'docx', V2, [])), loader);
    expect(r.choice).toEqual(['APP-02']);
    const t = (await db.templates.toArray())[0];
    expect(t.customised).toBe(true); expect(new Uint8Array(t.docxBlob!)).toEqual(new Uint8Array(mine));
  });

  it('keeps an HTML form the ME edited, and recognises an untouched one', async () => {
    const { files, loader } = makeServer(); files.set('k.html', HTML1);
    await db.templates.add({ name: 'k', code: 'KYC-01', type: 'html', docxBlob: null, htmlContent: '<div>{{legal_name}}</div>', status: 'Active', builtIn: true, description: '', updatedAt: 'x' });
    await db.templates.add({ name: 'u', code: 'UND-01', type: 'html', docxBlob: null, htmlContent: '<div>edited by ME</div>', status: 'Active', builtIn: true, description: '', updatedAt: 'x' });
    files.set('u.html', enc('<div>shipped</div>'));
    const m = manifestOf(await entry('KYC-01', 'k.html', 'html', HTML1, []), await entry('UND-01', 'u.html', 'html', enc('<div>shipped</div>'), []));
    const r = await syncForms(m, loader);
    expect(r.choice).toEqual(['UND-01']);
    const t = await db.templates.orderBy('code').toArray();
    expect(t[0].manifestHash).toBe(m.forms[0].version);
    expect(t[1].htmlContent).toBe('<div>edited by ME</div>');
  });
});

describe('(GUARD) rules are added once and never reset', () => {
  it('a rule the ME removed is never re-added, and a changed mandatory/optional is never reset', async () => {
    const { direct } = await seedCategories();
    const { files, loader } = makeServer(); files.set('a.docx', V1); files.set('b.docx', V1);
    const m = manifestOf(
      await entry('APP-02', 'a.docx', 'docx', V1, [['Direct Exporter', true, 1]]),
      await entry('AGR-01', 'b.docx', 'docx', V1, [['Direct Exporter', true, 2]]),
    );
    await syncForms(m, loader);
    const [app, agr] = await db.templates.orderBy('code').toArray().then((x) => [x.find((t) => t.code === 'APP-02')!, x.find((t) => t.code === 'AGR-01')!]);
    // the ME removes APP-02 from Direct Exporter and flips AGR-01 to Optional
    await db.documentRules.where({ categoryId: direct, templateId: app.id! }).delete();
    await db.documentRules.where({ categoryId: direct, templateId: agr.id! }).modify({ isMandatory: false });

    // an app update ships changed files and runs the sync again, twice
    const V2b = bytes(makeDocx(['changed'])); files.set('a.docx', V2b); files.set('b.docx', V2b);
    const m2 = manifestOf(
      await entry('APP-02', 'a.docx', 'docx', V2b, [['Direct Exporter', true, 1]]),
      await entry('AGR-01', 'b.docx', 'docx', V2b, [['Direct Exporter', true, 2]]),
    );
    await syncForms(m2, loader); await syncForms(m2, loader);

    const rules = await db.documentRules.toArray();
    expect(rules.filter((r) => r.templateId === app.id)).toEqual([]);
    expect(rules.filter((r) => r.templateId === agr.id).map((r) => r.isMandatory)).toEqual([false]);
  });
});

describe('(GUARD) a sync never changes customers, drafts, settings, categories, field settings or KYC checklists', () => {
  it('leaves every one of them byte-for-byte identical', async () => {
    const { direct } = await seedCategories();
    await db.categories.update(direct, { customFields: [{ key: 'natureOfBusiness', label: 'Nature', type: 'text', required: true }] });
    await db.settings.put({ ...DEFAULT_SETTINGS, meName: 'A. Kumar', nextRefSequence: 9, fieldConfig: { pan: { required: false, label: 'My PAN' } }, kycItems: [{ item: 'GST Certificate', mandatory: true }] });
    await db.customers.bulkAdd([
      blankCustomer('CUST-2026-0001', { legalName: 'Done Ltd', status: 'Completed', categoryId: direct, kycChecklist: [{ item: 'PAN Card', status: 'Collected', updatedAt: 'x', mandatory: true }], dynamicFields: { natureOfBusiness: 'Tea' } }),
      blankCustomer('CUST-2026-0002', { legalName: 'Half done', status: 'Draft', gstin: '33AB' }),
    ]);
    await db.issuedDocuments.add({ customerId: 1, code: 'APP-02', number: 'N/1', documentDate: '2026-01-01', issuedAt: 'x' });
    const snap = async () => JSON.stringify([await db.customers.toArray(), await db.settings.toArray(), await db.categories.toArray(), await db.activityLog.toArray(), await db.issuedDocuments.toArray()]);
    const before = await snap();

    const { files, loader } = makeServer(); files.set('a.docx', V1); files.set('k.html', HTML1);
    const m = manifestOf(await entry('APP-02', 'a.docx', 'docx', V1, [['Direct Exporter', true, 1]]), await entry('KYC-01', 'k.html', 'html', HTML1, [['Other', true, 1]]));
    await syncForms(m, loader);
    files.set('a.docx', V2);
    await syncForms(manifestOf(await entry('APP-02', 'a.docx', 'docx', V2, [['Direct Exporter', true, 1]]), m.forms[1]), loader);

    expect(await snap()).toBe(before);
  });
});
