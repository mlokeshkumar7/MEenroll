import { db } from '../db/db';
import type { DocTemplate } from '../types';

export const normalizeCode = (c: string): string => c.trim().toUpperCase().replace(/\s+/g, '-');

/** '' when the code is fine, otherwise a plain-English problem. Compared without regard to capitals. */
export function codeProblem(code: string, templates: Pick<DocTemplate, 'id' | 'code' | 'name'>[], selfId?: number): string {
  const c = normalizeCode(code);
  if (!c) return 'Enter a code for this form, for example APP-03.';
  if (!/^[A-Z0-9][A-Z0-9_-]{0,19}$/.test(c)) return 'Use only letters, numbers and dashes in the code (up to 20 characters).';
  const clash = templates.find((t) => t.id !== selfId && t.code.trim().toUpperCase() === c);
  return clash ? `The code ${c} is already used by “${clash.name}”. Choose a different code.` : '';
}

/** DOC-01, DOC-02 … the first one nobody uses (a count-based name can collide after a form is renamed). */
export function nextFreeCode(templates: Pick<DocTemplate, 'code'>[], prefix = 'DOC'): string {
  const used = new Set(templates.map((t) => t.code.trim().toUpperCase()));
  for (let i = 1; ; i++) { const c = `${prefix}-${String(i).padStart(2, '0')}`; if (!used.has(c)) return c; }
}

/** Creates a template, refusing a duplicate code. The check and the write happen in one transaction. */
export async function createTemplate(t: Omit<DocTemplate, 'id'>): Promise<number> {
  return db.transaction('rw', db.templates, async () => {
    const problem = codeProblem(t.code, await db.templates.toArray());
    if (problem) throw new Error(problem);
    return db.templates.add({ ...t, code: normalizeCode(t.code) });
  });
}

/** Changes a template's code and/or other fields, refusing a duplicate code. Built-in forms keep their code (updates find them by code). */
export async function updateTemplateChecked(id: number, patch: Partial<DocTemplate>): Promise<void> {
  await db.transaction('rw', db.templates, async () => {
    const cur = await db.templates.get(id);
    if (!cur) throw new Error('This template no longer exists.');
    const next: Partial<DocTemplate> = { ...patch };
    if (patch.code !== undefined) {
      if (cur.builtIn && normalizeCode(patch.code) !== cur.code.toUpperCase()) throw new Error('The code of an official form cannot be changed, because app updates find the form by its code.');
      const problem = codeProblem(patch.code, await db.templates.toArray(), id);
      if (problem) throw new Error(problem);
      next.code = normalizeCode(patch.code);
    }
    await db.templates.update(id, next);
  });
}
