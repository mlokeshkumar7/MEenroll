import { useSyncExternalStore } from 'react';
import { saveAs } from 'file-saver';
import { db } from '../db/db';
import { normKey, ruleKey } from '../db/migrate';
import type { DocTemplate, DocumentRule } from '../types';

// ── Manifest (public/templates/manifest.json, built into manifest.built.json with a hash per file) ──
export interface ManifestCategoryRule { name: string; mandatory: boolean; order: number }
export interface ManifestForm {
  code: string; name: string; file: string; type: 'docx' | 'html'; description: string;
  categories: ManifestCategoryRule[];
  version: string; // content hash of the file, written by scripts/build-manifest.mjs
}
export interface Manifest { schema: 1; forms: ManifestForm[] }

export type FileLoader = (form: ManifestForm) => Promise<ArrayBuffer>;

/** SHA-256 of the bytes, first 16 hex characters. scripts/lib/forms.mjs uses the same rule at build time. */
export async function hashBytes(data: ArrayBuffer | ArrayBufferView | string): Promise<string> {
  let raw: Uint8Array;

  if (typeof data === 'string') {
    raw = new TextEncoder().encode(data);
  } else if (ArrayBuffer.isView(data)) {
    raw = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  } else {
    raw = new Uint8Array(data);
  }

  const freshBuffer = new ArrayBuffer(raw.byteLength);
  const bytes = new Uint8Array(freshBuffer);
  bytes.set(raw);

  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 16);
}

export function parseManifest(raw: unknown): Manifest {
  const m = raw as Partial<Manifest> | null;
  if (!m || m.schema !== 1 || !Array.isArray(m.forms)) throw new Error('The forms list is not in the expected format.');
  for (const f of m.forms) {
    if (!f || typeof f.code !== 'string' || typeof f.file !== 'string' || typeof f.version !== 'string' || (f.type !== 'docx' && f.type !== 'html')) throw new Error('The forms list has an incomplete entry.');
    if (!Array.isArray(f.categories)) f.categories = [];
  }
  return m as Manifest;
}

const base = () => import.meta.env.BASE_URL;
export async function loadManifest(): Promise<Manifest> {
  const res = await fetch(`${base()}templates/manifest.built.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load the forms list (${res.status}).`);
  return parseManifest(await res.json());
}
export const fetchFormFile: FileLoader = async (form) => {
  const res = await fetch(`${base()}templates/${form.file}`);
  if (!res.ok) throw new Error(`Could not load ${form.file} (${res.status}).`);
  return res.arrayBuffer();
};

// ── Helpers ──
const decode = (buf: ArrayBuffer) => new TextDecoder('utf-8').decode(buf);
const sameCode = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
const hasContent = (t: DocTemplate) => (t.type === 'docx' ? !!t.docxBlob : !!t.htmlContent);
const contentHash = (t: DocTemplate) => hashBytes(t.type === 'docx' ? t.docxBlob! : (t.htmlContent ?? ''));

export type UpdateState = 'none' | 'pending' | 'choice';
/** What the Templates screen should show for a shipped form. 'pending' = will be applied silently on the next sync. */
export function formUpdateState(t: DocTemplate, entry: ManifestForm | undefined): UpdateState {
  if (!entry || !t.builtIn || t.type !== entry.type || !hasContent(t)) return 'none';
  if (t.manifestHash === entry.version) return 'none';
  return t.customised || t.heldHash === entry.version ? 'choice' : 'pending';
}

// ── The sync ──
export interface SyncReport {
  installed: string[]; // created or filled from the manifest
  updated: string[]; // replaced silently (previous file kept for Undo)
  choice: string[]; // the ME has their own file: "Update available"
  clashes: string[]; // the ME already has their own template with this code
  failed: string[]; // could not be downloaded (offline?); tried again next launch
  rulesAdded: string[]; // CODE@Category
}
const emptyReport = (): SyncReport => ({ installed: [], updated: [], choice: [], clashes: [], failed: [], rulesAdded: [] });

type Plan =
  | { kind: 'create'; form: ManifestForm }
  | { kind: 'fill'; form: ManifestForm; id: number }
  | { kind: 'update'; form: ManifestForm; id: number; currentHash: string }
  | { kind: 'stamp'; form: ManifestForm; id: number }
  | { kind: 'hold'; form: ManifestForm; id: number; markCustomised: boolean }
  | { kind: 'ok'; form: ManifestForm; id: number }
  | { kind: 'clash'; form: ManifestForm };

/**
 * Brings this device's forms in line with the manifest. It only ever touches the `templates`, `documentRules`
 * and `appliedRules` tables. Customers, drafts, settings, categories, field settings and KYC lists are never read or written.
 */
