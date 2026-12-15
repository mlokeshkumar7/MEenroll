import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Eye, FilePlus2, FileSpreadsheet, Pencil, Search, Users } from 'lucide-react';
import { db } from '../db/db';
import { Badge, PageTitle } from '../components/ui';
import { displayName, formatDMY } from '../lib/utils';

type SortKey = 'newest' | 'oldest' | 'name';

export default function Customers() {
  const customers = useLiveQuery(() => db.customers.toArray(), []);
  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [status, setStatus] = useState<'All' | 'Completed' | 'Draft'>('All');
  const [sort, setSort] = useState<SortKey>('newest');

  const rows = useMemo(() => {
    if (!customers) return [];
    const needle = q.trim().toLowerCase();
    const out = customers.filter((c) => {
      if (status !== 'All' && c.status !== status) return false;
      if (cat !== 'all' && String(c.categoryId) !== cat) return false;
      if (!needle) return true;
      return [c.legalName, c.tradeName, c.gstin, c.iec, c.mobile, c.recordNumber].some((v) => v.toLowerCase().includes(needle));
    });
    out.sort((a, b) => sort === 'name' ? displayName(a).localeCompare(displayName(b))
      : sort === 'oldest' ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt));
    return out;
  }, [customers, q, cat, status, sort]);

  if (!customers || !categories) return <p className="text-ink-500">Loading…</p>;
  const catName = (id: number | null) => categories.find((c) => c.id === id)?.name ?? 'No category';

  return (
    <div>
      <PageTitle title="Customers" sub={`${rows.length} of ${customers.length} shown`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link className="btn-secondary" to={`/export?${new URLSearchParams({ q, cat, status }).toString()}`}><FileSpreadsheet size={16} />Export</Link>
            <Link to="/customers/new" className="btn-primary">+ New Customer</Link>
          </div>} />

      <div className="card mb-4 grid gap-3 md:grid-cols-4">
        <div className="relative md:col-span-2">
          <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-ink-500" />
          <input className="input !pl-9" type="search" placeholder="Search name, GSTIN, IEC, mobile or record no."
            value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
        </div>
        <select className="input" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
          <option value="all">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-3">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status">
            <option>All</option><option>Completed</option><option>Draft</option>
          </select>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort">
            <option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name A–Z</option>
          </select>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card py-10 text-center">
          <Users className="mx-auto mb-2 text-ink-300" size={36} />
          <p className="text-sm text-ink-500">{customers.length === 0 ? 'No customers yet.' : 'No customer matches these filters.'}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((c) => (
            <li key={c.id} className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Link to={`/customers/${c.id}`} className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-semibold">{displayName(c)}</span>
                  <Badge tone={c.status === 'Completed' ? 'green' : 'amber'}>{c.status}</Badge>
                </div>
                <div className="mt-0.5 text-xs text-ink-500">
                  {c.recordNumber} · {catName(c.categoryId)}{c.gstin && ` · GSTIN ${c.gstin}`}{c.mobile && ` · ${c.mobile}`} · {formatDMY(c.createdAt)}
                </div>
              </Link>
              <div className="flex shrink-0 gap-1">
                <Link className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" to={`/customers/${c.id}`}><Eye size={15} />View</Link>
                <Link className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" to={`/customers/${c.id}/edit`}><Pencil size={15} />Edit</Link>
                <Link className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" to={`/generate?customerId=${c.id}`}><FilePlus2 size={15} />Docs</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
