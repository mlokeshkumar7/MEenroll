import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { db } from '../../db/db';
import { Badge } from '../../components/ui';
import { cx } from '../../lib/utils';
import type { DocumentRule } from '../../types';

type Mode = 'off' | 'opt' | 'man';
const MODES: [Mode, string][] = [['off', 'Not used'], ['opt', 'Optional'], ['man', 'Mandatory']];

export default function RulesTab({ onToast }: { onToast: (m: string) => void }) {
  const cats = useLiveQuery(() => db.categories.toArray(), []);
  const templates = useLiveQuery(() => db.templates.orderBy('code').toArray(), []);
  const rules = useLiveQuery(() => db.documentRules.toArray(), []);
  const [catId, setCatId] = useState<number | null>(null);
  const [showMatrix, setShowMatrix] = useState(false);

  useEffect(() => { if (cats?.length && (catId === null || !cats.some((c) => c.id === catId))) setCatId(cats[0].id!); }, [cats, catId]);

  const mine = useMemo(() => (rules ?? []).filter((r) => r.categoryId === catId).sort((a, b) => a.sortOrder - b.sortOrder), [rules, catId]);
  const ruleFor = (tplId: number) => mine.find((r) => r.templateId === tplId);

  if (!cats || !templates || !rules) return <p className="text-ink-500">Loading…</p>;
  if (cats.length === 0) return <div className="card text-sm text-ink-500">Create a category first.</div>;

  const included = mine.map((r) => ({ rule: r, tpl: templates.find((t) => t.id === r.templateId) })).filter((x): x is { rule: DocumentRule; tpl: NonNullable<typeof x.tpl> } => !!x.tpl);
  const notUsed = templates.filter((t) => !ruleFor(t.id!));

  const setMode = async (templateId: number, mode: Mode) => {
    if (catId === null) return;
    await db.transaction('rw', db.documentRules, async () => {
      const rs = await db.documentRules.where('categoryId').equals(catId).toArray();
      const hit = rs.filter((r) => r.templateId === templateId);
      if (mode === 'off') { await db.documentRules.bulkDelete(hit.map((r) => r.id!)); return; }
      if (hit.length) {
        await db.documentRules.update(hit[0].id!, { isMandatory: mode === 'man' });
        if (hit.length > 1) await db.documentRules.bulkDelete(hit.slice(1).map((r) => r.id!));
      } else {
        const next = rs.reduce((m, r) => Math.max(m, r.sortOrder), 0) + 1;
        await db.documentRules.add({ categoryId: catId, templateId, isMandatory: mode === 'man', sortOrder: next });
      }
    });
  };

  const move = async (templateId: number, dir: -1 | 1) => {
    if (catId === null) return;
    await db.transaction('rw', db.documentRules, async () => {
      const rs = (await db.documentRules.where('categoryId').equals(catId).toArray()).sort((a, b) => a.sortOrder - b.sortOrder);
      const i = rs.findIndex((r) => r.templateId === templateId), j = i + dir;
      if (i < 0 || j < 0 || j >= rs.length) return;
      [rs[i], rs[j]] = [rs[j], rs[i]];
      for (const [n, r] of rs.entries()) if (r.sortOrder !== n + 1) await db.documentRules.update(r.id!, { sortOrder: n + 1 });
    });
    onToast('Order updated');
  };

  const seg = (tplId: number, mode: Mode) => (
    <div className="inline-flex overflow-hidden rounded-lg border border-ink-300" role="group" aria-label="Rule for this document">
      {MODES.map(([m, label]) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(tplId, m)}
          className={cx('min-h-[36px] px-3 text-xs font-semibold',
            mode === m ? (m === 'man' ? 'bg-brand-700 text-white' : m === 'opt' ? 'bg-ink-700 text-white' : 'bg-ink-200 text-ink-900') : 'bg-surface text-ink-500')}>{label}</button>
      ))}
    </div>
  );

  const row = (tpl: (typeof templates)[number], mode: Mode, idx?: number) => (
    <li key={tpl.id} className={cx('flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between', tpl.status === 'Archived' && 'opacity-60')}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><Badge tone={tpl.type === 'docx' ? 'blue' : 'gray'}>{tpl.code}</Badge><span className="text-sm font-medium">{tpl.name}</span></div>
        {tpl.status === 'Archived' && <p className="mt-0.5 text-xs text-amber-800">Archived – skipped when generating until re-activated in Templates.</p>}
      </div>
      <div className="flex items-center gap-2">
        {idx !== undefined && (
          <div className="flex gap-1">
            <button className="btn-secondary !min-h-[36px] !px-2" aria-label="Move up" disabled={idx === 0} onClick={() => move(tpl.id!, -1)}><ArrowUp size={14} /></button>
            <button className="btn-secondary !min-h-[36px] !px-2" aria-label="Move down" disabled={idx === included.length - 1} onClick={() => move(tpl.id!, 1)}><ArrowDown size={14} /></button>
          </div>
        )}
        {seg(tpl.id!, mode)}
      </div>
    </li>
  );

  return (
    <div className="space-y-4">
      <section className="card">
        <label className="label" htmlFor="rule-cat">Customer category</label>
        <select id="rule-cat" className="input" value={catId ?? ''} onChange={(e) => setCatId(Number(e.target.value))}>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <p className="mt-2 text-xs text-ink-500">
          Choose which documents Generate Docs offers for this category. <b>Mandatory</b> ones are ticked automatically, <b>Optional</b> ones are listed but unticked. Changes save instantly.
        </p>
      </section>

      <section className="card">
        <h2 className="font-semibold">Documents for this category ({included.length})</h2>
        {included.length === 0 ? <p className="py-3 text-sm text-ink-500">No documents are mapped yet. Pick Optional or Mandatory below.</p> : (
          <ul className="divide-y divide-ink-100">{included.map(({ rule, tpl }, i) => row(tpl, rule.isMandatory ? 'man' : 'opt', i))}</ul>
        )}
      </section>

      {notUsed.length > 0 && (
        <section className="card">
          <h2 className="font-semibold">Not used for this category ({notUsed.length})</h2>
          <ul className="divide-y divide-ink-100">{notUsed.map((t) => row(t, 'off'))}</ul>
        </section>
      )}

      <section className="card">
        <button className="flex w-full items-center justify-between font-semibold" onClick={() => setShowMatrix(!showMatrix)} aria-expanded={showMatrix}>
          Overview of all categories <span className="text-sm font-normal text-ink-500">{showMatrix ? 'Hide' : 'Show'}</span>
        </button>
        {showMatrix && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[34rem] border-collapse text-xs">
              <thead>
                <tr><th className="sticky left-0 bg-surface p-2 text-left">Document</th>{cats.map((c) => <th key={c.id} className="p-2 text-center font-semibold">{c.name}</th>)}</tr>
              </thead>
              <tbody>
                {templates.map((t) => (
                  <tr key={t.id} className={cx('border-t border-ink-100', t.status === 'Archived' && 'opacity-50')}>
                    <td className="sticky left-0 bg-surface p-2"><b>{t.code}</b> <span className="text-ink-500">{t.name.length > 34 ? `${t.name.slice(0, 34)}…` : t.name}</span></td>
                    {cats.map((c) => {
                      const r = rules.find((x) => x.categoryId === c.id && x.templateId === t.id);
                      return <td key={c.id} className="p-2 text-center">{r ? <Badge tone={r.isMandatory ? 'red' : 'gray'}>{r.isMandatory ? 'M' : 'O'}</Badge> : <span className="text-ink-300">–</span>}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-ink-500">M = Mandatory, O = Optional, – = not used.</p>
          </div>
        )}
      </section>
    </div>
  );
}