export async function syncForms(manifest: Manifest, load: FileLoader): Promise<SyncReport> {
  const report = emptyReport();

  // 1. decide what to do (read only)
  const templates = await db.templates.toArray();
  const plans: Plan[] = [];
  for (const form of manifest.forms) {
    const t = templates.find((x) => sameCode(x.code, form.code));
    if (!t) { plans.push({ kind: 'create', form }); continue; }
    if (!t.builtIn || t.type !== form.type) { plans.push({ kind: 'clash', form }); continue; }
    if (!hasContent(t)) { plans.push({ kind: 'fill', form, id: t.id! }); continue; }
    if (t.manifestHash === form.version) { plans.push({ kind: 'ok', form, id: t.id! }); continue; }
    if (t.manifestHash === undefined) {
      // installed before manifests existed: recognise the file by its content
      const h = await contentHash(t);
      if (h === form.version) { plans.push({ kind: 'stamp', form, id: t.id! }); continue; }
      // known shipped copy that the ME never replaced → safe to update; anything else may be the ME's own work → ask
      const knownShipped = t.type === 'docx' && t.starterVersion !== undefined && !t.customised;
      plans.push(knownShipped ? { kind: 'update', form, id: t.id!, currentHash: h } : { kind: 'hold', form, id: t.id!, markCustomised: !t.customised });
      continue;
    }
    if (t.customised || t.heldHash === form.version) plans.push({ kind: 'hold', form, id: t.id!, markCustomised: false });
    else plans.push({ kind: 'update', form, id: t.id!, currentHash: t.manifestHash });
  }

  // 2. download what is needed (network, no database work)
  const need = plans.filter((p) => p.kind === 'create' || p.kind === 'fill' || p.kind === 'update');
  const files = new Map<string, ArrayBuffer>();
  const failedCodes = new Set<string>();
  await Promise.all(need.map(async (p) => {
    try { files.set(p.form.code, await load(p.form)); } catch { failedCodes.add(p.form.code); report.failed.push(p.form.code); }
  }));

  // 3. apply everything in one transaction
  await db.transaction('rw', db.templates, db.documentRules, db.appliedRules, db.categories, async () => {
    const now = new Date().toISOString();
    const idOf = new Map<string, number>();
    for (const p of plans) {
      const code = p.form.code;
      if (p.kind === 'clash') { report.clashes.push(code); continue; }
      if (p.kind === 'ok') { idOf.set(code, p.id); continue; }
      if (p.kind === 'stamp') { await db.templates.update(p.id, { manifestHash: p.form.version }); idOf.set(code, p.id); continue; }
      if (p.kind === 'hold') {
        if (p.markCustomised) await db.templates.update(p.id, { customised: true });
        report.choice.push(code); idOf.set(code, p.id); continue;
      }
      const buf = files.get(code);
      if (!buf || failedCodes.has(code)) { if (p.kind !== 'create') idOf.set(code, p.id); continue; }
      const f = p.form;
      if (p.kind === 'create') {
        const id = await db.templates.add({
          name: f.name, code: f.code, type: f.type, description: f.description, status: 'Active', builtIn: true,
          docxBlob: f.type === 'docx' ? buf : null, htmlContent: f.type === 'html' ? decode(buf) : null,
          manifestHash: f.version, customised: false, updatedAt: now,
        });
        idOf.set(code, id); report.installed.push(code); continue;
      }
      idOf.set(code, p.id);
      const cur = await db.templates.get(p.id);
      if (!cur) continue;
      if (p.kind === 'fill') {
        await db.templates.update(p.id, { ...(f.type === 'docx' ? { docxBlob: buf } : { htmlContent: decode(buf) }), manifestHash: f.version, customised: false, updatedAt: now });
        report.installed.push(code); continue;
      }
      // update: look again at the live record, the ME may have replaced the file while we were downloading
      if (cur.customised || cur.heldHash === f.version) { report.choice.push(code); continue; }
      await db.templates.update(p.id, {
        ...(f.type === 'docx' ? { docxBlob: buf, previousDocx: cur.docxBlob, previousHtml: null } : { htmlContent: decode(buf), previousHtml: cur.htmlContent, previousDocx: null }),
        previousHash: p.currentHash, previousAt: now, previousCustomised: false,
        manifestHash: f.version, customised: false, heldHash: undefined, updatedAt: now,
      });
      report.updated.push(code);
    }

    // rules: each (form, category) pair is added once, ever
    const cats = await db.categories.toArray();
    const applied = new Set((await db.appliedRules.toArray()).map((r) => normKey(r.key)));
    const rules = await db.documentRules.toArray();
    const nextOrder = new Map<number, number>();
    for (const r of rules) nextOrder.set(r.categoryId, Math.max(nextOrder.get(r.categoryId) ?? 0, r.sortOrder));
    for (const f of manifest.forms) {
      const templateId = idOf.get(f.code);
      if (templateId === undefined) continue;
      for (const rule of [...f.categories].sort((a, b) => a.order - b.order)) {
        const cat = cats.find((c) => c.name.trim().toLowerCase() === rule.name.trim().toLowerCase());
        if (!cat) continue; // category missing on this device: skipped, never created
        const key = ruleKey(f.code, rule.name);
        if (applied.has(normKey(key))) continue;
        applied.add(normKey(key));
        await db.appliedRules.put({ key, at: now });
        if (rules.some((r) => r.categoryId === cat.id && r.templateId === templateId)) continue; // ME already has it: leave as it is
        const order = (nextOrder.get(cat.id!) ?? 0) + 1;
        nextOrder.set(cat.id!, order);
        const row: DocumentRule = { categoryId: cat.id!, templateId, isMandatory: rule.mandatory, sortOrder: order };
        await db.documentRules.add(row);
        report.rulesAdded.push(key);
      }
    }
  });
  return report;
}

