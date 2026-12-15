import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarClock, CheckCircle2, Circle, Eye, FilePlus2, Pencil, PhoneCall, Users } from 'lucide-react';
import { db, getSettings, saveSettings } from '../db/db';
import { MAX_DASHBOARD_CARDS, EXPIRED_LOOKBACK_DAYS, EXPIRING_AHEAD_DAYS, dashboardCards, daysBetween, expiringAgreements } from '../lib/dashboard';
import { Badge, PageTitle, Toast } from '../components/ui';
import { daysSince, displayName, formatDMY, localISODate } from '../lib/utils';
import type { Customer } from '../types';

function Kpi({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="card">
      <div className="label">{label}</div>
      <div className={`text-3xl font-bold ${tone ?? ''}`}>{value}</div>
    </div>
  );
}

function QuickActions({ c }: { c: Customer }) {
  return (
    <div className="flex gap-1">
      <Link className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" to={`/customers/${c.id}`}><Eye size={15} />View</Link>
      <Link className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" to={`/customers/${c.id}/edit`}><Pencil size={15} />Edit</Link>
      <Link className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" to={`/generate?customerId=${c.id}`}><FilePlus2 size={15} />Docs</Link>
    </div>
  );
}

function SetupChecklist({ customerCount }: { customerCount: number }) {
  const settings = useLiveQuery(() => getSettings(), []);
  const missingForms = useLiveQuery(() => db.templates.filter((t) => t.type === 'docx' && !t.docxBlob && t.status === 'Active').count(), []);
  const [hidden, setHidden] = useState(() => localStorage.getItem('me-setup-hidden') === '1');
  if (!settings || missingForms === undefined || hidden) return null;
  const backupAge = daysSince(settings.lastBackupDate);
  const steps = [
    { done: !!settings.meName.trim() && !!settings.officeName.trim(), label: 'Add your name and office details', why: 'They are printed on every document.', to: '/settings', cta: 'Open Settings' },
    { done: Object.keys(settings.fieldConfig).length > 0 || localStorage.getItem('me-form-reviewed') === '1', label: 'Choose which form fields are required', why: 'Make questions mandatory, optional or hidden to suit your work.', to: '/settings', cta: 'Form Fields', onGo: () => localStorage.setItem('me-form-reviewed', '1') },
    { done: missingForms === 0, label: 'Official forms loaded', why: 'The departmental Word forms are filled automatically.', to: '/templates', cta: 'Open Forms' },
    { done: customerCount > 0, label: 'Enrol your first customer', why: 'Takes about 3 minutes.', to: '/customers/new', cta: 'New Customer' },
    { done: backupAge !== null && backupAge <= 14, label: 'Take a backup', why: 'Your data lives only on this device.', to: '/export', cta: 'Back up' },
  ];
  const left = steps.filter((x) => !x.done).length;
  if (left === 0) return null;
  return (
    <section className="card border-brand-200">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div><h2 className="font-semibold">Get set up</h2><p className="text-xs text-ink-500">{steps.length - left} of {steps.length} done</p></div>
        <button className="text-xs text-ink-500 underline" onClick={() => { localStorage.setItem('me-setup-hidden', '1'); setHidden(true); }}>Hide</button>
      </div>
      <ul className="divide-y divide-ink-100">
        {steps.map((x) => (
          <li key={x.label} className="flex items-center gap-3 py-2">
            {x.done ? <CheckCircle2 size={18} className="shrink-0 text-green-600" /> : <Circle size={18} className="shrink-0 text-ink-300" />}
            <div className="min-w-0 flex-1"><div className={`text-sm font-medium ${x.done ? 'text-ink-500 line-through' : ''}`}>{x.label}</div>{!x.done && <div className="text-xs text-ink-500">{x.why}</div>}</div>
            {!x.done && <Link to={x.to} onClick={x.onGo} className="btn-secondary !min-h-[34px] !px-3 !py-1 text-xs">{x.cta}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Dashboard() {
  const location = useLocation();
  const navigate = useNavigate();
  const [toast, setToast] = useState((location.state as { toast?: string } | null)?.toast ?? '');
  useEffect(() => { if (toast) navigate('.', { replace: true, state: null }); /* clear nav state */ }, []); // eslint-disable-line

  const customers = useLiveQuery(() => db.customers.toArray(), []);
  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const settings = useLiveQuery(() => getSettings(), []);
  const [choosing, setChoosing] = useState(false);
  const [cardError, setCardError] = useState('');
  if (!customers || !categories || !settings) return <p className="text-ink-500">Loading…</p>;

  const cards = dashboardCards(customers, categories, settings.dashboardCategoryIds);
  const saveCards = async (ids: number[] | null) => {
    setCardError('');
    try { await saveSettings({ dashboardCategoryIds: ids }); } catch { setCardError('Could not save your choice. Nothing else was changed; try again.'); }
  };
  const picked = new Set(cards.map((c) => c.id));
  const recent = [...customers].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
  const today = localISODate();
  const followUps = customers.filter((c) => c.followUpDate && c.followUpDate <= today)
    .sort((a, b) => a.followUpDate!.localeCompare(b.followUpDate!));
  const { shown: expiring, hiddenOld } = expiringAgreements(customers, today);
  const catName = (id: number | null) => categories.find((c) => c.id === id)?.name ?? 'No category';

  return (
    <div className="space-y-5">
      <PageTitle title="Dashboard" sub="Your enrolment activity at a glance" />
      <SetupChecklist customerCount={customers.length} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Total Customers" value={customers.length} />
        {cards.map((c) => <Kpi key={c.id} label={c.label} value={c.count} />)}
        <Kpi label="Pending Drafts" value={customers.filter((c) => c.status === 'Draft').length} tone="text-amber-600" />
      </div>

      <div>
        <button className="text-sm font-medium text-brand-700 underline" onClick={() => setChoosing(!choosing)} aria-expanded={choosing}>{choosing ? 'Done' : 'Choose category cards'}</button>
        {choosing && (
          <div className="card mt-2">
            <p className="mb-2 text-sm text-ink-500">Pick up to {MAX_DASHBOARD_CARDS} categories to count on the dashboard.</p>
            {categories.length === 0 ? <p className="text-sm text-ink-500">You have no categories yet. Add them in Settings.</p> : (
              <ul className="grid gap-1 sm:grid-cols-2">
                {categories.map((c) => {
                  const on = picked.has(c.id!);
                  return (
                    <li key={c.id}>
                      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-ink-50">
                        <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={on} disabled={!on && picked.size >= MAX_DASHBOARD_CARDS}
                          onChange={(e) => saveCards(e.target.checked ? [...cards.map((x) => x.id), c.id!] : cards.map((x) => x.id).filter((id) => id !== c.id))} />
                        <span className="text-sm">{c.name}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            <button className="btn-secondary mt-2 !min-h-[44px]" onClick={() => saveCards(null)}>Show my busiest categories</button>
            {cardError && <p role="alert" className="mt-2 text-sm text-red-700">{cardError}</p>}
          </div>
        )}
      </div>

      {(followUps.length > 0 || expiring.length > 0 || hiddenOld > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {followUps.length > 0 && (
            <section className="card">
              <h2 className="mb-2 flex items-center gap-2 font-semibold"><PhoneCall size={16} className="text-brand-700" />Follow-ups due</h2>
              <ul className="divide-y divide-ink-100 text-sm">
                {followUps.slice(0, 5).map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                    <Link to={`/customers/${c.id}`} className="min-w-0 truncate font-medium">{displayName(c)}</Link>
                    <Badge tone="amber">{formatDMY(c.followUpDate)}</Badge>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(expiring.length > 0 || hiddenOld > 0) && (
            <section className="card">
              <h2 className="flex items-center gap-2 font-semibold"><CalendarClock size={16} className="text-brand-700" />Agreements expiring</h2>
              <p className="mb-2 text-xs text-ink-500">Ending in the next {EXPIRING_AHEAD_DAYS} days, or expired in the last {EXPIRED_LOOKBACK_DAYS} days.</p>
              {expiring.length === 0 && <p className="text-sm text-ink-500">Nothing in this window.</p>}
              <ul className="divide-y divide-ink-100 text-sm">
                {expiring.slice(0, 5).map((c) => {
                  const d = daysBetween(today, c.agreementEnd!);
                  return (
                    <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                      <Link to={`/customers/${c.id}`} className="min-w-0 truncate font-medium">{displayName(c)}</Link>
                      <Badge tone={d < 0 ? 'red' : 'amber'}>{d < 0 ? `Expired ${-d}d ago` : `${d}d left`}</Badge>
                    </li>
                  );
                })}
              </ul>
              {hiddenOld > 0 && <p className="mt-2 text-xs text-ink-500">{hiddenOld} older expired agreement{hiddenOld === 1 ? ' is' : 's are'} not shown here.</p>}
            </section>
          )}
        </div>
      )}

      <section className="card">
        <h2 className="mb-3 font-semibold">Recent activity</h2>
        {recent.length === 0 ? (
          <div className="py-8 text-center">
            <Users className="mx-auto mb-2 text-ink-300" size={36} />
            <p className="mb-3 text-sm text-ink-500">No customers yet. Enrol your first one.</p>
            <Link to="/customers/new" className="btn-primary">+ New Customer</Link>
          </div>
        ) : (
          <ul className="divide-y divide-ink-100">
            {recent.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2"><span className="truncate font-medium">{displayName(c)}</span>
                    <Badge tone={c.status === 'Completed' ? 'green' : 'amber'}>{c.status}</Badge></div>
                  <div className="text-xs text-ink-500">{c.recordNumber} · {catName(c.categoryId)} · updated {formatDMY(c.updatedAt)}</div>
                </div>
                <QuickActions c={c} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  );
}
