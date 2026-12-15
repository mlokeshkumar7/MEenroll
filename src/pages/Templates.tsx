import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { saveAs } from 'file-saver';
import { AlertTriangle, Archive, ArchiveRestore, Check, Copy, Download, Eye, FileCode2, FileText, Plus, RefreshCw, Undo2, Upload, X } from 'lucide-react';
import { db } from '../db/db';
import BlockEditor from '../components/BlockEditor';
import { Badge, PageTitle, Toast } from '../components/ui';
import PrintSheet, { type PrintPage } from '../components/PrintSheet';
import { TAG_CATALOG, TAG_GROUPS, keyToTag } from '../lib/tagCatalog';
import { DOCX_MIME, explainDocxError, knownTagSet, renderDocx, renderHtml, sampleData, sanitizeHtml, scanDocxTags, validateDocx } from '../lib/docgen';
import { canUndo, downloadNewVersion, formUpdateState, keepMine, runFormSync, undoUpdate, useFormSync, useNewVersion, fetchFormFile, type ManifestForm } from '../lib/formSync';
import { createTemplate, nextFreeCode, updateTemplateChecked } from '../lib/templateCodes';
import { cx } from '../lib/utils';
import type { DocTemplate } from '../types';

const NEW_HTML = `<style>
.doc{font-family:Georgia,'Times New Roman',serif;font-size:12pt;line-height:1.45}
.doc h1{font-size:15pt;text-align:center;text-transform:uppercase}
.doc table{width:100%;border-collapse:collapse}.doc td,.doc th{border:1px solid #000;padding:2mm;text-align:left}
</style>
<div class="doc">
<h1>Document title</h1>
<p>Date: {{document_date}} &nbsp; Ref: {{ref_number}}</p>
<p>This is to certify that <b>{{legal_name}}</b>, {{registered_address_full}}, GSTIN {{gstin}}.</p>
<p style="margin-top:20mm">Authorised Signatory: {{signatory_name}}</p>
</div>`;

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}

