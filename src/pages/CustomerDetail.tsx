import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { FilePlus2, Pencil, Plus, Trash2 } from 'lucide-react';
import { db, logActivity } from '../db/db';
import { Badge, PageTitle } from '../components/ui';
import { cx, daysUntil, displayName, formatDMY } from '../lib/utils';
import type { Customer, KycStatus } from '../types';

const KYC_STATES: KycStatus[] = ['Pending', 'Collected', 'Submitted'];
const kycTone = { Pending: 'bg-ink-100 text-ink-700', Collected: 'bg-amber-100 text-amber-800', Submitted: 'bg-green-100 text-green-800' };

function Row({ k, v }: { k: string; v?: string | null }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-1.5 text-sm">
      <dt className="text-ink-500">{k}</dt>
      <dd className="col-span-2 whitespace-pre-line break-words font-medium">{v || '—'}</dd>
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card"><h2 className="mb-1 font-semibold">{title}</h2><dl className="divide-y divide-ink-100">{children}</dl></section>;
}

export default function CustomerDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const cid = Number(id);
  const c = useLiveQuery(() => db.customers.get(cid), [cid]);
  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const issued = useLiveQuery(() => db.issuedDocuments.where('customerId').equals(cid).sortBy('id').then((r) => r.reverse()), [cid]);
  const log = useLiveQuery(() => db.activityLog.where('customerId').equals(cid).reverse().sortBy('at'), [cid]);
  const [confirmDel, setConfirmDel] = useState(false);
  const [newItem, setNewItem] = useState('');

  if (c === undefined || !categories) return <p className="text-ink-500">Loading…</p>;
  if (!c) return <div className="card">Customer not found. <Link className="font-semibold text-brand-700" to="/customers">Back to list</Link></div>;

  const cat = categories.find((x) => x.id === c.categoryId);
  const patch = async (p: Partial<Customer>, msg?: string) => {
    await db.customers.update(cid, { ...p, updatedAt: new Date().toISOString() });
    if (msg) await logActivity(cid, 'kyc', msg);
  };
  const setKyc = (i: number, status: KycStatus) => {
    const list = c.kycChecklist.map((k, j) => (j === i ? { ...k, status, updatedAt: new Date().toISOString() } : k));
    return patch({ kycChecklist: list }, `KYC “${c.kycChecklist[i].item}” → ${status}`);
  };
  const addItem = async () => {
    const name = newItem.trim();
    if (!name) return;
    await patch({ kycChecklist: [...c.kycChecklist, { item: name, status: 'Pending', updatedAt: new Date().toISOString() }] }, `KYC item added: ${name}`);
    setNewItem('');
  };
  const remove = async () => {
    await db.transaction('rw', db.customers, db.activityLog, db.issuedDocuments, async () => {
      await db.activityLog.where('customerId').equals(cid).delete();
      await db.issuedDocuments.where('customerId').equals(cid).delete();
      await db.customers.delete(cid);
    });
    nav('/customers', { replace: true });
  };

  const done = c.kycChecklist.filter((k) => k.status !== 'Pending').length;
  const end = c.agreementEnd ? daysUntil(c.agreementEnd) : null;

  return (
    <div className="space-y-4">
      <PageTitle title={displayName(c)} sub={`${c.recordNumber} · ${cat?.name ?? 'No category'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to={`/customers/${cid}/edit`} className="btn-secondary"><Pencil size={16} />Edit</Link>
            <Link to={`/generate?customerId=${cid}`} className="btn-primary"><FilePlus2 size={16} />Generate Docs</Link>
            <button className="btn-secondary !text-brand-700" onClick={() => setConfirmDel(true)}><Trash2 size={16} />Delete</button>
          </div>
        } />

      <div className="flex flex-wrap gap-2">
        <Badge tone={c.status === 'Completed' ? 'green' : 'amber'}>{c.status}</Badge>
        {end !== null && <Badge tone={end < 0 ? 'red' : end <= 60 ? 'amber' : 'blue'}>{end < 0 ? `Agreement expired ${-end}d ago` : `Agreement ends ${formatDMY(c.agreementEnd)} (${end}d)`}</Badge>}
        {c.followUpDate && <Badge tone="amber">Follow-up {formatDMY(c.followUpDate)}</Badge>}
        {c.lastDocGeneratedAt && <Badge>Docs generated {formatDMY(c.lastDocGeneratedAt)}</Badge>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Business">
          <Row k="Legal name" v={c.legalName} /><Row k="Trade name" v={c.tradeName} />
          <Row k="GSTIN" v={c.gstin} /><Row k="IEC" v={c.iec} /><Row k="PAN" v={c.pan} /><Row k="CIN" v={c.cin} />
          <Row k="Constitution" v={c.constitution} />
          <Row k="Registered address" v={c.registeredAddress} /><Row k="Business address" v={c.businessAddress} />
          <Row k="State / PIN" v={[c.state, c.pinCode].filter(Boolean).join(' – ')} />
        </Section>
        <Section title="Contact & signatory">
          <Row k="Contact" v={[c.contactName, c.contactDesignation].filter(Boolean).join(', ')} />
          <Row k="Mobile" v={c.mobile} /><Row k="Alt. mobile" v={c.altMobile} /><Row k="Email" v={c.email} />
          <Row k="Correspondence" v={c.correspondenceAddress} />
          <Row k="Signatory" v={[c.signatoryName, c.signatoryDesignation].filter(Boolean).join(', ')} />
        </Section>
        <Section title="Contract profile">
          <Row k="Services" v={c.services.join(', ')} /><Row k="Type" v={c.commercialType} />
          <Row k="Payment" v={c.paymentMode} /><Row k="Billing cycle" v={c.billingCycle} />
          <Row k="National account" v={c.nationalAccount ? `Yes – ${c.bookingLocations}` : 'No'} />
          <Row k="Monthly postage" v={c.expectedMonthlyPostage && `Rs. ${c.expectedMonthlyPostage}`} /><Row k="Articles / month" v={c.monthlyArticles} />
          <Row k="Agreement" v={c.agreementStart ? `${formatDMY(c.agreementStart)} → ${formatDMY(c.agreementEnd)} (${c.agreementTermYears} yrs)` : ''} />
          <Row k="Customer ID / Contract ID" v={[c.postalCustomerId, c.contractId].filter(Boolean).join(' / ')} />
        </Section>
        <Section title={`Category details${cat ? ` – ${cat.name}` : ''}`}>
          {(cat?.customFields ?? []).map((f) => <Row key={f.key} k={f.label} v={c.dynamicFields[f.key]} />)}
          {!cat?.customFields.length && <Row k="—" v="No category fields" />}
        </Section>
      </div>

      <section className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">KYC checklist</h2><span className="text-sm text-ink-500">{done}/{c.kycChecklist.length} received</span>
        </div>
        <ul className="divide-y divide-ink-100">
          {c.kycChecklist.map((k, i) => (
            <li key={i} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-medium">{k.item}</span>
              <div className="flex gap-1" role="group" aria-label={`Status of ${k.item}`}>
                {KYC_STATES.map((s) => (
                  <button key={s} onClick={() => setKyc(i, s)} aria-pressed={k.status === s}
                    className={cx('min-h-[36px] rounded-lg border px-3 text-xs font-semibold', k.status === s ? `${kycTone[s]} border-transparent ring-2 ring-ink-300` : 'border-ink-200 bg-surface text-ink-500')}>{s}</button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <input className="input" placeholder="Add another document…" value={newItem} onChange={(e) => setNewItem(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addItem()} />
          <button className="btn-secondary" onClick={addItem}><Plus size={16} />Add</button>
        </div>
      </section>

      {c.notes && <section className="card"><h2 className="mb-1 font-semibold">Notes</h2><p className="whitespace-pre-line text-sm">{c.notes}</p></section>}

      <section className="card">
        <h2 className="mb-2 font-semibold">Issued documents</h2>
        {issued === undefined ? <p className="text-sm text-ink-500">Loading…</p>
          : issued.length === 0 ? <p className="text-sm text-ink-500">No documents issued yet. A number is recorded when you download or print documents.</p> : (
            <ul className="divide-y divide-ink-100 text-sm">
              {issued.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                  <span className="font-semibold">{d.code}</span>
                  <span className="min-w-0 break-all text-ink-700">{d.number}</span>
                  <span className="text-ink-500">{d.documentDate ? formatDMY(d.documentDate) : ''}</span>
                </li>
              ))}
            </ul>
          )}
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Activity</h2>
        {!log?.length ? <p className="text-sm text-ink-500">No activity recorded yet.</p> : (
          <ul className="space-y-1 text-sm">{log.slice(0, 15).map((a) => <li key={a.id}><span className="text-ink-500">{formatDMY(a.at)}</span> · {a.message}</li>)}</ul>
        )}
      </section>

      {confirmDel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="card w-full max-w-sm">
            <h3 className="mb-2 text-lg font-bold">Delete this customer?</h3>
            <p className="mb-4 text-sm text-ink-700">{displayName(c)} ({c.recordNumber}) and its checklist will be removed from this device. Export a backup first if unsure. This cannot be undone.</p>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setConfirmDel(false)}>Cancel</button>
              <button className="btn-primary" onClick={remove}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