// ── Actions on one form (Templates screen) ──
export async function useNewVersion(templateId: number, form: ManifestForm, load: FileLoader): Promise<void> {
  const buf = await load(form); // download first: a failure changes nothing
  const now = new Date().toISOString();
  await db.transaction('rw', db.templates, async () => {
    const cur = await db.templates.get(templateId);
    if (!cur) throw new Error('This form no longer exists.');
    await db.templates.update(templateId, {
      ...(form.type === 'docx' ? { docxBlob: buf, previousDocx: cur.docxBlob, previousHtml: null } : { htmlContent: decode(buf), previousHtml: cur.htmlContent, previousDocx: null }),
      previousHash: cur.manifestHash, previousAt: now, previousCustomised: !!cur.customised,
      manifestHash: form.version, customised: false, heldHash: undefined, type: form.type, updatedAt: now,
    });
  });
}

export async function keepMine(templateId: number, form: ManifestForm): Promise<void> {
  await db.templates.update(templateId, { heldHash: form.version });
}

export const canUndo = (t: DocTemplate) => !!(t.previousDocx || t.previousHtml);

/** Puts back the file that the last update replaced. The newer version is then offered as "Update available", never forced. */
export async function undoUpdate(templateId: number): Promise<void> {
  await db.transaction('rw', db.templates, async () => {
    const t = await db.templates.get(templateId);
    if (!t || !canUndo(t)) throw new Error('There is nothing to undo for this form.');
    await db.templates.update(templateId, {
      ...(t.type === 'docx' ? { docxBlob: t.previousDocx ?? t.docxBlob } : { htmlContent: t.previousHtml ?? t.htmlContent }),
      manifestHash: t.previousHash, customised: !!t.previousCustomised, heldHash: t.manifestHash,
      previousDocx: null, previousHtml: null, previousHash: undefined, previousAt: undefined, previousCustomised: undefined,
      updatedAt: new Date().toISOString(),
    });
  });
}

export async function downloadNewVersion(form: ManifestForm, load: FileLoader = fetchFormFile): Promise<void> {
  const buf = await load(form);
  saveAs(new Blob([buf], { type: form.type === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'text/html' }), `${form.code}_new_official_${form.file}`);
}

// ── Startup runner + tiny store for the UI ──
export interface SyncState { status: 'idle' | 'running' | 'done' | 'error'; report: SyncReport | null; manifest: Manifest | null; error: string; at: string | null }
let state: SyncState = { status: 'idle', report: null, manifest: null, error: '', at: null };
const subs = new Set<() => void>();
const setState = (p: Partial<SyncState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useFormSync = (): SyncState => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => state);

let inFlight: Promise<void> | null = null;
/** Runs at startup (and after each app update, which reloads the app) and whenever the ME taps "Check for form updates". */
export function runFormSync(): Promise<void> {
  if (inFlight) return inFlight;
  setState({ status: 'running', error: '' });
  inFlight = (async () => {
    try {
      const manifest = await loadManifest();
      setState({ manifest });
      const report = await syncForms(manifest, fetchFormFile);
      setState({ status: 'done', report, at: new Date().toISOString() });
    } catch (e) {
      setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    } finally { inFlight = null; }
  })();
  return inFlight;
}