function TagPanel({ onToast }: { onToast: (m: string) => void }) {
  const cats = useLiveQuery(() => db.categories.toArray(), []) ?? [];
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const dynamic = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of cats) for (const f of c.customFields) seen.set(keyToTag(f.key), `${f.label} (${c.name})`);
    return [...seen.entries()].map(([tag, label]) => ({ tag, label }));
  }, [cats]);
  const copy = async (tag: string) => {
    const ok = await copyText(`{{${tag}}}`);
    setCopied(tag); onToast(ok ? `Copied {{${tag}}}` : 'Copy failed – select the tag and copy manually');
    setTimeout(() => setCopied(''), 1200);
  };
  const Chip = ({ tag, label, ex }: { tag: string; label: string; ex?: string }) => (
    <button onClick={() => copy(tag)} title={ex ? `e.g. ${ex}` : label}
      className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-ink-200 bg-surface px-3 py-1.5 text-left hover:bg-ink-50">
      <span className="min-w-0"><code className="block truncate text-xs font-bold text-brand-800">{`{{${tag}}}`}</code><span className="block truncate text-xs text-ink-500">{label}</span></span>
      {copied === tag ? <Check size={15} className="shrink-0 text-green-600" /> : <Copy size={15} className="shrink-0 text-ink-300" />}
    </button>
  );
  return (
    <section className="card mt-5">
      <button className="flex w-full items-center justify-between font-semibold" onClick={() => setOpen(!open)} aria-expanded={open}>
        Placeholder tag reference <span className="text-sm font-normal text-ink-500">{open ? 'Hide' : `Show ${TAG_CATALOG.length + dynamic.length} tags`}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-4">
          <p className="text-sm text-ink-500">Type a tag exactly as shown into your Word file (type it in one go, don’t edit half of it). Tap to copy. Optional text: <code>{'{{#cin}}CIN: {{cin}}{{/cin}}'}</code> prints only when CIN exists.</p>
          {TAG_GROUPS.map((g) => (
            <div key={g}>
              <h3 className="mb-1 text-sm font-semibold">{g}</h3>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {g === 'Category Dynamic Fields'
                  ? [...TAG_CATALOG.filter((t) => t.group === g).map((t) => ({ tag: t.tag, label: t.label })), ...dynamic.filter((d) => !TAG_CATALOG.some((t) => t.tag === d.tag))].map((t) => <Chip key={t.tag} {...t} />)
                  : TAG_CATALOG.filter((t) => t.group === g).map((t) => <Chip key={t.tag} tag={t.tag} label={t.label} ex={t.example} />)}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function HtmlEditor({ tpl, onClose, onToast }: { tpl: Partial<DocTemplate>; onClose: () => void; onToast: (m: string) => void }) {
  const [name, setName] = useState(tpl.name ?? '');
  const [code, setCode] = useState(tpl.code ?? '');
  const [html, setHtml] = useState(tpl.htmlContent ?? NEW_HTML);
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [code_, setCodeView] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const preview = useMemo(() => renderHtml(html, sampleData()), [html]);
  const insert = (tag: string) => {
    if (!tag) return;
    const el = ta.current; const s = `{{${tag}}}`;
    if (!el) return setHtml(html + s);
    const a = el.selectionStart, b = el.selectionEnd;
    setHtml(html.slice(0, a) + s + html.slice(b));
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = a + s.length; });
  };
  const [saveError, setSaveError] = useState('');
  const save = async () => {
    setSaveError('');
    if (!name.trim() || !code.trim()) return setSaveError('Give the template a name and a code (for example APP-03).');
    const now = new Date().toISOString();
    try {
      if (tpl.id) await updateTemplateChecked(tpl.id, { name: name.trim(), code, htmlContent: html, type: 'html', updatedAt: now, ...(tpl.builtIn ? { customised: true } : {}) });
      else await createTemplate({ name: name.trim(), code, type: 'html', docxBlob: null, htmlContent: html, status: 'Active', builtIn: false, description: 'Custom HTML print template', updatedAt: now });
      onToast('Template saved'); onClose();
    } catch (e) { setSaveError(e instanceof Error ? e.message : 'Could not save. Your changes are still here; try again.'); }
  };
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-surface" role="dialog" aria-modal="true">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 p-3">
        <input className="input !w-auto min-w-[8rem] flex-1" placeholder="Template name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input !w-28" placeholder="Code" value={code} disabled={!!tpl.builtIn} title={tpl.builtIn ? 'The code of an official form cannot be changed' : undefined} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-invalid={!!saveError} />
        <select className="input !w-auto" value="" onChange={(e) => insert(e.target.value)} aria-label="Insert tag">
          <option value="">Insert tag…</option>
          {TAG_GROUPS.map((g) => <optgroup key={g} label={g}>{TAG_CATALOG.filter((t) => t.group === g).map((t) => <option key={t.tag} value={t.tag}>{t.tag}</option>)}</optgroup>)}
        </select>
        <button className="btn-secondary md:hidden" onClick={() => setTab(tab === 'edit' ? 'preview' : 'edit')}>{tab === 'edit' ? 'Preview' : 'Edit'}</button>
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={save}>Save</button>
      </div>
      {saveError && <p role="alert" className="border-b border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{saveError}</p>}
      <div className="grid min-h-0 flex-1 md:grid-cols-2">
        <div className={cx('flex min-h-0 flex-col md:border-r md:border-ink-200', tab === 'preview' && 'hidden md:flex')}>
          <button type="button" className="btn-secondary m-2 !min-h-[44px]" onClick={() => setCodeView(!code_)}>{code_ ? 'Edit and move text' : 'Edit HTML code'}</button>
          {code_ ? (
        <textarea ref={ta} spellCheck={false} value={html} onChange={(e) => setHtml(e.target.value)}
          className={cx('min-h-0 flex-1 w-full resize-none border-0 p-3 font-mono text-xs focus:outline-none')} />
          ) : <div className="min-h-0 flex-1 overflow-auto"><BlockEditor html={html} onChange={setHtml} /></div>}
        </div>
        <div className={cx('overflow-auto bg-ink-100 p-3', tab === 'edit' && 'hidden md:block')}>
          <div className="mx-auto bg-surface p-4 shadow" style={{ width: '210mm', maxWidth: '100%', zoom: window.innerWidth < 800 ? 0.45 : 0.75 }}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(preview) }} />
        </div>
      </div>
    </div>
  );
}

