import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, ExternalLink, Plus, Save, Trash2 } from 'lucide-react';
import {
  blankCustomer, computeAgreementEnd, db, findDuplicate, generateRecordNumber,
  getSettings, logActivity,
} from '../db/db';
import { defOf, resolveField, validateStep, type FieldConfig, type FieldStep } from '../lib/formFields';
import { Field, PageTitle, Toast } from '../components/ui';
import { useOnline } from '../lib/hooks';
import { createAutosaver } from '../lib/autosave';
import { canAutosave, recordSnapshot, toRecord } from '../lib/wizardSave';
import { liveMessages } from '../lib/validators';
import {
  alnumUpper, cx, digitsOnly, displayName, formatDMY, INDIAN_STATES,
} from '../lib/utils';
import {
  BILLING_CYCLES, CONSTITUTIONS, PAYMENT_MODES, SERVICES,
  type Category, type Customer, type CustomerStatus, type KycStatus, type ServiceType,
} from '../types';

type Errors = Record<string, string>;
const STEPS = ['Business', 'Contact', 'Category', 'Review & KYC'];
const GSTIN_URL = 'https://services.gst.gov.in/services/searchtp';
const DGFT_URL = 'https://www.dgft.gov.in/CP/';

// ── Validation (driven by Settings → Form Fields) ─────────────
function validate(step: number, f: Customer, cat: Category | undefined, cfg: FieldConfig): Errors {
  const e: Errors = validateStep(step as FieldStep, f, cfg);
  if (step === 3) {
    cat?.customFields.forEach((cf) => {
      if (cf.required && !(f.dynamicFields[cf.key] ?? '').trim()) e[`dyn.${cf.key}`] = `${cf.label} is required`;
    });
  }
  return e;
}

