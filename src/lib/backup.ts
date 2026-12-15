import { saveAs } from 'file-saver';
import { blankCustomer, db, DEFAULT_KYC_ITEMS, DEFAULT_SETTINGS, getSettings, saveSettings } from '../db/db';
import type {
  ActivityLog, AppliedRule, BackupFile, BackupTemplate, Category, Customer, DocTemplate, DocumentRule, IssuedDocument,
} from '../types';
import { legacyAppliedKeys, normKey, ruleKey } from '../db/migrate';

export const BACKUP_APP_ID = 'me-customer-enrolment-assistant' as const;
export const BACKUP_SCHEMA = 2;
const MAX_BACKUP_CHARS = 150 * 1024 * 1024;

// ── Base64 <-> ArrayBuffer ─────────────────────────────────────
export function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

// ── Build / download / share ───────────────────────────────────
export async function buildBackup(): Promise<BackupFile> {
  const [customers, categories, documentRules, settings, templates, activityLog, appliedRules, issuedDocuments] = await Promise.all([
    db.customers.toArray(), db.categories.toArray(), db.documentRules.toArray(),
    getSettings(), db.templates.toArray(), db.activityLog.toArray(), db.appliedRules.toArray(), db.issuedDocuments.toArray(),
  ]);
  return {
    app: BACKUP_APP_ID,
    schemaVersion: BACKUP_SCHEMA,
    exportedAt: new Date().toISOString(),
    customers, categories, documentRules, settings, activityLog, appliedRules, issuedDocuments,
    // the "Undo" copy of a replaced form is not backed up (it only exists on this device)
    templates: templates.map(({ docxBlob, previousDocx: _pd, previousHtml: _ph, previousHash: _phs, previousAt: _pa, previousCustomised: _pc, ...t }) => ({ ...t, docxBase64: docxBlob ? arrayBufferToBase64(docxBlob) : null })),
  };
}

export const backupFileName = (iso: string) => `ME_Enrolment_Backup_${iso.slice(0, 16).replace(/\D/g, '')}.json`;

/** Builds the JSON backup as a File object (used by both download and share). */
export async function createBackupFile(): Promise<{ file: File; data: BackupFile }> {
  const data = await buildBackup();
  const file = new File([JSON.stringify(data)], backupFileName(data.exportedAt), { type: 'application/json' });
  return { file, data };
}

/** Downloads a timestamped JSON backup and stamps settings.lastBackupDate. */
export async function downloadBackup(): Promise<string> {
  const { file, data } = await createBackupFile();
  saveAs(file, file.name);
  await saveSettings({ lastBackupDate: data.exportedAt });
  return file.name;
}

export const canShareFiles = (): boolean => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/**
 * Opens the phone's share sheet (WhatsApp, Drive, e-mail …) with the backup attached.
 * Falls back to a normal download when the device cannot share files.
 */
export async function shareBackup(): Promise<{ result: 'shared' | 'downloaded' | 'cancelled'; name: string }> {
  const { file, data } = await createBackupFile();
  const payload: ShareData = { files: [file], title: 'ME Enrolment backup', text: `ME Enrolment backup (${data.customers.length} customers)` };
  if (canShareFiles() && navigator.canShare?.(payload)) {
    try {
      await navigator.share(payload);
      await saveSettings({ lastBackupDate: data.exportedAt });
      return { result: 'shared', name: file.name };
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return { result: 'cancelled', name: file.name };
      // any other failure → fall through to a plain download
    }
  }
  saveAs(file, file.name);
  await saveSettings({ lastBackupDate: data.exportedAt });
  return { result: 'downloaded', name: file.name };
}

