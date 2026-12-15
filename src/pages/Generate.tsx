import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Archive, Download, Printer, Search, X } from 'lucide-react';
import { db, getSettings, issueNumber, logActivity, numberOwner, previewNumber } from '../db/db';
import { Badge, Field, PageTitle, Toast } from '../components/ui';
import PrintSheet, { type PrintPage } from '../components/PrintSheet';
import {
  buildMergeData, buildOne, downloadOne, downloadZip, fallbackSummaryHtml, plainErrors, renderHtml, scanDocxTags, scanTagsInText,
  type BuiltDoc, type BuildFailure,
} from '../lib/docgen';
import { cx, displayName, localISODate } from '../lib/utils';
import type { Customer, DocTemplate } from '../types';

export default function Generate() {
  const [params, setParams] = useSearchParams();
  const customers = useLiveQuery(() => db.customers.toArray(), []);
  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const settings = useLiveQuery(() => getSettings(), []);
  const cid = Number(params.get('customerId')) || null;
  const customer = customers?.find((c) => c.id === cid);
  const cat = categories?.find((c) => c.id === customer?.categoryId);

  const rules = useLiveQuery(async () => {
    if (!customer?.categoryId) return [];
    const rs = await db.documentRules.where('categoryId').equals(customer.categoryId).sortBy('sortOrder');
    const tpls = await db.templates.bulkGet(rs.map((r) => r.templateId));
    return rs.map((r, i) => ({ rule: r, tpl: tpls[i] })).filter((x): x is { rule: typeof rs[number]; tpl: DocTemplate } => !!x.tpl && x.tpl.status === 'Active');
  }, [customer?.categoryId]);

  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Record<number, boolean>>({});
  const [date, setDate] = useState(localISODate());
  const [ref, setRef] = useState('');
  const [forceNew, setForceNew] = useState(false);
  const [refTouched, setRefTouched] = useState(false);
  const [place, setPlace] = useState('');
  const [metaInit, setMetaInit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [failures, setFailures] = useState<BuildFailure[]>([]);
  const [pages, setPages] = useState<PrintPage[] | null>(null);

  useEffect(() => {
    if (settings && !metaInit) { setPlace(settings.defaultPlace); setMetaInit(true); }
  }, [settings, metaInit]);

  // Mandatory pre-checked, optional unchecked – re-applied whenever the customer changes
  useEffect(() => {
    if (!rules) return;
    setSel(Object.fromEntries(rules.map((x) => [x.tpl.id!, x.rule.isMandatory])));
    setFailures([]);
  }, [rules]);

  // The number this run would use: the customer's existing one for these forms, otherwise the next free one. READ ONLY.
  const chosenCodes = useMemo(() => (rules ?? []).filter((x) => sel[x.tpl.id!]).map((x) => x.tpl.code), [rules, sel]);
  const codesKey = chosenCodes.join('|');
  const plan = useLiveQuery(
    async () => (cid && chosenCodes.length ? previewNumber(cid, chosenCodes, { forceNew }) : null),
    [cid, codesKey, forceNew, settings?.nextRefSequence, settings?.refPrefix],
  );
  const suggested = plan?.number ?? '';
  useEffect(() => { if (!refTouched || ref === suggested) { setRef(suggested); setRefTouched(false); } }, [suggested]); // eslint-disable-line react-hooks/exhaustive-deps
  const manual = ref.trim() !== '' && ref.trim() !== suggested;
  const owner = useLiveQuery(async () => (cid && manual ? numberOwner(ref.trim(), cid) : undefined), [cid, manual, ref]);
  const ownerName = useLiveQuery(async () => (owner ? displayName((await db.customers.get(owner.customerId))!) : ''), [owner?.customerId]);
  const refProblem = owner ? `The number ${ref.trim()} was already issued to ${ownerName || 'another customer'}. Choose a different number.` : '';

  const matches = useMemo(() => {
    if (!customers || !q.trim()) return [];
    const n = q.trim().toLowerCase();
    return customers.filter((c) => [c.legalName, c.tradeName, c.gstin, c.mobile, c.recordNumber].some((v) => v.toLowerCase().includes(n))).slice(0, 8);
  }, [customers, q]);

  const data = useMemo(() => (customer && settings ? buildMergeData(customer, cat, settings, { documentDate: date, refNumber: ref, place }) : null),
    [customer, cat, settings, date, ref, place]);

  // Which {{tags}} in each template will print blank for this customer?
  const blanks = useMemo(() => {
    const out: Record<number, string[]> = {};
    if (!data || !rules) return out;
    for (const { tpl } of rules) {
      try {
        const tags = tpl.type === 'docx' ? (tpl.docxBlob ? scanDocxTags(tpl.docxBlob) : []) : scanTagsInText(tpl.htmlContent ?? '');
        out[tpl.id!] = tags.filter((t) => (data[t] ?? '') === '' && !['cin', 'ioss', 'alt_mobile', 'trade_name'].includes(t));
      } catch { out[tpl.id!] = []; }
    }
    return out;
  }, [rules, data]);

  if (!customers || !categories || !settings) return <p className="text-ink-500">Loading…</p>;
  const chosen = (rules ?? []).filter((x) => sel[x.tpl.id!]);

  const pickCustomer = (c: Customer) => { setParams({ customerId: String(c.id) }); setQ(''); };

  /** Allocates (or reuses) the number NOW, because a file is really being generated or printed. Returns data carrying the final number. */
  const allocate = async (c: Customer, codes: string[]): Promise<{ number: string; data: typeof data }> => {
    const r = await issueNumber({ customerId: c.id!, codes, documentDate: date, manualRef: manual ? ref.trim() : undefined, forceNew: forceNew && !manual });
    setRef(r.number); setRefTouched(false); setForceNew(false);
    const final = r.number === ref ? data : buildMergeData(c, cat, settings, { documentDate: date, refNumber: r.number, place });
    return { number: r.number, data: final };
  };
  const finish = async (c: Customer, what: string, codes: string[], number: string) => {
    await db.customers.update(c.id!, { lastDocGeneratedAt: new Date().toISOString() });
    await logActivity(c.id!, 'docs', `${what}: ${codes.join(', ')} (ref ${number})`);
  };

  const buildAll = (d = data!): { ok: BuiltDoc[]; bad: BuildFailure[] } => {
    const ok: BuiltDoc[] = [], bad: BuildFailure[] = [];
    for (const { tpl } of chosen) {
      try { ok.push(buildOne(customer!, tpl, d)); } catch (e) { bad.push({ template: tpl, messages: plainErrors(e) }); }
    }
    return { ok, bad };
  };

  const run = async (kind: 'zip' | 'one', only?: DocTemplate) => {
    if (!customer || !data) return;
    if (refProblem) return setToast(refProblem);
    setBusy(true); setFailures([]);
    try {
      if (kind === 'one' && only) {
        buildOne(customer, only, data); // dry run: if the form cannot be built, no number is used
        const a = await allocate(customer, [only.code]);
        const built = buildOne(customer, only, a.data!);
        await downloadOne(built);
        await finish(customer, 'Downloaded', [only.code], a.number);
        setToast(`Downloaded ${built.filename} (ref ${a.number})`);
      } else {
        if (!chosen.length) { setToast('Tick at least one document.'); return; }
        const first = buildAll(); // dry run with the previewed number
        setFailures(first.bad);
        if (!first.ok.length) { setToast('Nothing could be generated – see the problems below.'); return; }
        const codes = first.ok.map((x) => x.template.code);
        const a = await allocate(customer, codes);
        const { ok, bad } = a.number === data.ref_number ? first : buildAll(a.data!);
        const name = await downloadZip(customer, ok);
        await finish(customer, 'ZIP generated', codes, a.number);
        setToast(`${name} saved (${ok.length} file${ok.length > 1 ? 's' : ''}, ref ${a.number})${bad.length ? `, ${bad.length} skipped` : ''}`);
      }
    } catch (e) {
      setFailures([{ template: only ?? chosen[0]?.tpl, messages: plainErrors(e) }]);
    } finally { setBusy(false); }
  };

  const pagesFor = (d: NonNullable<typeof data>): PrintPage[] => chosen.map(({ tpl }) => ({
    title: tpl.name,
    html: tpl.type === 'html' && tpl.htmlContent ? renderHtml(tpl.htmlContent, d) : fallbackSummaryHtml(tpl.name, d),
  }));

  // Opening the preview only SHOWS the page. The number is issued when the person taps Print.
  const openPrint = () => {
    if (!customer || !data) return;
    if (!chosen.length) return setToast('Tick at least one document.');
    if (refProblem) return setToast(refProblem);
    setPages(pagesFor(data));
  };
  const beforePrint = async (): Promise<PrintPage[] | void> => {
    if (!customer || !data) return;
    const codes = chosen.map((x) => x.tpl.code);
    const a = await allocate(customer, codes);
    await finish(customer, 'Printed', codes, a.number);
    if (a.number !== data.ref_number) return pagesFor(a.data!);
  };

  return (
    <div className="space-y-4">
      <PageTitle title="Generate Docs" sub="Documents are picked automatically from the customer’s category" />

      {/* 1. customer */}
      <section className="card">
        <label className="label">Customer</label>
        {customer ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><span className="font-semibold">{displayName(customer)}</span>
              <span className="ml-2 text-xs text-ink-500">{customer.recordNumber} · {cat?.name ?? 'No category'}</span>
              {customer.status === 'Draft' && <Badge tone="amber">Draft</Badge>}</div>
            <button className="btn-secondary !min-h-[36px]" onClick={() => setParams({})}><X size={15} />Change</button>
          </div>
        ) : (
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-ink-500" />
            <input className="input !pl-9" placeholder="Search customer by name, GSTIN, mobile…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
            {matches.length > 0 && (
              <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-ink-200 bg-surface shadow-lg">
                {matches.map((c) => (
                  <li key={c.id}><button className="block w-full px-3 py-2.5 text-left hover:bg-ink-50" onClick={() => pickCustomer(c)}>
                    <span className="font-medium">{displayName(c)}</span><span className="ml-2 text-xs text-ink-500">{c.recordNumber}</span></button></li>
                ))}
              </ul>
            )}
            {q && matches.length === 0 && <p className="mt-2 text-sm text-ink-500">No match.</p>}
          </div>
        )}
      </section>

      {customer && !customer.categoryId && (
        <div className="card flex items-start gap-2 text-sm text-amber-900"><AlertTriangle className="shrink-0" size={18} />
          This customer has no category, so no document rules apply. <Link className="font-semibold underline" to={`/customers/${customer.id}/edit`}>Choose a category</Link></div>
      )}
      {customer && !settings.meName && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="shrink-0" size={18} />
          Your ME / office profile is empty, so those fields will print blank. <Link className="font-semibold underline" to="/settings">Fill it in Settings</Link></div>
      )}

      {customer && rules && (
        <>
          {/* 2. documents */}
          <section className="card">
            <h2 className="mb-2 font-semibold">Documents for {cat?.name ?? 'this category'}</h2>
            {rules.length === 0 ? <p className="text-sm text-ink-500">No active templates are mapped to this category. Map them in Settings → Document Rules.</p> : (
              <ul className="divide-y divide-ink-100">
                {rules.map(({ rule, tpl }) => {
                  const noFile = tpl.type === 'docx' && !tpl.docxBlob;
                  const b = blanks[tpl.id!] ?? [];
                  return (
                    <li key={tpl.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                        <input type="checkbox" className="mt-1 h-5 w-5 accent-brand-700" checked={!!sel[tpl.id!]}
                          onChange={(e) => setSel({ ...sel, [tpl.id!]: e.target.checked })} />
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{tpl.name}</span>
                            <Badge tone={rule.isMandatory ? 'red' : 'gray'}>{rule.isMandatory ? 'MANDATORY' : 'OPTIONAL'}</Badge>
                            <Badge tone={tpl.type === 'docx' ? 'blue' : 'gray'}>{tpl.code}</Badge>
                          </span>
                          {noFile && <span className="mt-1 block text-xs text-amber-800">No Word file uploaded yet – <Link className="underline" to="/templates">open Templates</Link></span>}
                          {!noFile && b.length > 0 && <span className="mt-1 block text-xs text-amber-800">Will print blank: {b.slice(0, 6).map((t) => `{{${t}}}`).join(', ')}{b.length > 6 ? ` +${b.length - 6} more` : ''}</span>}
                        </span>
                      </label>
                      <button className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5 self-start" disabled={busy || noFile} onClick={() => run('one', tpl)}>
                        <Download size={15} />{tpl.type === 'docx' ? '.docx' : '.html'}</button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 3. run details */}
          <section className="card grid gap-3 md:grid-cols-3">
            <Field label="Document date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Reference / agreement no.">
              <input className="input" value={ref} aria-invalid={!!refProblem} onChange={(e) => { setRef(e.target.value); setRefTouched(true); }} />
              {refProblem && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{refProblem}</p>}
              {!refProblem && plan && (
                <p className="mt-1 text-xs text-ink-500">
                  {manual ? 'You typed this number. It does not use up the counter.'
                    : plan.reused ? 'Already issued to this customer for these forms, so it is reused.'
                    : 'Next number. It is only used when you download or print.'}
                </p>
              )}
              {(plan?.reused || forceNew) && !manual && (
                <label className="mt-1 flex min-h-[44px] items-center gap-2 text-xs text-ink-700"><input type="checkbox" className="h-5 w-5 accent-brand-700" checked={forceNew} onChange={(e) => setForceNew(e.target.checked)} />Use a new number instead</label>
              )}
            </Field>
            <Field label="Place of execution"><input className="input" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Chennai" /></Field>
          </section>

          {failures.length > 0 && (
            <section className="rounded-lg border border-brand-300 bg-brand-50 p-3 text-sm text-brand-900" role="alert">
              <b>Some documents could not be generated</b>
              {failures.map((f, i) => (
                <div key={i} className="mt-2"><span className="font-semibold">{f.template?.code} – {f.template?.name}</span>
                  <ul className="list-disc pl-5">{f.messages.map((m, j) => <li key={j}>{m}</li>)}</ul></div>
              ))}
            </section>
          )}

          {/* 4. actions */}
          <div className={cx('sticky bottom-16 z-10 flex flex-wrap gap-2 rounded-xl border border-ink-200 bg-surface/95 p-3 shadow-lg backdrop-blur md:bottom-3')}>
            <button className="btn-primary flex-1" disabled={busy || !chosen.length || !!refProblem} onClick={() => run('zip')}><Archive size={16} />Download ZIP ({chosen.length})</button>
            <button className="btn-secondary flex-1" disabled={!chosen.length} onClick={openPrint}><Printer size={16} />A4 Print / PDF</button>
          </div>
          <p className="text-xs text-ink-500">Word files are merged with the customer’s details. Built-in print templates are saved as standalone .html files in the ZIP. Official forms without an HTML copy print as a one-page summary — download the .docx to print the exact departmental format.</p>
        </>
      )}

      {pages && <PrintSheet pages={pages} onClose={() => setPages(null)} onBeforePrint={beforePrint} />}
      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  );
}