// ── Page ───────────────────────────────────────────────────────
export default function Wizard() {
  const { id } = useParams();
  const navigate = useNavigate();
  const online = useOnline();
  const editingId = id ? Number(id) : undefined;

  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const settings = useLiveQuery(() => getSettings(), []);
  const cfg: FieldConfig = settings?.fieldConfig ?? {};
  const [f, setF] = useState<Customer | null>(null);
  const extraServices = useLiveQuery(async () => (await getSettings()).extraServices, []);
  const [notFound, setNotFound] = useState(false);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState<Errors>({});
  const [bizSame, setBizSame] = useState(false);
  const [corrMode, setCorrMode] = useState<'none' | 'reg' | 'biz'>('none');
  const [panManual, setPanManual] = useState(false);
  const [dups, setDups] = useState<{ gstin?: Customer; iec?: Customer }>({});
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState(false);
  const [newKyc, setNewKyc] = useState('');
  const [auto, setAuto] = useState<{ state: 'idle' | 'saving' | 'saved' | 'error'; at?: string; message?: string }>({ state: 'idle' });
  const [leaveModal, setLeaveModal] = useState<string | null>(null);

  // What is on screen vs what is saved (refs, so timers and the leave-blocker always see the latest values)
  const fRef = useRef<Customer | null>(null);
  const catRef = useRef<Category | undefined>(undefined);
  const baseline = useRef<{ id?: number; json: string | null; rec: Customer | null }>({ json: null, rec: null });
  const savedJson = useRef<string | null>(null); // snapshot of the last version that reached the database (or was loaded)
  const lock = useRef<Promise<unknown>>(Promise.resolve());
  const allowLeave = useRef(false);
  const serial = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const p = lock.current.then(fn, fn); lock.current = p.catch(() => undefined); return p;
  }, []);

  // Load existing or start blank
  useEffect(() => {
    (async () => {
      // the first auto-save moves a new customer from /customers/new to /customers/:id/edit; keep what is on screen then
      if (editingId && fRef.current?.id === editingId) return;
      if (editingId) {
        const c = await db.customers.get(editingId);
        if (!c) { setNotFound(true); return; }
        setF(c); baseline.current = { id: c.id, json: null, rec: c };
        setBizSame(!!c.registeredAddress && c.businessAddress === c.registeredAddress);
        setPanManual(!!c.pan && (!c.gstin || c.pan !== c.gstin.slice(2, 12)));
      } else {
        const s = await getSettings();
        const blank = blankCustomer('', {
          agreementTermYears: s.defaultAgreementTermYears,
          kycChecklist: s.kycItems.map((k) => ({ item: k.item, mandatory: k.mandatory, status: 'Pending' as const, updatedAt: new Date().toISOString() })),
        });
        setF(blank); baseline.current = { id: undefined, json: null, rec: blank };
      }
    })();
  }, [editingId]);

  const set = <K extends keyof Customer>(k: K, v: Customer[K]) => setF((p) => (p ? { ...p, [k]: v } : p));
  const clearErr = (k: string) => setErrors((p) => { if (!p[k]) return p; const n = { ...p }; delete n[k]; return n; });

  // "Same as" address syncing
  useEffect(() => {
    setF((p) => (p && bizSame && p.businessAddress !== p.registeredAddress ? { ...p, businessAddress: p.registeredAddress } : p));
  }, [bizSame, f?.registeredAddress]);
  useEffect(() => {
    setF((p) => {
      if (!p || corrMode === 'none') return p;
      const src = corrMode === 'reg' ? p.registeredAddress : p.businessAddress;
      return p.correspondenceAddress === src ? p : { ...p, correspondenceAddress: src };
    });
  }, [corrMode, f?.registeredAddress, f?.businessAddress]);

  // Duplicate detection (GSTIN / IEC) – runs on every change, debounced
  useEffect(() => {
    if (!f) return;
    let alive = true;
    const t = setTimeout(async () => {
      const g = f.gstin.length === 15 ? await findDuplicate('gstin', f.gstin, f.id) : undefined;
      const i = f.iec.length === 10 ? await findDuplicate('iec', f.iec, f.id) : undefined;
      if (alive) setDups({ gstin: g, iec: i });
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [f?.gstin, f?.iec, f?.id]); // eslint-disable-line

  const cat = useMemo(() => categories?.find((c) => c.id === f?.categoryId), [categories, f?.categoryId]);
  fRef.current = f; catRef.current = cat;
  if (f && categories && savedJson.current === null && baseline.current.rec) savedJson.current = recordSnapshot(baseline.current.rec, catRef.current);
  const isDirty = () => !!fRef.current && savedJson.current !== null && recordSnapshot(fRef.current, catRef.current) !== savedJson.current;

  /** Writes the current draft (create or update). Used by auto-save; the explicit Save buttons below use the same writer. */
  const writeDraft = useCallback(() => serial(async () => {
    const cur = fRef.current;
    if (!cur || !canAutosave(cur)) return;
    const snap = recordSnapshot(cur, catRef.current);
    if (snap === savedJson.current && cur.id) return; // nothing new
    setAuto({ state: 'saving' });
    const rec = toRecord(cur, 'Draft', catRef.current, new Date().toISOString());
    if (rec.id) await db.customers.put(rec);
    else {
      const { id: _omit, ...rest } = rec;
      rest.recordNumber = await generateRecordNumber(); rest.createdAt = rec.updatedAt;
      const newId = await db.customers.add(rest as Customer);
      rec.id = newId; rec.recordNumber = rest.recordNumber; rec.createdAt = rest.createdAt;
      await logActivity(newId, 'created', 'Customer started as Draft (saved automatically)');
      allowLeave.current = true; // our own address change must not trigger the leave warning
      setF((p) => (p ? { ...p, id: newId, recordNumber: rec.recordNumber, createdAt: rec.createdAt } : p));
      fRef.current = { ...cur, id: newId, recordNumber: rec.recordNumber, createdAt: rec.createdAt };
      navigate(`/customers/${newId}/edit`, { replace: true });
      setTimeout(() => { allowLeave.current = false; }, 0);
    }
    savedJson.current = snap;
    setAuto({ state: 'saved', at: new Date().toISOString() });
  }), [navigate, serial]);

  const saver = useRef(createAutosaver(() => writeDraft(), { onError: (e) => setAuto({ state: 'error', message: e instanceof Error ? e.message : String(e) }) }));
  useEffect(() => { saver.current = createAutosaver(() => writeDraft(), { onError: (e) => setAuto({ state: 'error', message: e instanceof Error ? e.message : String(e) }) }); return () => saver.current.cancel(); }, [writeDraft]);

  // every change to a draft that has a name starts (or restarts) the auto-save timer
  useEffect(() => { if (f && canAutosave(f) && isDirty()) saver.current.schedule(); }, [f]); // eslint-disable-line react-hooks/exhaustive-deps

  // closing the tab, or the phone putting the app in the background: save what is waiting, warn about what cannot be saved
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void saver.current.flush().catch(() => undefined); };
    const onUnload = (e: BeforeUnloadEvent) => { if (isDirty()) { void saver.current.flush().catch(() => undefined); e.preventDefault(); e.returnValue = ''; } };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onUnload);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('beforeunload', onUnload); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // moving to another page inside the app: save quietly if we can, otherwise ask
  const blocker = useBlocker(() => !allowLeave.current && isDirty());
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    (async () => {
      const cur = fRef.current;
      if (cur && canAutosave(cur)) {
        try { await saver.current.flush(); await writeDraft(); if (!isDirty()) { blocker.proceed(); return; } }
        catch (e) { setLeaveModal(`The draft could not be saved automatically (${e instanceof Error ? e.message : 'unknown problem'}).`); return; }
      }
      setLeaveModal(cur && cur.status === 'Completed' ? 'You changed this customer but have not saved the changes.' : 'This customer has no business name yet, so it has not been saved.');
    })();
  }, [blocker.state]); // eslint-disable-line react-hooks/exhaustive-deps

  if (notFound) return <div className="card">Customer not found. <Link className="underline" to="/customers/new">Start a new one</Link></div>;
  if (!f || !categories || !settings) return <p className="text-ink-500">Loading…</p>;

  const onGstin = (raw: string) => {
    const v = alnumUpper(raw, 15);
    setF((p) => {
      if (!p) return p;
      const next = { ...p, gstin: v };
      if (v.length === 15 && !panManual) next.pan = v.slice(2, 12); // PAN is characters 3–12 of the GSTIN
      return next;
    });
    clearErr('gstin');
  };

  const goNext = () => {
    const e = validate(step, f, cat, cfg);
    setErrors(e);
    if (Object.keys(e).length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    setStep((s) => Math.min(4, s + 1));
    window.scrollTo({ top: 0 });
  };

  async function save(status: CustomerStatus) {
    if (!f) return;
    if (status === 'Completed') {
      for (const s of [1, 2, 3, 4]) {
        const e = validate(s, f, cat, cfg);
        if (Object.keys(e).length) { setErrors(e); setStep(s); window.scrollTo({ top: 0 }); return; }
      }
    } else if (!f.legalName.trim() && !f.tradeName.trim()) {
      setToast('Enter at least a business name before saving a draft.'); return;
    }
    setSaving(true);
    try {
      saver.current.cancel();
      const rec = await serial(async () => {
        const rec = toRecord(f, status, cat, new Date().toISOString());
        if (rec.id) {
          await db.customers.put(rec);
          await logActivity(rec.id, f.status !== status ? 'status' : 'updated', `Saved as ${status}`);
        } else {
          const { id: _omit, ...rest } = rec;
          rest.recordNumber = await generateRecordNumber();
          rest.createdAt = rec.updatedAt;
          const newId = await db.customers.add(rest as Customer);
          rec.id = newId; rec.recordNumber = rest.recordNumber; rec.createdAt = rest.createdAt;
          await logActivity(newId, 'created', `Customer enrolled as ${status}`);
        }
        return rec;
      });
      savedJson.current = recordSnapshot(rec, cat);
      setF(rec);
      setErrors({});
      setAuto({ state: 'saved', at: rec.updatedAt });
      if (status === 'Completed') { allowLeave.current = true; navigate('/', { state: { toast: `${displayName(rec)} saved (${rec.recordNumber})` } }); }
      else {
        setToast(`Draft saved (${rec.recordNumber})`);
        if (!editingId && rec.id) { allowLeave.current = true; navigate(`/customers/${rec.id}/edit`, { replace: true }); setTimeout(() => { allowLeave.current = false; }, 0); }
      }
    } catch (err) {
      setToast(`Could not save: ${err instanceof Error ? err.message : String(err)}. Your entries are still on screen.`);
    } finally { setSaving(false); }
  }

  const live = liveMessages(f);
  const err = (k: string) => errors[k];
  /** Label / required / hidden / error for a standard field, from the ME's own form settings. */
  const fc = (key: string) => {
    const def = defOf(key)!; const r = resolveField(def, cfg);
    return { label: r.label, required: r.required, hidden: r.hidden || (!!def.visibleWhen && !def.visibleWhen(f)), error: errors[key] ?? live.errors[key] };
  };
  const missingBy = ([1, 2, 3, 4] as const).map((n) => Object.keys(validate(n, f, cat, cfg)).length);
  const kycMissing = f.kycChecklist.filter((k) => k.mandatory && k.status === 'Pending');

  return (
    <div>
      <PageTitle
        title={editingId ? 'Edit Customer' : 'New Customer'}
        sub={f.recordNumber ? f.recordNumber : 'Record number is assigned on first save'}
      />

      <p className="mb-2 min-h-[1.25rem] text-xs" role="status" aria-live="polite">
        {auto.state === 'saving' && <span className="text-ink-500">Saving…</span>}
        {auto.state === 'saved' && <span className="text-green-700"><Check size={12} className="mr-1 inline" />Draft saved automatically at {new Date(auto.at!).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>}
        {auto.state === 'error' && <span className="text-red-700">Could not save automatically ({auto.message}). Your entries are still on screen. <button className="underline" onClick={() => saver.current.schedule()}>Try again</button></span>}
        {auto.state === 'idle' && !canAutosave(f) && f.status === 'Draft' && <span className="text-ink-500">Enter the business name and this draft will be saved automatically.</span>}
      </p>

      {/* Step indicator */}
      <ol className="mb-2 grid grid-cols-4 gap-1.5">
        {STEPS.map((label, i) => {
          const n = i + 1; const done = n < step; const active = n === step; const miss = missingBy[i];
          return (
            <li key={label}>
              <button onClick={() => setStep(n)} className={cx('relative w-full rounded-lg border px-1 py-2 text-center text-[11px] font-semibold sm:text-xs',
                active ? 'border-brand-700 bg-brand-700 text-white' : done && miss === 0 ? 'border-green-300 bg-green-50 text-green-800' : 'border-ink-200 bg-surface text-ink-500')}>
                {done && miss === 0 ? <Check size={12} className="mr-1 inline" /> : `${n}. `}{label}
                {miss > 0 && n <= step && !active && <span className="absolute -right-1 -top-1 rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white" title={`${miss} required field(s) missing`}>{miss}</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mb-3 text-xs text-ink-500">
        <span className="font-bold text-brand-700">*</span> = required. Not every field is needed to <b>Save as Draft</b>.{' '}
        <Link to="/settings" className="underline">Change which fields are required</Link>
      </p>

      {Object.keys(errors).length > 0 && (
        <div className="mb-3 rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm text-brand-800" role="alert">
          <b>{Object.keys(errors).length} thing(s) need your attention</b> on this step — see the red messages below. (You can still use <b>Save as Draft</b>.)
        </div>
      )}

      <div className="card space-y-4">
        {/* ───────────── STEP 1 ───────────── */}
        {step === 1 && (<>
          <div className="grid gap-4 md:grid-cols-2">
            <Field {...fc('legalName')} className="md:col-span-2">
              <input className="input" value={f.legalName} onChange={(e) => { set('legalName', e.target.value); clearErr('legalName'); }} autoComplete="off" />
            </Field>
            <Field {...fc('tradeName')}><input className="input" value={f.tradeName} onChange={(e) => set('tradeName', e.target.value)} /></Field>
            <Field {...fc('constitution')}>
              <select className="input" value={f.constitution} onChange={(e) => { set('constitution', e.target.value as Customer['constitution']); clearErr('constitution'); }}>
                <option value="">Select…</option>{CONSTITUTIONS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>

            <Field {...fc('gstin')} hint={`${f.gstin.length}/15`}>
              <input className="input font-mono" value={f.gstin} onChange={(e) => onGstin(e.target.value)} inputMode="text" autoCapitalize="characters" />
            </Field>
            <Field {...fc('pan')} hint={live.hints.pan ?? (panManual ? 'Manually edited' : 'Characters 3–12 of GSTIN')}>
              <input className="input font-mono" value={f.pan} autoCapitalize="characters"
                onChange={(e) => { const v = alnumUpper(e.target.value, 10); setPanManual(v !== '' && v !== f.gstin.slice(2, 12)); set('pan', v); clearErr('pan'); }} />
            </Field>
            <Field {...fc('iec')} hint={`${f.iec.length}/10`}>
              <input className="input font-mono" value={f.iec} autoCapitalize="characters"
                onChange={(e) => { set('iec', alnumUpper(e.target.value, 10)); clearErr('iec'); }} />
            </Field>
            {(['Pvt Ltd', 'Public Ltd', 'LLP'] as string[]).includes(f.constitution) && (
              <Field {...fc('cin')}><input className="input font-mono" value={f.cin} onChange={(e) => set('cin', e.target.value.toUpperCase())} /></Field>
            )}
          </div>

          {(dups.gstin || dups.iec) && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <div className="mb-1 flex items-center gap-2 font-semibold"><AlertTriangle size={16} />Possible duplicate customer</div>
              {([['GSTIN', dups.gstin], ['IEC', dups.iec]] as const).filter(([, c]) => c).map(([k, c]) => (
                <div key={k} className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <span>This {k} already belongs to <b>{displayName(c!)}</b> ({c!.recordNumber}).</span>
                  <a className="btn-secondary !min-h-[36px] !py-1" href={`#/customers/${c!.id}`} target="_blank" rel="noreferrer">Open Existing Customer<ExternalLink size={14} /></a>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {[['Verify on GST Portal', GSTIN_URL], ['Verify on DGFT Portal', DGFT_URL]].map(([label, url]) => (
              <button key={label} type="button" disabled={!online} title={online ? '' : 'Offline'}
                onClick={() => window.open(url, '_blank', 'noopener')} className="btn-secondary !min-h-[38px] !py-1.5 text-xs">
                {label}<ExternalLink size={13} />{!online && <span className="text-ink-500">(Offline)</span>}
              </button>
            ))}
          </div>

          <Field {...fc('registeredAddress')}>
            <textarea className="input" rows={3} value={f.registeredAddress} onChange={(e) => { set('registeredAddress', e.target.value); clearErr('registeredAddress'); }} />
          </Field>
          <Field {...fc('businessAddress')}>
            <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={bizSame} onChange={(e) => setBizSame(e.target.checked)} className="h-4 w-4" />Same as Registered Office</label>
            <textarea className="input" rows={3} value={f.businessAddress} disabled={bizSame} onChange={(e) => set('businessAddress', e.target.value)} />
          </Field>
          <div className="grid gap-4 md:grid-cols-3">
            <Field {...fc('city')}><input className="input" value={f.city} onChange={(e) => set('city', e.target.value)} /></Field>
            <Field {...fc('state')}>
              <select className="input" value={f.state} onChange={(e) => { set('state', e.target.value); clearErr('state'); }}>
                <option value="">Select…</option>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field {...fc('pinCode')}>
              <input className="input font-mono" inputMode="numeric" value={f.pinCode} onChange={(e) => { set('pinCode', digitsOnly(e.target.value, 6)); clearErr('pinCode'); }} />
            </Field>
          </div>
          {!(fc('countryOfEstablishment').hidden && fc('ioss').hidden) && <details className="rounded-lg border border-ink-200 p-3">
            <summary className="cursor-pointer text-sm font-semibold">PDDP / EU details (optional)</summary>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <Field {...fc('countryOfEstablishment')}><input className="input" value={f.countryOfEstablishment} onChange={(e) => set('countryOfEstablishment', e.target.value)} /></Field>
              <Field {...fc('ioss')}><input className="input font-mono" value={f.ioss} onChange={(e) => set('ioss', e.target.value.toUpperCase())} /></Field>
            </div>
          </details>}
        </>)}

        {/* ───────────── STEP 2 ───────────── */}
        {step === 2 && (<>
          <div className="grid gap-4 md:grid-cols-2">
            <Field {...fc('contactName')}><input className="input" value={f.contactName} onChange={(e) => { set('contactName', e.target.value); clearErr('contactName'); }} /></Field>
            <Field {...fc('contactDesignation')}><input className="input" value={f.contactDesignation} onChange={(e) => set('contactDesignation', e.target.value)} /></Field>
            <Field {...fc('mobile')}><input className="input font-mono" inputMode="numeric" value={f.mobile} onChange={(e) => { set('mobile', digitsOnly(e.target.value, 10)); clearErr('mobile'); }} /></Field>
            <Field {...fc('altMobile')}><input className="input font-mono" inputMode="numeric" value={f.altMobile} onChange={(e) => { set('altMobile', digitsOnly(e.target.value, 10)); clearErr('altMobile'); }} /></Field>
            <Field {...fc('email')} className="md:col-span-2"><input className="input" type="email" value={f.email} onChange={(e) => { set('email', e.target.value.trim()); clearErr('email'); }} /></Field>
          </div>
          <Field {...fc('correspondenceAddress')}>
            <div className="mb-2 flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={corrMode === 'reg'} onChange={(e) => setCorrMode(e.target.checked ? 'reg' : 'none')} />Same as Registered Office</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={corrMode === 'biz'} onChange={(e) => setCorrMode(e.target.checked ? 'biz' : 'none')} />Same as Business Address</label>
            </div>
            <textarea className="input" rows={3} value={f.correspondenceAddress} disabled={corrMode !== 'none'} onChange={(e) => { set('correspondenceAddress', e.target.value); clearErr('correspondenceAddress'); }} />
          </Field>
          <div className="grid gap-4 md:grid-cols-3">
            <Field {...fc('signatoryName')}><input className="input" value={f.signatoryName} onChange={(e) => { set('signatoryName', e.target.value); clearErr('signatoryName'); }} /></Field>
            <Field {...fc('signatoryDesignation')}><input className="input" value={f.signatoryDesignation} onChange={(e) => { set('signatoryDesignation', e.target.value); clearErr('signatoryDesignation'); }} /></Field>
            <Field {...fc('signatoryCapacity')} hint="e.g. PROPRIETOR / PARTNER / DIRECTOR"><input className="input" value={f.signatoryCapacity} onChange={(e) => set('signatoryCapacity', e.target.value.toUpperCase())} /></Field>
          </div>
          <button type="button" className="text-sm font-medium text-brand-700 underline"
            onClick={() => setF((p) => p ? { ...p, signatoryName: p.signatoryName || p.contactName, signatoryDesignation: p.signatoryDesignation || p.contactDesignation } : p)}>
            Copy contact person into signatory
          </button>
        </>)}

        {/* ───────────── STEP 3 ───────────── */}
        {step === 3 && (<>
          <Field {...fc('categoryId')}>
            <select className="input" value={f.categoryId ?? ''} onChange={(e) => { set('categoryId', e.target.value ? Number(e.target.value) : null); clearErr('categoryId'); }}>
              <option value="">Select…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {cat && <p className="mt-1 text-xs text-ink-500">{cat.description}</p>}
          </Field>

          <Field {...fc('services')}>
            <div className="flex flex-wrap gap-2">
              {[...new Set([...SERVICES, ...(extraServices ?? '').split('\n').map((x) => x.trim()).filter(Boolean), ...f.services])].map((s) => {
                const on = f.services.includes(s as ServiceType);
                return (
                  <button key={s} type="button" onClick={() => { set('services', on ? f.services.filter((x) => x !== s) : [...f.services, s as ServiceType]); clearErr('services'); }}
                    className={cx('rounded-full border px-3 py-2 text-sm font-medium', on ? 'border-brand-700 bg-brand-700 text-white' : 'border-ink-300 bg-surface')}>{s}</button>
                );
              })}
            </div>
          </Field>

          <div className="grid gap-4 md:grid-cols-3">
            <Field {...fc('commercialType')}><select className="input" value={f.commercialType} onChange={(e) => set('commercialType', e.target.value as Customer['commercialType'])}><option>Commercial</option><option>Non-Commercial</option></select></Field>
            <Field {...fc('paymentMode')}><select className="input" value={f.paymentMode} onChange={(e) => set('paymentMode', e.target.value as Customer['paymentMode'])}>{PAYMENT_MODES.map((m) => <option key={m}>{m}</option>)}</select></Field>
            <Field {...fc('billingCycle')}><select className="input" value={f.billingCycle} onChange={(e) => set('billingCycle', e.target.value as Customer['billingCycle'])}>{BILLING_CYCLES.map((b) => <option key={b} value={b}>{b || 'Not set'}</option>)}</select></Field>
            <Field {...fc('monthlyArticles')}><input className="input" inputMode="numeric" value={f.monthlyArticles} onChange={(e) => set('monthlyArticles', digitsOnly(e.target.value, 8))} /></Field>
            <Field {...fc('expectedMonthlyPostage')}><input className="input" inputMode="numeric" value={f.expectedMonthlyPostage} onChange={(e) => set('expectedMonthlyPostage', digitsOnly(e.target.value, 10))} /></Field>
            <div className="flex flex-col justify-end gap-2 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={f.isGovtEntity} onChange={(e) => set('isGovtEntity', e.target.checked)} />Govt / Bank / PSU</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={f.nationalAccount} onChange={(e) => set('nationalAccount', e.target.checked)} />National account (multiple booking locations)</label>
            </div>
          </div>
          {f.nationalAccount && (
            <Field label="Booking Locations & Nodal Office"><textarea className="input" rows={2} value={f.bookingLocations} onChange={(e) => set('bookingLocations', e.target.value)} /></Field>
          )}

          <div className="grid gap-4 md:grid-cols-4">
            <Field {...fc('agreementStart')}><input type="date" className="input" value={f.agreementStart ?? ''} onChange={(e) => set('agreementStart', e.target.value || null)} /></Field>
            <Field label="Term (years)"><input className="input" inputMode="numeric" value={f.agreementTermYears} onChange={(e) => set('agreementTermYears', Math.max(1, Number(digitsOnly(e.target.value, 2)) || 1))} /></Field>
            <Field {...fc('postalCustomerId')}><input className="input" value={f.postalCustomerId} onChange={(e) => set('postalCustomerId', e.target.value)} /></Field>
            <Field {...fc('contractId')}><input className="input" value={f.contractId} onChange={(e) => set('contractId', e.target.value)} /></Field>
          </div>
          {f.agreementStart && <p className="text-xs text-ink-500">Agreement ends on {formatDMY(computeAgreementEnd(f.agreementStart, f.agreementTermYears))}</p>}

          {cat && cat.customFields.length > 0 && (
            <div>
              <h3 className="mb-2 border-t border-ink-200 pt-4 font-semibold">{cat.name} details</h3>
              <div className="grid gap-4 md:grid-cols-2">
                {cat.customFields.map((cf) => {
                  const val = f.dynamicFields[cf.key] ?? '';
                  const upd = (v: string) => { setF((p) => p ? { ...p, dynamicFields: { ...p.dynamicFields, [cf.key]: v } } : p); clearErr(`dyn.${cf.key}`); };
                  return (
                    <Field key={cf.key} label={cf.label} required={cf.required} error={err(`dyn.${cf.key}`)} className={cf.type === 'textarea' ? 'md:col-span-2' : ''}>
                      {cf.type === 'textarea' ? <textarea className="input" rows={3} value={val} onChange={(e) => upd(e.target.value)} />
                        : cf.type === 'select' ? <select className="input" value={val} onChange={(e) => upd(e.target.value)}><option value="">Select…</option>{(cf.options ?? []).map((o) => <option key={o}>{o}</option>)}</select>
                        : <input className="input" type={cf.type === 'number' ? 'number' : 'text'} inputMode={cf.type === 'number' ? 'numeric' : undefined} value={val} onChange={(e) => upd(e.target.value)} />}
                    </Field>
                  );
                })}
              </div>
            </div>
          )}
        </>)}

        {/* ───────────── STEP 4 ───────────── */}
        {step === 4 && (<>
          <section>
            <h3 className="mb-2 font-semibold">Summary</h3>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {([
                ['Legal name', f.legalName], ['Trade name', f.tradeName], ['Constitution', f.constitution],
                ['GSTIN', f.gstin], ['IEC', f.iec], ['PAN', f.pan],
                ['Registered office', f.registeredAddress], ['Business address', f.businessAddress],
                ['Location', [f.city, f.state, f.pinCode].filter(Boolean).join(', ')],
                ['Contact', [f.contactName, f.mobile, f.email].filter(Boolean).join(' · ')],
                ['Signatory', [f.signatoryName, f.signatoryDesignation].filter(Boolean).join(', ')],
                ['Category', cat?.name ?? ''], ['Services', f.services.join(', ')],
                ['Payment / Billing', [f.paymentMode, f.billingCycle].filter(Boolean).join(' · ')],
                ['Agreement', f.agreementStart ? `${formatDMY(f.agreementStart)} → ${formatDMY(computeAgreementEnd(f.agreementStart, f.agreementTermYears))}` : ''],
                ...(cat?.customFields ?? []).map((cf) => [cf.label, f.dynamicFields[cf.key] ?? ''] as [string, string]),
              ] as [string, string][]).map(([k, v]) => (
                <div key={k}><dt className="label">{k}</dt><dd className="whitespace-pre-line">{v || <span className="text-ink-300">—</span>}</dd></div>
              ))}
            </dl>
          </section>

          <section className="border-t border-ink-200 pt-4">
            <h3 className="mb-2 font-semibold">KYC document checklist</h3>
            {kycMissing.length > 0 && (
              <p className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                Still to collect (required): <b>{kycMissing.map((k) => k.item).join(', ')}</b>. You can save now and tick them off later from the customer’s page.
              </p>
            )}
            <ul className="space-y-2">
              {f.kycChecklist.map((k, i) => (
                <li key={`${k.item}-${i}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-ink-200 p-2">
                  <span className="min-w-0 flex-1 text-sm font-medium">{k.item}{k.mandatory && <span className="ml-2 rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-brand-800">Required</span>}</span>
                  <label className="flex items-center gap-1 text-xs text-ink-500"><input type="checkbox" className="h-4 w-4 accent-brand-700" checked={!!k.mandatory}
                    onChange={(e) => set('kycChecklist', f.kycChecklist.map((x, j) => j === i ? { ...x, mandatory: e.target.checked } : x))} />Required</label>
                  <div className="flex overflow-hidden rounded-lg border border-ink-300">
                    {(['Pending', 'Collected', 'Submitted'] as KycStatus[]).map((s) => (
                      <button key={s} type="button" onClick={() => set('kycChecklist', f.kycChecklist.map((x, j) => j === i ? { ...x, status: s, updatedAt: new Date().toISOString() } : x))}
                        className={cx('px-2.5 py-2 text-xs font-semibold', k.status === s ? (s === 'Pending' ? 'bg-amber-500 text-white' : s === 'Collected' ? 'bg-blue-600 text-white' : 'bg-green-600 text-white') : 'bg-surface text-ink-500')}>{s}</button>
                    ))}
                  </div>
                  <button type="button" aria-label={`Remove ${k.item}`} className="p-2 text-ink-500" onClick={() => set('kycChecklist', f.kycChecklist.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex gap-2">
              <input className="input" placeholder="Add custom checklist item…" value={newKyc} onChange={(e) => setNewKyc(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); document.getElementById('add-kyc')?.click(); } }} />
              <button id="add-kyc" type="button" className="btn-secondary" onClick={() => {
                const t = newKyc.trim(); if (!t) return;
                set('kycChecklist', [...f.kycChecklist, { item: t, status: 'Pending', updatedAt: new Date().toISOString() }]); setNewKyc('');
              }}><Plus size={16} />Add</button>
            </div>
          </section>

          <section className="grid gap-4 border-t border-ink-200 pt-4 md:grid-cols-2">
            <Field {...fc('followUpDate')}><input type="date" className="input" value={f.followUpDate ?? ''} onChange={(e) => set('followUpDate', e.target.value || null)} /></Field>
            <Field {...fc('notes')}><textarea className="input" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
          </section>
        </>)}
      </div>

      {/* Footer actions */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <button className="btn-secondary" disabled={step === 1} onClick={() => setStep((s) => s - 1)}><ChevronLeft size={16} />Back</button>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" disabled={saving} onClick={() => save('Draft')}><Save size={16} />Save as Draft</button>
          {step < 4
            ? <button className="btn-primary" onClick={goNext}>Next<ChevronRight size={16} /></button>
            : <button className="btn-primary" disabled={saving} onClick={() => save('Completed')}><Check size={16} />Complete &amp; Save Customer</button>}
        </div>
      </div>
      {leaveModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="leave-title">
          <div className="w-full max-w-md rounded-xl bg-surface p-4 shadow-xl">
            <h2 id="leave-title" className="font-semibold">Leave without saving?</h2>
            <p className="mt-1 text-sm text-ink-700">{leaveModal}</p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button className="btn-secondary !min-h-[44px]" onClick={() => { setLeaveModal(null); blocker.reset?.(); }}>Stay and keep editing</button>
              <button className="btn-primary !min-h-[44px]" onClick={() => { setLeaveModal(null); allowLeave.current = true; blocker.proceed?.(); }}>Leave without saving</button>
            </div>
          </div>
        </div>
      )}
      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  );
}