// ── Parse & validate ───────────────────────────────────────────
export type ParseResult =
  | { ok: true; data: BackupFile; warnings: string[] }
  | { ok: false; errors: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

/** Checks a backup file's text and normalises older/partial files so they can be safely restored. */
export function parseBackup(text: string): ParseResult {
  if (text.length > MAX_BACKUP_CHARS) return { ok: false, errors: ['This file is too large to be a backup from this app.'] };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, errors: ['This is not a valid .json file. Choose a backup file saved from this app (ME_Enrolment_Backup_….json).'] }; }
  if (!isObj(raw)) return { ok: false, errors: ['The file does not look like a backup.'] };
  if (raw.app !== BACKUP_APP_ID) return { ok: false, errors: ['This file was not created by ME Customer Enrolment Assistant.'] };
  if (typeof raw.schemaVersion !== 'number') return { ok: false, errors: ['The backup has no version number, so it cannot be trusted.'] };
  if (raw.schemaVersion > BACKUP_SCHEMA) return { ok: false, errors: [`This backup was made by a newer version of the app (schema ${raw.schemaVersion}). Update the app first.`] };

  const errors: string[] = [], warnings: string[] = [];
  for (const k of ['customers', 'categories', 'documentRules', 'templates'] as const) {
    if (!Array.isArray(raw[k])) errors.push(`The backup is missing its “${k}” list.`);
  }
  if (errors.length) return { ok: false, errors };

  // customers
  const seen = new Set<string>();
  const customers: Customer[] = [];
  (raw.customers as unknown[]).forEach((row, i) => {
    if (!isObj(row) || !isStr(row.recordNumber) || !row.recordNumber.trim()) { errors.push(`Customer #${i + 1} has no record number.`); return; }
    const rn = row.recordNumber.trim();
    if (seen.has(rn)) { errors.push(`Record number ${rn} appears more than once in the backup.`); return; }
    seen.add(rn);
    const c = { ...blankCustomer(rn), ...(row as Partial<Customer>), recordNumber: rn } as Customer;
    if (c.status !== 'Draft' && c.status !== 'Completed') c.status = 'Draft';
    if (!Array.isArray(c.kycChecklist)) c.kycChecklist = [];
    if (!Array.isArray(c.services)) c.services = [];
    if (!isObj(c.dynamicFields)) c.dynamicFields = {};
    if (!isStr(c.legalName)) c.legalName = '';
    customers.push(c);
  });

  // categories
  const catIds = new Set<number>();
  const categories: Category[] = [];
  (raw.categories as unknown[]).forEach((row, i) => {
    if (!isObj(row) || !isStr(row.name) || !row.name.trim() || typeof row.id !== 'number') { errors.push(`Category #${i + 1} is incomplete.`); return; }
    catIds.add(row.id);
    categories.push({
      ...(row as unknown as Category),
      description: isStr(row.description) ? row.description : '',
      customFields: Array.isArray(row.customFields) ? (row.customFields as Category['customFields']) : [],
    });
  });

  // templates
  const tplIds = new Set<number>();
  const templates: BackupTemplate[] = [];
  (raw.templates as unknown[]).forEach((row, i) => {
    if (!isObj(row) || typeof row.id !== 'number' || !isStr(row.code) || !isStr(row.name) || (row.type !== 'docx' && row.type !== 'html')) {
      errors.push(`Template #${i + 1} is incomplete.`); return;
    }
    tplIds.add(row.id);
    templates.push({
      ...(row as unknown as BackupTemplate),
      status: row.status === 'Archived' ? 'Archived' : 'Active',
      builtIn: !!row.builtIn,
      description: isStr(row.description) ? row.description : '',
      htmlContent: isStr(row.htmlContent) ? row.htmlContent : null,
      docxBase64: isStr(row.docxBase64) ? row.docxBase64 : null,
      updatedAt: isStr(row.updatedAt) ? row.updatedAt : new Date().toISOString(),
    });
  });

  // rules
  const documentRules: DocumentRule[] = [];
  (raw.documentRules as unknown[]).forEach((row, i) => {
    if (!isObj(row) || typeof row.categoryId !== 'number' || typeof row.templateId !== 'number') { errors.push(`Document rule #${i + 1} is incomplete.`); return; }
    if (!catIds.has(row.categoryId) || !tplIds.has(row.templateId)) { warnings.push(`Document rule #${i + 1} points to a missing category/template and was ignored.`); return; }
    documentRules.push({ ...(row as unknown as DocumentRule), isMandatory: !!row.isMandatory, sortOrder: Number(row.sortOrder) || i + 1 });
  });

  // customers must reference categories that exist in the file
  for (const c of customers) {
    if (c.categoryId != null && !catIds.has(c.categoryId)) {
      warnings.push(`${c.recordNumber}: its category is not in the backup, so it was cleared.`);
      c.categoryId = null;
    }
  }

  const appliedRules: AppliedRule[] = Array.isArray(raw.appliedRules)
    ? (raw.appliedRules as unknown[]).filter((a): a is AppliedRule => isObj(a) && isStr(a.key) && a.key.includes('@')).map((a) => ({ key: a.key, at: isStr(a.at) ? a.at : '' }))
    : [];
  const issuedDocuments: IssuedDocument[] = Array.isArray(raw.issuedDocuments)
    ? (raw.issuedDocuments as unknown[]).filter((a): a is IssuedDocument => isObj(a) && typeof a.customerId === 'number' && isStr(a.code) && isStr(a.number))
      .map((a) => ({ ...a, documentDate: isStr(a.documentDate) ? a.documentDate : '', issuedAt: isStr(a.issuedAt) ? a.issuedAt : '' }))
    : [];

  const activityLog: ActivityLog[] = Array.isArray(raw.activityLog)
    ? (raw.activityLog as unknown[]).filter((a): a is ActivityLog =>
      isObj(a) && typeof a.customerId === 'number' && isStr(a.message) && isStr(a.at) && isStr(a.kind))
    : [];

  if (errors.length) return { ok: false, errors: errors.slice(0, 10) };

  if (!isObj(raw.settings)) warnings.push('The backup has no settings; defaults will be used.');
  const settings = { ...DEFAULT_SETTINGS, ...(isObj(raw.settings) ? raw.settings : {}), id: 1 as const };
  // Backups made before “Form Fields” existed have no checklist / field rules: fall back to the standard ones.
  if (!isObj(raw.settings) || !Array.isArray(raw.settings.kycItems)) settings.kycItems = DEFAULT_KYC_ITEMS;
  if (!isObj(settings.fieldConfig)) settings.fieldConfig = {};

  return {
    ok: true, warnings,
    data: {
      app: BACKUP_APP_ID, schemaVersion: raw.schemaVersion >= 2 ? 2 : 1, exportedAt: isStr(raw.exportedAt) ? raw.exportedAt : new Date().toISOString(),
      customers, categories, documentRules, templates, settings, activityLog, appliedRules, issuedDocuments,
    },
  };
}

