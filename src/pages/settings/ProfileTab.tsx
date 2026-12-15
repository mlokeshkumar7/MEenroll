import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, HardDrive, Save, ShieldCheck } from 'lucide-react';
import { formatReference, getSettings, saveSettings } from '../../db/db';
import { Field } from '../../components/ui';
import { useInstallPrompt } from '../../lib/hooks';
import { digitsOnly } from '../../lib/utils';
import type { AppSettings } from '../../types';

type Errors = Record<string, string>;
const editable = ({ lastBackupDate: _l, fieldConfig: _f, kycItems: _k, ...rest }: AppSettings) => rest;

function validate(f: AppSettings): Errors {
  const e: Errors = {};
  if (f.officePin && !/^\d{6}$/.test(f.officePin)) e.officePin = 'PIN must be 6 digits';
  if (!f.refPrefix.trim()) e.refPrefix = 'Enter a prefix, e.g. IBC/ME/2026-27/';
  if (!Number.isInteger(f.nextRefSequence) || f.nextRefSequence < 1) e.nextRefSequence = 'Enter 1 or higher';
  if (f.defaultAgreementTermYears < 1 || f.defaultAgreementTermYears > 10) e.defaultAgreementTermYears = 'Between 1 and 10 years';
  return e;
}

function DeviceCard() {
  const { canInstall, install } = useInstallPrompt();
  const [info, setInfo] = useState<{ persisted: boolean | null; usage?: number; quota?: number }>({ persisted: null });
  const refresh = async () => {
    const persisted = (await navigator.storage?.persisted?.()) ?? null;
    const est = await navigator.storage?.estimate?.();
    setInfo({ persisted, usage: est?.usage, quota: est?.quota });
  };
  useEffect(() => { void refresh(); }, []);
  const mb = (n?: number) => (n === undefined ? '—' : `${(n / 1048576).toFixed(1)} MB`);
  return (
    <section className="card">
      <h2 className="mb-2 flex items-center gap-2 font-semibold"><HardDrive size={18} className="text-brand-700" />This device</h2>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="label">Storage protection</dt>
          <dd>{info.persisted === null ? 'Not supported by this browser' : info.persisted ? 'Protected – the browser will not clear your data to free space' : 'Not protected – the browser may clear data if the phone runs low on space'}</dd></div>
        <div><dt className="label">Space used by app data</dt><dd>{mb(info.usage)} of {mb(info.quota)} available</dd></div>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        {info.persisted === false && (
          <button className="btn-secondary" onClick={async () => { await navigator.storage.persist(); await refresh(); }}><ShieldCheck size={16} />Protect my data</button>
        )}
        {canInstall && <button className="btn-secondary" onClick={install}><Download size={16} />Install app</button>}
      </div>
      <p className="mt-2 text-xs text-ink-500">Installing the app to the home screen is the best way to keep the browser from clearing its data.</p>
    </section>
  );
}

export default function ProfileTab({ onToast }: { onToast: (m: string) => void }) {
  const saved = useLiveQuery(() => getSettings(), []);
  const [f, setF] = useState<AppSettings | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (saved && !f) setF(saved); }, [saved, f]);
  if (!f || !saved) return <p className="text-ink-500">Loading…</p>;

  const dirty = JSON.stringify(editable(f)) !== JSON.stringify(editable(saved));
  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => { setF({ ...f, [k]: v }); setErrors((p) => { const n = { ...p }; delete n[k as string]; return n; }); };
  const text = (k: keyof AppSettings, extra?: { upper?: boolean }) => (
    <input className="input" value={String(f[k] ?? '')} onChange={(e) => set(k, (extra?.upper ? e.target.value.toUpperCase() : e.target.value) as never)} />
  );

  const save = async () => {
    const e = validate(f);
    setErrors(e);
    if (Object.keys(e).length) { onToast('Please fix the highlighted fields.'); return; }
    setSaving(true);
    try {
      const { id: _id, lastBackupDate: _l, fieldConfig: _f, kycItems: _k, ...patch } = f;
      await saveSettings({ ...patch, refPrefix: f.refPrefix.trim(), meName: f.meName.trim() });
      onToast('Settings saved');
    } catch (err) { onToast(`Could not save: ${err instanceof Error ? err.message : String(err)}`); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="mb-3 font-semibold">Marketing Executive</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="ME name">{text('meName')}</Field>
          <Field label="Designation">{text('meDesignation')}</Field>
          <Field label="Employee ID">{text('meEmployeeId')}</Field>
        </div>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Office</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Office / unit name">{text('officeName')}</Field>
          <Field label="Division">{text('divisionName')}</Field>
          <Field label="Office address" className="md:col-span-2">
            <textarea className="input" rows={2} value={f.officeAddress} onChange={(e) => set('officeAddress', e.target.value)} />
          </Field>
          <Field label="Office PIN" error={errors.officePin}>
            <input className="input font-mono" inputMode="numeric" value={f.officePin} onChange={(e) => set('officePin', digitsOnly(e.target.value, 6))} />
          </Field>
          <Field label="Default place of execution" hint="Pre-fills ‘Place’ in Generate Docs">{text('defaultPlace')}</Field>
        </div>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Products and application address</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Extra product names (one per line)">
            <textarea className="input" rows={4} value={f.extraServices ?? ''} onChange={(e) => set('extraServices', e.target.value)} />
          </Field>
          <Field label="Application addressed to">
            <textarea className="input" rows={4} value={f.applicationTo ?? ''} onChange={(e) => set('applicationTo', e.target.value)} />
          </Field>
        </div>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Reference numbers & defaults</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Reference prefix" error={errors.refPrefix}>
            <input className="input font-mono" value={f.refPrefix} onChange={(e) => set('refPrefix', e.target.value)} />
          </Field>
          <Field label="Next sequence number" error={errors.nextRefSequence} hint="Goes up by 1 each time you generate documents">
            <input className="input font-mono" inputMode="numeric" value={f.nextRefSequence || ''} onChange={(e) => set('nextRefSequence', Number(digitsOnly(e.target.value, 6)) || 0)} />
          </Field>
          <Field label="Default agreement term (years)" error={errors.defaultAgreementTermYears}>
            <input className="input" inputMode="numeric" value={f.defaultAgreementTermYears || ''} onChange={(e) => set('defaultAgreementTermYears', Number(digitsOnly(e.target.value, 2)) || 0)} />
          </Field>
        </div>
        <p className="mt-2 text-sm text-ink-700">Next reference number: <code className="rounded bg-ink-100 px-1.5 py-0.5 font-bold">{formatReference({ refPrefix: f.refPrefix, nextRefSequence: Math.max(1, f.nextRefSequence) })}</code></p>
      </section>

      <div className="sticky bottom-16 z-10 flex items-center justify-between gap-2 rounded-xl border border-ink-200 bg-surface/95 p-3 shadow-lg backdrop-blur md:bottom-3">
        <span className="text-sm text-ink-500">{dirty ? 'You have unsaved changes.' : 'All changes saved.'}</span>
        <div className="flex gap-2">
          {dirty && <button className="btn-secondary" onClick={() => { setF(saved); setErrors({}); }}>Discard</button>}
          <button className="btn-primary" disabled={!dirty || saving} onClick={save}><Save size={16} />{saving ? 'Saving…' : 'Save settings'}</button>
        </div>
      </div>

      <DeviceCard />
    </div>
  );
}
