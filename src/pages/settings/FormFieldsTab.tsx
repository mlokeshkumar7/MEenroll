import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { DEFAULT_KYC_ITEMS, getSettings, saveSettings } from '../../db/db';
import { Badge } from '../../components/ui';
import { FIELD_REGISTRY, STEP_TITLES, resolveField, type FieldConfig, type FieldDef, type FieldOverride, type FieldStep } from '../../lib/formFields';
import { cx } from '../../lib/utils';
import type { KycTemplateItem } from '../../types';

type Mode = 'req' | 'opt' | 'hid';

function Row({ def, cfg, onChange }: { def: FieldDef; cfg: FieldConfig; onChange: (key: string, o: FieldOverride | null) => void }) {
  const r = resolveField(def, cfg);
  const mode: Mode = r.hidden ? 'hid' : r.required ? 'req' : 'opt';
  const set = (m: Mode) => {
    const o = { ...(cfg[def.key as string] ?? {}) };
    o.hidden = m === 'hid'; o.required = m === 'req';
    onChange(def.key as string, o);
  };
  const options: [Mode, string, boolean][] = [
    ['req', 'Required', false],
    ['opt', 'Optional', !!def.lockRequired],
    ['hid', 'Hidden', !!def.lockVisible],
  ];
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{r.label}</span>
            {r.changed && <Badge tone="blue">Changed</Badge>}
            {(def.lockRequired || def.lockVisible) && <Badge tone="gray">Always required</Badge>}
          </div>
          {def.note && <p className="text-xs text-ink-500">{def.note}</p>}
        </div>
        <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-ink-300" role="group" aria-label={`Rule for ${r.label}`}>
          {options.map(([m, label, locked]) => (
            <button key={m} type="button" disabled={locked} aria-pressed={mode === m} onClick={() => set(m)}
              className={cx('min-h-[36px] px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-30',
                mode === m ? (m === 'req' ? 'bg-brand-700 text-white' : m === 'opt' ? 'bg-ink-700 text-white' : 'bg-ink-200 text-ink-900') : 'bg-surface text-ink-500')}>{label}</button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input className="input !py-1.5 text-sm" placeholder={`Rename (default: ${def.label})`} value={cfg[def.key as string]?.label ?? ''}
          onChange={(e) => onChange(def.key as string, { ...(cfg[def.key as string] ?? {}), label: e.target.value })} aria-label={`Rename ${def.label}`} />
        {r.changed && <button className="btn-secondary !min-h-[36px] !px-2.5" title="Back to the standard setting" onClick={() => onChange(def.key as string, null)}><RotateCcw size={15} /></button>}
      </div>
    </li>
  );
}

export default function FormFieldsTab({ onToast }: { onToast: (m: string) => void }) {
  const settings = useLiveQuery(() => getSettings(), []);
  const [newKyc, setNewKyc] = useState('');
  const [open, setOpen] = useState<FieldStep | 0>(1);
  if (!settings) return <p className="text-ink-500">Loading…</p>;
  const cfg = settings.fieldConfig;

  const change = async (key: string, o: FieldOverride | null) => {
    const next: FieldConfig = { ...cfg };
    if (o === null) delete next[key]; else next[key] = o;
    await saveSettings({ fieldConfig: next });
  };
  const resetAll = async () => { await saveSettings({ fieldConfig: {} }); onToast('All fields are back to the standard setting'); };
  const changed = FIELD_REGISTRY.filter((d) => resolveField(d, cfg).changed).length;
  const reqCount = FIELD_REGISTRY.filter((d) => resolveField(d, cfg).required).length;

  const kyc = settings.kycItems;
  const saveKyc = (list: KycTemplateItem[]) => saveSettings({ kycItems: list });
  const moveKyc = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= kyc.length) return; const c = [...kyc]; [c[i], c[j]] = [c[j], c[i]]; void saveKyc(c); };

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="font-semibold">Customer form – what must be filled in?</h2>
        <p className="mt-1 text-sm text-ink-700">
          Choose, for every question in the New Customer form, whether it is <b>Required</b>, <b>Optional</b> or <b>Hidden</b>. You can also rename it.
          Changes save instantly and apply to the next customer you enter. “Save as Draft” never needs required fields.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <Badge tone="red">{reqCount} required</Badge><Badge tone="blue">{changed} changed from standard</Badge>
          {changed > 0 && <button className="btn-secondary !min-h-[36px]" onClick={resetAll}><RotateCcw size={15} />Reset everything</button>}
        </div>
        <p className="mt-3 text-xs text-ink-500">Questions that belong to one customer category (e.g. “Products exported”) are edited under <b>Categories & Fields</b>, where each can also be made required.</p>
      </section>

      {([1, 2, 3, 4] as FieldStep[]).map((st) => {
        const defs = FIELD_REGISTRY.filter((d) => d.step === st);
        const isOpen = open === st;
        return (
          <section key={st} className="card">
            <button className="flex w-full items-center justify-between text-left font-semibold" onClick={() => setOpen(isOpen ? 0 : st)} aria-expanded={isOpen}>
              {STEP_TITLES[st]}
              <span className="text-sm font-normal text-ink-500">{defs.filter((d) => resolveField(d, cfg).required).length} required · {isOpen ? 'Hide' : 'Show'}</span>
            </button>
            {isOpen && <ul className="mt-2 divide-y divide-ink-100">{defs.map((d) => <Row key={d.key as string} def={d} cfg={cfg} onChange={change} />)}</ul>}
          </section>
        );
      })}

      <section className="card">
        <h2 className="font-semibold">Default KYC checklist</h2>
        <p className="mt-1 text-sm text-ink-700">Documents offered for every <b>new</b> customer. Mark the ones you must always collect as <b>Required</b>; customers can still be saved while they are pending.</p>
        <ul className="mt-3 divide-y divide-ink-100">
          {kyc.map((k, i) => (
            <li key={`${k.item}-${i}`} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1 text-sm font-medium">{k.item}</span>
              <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" className="h-4 w-4 accent-brand-700" checked={k.mandatory}
                onChange={(e) => saveKyc(kyc.map((x, j) => (j === i ? { ...x, mandatory: e.target.checked } : x)))} />Required</label>
              <button className="btn-secondary !min-h-[36px] !px-2" aria-label="Move up" disabled={i === 0} onClick={() => moveKyc(i, -1)}><ArrowUp size={14} /></button>
              <button className="btn-secondary !min-h-[36px] !px-2" aria-label="Move down" disabled={i === kyc.length - 1} onClick={() => moveKyc(i, 1)}><ArrowDown size={14} /></button>
              <button className="btn-secondary !min-h-[36px] !px-2 !text-brand-700" aria-label={`Remove ${k.item}`} onClick={() => saveKyc(kyc.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
            </li>
          ))}
          {kyc.length === 0 && <li className="py-3 text-sm text-ink-500">No default documents. New customers start with an empty checklist.</li>}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <input className="input !w-auto min-w-[12rem] flex-1" placeholder="Add a document, e.g. Udyam Certificate" value={newKyc} onChange={(e) => setNewKyc(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); document.getElementById('add-kyc-default')?.click(); } }} />
          <button id="add-kyc-default" className="btn-secondary" onClick={() => { const t = newKyc.trim(); if (!t) return; void saveKyc([...kyc, { item: t, mandatory: false }]); setNewKyc(''); }}><Plus size={16} />Add</button>
          <button className="btn-secondary" onClick={() => { void saveKyc(DEFAULT_KYC_ITEMS); onToast('Standard checklist restored'); }}><RotateCcw size={15} />Restore standard list</button>
        </div>
      </section>
    </div>
  );
}