// ── Preview what a restore would do ────────────────────────────
export interface BackupSummary {
  exportedAt: string;
  customers: number; newCustomers: number; existingCustomers: number;
  categories: number; templates: number; rules: number; withDocx: number;
}

export async function summarizeBackup(b: BackupFile): Promise<BackupSummary> {
  const have = new Set((await db.customers.toArray()).map((c) => c.recordNumber));
  const existing = b.customers.filter((c) => have.has(c.recordNumber)).length;
  return {
    exportedAt: b.exportedAt, customers: b.customers.length, existingCustomers: existing, newCustomers: b.customers.length - existing,
    categories: b.categories.length, templates: b.templates.length, rules: b.documentRules.length,
    withDocx: b.templates.filter((t) => !!t.docxBase64).length,
  };
}

// ── Restore ────────────────────────────────────────────────────
export type RestoreMode = 'merge' | 'replace';
export interface RestoreReport { mode: RestoreMode; lines: string[] }

function decodeTemplate(t: BackupTemplate, warn: string[]): Omit<DocTemplate, 'id'> {
  const { docxBase64, id: _id, ...rest } = t;
  let docxBlob: ArrayBuffer | null = null;
  if (docxBase64) {
    try { docxBlob = base64ToArrayBuffer(docxBase64); } catch { warn.push(`The Word file for ${t.code} was damaged in the backup and was skipped.`); }
  }
  return { ...rest, docxBlob };
}

const strip = <T extends { id?: number }>(o: T): Omit<T, 'id'> => { const { id: _id, ...r } = o; return r; };

