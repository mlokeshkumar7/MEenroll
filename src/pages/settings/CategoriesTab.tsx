import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from 'lucide-react';
import { db } from '../../db/db';
import { Badge, Field } from '../../components/ui';
import { TAG_CATALOG, keyToTag } from '../../lib/tagCatalog';
import { cx } from '../../lib/utils';
import type { Category, CustomField, CustomFieldType } from '../../types';

// Tags that belong to the customer / ME / date data. A category field must not reuse them or it would overwrite them in documents.
const RESERVED = new Set(TAG_CATALOG.filter((t) => t.group !== 'Category Dynamic Fields').map((t) => t.tag));

/** "Nature of business" → "natureOfBusiness" */
function labelToKey(label: string): string {
  const words = label.replace(/[^a-zA-Z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const k = words.map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase())).join('');
  return /^[0-9]/.test(k) ? `f${k}` : k;
}

interface DraftField extends CustomField { _new?: boolean; _optText?: string }
const toDraft = (f: CustomField): DraftField => ({ ...f, _optText: (f.options ?? []).join('\n') });
const parseOptions = (t: string) => [...new Set(t.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean))];

function Editor({ cat, others, onClose, onToast }: {
  cat: Category | null; others: Category[]; onClose: () => void; onToast: (m: string) => void;
}) {
  const [name, setName] = useState(cat?.name ?? '');
  const [desc, setDesc] = useState(cat?.description ?? '');
  const [fields, setFields] = useState<DraftField[]>((cat?.customFields ?? []).map(toDraft));
  const [errors, setErrors] = useState<string[]>([]);

  const patch = (i: number, p: Partial<DraftField>) => setFields((fs) => fs.map((f, j) => {
    if (j !== i) return f;
    const next = { ...f, ...p };
    if (next._new && p.label !== undefined) next.key = labelToKey(p.label); // key follows the label until first save, then it is locked
    return next;
  }));
  const move = (i: number, d: -1 | 1) => setFields((fs) => {
    const j = i + d; if (j < 0 || j >= fs.length) return fs;
    const c = [...fs]; [c[i], c[j]] = [c[j], c[i]]; return c;
  });

  const save = async () => {
    const errs: string[] = [];
    const n = name.trim();
    if (!n) errs.push('Give the category a name.');
    if (others.some((o) => o.name.trim().toLowerCase() === n.toLowerCase())) errs.push(`A category called “${n}” already exists.`);
    const seenKey = new Set<string>(), seenTag = new Set<string>();
    fields.forEach((f, i) => {
      const where = `Field ${i + 1}${f.label.trim() ? ` (${f.label.trim()})` : ''}`;
      if (!f.label.trim()) errs.push(`${where}: enter a label.`);
      if (!/^[a-z][a-zA-Z0-9]*$/.test(f.key)) errs.push(`${where}: the label must contain letters or numbers.`);
      else {
        const tag = keyToTag(f.key);
        if (seenKey.has(f.key) || seenTag.has(tag)) errs.push(`${where}: another field already uses the tag {{${tag}}}. Change the label.`);
        if (RESERVED.has(tag)) errs.push(`${where}: {{${tag}}} is already used for customer / office data. Use a different label.`);
        seenKey.add(f.key); seenTag.add(tag);
      }
      if (f.type === 'select' && parseOptions(f._optText ?? '').length === 0) errs.push(`${where}: add at least one choice for the dropdown.`);
    });
    setErrors(errs);
    if (errs.length) return;

    const customFields: CustomField[] = fields.map((d) => {
      const f: CustomField = { key: d.key, label: d.label.trim(), type: d.type, required: !!d.required };
      if (d.type === 'select') f.options = parseOptions(d._optText ?? '');
      return f;
    });

    try {
      if (cat?.id) await db.categories.update(cat.id, { name: n, description: desc.trim(), customFields });
      else await db.categories.add({ name: n, description: desc.trim(), customFields });
      onToast('Category saved'); onClose();
    } catch (e) { setErrors([`Could not save: ${e instanceof Error ? e.message : String(e)}`]); }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink-50" role="dialog" aria-modal="true" aria-label="Category editor">
      <div className="flex items-center justify-between gap-2 border-b border-ink-200 bg-surface p-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <h2 className="font-bold">{cat ? 'Edit category' : 'New category'}</h2>
        <div className="flex gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save</button></div>
      </div>
      <div className="mx-auto w-full max-w-3xl flex-1 space-y-4 overflow-auto p-3 pb-24">
        {errors.length > 0 && (
          <div className="rounded-lg border border-brand-300 bg-brand-50 p-3 text-sm text-brand-900" role="alert">
            <ul className="list-disc pl-5">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          </div>
        )}
        <section className="card grid gap-4">
          <Field label="Category name" required><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Description"><textarea className="input" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Extra questions for this category ({fields.length})</h3>
            <button className="btn-secondary !min-h-[38px]"
              onClick={() => setFields((fs) => [...fs, { key: '', label: '', type: 'text', required: false, _new: true, _optText: '' }])}><Plus size={16} />Add field</button>
          </div>
          {fields.length === 0 && <div className="card text-sm text-ink-500">No extra questions. Step 3 of the wizard will only show the standard contract fields.</div>}
          {fields.map((f, i) => (
            <div key={i} className="card space-y-3">
              <div className="grid gap-3 sm:grid-cols-6">
                <Field label="Label (shown in the wizard)" className="sm:col-span-3"><input className="input" value={f.label} onChange={(e) => patch(i, { label: e.target.value })} /></Field>
                <Field label="Type" className="sm:col-span-2">
                  <select className="input" value={f.type} onChange={(e) => patch(i, { type: e.target.value as CustomFieldType })}>
                    <option value="text">Short text</option><option value="textarea">Long text</option><option value="number">Number</option><option value="select">Dropdown</option>
                  </select>
                </Field>
                <label className="flex items-end gap-2 pb-3 text-sm sm:col-span-1"><input type="checkbox" className="h-4 w-4 accent-brand-700" checked={f.required} onChange={(e) => patch(i, { required: e.target.checked })} />Required</label>
              </div>
              {f.type === 'select' && (
                <Field label="Dropdown choices" hint="One per line (or separated by commas)">
                  <textarea className="input" rows={3} value={f._optText ?? ''} onChange={(e) => patch(i, { _optText: e.target.value })} />
                </Field>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-ink-500">Word / HTML tag: <code className="rounded bg-ink-100 px-1.5 py-0.5 font-bold text-brand-800">{f.key ? `{{${keyToTag(f.key)}}}` : '—'}</code>{!f._new && ' (fixed so saved answers keep working)'}</span>
                <div className="flex gap-1">
                  <button className="btn-secondary !min-h-[36px] !px-2.5" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={15} /></button>
                  <button className="btn-secondary !min-h-[36px] !px-2.5" aria-label="Move down" disabled={i === fields.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} /></button>
                  <button className="btn-secondary !min-h-[36px] !px-2.5 !text-brand-700" aria-label="Remove field" onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
                </div>
              </div>
            </div>
          ))}
          {fields.some((f) => !f._new) && <p className="text-xs text-ink-500">Removing a field hides it from the wizard and Customer Detail. Answers already stored are dropped from a customer the next time that customer is saved.</p>}
        </section>
      </div>
    </div>
  );
}

export default function CategoriesTab({ onToast }: { onToast: (m: string) => void }) {
  const cats = useLiveQuery(() => db.categories.toArray(), []);
  const usage = useLiveQuery(async () => {
    const all = await db.customers.toArray();
    const m: Record<number, number> = {};
    for (const c of all) if (c.categoryId != null) m[c.categoryId] = (m[c.categoryId] ?? 0) + 1;
    return m;
  }, []);
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [del, setDel] = useState<Category | null>(null);
  const others = useMemo(() => (cats ?? []).filter((c) => editing === 'new' || c.id !== (editing as Category | null)?.id), [cats, editing]);

  if (!cats || !usage) return <p className="text-ink-500">Loading…</p>;

  const remove = async (c: Category) => {
    await db.transaction('rw', db.categories, db.documentRules, async () => {
      await db.documentRules.where('categoryId').equals(c.id!).delete();
      await db.categories.delete(c.id!);
    });
    setDel(null); onToast(`${c.name} deleted`);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-500">Each category has its own extra questions (wizard step 3) and its own document rules.</p>
        <button className="btn-primary" onClick={() => setEditing('new')}><Plus size={16} />Add category</button>
      </div>
      <ul className="space-y-2">
        {cats.map((c) => {
          const n = usage[c.id!] ?? 0;
          return (
            <li key={c.id} className="card flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{c.name}</span><Badge tone="gray">{c.customFields.length} field{c.customFields.length === 1 ? '' : 's'}</Badge><Badge tone={n ? 'blue' : 'gray'}>{n} customer{n === 1 ? '' : 's'}</Badge></div>
                {c.description && <p className="mt-1 text-xs text-ink-500">{c.description}</p>}
                {c.customFields.length > 0 && <p className="mt-1 text-xs text-ink-700">{c.customFields.map((f) => f.label).join(' · ')}</p>}
              </div>
              <div className="flex gap-1">
                <button className="btn-secondary !min-h-[36px] !px-2.5 !py-1.5" onClick={() => setEditing(c)}><Pencil size={15} />Edit</button>
                <button className={cx('btn-secondary !min-h-[36px] !px-2.5 !py-1.5 !text-brand-700')} onClick={() => setDel(c)} aria-label={`Delete ${c.name}`}><Trash2 size={15} /></button>
              </div>
            </li>
          );
        })}
      </ul>

      {editing && <Editor cat={editing === 'new' ? null : editing} others={others} onClose={() => setEditing(null)} onToast={onToast} />}

      {del && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="card w-full max-w-sm">
            <div className="mb-2 flex items-start justify-between"><h3 className="text-lg font-bold">Delete “{del.name}”?</h3><button onClick={() => setDel(null)} aria-label="Close"><X size={20} /></button></div>
            {(usage[del.id!] ?? 0) > 0 ? (
              <p className="mb-4 text-sm text-ink-700">{usage[del.id!]} customer(s) use this category, so it cannot be deleted. Move those customers to another category first (Customers → Edit → step 3).</p>
            ) : (
              <p className="mb-4 text-sm text-ink-700">No customers use this category. Its document rules will be removed too.</p>
            )}
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setDel(null)}>{(usage[del.id!] ?? 0) > 0 ? 'OK' : 'Cancel'}</button>
              {(usage[del.id!] ?? 0) === 0 && <button className="btn-primary" onClick={() => remove(del)}>Delete</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
