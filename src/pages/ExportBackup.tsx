import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, DatabaseBackup, FileSpreadsheet, FileText, Share2, Upload, Download, CheckCircle2 } from 'lucide-react';
import { db, getSettings } from '../db/db';
import { Badge, PageTitle, Toast } from '../components/ui';
import {
  canShareFiles, downloadBackup, parseBackup, restoreBackup, shareBackup, summarizeBackup,
  type BackupSummary, type RestoreMode, type RestoreReport,
} from '../lib/backup';
import { exportCustomers } from '../lib/export';
import { cx, daysSince, formatDMY } from '../lib/utils';
import type { BackupFile } from '../types';

interface Loaded { fileName: string; data: BackupFile; warnings: string[]; summary: BackupSummary }

export default function ExportBackup() {
  const [params] = useSearchParams();
  const customers = useLiveQuery(() => db.customers.toArray(), []);
  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const settings = useLiveQuery(() => getSettings(), []);

  // spreadsheet filters (can be pre-filled from the Customers page)
  const [q, setQ] = useState(params.get('q') ?? '');
  const [cat, setCat] = useState(params.get('cat') ?? 'all');
  const [status, setStatus] = useState<'All' | 'Completed' | 'Draft'>((params.get('status') as 'All' | 'Completed' | 'Draft') || 'All');

  // backup / restore
  const [busy, setBusy] = useState<string>('');
  const [toast, setToast] = useState('');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [safety, setSafety] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [report, setReport] = useState<RestoreReport | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    if (!customers) return [];
    const needle = q.trim().toLowerCase();
    return customers
      .filter((c) => {
        if (status !== 'All' && c.status !== status) return false;
        if (cat !== 'all' && String(c.categoryId) !== cat) return false;
        if (!needle) return true;
        return [c.legalName, c.tradeName, c.gstin, c.iec, c.mobile, c.recordNumber].some((v) => v.toLowerCase().includes(needle));
      })
      .sort((a, b) => a.recordNumber.localeCompare(b.recordNumber));
  }, [customers, q, cat, status]);

  if (!customers || !categories || !settings) return <p className="text-ink-500">Loading…</p>;

  const age = daysSince(settings.lastBackupDate);
  const stale = age === null || age > 14;
  const isFiltered = q.trim() !== '' || cat !== 'all' || status !== 'All';

  // ── actions ──
  const doDownload = async () => {
    setBusy('download');
    try { setToast(`Backup saved: ${await downloadBackup()}`); }
    catch (e) { setToast(`Backup failed: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setBusy(''); }
  };

  const doShare = async () => {
    setBusy('share');
    try {
      const r = await shareBackup();
      setToast(r.result === 'shared' ? 'Backup shared.' : r.result === 'downloaded' ? `This device cannot share files, so ${r.name} was downloaded instead.` : 'Sharing cancelled – no backup was recorded.');
    } catch (e) { setToast(`Backup failed: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setBusy(''); }
  };

  const doExport = async (format: 'xlsx' | 'csv') => {
    if (!filtered.length) return setToast('There are no customers to export with these filters.');
    try { setToast(`Saved ${await exportCustomers(filtered, categories, format)} (${filtered.length} customers)`); }
    catch (e) { setToast(`Export failed: ${e instanceof Error ? e.message : String(e)}`); }
  };

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setReport(null); setLoaded(null); setLoadErrors([]);
    try {
      const res = parseBackup(await f.text());
      if (!res.ok) { setLoadErrors(res.errors); return; }
      setLoaded({ fileName: f.name, data: res.data, warnings: res.warnings, summary: await summarizeBackup(res.data) });
      setMode('merge');
    } catch (err) { setLoadErrors([`Could not read the file: ${err instanceof Error ? err.message : String(err)}`]); }
  };

  const doRestore = async () => {
    if (!loaded) return;
    setBusy('restore'); setConfirm(false);
    try {
      if (mode === 'replace' && safety && customers.length + categories.length > 0) await downloadBackup(); // safety copy of what is about to be erased
      setReport(await restoreBackup(loaded.data, mode));
      setLoaded(null);
    } catch (err) {
      setLoadErrors([`Restore failed and nothing was changed: ${err instanceof Error ? err.message : String(err)}`]);
    } finally { setBusy(''); }
  };

  return (
    <div className="space-y-4">
      <PageTitle title="Export & Backup" sub="Your data lives only on this device — back it up regularly" />

      {/* ── Backup ── */}
      <section className="card">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <DatabaseBackup size={18} className="text-brand-700" /><h2 className="font-semibold">Backup</h2>
          <Badge tone={stale ? 'amber' : 'green'}>
            {settings.lastBackupDate ? `Last backup ${formatDMY(settings.lastBackupDate)} (${age === 0 ? 'today' : `${age}d ago`})` : 'Never backed up'}
          </Badge>
        </div>
        <p className="mb-3 text-sm text-ink-700">
          Saves every customer, category, template (including your uploaded Word files), document rule and setting into one <b>.json</b> file.
          Keep a copy on WhatsApp, e-mail or Google Drive so a lost phone does not lose your work.
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!!busy} onClick={doDownload}><Download size={16} />{busy === 'download' ? 'Saving…' : 'Download Backup'}</button>
          {canShareFiles() && <button className="btn-secondary" disabled={!!busy} onClick={doShare}><Share2 size={16} />{busy === 'share' ? 'Preparing…' : 'Share Backup'}</button>}
        </div>
      </section>

      {/* ── Restore ── */}
      <section className="card">
        <div className="mb-3 flex items-center gap-2"><Upload size={18} className="text-brand-700" /><h2 className="font-semibold">Restore from backup</h2></div>
        <p className="mb-3 text-sm text-ink-700">Use this to move your data to a new phone or laptop, or to recover after clearing browser data.</p>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onPick} />
        <button className="btn-secondary" disabled={!!busy} onClick={() => fileRef.current?.click()}><Upload size={16} />Choose backup file…</button>

        {loadErrors.length > 0 && (
          <div className="mt-3 rounded-lg border border-brand-300 bg-brand-50 p-3 text-sm text-brand-900" role="alert">
            <b>This file cannot be restored</b>
            <ul className="mt-1 list-disc pl-5">{loadErrors.map((m, i) => <li key={i}>{m}</li>)}</ul>
          </div>
        )}

        {loaded && (
          <div className="mt-3 space-y-3 rounded-lg border border-ink-200 p-3">
            <div className="text-sm">
              <div className="font-semibold">{loaded.fileName}</div>
              <div className="text-ink-500">Backup made {formatDMY(loaded.summary.exportedAt)}</div>
              <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                <li><b>{loaded.summary.customers}</b> customers ({loaded.summary.newCustomers} new, {loaded.summary.existingCustomers} already here)</li>
                <li><b>{loaded.summary.categories}</b> categories</li>
                <li><b>{loaded.summary.templates}</b> templates ({loaded.summary.withDocx} with Word files)</li>
                <li><b>{loaded.summary.rules}</b> document rules</li>
              </ul>
            </div>
            {loaded.warnings.length > 0 && (
              <ul className="list-disc rounded-lg bg-amber-50 p-3 pl-7 text-xs text-amber-900">{loaded.warnings.slice(0, 6).map((w, i) => <li key={i}>{w}</li>)}{loaded.warnings.length > 6 && <li>+{loaded.warnings.length - 6} more</li>}</ul>
            )}

            <fieldset className="space-y-2">
              <legend className="label">How should it be restored?</legend>
              {([
                ['merge', 'Merge (skip existing record numbers)', 'Keeps what is on this device and adds only customers whose record number is not here yet. Safe to use on a device that already has data.'],
                ['replace', 'Replace all data', 'Erases everything on this device and puts the backup in its place — including settings and templates.'],
              ] as const).map(([v, title, desc]) => (
                <label key={v} className={cx('flex cursor-pointer items-start gap-3 rounded-lg border p-3', mode === v ? 'border-brand-700 bg-brand-50' : 'border-ink-200')}>
                  <input type="radio" name="mode" className="mt-1 h-4 w-4 accent-brand-700" checked={mode === v} onChange={() => setMode(v)} />
                  <span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-ink-500">{desc}</span></span>
                </label>
              ))}
            </fieldset>

            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-secondary" onClick={() => setLoaded(null)}>Cancel</button>
              <button className="btn-primary" disabled={!!busy} onClick={() => (mode === 'replace' ? setConfirm(true) : doRestore())}>
                {busy === 'restore' ? 'Restoring…' : mode === 'replace' ? 'Replace all data…' : 'Merge into this device'}
              </button>
            </div>
          </div>
        )}

        {report && (
          <div className="mt-3 rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-900" role="status">
            <div className="flex items-center gap-2 font-semibold"><CheckCircle2 size={16} />Restore complete</div>
            <ul className="mt-1 list-disc pl-5">{report.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          </div>
        )}
      </section>

      {/* ── Spreadsheet export ── */}
      <section className="card">
        <div className="mb-3 flex items-center gap-2"><FileSpreadsheet size={18} className="text-brand-700" /><h2 className="font-semibold">Export to Excel / CSV</h2></div>
        <div className="mb-3 grid gap-3 md:grid-cols-3">
          <input className="input" type="search" placeholder="Search name, GSTIN, mobile…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter by text" />
          <select className="input" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
            <option value="all">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status">
            <option>All</option><option>Completed</option><option>Draft</option>
          </select>
        </div>
        <p className="mb-3 text-sm text-ink-700">
          <b>{filtered.length}</b> of {customers.length} customers will be exported{isFiltered ? ' (filtered)' : ' (everything)'}.
          Category-specific answers and KYC counts become their own columns.
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!filtered.length} onClick={() => doExport('xlsx')}><FileSpreadsheet size={16} />Excel (.xlsx)</button>
          <button className="btn-secondary" disabled={!filtered.length} onClick={() => doExport('csv')}><FileText size={16} />CSV (.csv)</button>
        </div>
      </section>

      {/* ── Replace confirmation ── */}
      {confirm && loaded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="rep-title">
          <div className="card w-full max-w-md">
            <h3 id="rep-title" className="mb-2 flex items-center gap-2 text-lg font-bold"><AlertTriangle className="text-brand-700" size={20} />Replace all data?</h3>
            <p className="mb-3 text-sm text-ink-700">
              This deletes the {customers.length} customer(s) and all settings currently on this device and loads the backup
              ({loaded.summary.customers} customers) instead. This cannot be undone.
            </p>
            <label className="mb-4 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-700" checked={safety} onChange={(e) => setSafety(e.target.checked)} />
              Download a safety copy of the current data first (recommended)
            </label>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setConfirm(false)}>Cancel</button>
              <button className="btn-primary" onClick={doRestore}>Yes, replace everything</button>
            </div>
          </div>
        </div>
      )}

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  );
}