export default function Templates() {
  const templates = useLiveQuery(() => db.templates.orderBy('code').toArray(), []);
  const [tab, setTab] = useState<'Active' | 'Archived'>('Active');
  const [toast, setToast] = useState('');
  const [editing, setEditing] = useState<Partial<DocTemplate> | null>(null);
  const [pages, setPages] = useState<PrintPage[] | null>(null);
  const [report, setReport] = useState<{ title: string; lines: string[]; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const sync = useFormSync();
  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef<number | 'new'>('new');

  if (!templates) return <p className="text-ink-500">Loading…</p>;
  const list = templates.filter((t) => t.status === tab);
  const entryOf = (t: DocTemplate): ManifestForm | undefined => sync.manifest?.forms.find((f) => f.code.toUpperCase() === t.code.toUpperCase());
  const choices = templates.filter((t) => t.status === 'Active' && formUpdateState(t, entryOf(t)) === 'choice');
  const unseen = choices.filter((t) => t.heldHash !== entryOf(t)?.version);
  const missing = templates.filter((t) => t.type === 'docx' && !t.docxBlob && t.status === 'Active').length;

  const pick = (t: number | 'new') => { target.current = t; fileRef.current?.click(); };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      const found = validateDocx(buf);
      const known = knownTagSet(await db.categories.toArray());
      const unknown = found.filter((t) => !known.has(t));
      const now = new Date().toISOString();
      if (target.current === 'new') {
        const code = nextFreeCode(await db.templates.toArray());
        await createTemplate({ name: f.name.replace(/\.docx$/i, ''), code, type: 'docx', docxBlob: buf, htmlContent: null, status: 'Active', builtIn: false, description: 'Uploaded Word template', updatedAt: now });
      } else {
        await db.templates.update(target.current, { type: 'docx', docxBlob: buf, customised: true, updatedAt: now });
      }
      setReport({
        title: `${f.name} uploaded`, ok: unknown.length === 0,
        lines: [`${found.length} placeholder tag(s) found.`, ...(found.length === 0 ? ['No {{tags}} found – the file will be downloaded unchanged. Add tags such as {{legal_name}} in Word.'] : []),
          ...(unknown.length ? [`Not recognised (will print blank): ${unknown.map((u) => `{{${u}}}`).join(', ')}. Check spelling against the tag reference below.`] : [])],
      });
    } catch (err) {
      setReport({ title: `${f.name} could not be used`, ok: false, lines: explainDocxError(err) });
    }
  };

  const toggle = (t: DocTemplate) => db.templates.update(t.id!, { status: t.status === 'Active' ? 'Archived' : 'Active', updatedAt: new Date().toISOString() });

  const preview = (t: DocTemplate) => {
    if (t.type === 'html') return setPages([{ title: t.name, html: renderHtml(t.htmlContent ?? '', sampleData()) }]);
    if (!t.docxBlob) return setToast('Upload the Word file first.');
    try {
      const tags = scanDocxTags(t.docxBlob);
      const known = knownTagSet([]);
      setReport({ title: `${t.code}: tags in this Word file`, ok: true, lines: [tags.length ? tags.map((x) => `{{${x}}}${known.has(x) ? '' : ' (custom/category field)'}`).join('  ·  ') : 'No tags found in this file.'] });
      saveAs(renderDocx(t.docxBlob, sampleData()), `${t.code}_SAMPLE_PREVIEW.docx`);
    } catch (err) { setReport({ title: 'Preview failed', ok: false, lines: explainDocxError(err) }); }
  };

  const checkNow = async () => {
    setBusy(true); await runFormSync(); setBusy(false);
  };
  const act = async (label: string, fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try { await fn(); setToast(ok); } catch (e) { setToast(`${label} failed. Nothing was changed. ${e instanceof Error ? e.message : ''}`.trim()); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageTitle title="Document Templates" sub="Official Word forms and printable A4 templates"
        actions={
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => pick('new')}><Upload size={16} />Upload .docx</button>
            <button className="btn-secondary" onClick={() => setEditing({})}><Plus size={16} />HTML template</button>
          </div>} />
      <input ref={fileRef} type="file" className="hidden" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={onFile} />

      {sync.status === 'running' && <p className="mb-4 rounded-lg border border-ink-200 bg-surface p-3 text-sm text-ink-500" role="status">Checking for new and updated forms…</p>}
      {sync.status === 'error' && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900" role="alert">
          <span><AlertTriangle size={15} className="mr-1 inline" />Could not check for form updates: {sync.error} Your forms and customers are unchanged.</span>
          <button className="btn-secondary !min-h-[44px]" disabled={busy} onClick={checkNow}><RefreshCw size={16} />Try again</button>
        </div>
      )}
      {(sync.report?.failed.length ?? 0) > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
          <span>Could not download: {sync.report!.failed.join(', ')}. This needs a connection once; the app tries again each time it opens.</span>
          <button className="btn-secondary !min-h-[44px]" disabled={busy} onClick={checkNow}><RefreshCw size={16} />Try again</button>
        </div>
      )}
      {missing > 0 && sync.status !== 'running' && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span>{missing} official form(s) have no Word file yet.</span>
          <button className="btn-secondary !min-h-[44px]" disabled={busy} onClick={checkNow}><RefreshCw size={16} />Load official forms</button>
        </div>
      )}
      {((sync.report?.installed.length ?? 0) > 0 || (sync.report?.updated.length ?? 0) > 0) && (
        <div className="mb-4 rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-900" role="status">
          {sync.report!.installed.length > 0 && <p><b>New forms added:</b> {sync.report!.installed.join(', ')}.</p>}
          {sync.report!.updated.length > 0 && <p><b>Official forms updated:</b> {sync.report!.updated.join(', ')}. Each one has an Undo button below.</p>}
        </div>
      )}
      {(sync.report?.clashes.length ?? 0) > 0 && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
          You already have your own template with the code {sync.report!.clashes.join(', ')}, so the official form was not added. Rename your template’s code to receive it.
        </p>
      )}
      {unseen.length > 0 && (
        <div className="mb-4 rounded-lg border border-blue-300 bg-blue-50 p-3 text-sm text-blue-900" role="status">
          <b>Update available for:</b> {unseen.map((t) => t.code).join(', ')}. You use your own file for {unseen.length > 1 ? 'these' : 'this one'}, so nothing was changed. Choose below: Keep mine, Use new or Download new.
        </div>
      )}
      {report && (
        <div className={cx('mb-4 rounded-lg border p-3 text-sm', report.ok ? 'border-green-300 bg-green-50 text-green-900' : 'border-brand-300 bg-brand-50 text-brand-900')} role="status">
          <div className="flex justify-between gap-2"><b>{report.title}</b><button onClick={() => setReport(null)} aria-label="Dismiss"><X size={16} /></button></div>
          <ul className="mt-1 list-disc pl-5">{report.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </div>
      )}

      <div className="mb-3 inline-flex rounded-lg border border-ink-300 bg-surface p-1" role="tablist">
        {(['Active', 'Archived'] as const).map((s) => (
          <button key={s} role="tab" aria-selected={tab === s} onClick={() => setTab(s)}
            className={cx('min-h-[36px] rounded-md px-4 text-sm font-semibold', tab === s ? 'bg-brand-700 text-white' : 'text-ink-700')}>
            {s} ({templates.filter((t) => t.status === s).length})</button>
        ))}
      </div>

      {list.length === 0 ? <div className="card text-sm text-ink-500">Nothing here.</div> : (
        <ul className="space-y-2">
          {list.map((t) => (
            <li key={t.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {t.type === 'docx' ? <FileText size={16} className="text-blue-700" /> : <FileCode2 size={16} className="text-ink-500" />}
                    <span className="font-semibold">{t.name}</span>
                    <Badge tone="gray">{t.code}</Badge>
                    <Badge tone={t.type === 'docx' ? 'blue' : 'gray'}>{t.type === 'docx' ? 'Word' : 'HTML print'}</Badge>
                    {t.type === 'docx' && <Badge tone={t.docxBlob ? 'green' : 'amber'}>{t.docxBlob ? 'File attached' : 'No file yet'}</Badge>}
                  </div>
                  {t.description && <p className="mt-1 text-xs text-ink-500">{t.description}</p>}
                </div>
                <div className="flex flex-wrap gap-1">
                  {t.type === 'html' && <button className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" onClick={() => setEditing(t)}><FileCode2 size={15} />Edit</button>}
                  <button className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" onClick={() => preview(t)}><Eye size={15} />{t.type === 'docx' ? 'Check tags' : 'Preview'}</button>
                  {t.type === 'docx' && <button className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" onClick={() => pick(t.id!)}><Upload size={15} />{t.docxBlob ? 'Replace' : 'Upload'}</button>}
                  {t.type === 'docx' && t.docxBlob && <button className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" onClick={() => saveAs(new Blob([t.docxBlob!], { type: DOCX_MIME }), `${t.code}_template.docx`)}><Download size={15} />Get file</button>}
                  <button className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" onClick={() => toggle(t)}>{t.status === 'Active' ? <><Archive size={15} />Archive</> : <><ArchiveRestore size={15} />Activate</>}</button>
                </div>
              </div>
              {(() => {
                const e = entryOf(t);
                return (
                  <>
                    {e && formUpdateState(t, e) === 'choice' && (
                      <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                        <p><b>Update available.</b> A newer official version of this form came with the app. Your file is unchanged until you choose.</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button className="btn-secondary !min-h-[44px]" disabled={busy || t.heldHash === e.version} onClick={() => act('Keep mine', () => keepMine(t.id!, e), 'Keeping your file.')}>{t.heldHash === e.version ? 'Keeping mine' : 'Keep mine'}</button>
                          <button className="btn-primary !min-h-[44px]" disabled={busy} onClick={() => act('Use new', () => useNewVersion(t.id!, e, fetchFormFile), 'Now using the new official form. You can undo this.')}>Use new</button>
                          <button className="btn-secondary !min-h-[44px]" disabled={busy} onClick={() => act('Download', () => downloadNewVersion(e), 'Downloaded the new form to compare.')}><Download size={15} />Download new</button>
                        </div>
                      </div>
                    )}
                    {canUndo(t) && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-600">
                        <span>Updated {t.previousAt ? new Date(t.previousAt).toLocaleDateString('en-GB') : 'recently'}. The earlier file is kept.</span>
                        <button className="btn-secondary !min-h-[44px]" disabled={busy} onClick={() => act('Undo', () => undoUpdate(t.id!), 'Went back to the earlier file.')}><Undo2 size={15} />Undo update</button>
                      </div>
                    )}
                  </>
                );
              })()}
            </li>
          ))}
        </ul>
      )}

      <TagPanel onToast={setToast} />
      {editing && <HtmlEditor tpl={editing} onClose={() => setEditing(null)} onToast={setToast} />}
      {pages && <PrintSheet pages={pages} onClose={() => setPages(null)} />}
      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  );
}