export async function restoreBackup(b: BackupFile, mode: RestoreMode): Promise<RestoreReport> {
  const warn: string[] = [];
  const tables = [db.customers, db.categories, db.templates, db.documentRules, db.settings, db.activityLog, db.appliedRules, db.issuedDocuments];

  // Decode Word files BEFORE touching the database so a bad file cannot leave us half-restored.
  const decoded = new Map<number, Omit<DocTemplate, 'id'>>();
  for (const t of b.templates) decoded.set(t.id!, decodeTemplate(t, warn));

  if (mode === 'replace') {
    await db.transaction('rw', tables, async () => {
      await Promise.all(tables.map((t) => t.clear()));
      await db.categories.bulkAdd(b.categories);
      await db.templates.bulkAdd(b.templates.map((t) => ({ id: t.id, ...decoded.get(t.id!)! }) as DocTemplate));
      await db.documentRules.bulkAdd(b.documentRules);
      await db.customers.bulkAdd(b.customers);
      await db.activityLog.bulkAdd(b.activityLog);
      // Rules the app already added once. A version 1 backup has no such list, so every rule it has (and every standard
      // rule for its categories, including ones the ME had removed) counts as applied: an update must not bring them back.
      const keys = new Map<string, string>();
      if (b.schemaVersion < 2) for (const k of legacyAppliedKeys(b.categories, b.templates, b.documentRules)) keys.set(normKey(k), k);
      for (const a of b.appliedRules ?? []) keys.set(normKey(a.key), a.key);
      await db.appliedRules.bulkAdd([...keys.values()].map((key) => ({ key, at: b.exportedAt })));
      await db.issuedDocuments.bulkAdd(b.issuedDocuments ?? []);
      await db.settings.put({ ...b.settings, id: 1, lastBackupDate: b.exportedAt });
    });
    return {
      mode,
      lines: [`Replaced everything: ${b.customers.length} customers, ${b.categories.length} categories, ${b.templates.length} templates, ${b.documentRules.length} document rules.`, ...warn],
    };
  }

  // ── Merge: keep everything already here, add what is new ──
  const stats = { cust: 0, skipped: 0, cats: 0, fields: 0, tpls: 0, filled: 0, rules: 0, issued: 0 };
  await db.transaction('rw', tables, async () => {
    // categories (matched by name)
    const catMap = new Map<number, number>();
    const addedCats: { id: number; name: string }[] = [];
    const existingCats = await db.categories.toArray();
    for (const c of b.categories) {
      const hit = existingCats.find((e) => e.name.trim().toLowerCase() === c.name.trim().toLowerCase());
      if (hit) {
        catMap.set(c.id!, hit.id!);
        const keys = new Set(hit.customFields.map((f) => f.key));
        const extra = c.customFields.filter((f) => !keys.has(f.key));
        if (extra.length) { await db.categories.update(hit.id!, { customFields: [...hit.customFields, ...extra] }); stats.fields += extra.length; }
      } else {
        const newId = await db.categories.add(strip(c) as Category);
        catMap.set(c.id!, newId);
        addedCats.push({ id: newId, name: c.name });
        stats.cats++;
      }
    }

    // templates (matched by code)
    const tplMap = new Map<number, number>();
    const existingTpls = await db.templates.toArray();
    for (const t of b.templates) {
      const d = decoded.get(t.id!)!;
      const hit = existingTpls.find((e) => e.code.toUpperCase() === t.code.toUpperCase());
      if (hit) {
        tplMap.set(t.id!, hit.id!);
        if (hit.type === 'docx' && !hit.docxBlob && d.docxBlob) {
          await db.templates.update(hit.id!, { docxBlob: d.docxBlob, updatedAt: new Date().toISOString() });
          stats.filled++;
        }
      } else {
        tplMap.set(t.id!, await db.templates.add(d as DocTemplate));
        stats.tpls++;
      }
    }

    // rules (skip category/template pairs that already exist)
    const existingRules = await db.documentRules.toArray();
    const pairs = new Set(existingRules.map((r) => `${r.categoryId}:${r.templateId}`));
    const maxOrder = new Map<number, number>();
    for (const r of existingRules) maxOrder.set(r.categoryId, Math.max(maxOrder.get(r.categoryId) ?? 0, r.sortOrder));
    for (const r of [...b.documentRules].sort((x, y) => x.sortOrder - y.sortOrder)) {
      const categoryId = catMap.get(r.categoryId), templateId = tplMap.get(r.templateId);
      if (!categoryId || !templateId || pairs.has(`${categoryId}:${templateId}`)) continue;
      const order = (maxOrder.get(categoryId) ?? 0) + 1;
      maxOrder.set(categoryId, order); pairs.add(`${categoryId}:${templateId}`);
      await db.documentRules.add({ categoryId, templateId, isMandatory: r.isMandatory, sortOrder: order });
      const tplCode = b.templates.find((t) => t.id === r.templateId)?.code, catName = b.categories.find((c) => c.id === r.categoryId)?.name;
      if (tplCode && catName) await db.appliedRules.put({ key: ruleKey(tplCode, catName), at: new Date().toISOString() });
      stats.rules++;
    }
    // categories created by this merge: their standard rules count as already handled (the backup decides what they have)
    if (addedCats.length) {
      const nowTpls = await db.templates.toArray(), nowRules = await db.documentRules.toArray();
      for (const k of legacyAppliedKeys(addedCats, nowTpls, nowRules)) await db.appliedRules.put({ key: k, at: new Date().toISOString() });
    }
    for (const a of b.appliedRules ?? []) await db.appliedRules.put(a);

    // customers (skip record numbers that already exist)
    const have = new Set((await db.customers.toArray()).map((c) => c.recordNumber));
    const logsByOld = new Map<number, ActivityLog[]>();
    for (const a of b.activityLog) logsByOld.set(a.customerId, [...(logsByOld.get(a.customerId) ?? []), a]);
    for (const c of b.customers) {
      if (have.has(c.recordNumber)) { stats.skipped++; continue; }
      const rec = strip(c) as Customer;
      rec.categoryId = c.categoryId != null ? catMap.get(c.categoryId) ?? null : null;
      const newId = await db.customers.add(rec);
      const old = logsByOld.get(c.id as number) ?? [];
      if (old.length) await db.activityLog.bulkAdd(old.map((a) => ({ ...strip(a), customerId: newId })) as ActivityLog[]);
      for (const d of (b.issuedDocuments ?? []).filter((x) => x.customerId === c.id)) {
        // a number that already belongs to another customer on this device is not imported (numbers are never shared)
        if ((await db.issuedDocuments.where('number').equals(d.number).count()) > 0 && !(await db.issuedDocuments.where('number').equals(d.number).filter((x) => x.customerId === newId).count())) continue;
        await db.issuedDocuments.add({ ...strip(d), customerId: newId } as IssuedDocument); stats.issued++;
      }
      await db.activityLog.add({ customerId: newId, kind: 'restored', message: `Restored from backup dated ${b.exportedAt.slice(0, 10)}`, at: new Date().toISOString() });
      stats.cust++;
    }

    // keep the reference counter from going backwards
    const cur = await getSettings();
    if (cur.refPrefix === b.settings.refPrefix && b.settings.nextRefSequence > cur.nextRefSequence) {
      await db.settings.put({ ...cur, nextRefSequence: b.settings.nextRefSequence });
    }
  });

  const lines = [`Added ${stats.cust} customer(s); skipped ${stats.skipped} that already exist (same record number).`];
  if (stats.cats || stats.fields) lines.push(`Added ${stats.cats} categor${stats.cats === 1 ? 'y' : 'ies'} and ${stats.fields} extra field(s) to existing categories.`);
  if (stats.tpls || stats.filled) lines.push(`Added ${stats.tpls} template(s); attached ${stats.filled} missing Word file(s).`);
  if (stats.rules) lines.push(`Added ${stats.rules} document rule(s).`);
  lines.push('Your own settings (ME profile, office, witnesses) were left unchanged.');
  return { mode, lines: [...lines, ...warn] };
}
