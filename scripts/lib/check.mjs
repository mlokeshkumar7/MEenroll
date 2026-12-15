// The checks behind "npm run check:forms". Kept separate so the tests can run them on small fixture folders.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, checkTags, docxParagraphs, knownTags, listTemplateFiles, seedCategoryNames } from './forms.mjs';

/** @returns {{ errors: string[], warnings: string[], forms: number }} */
export function runChecks(templatesDir, root = ROOT) {
  const errors = [], warnings = [];
  let manifest;
  try { manifest = JSON.parse(readFileSync(join(templatesDir, 'manifest.json'), 'utf8')); } catch (e) {
    return { errors: [`public/templates/manifest.json cannot be read: ${e.message}`], warnings, forms: 0 };
  }
  if (manifest.schema !== 1 || !Array.isArray(manifest.forms)) {
    return { errors: ['public/templates/manifest.json must look like { "schema": 1, "forms": [ … ] }.'], warnings, forms: 0 };
  }
  const TEMPLATES_DIR = templatesDir;
  const known = knownTags(root);
  const stdCats = seedCategoryNames(root);
  const codes = new Map(), files = new Map();
for (const [i, f] of manifest.forms.entries()) {
  const where = `Form #${i + 1}${f && f.code ? ` (${f.code})` : ''}`;
  if (!f || typeof f !== 'object') { errors.push(`${where}: this entry is not an object.`); continue; }
  for (const k of ['code', 'name', 'file']) if (typeof f[k] !== 'string' || !f[k].trim()) errors.push(`${where}: "${k}" is missing.`);
  if (f.type !== 'docx' && f.type !== 'html') errors.push(`${where}: "type" must be "docx" or "html".`);
  if (typeof f.code === 'string') {
    if (!/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(f.code)) errors.push(`${where}: the code "${f.code}" should be capital letters and numbers, like APP-03.`);
    const key = f.code.toUpperCase();
    if (codes.has(key)) errors.push(`The code ${f.code} is used by two forms (entries #${codes.get(key) + 1} and #${i + 1}). Every form needs its own code.`);
    else codes.set(key, i);
  }
  if (typeof f.file === 'string') {
    if (/[\\/]/.test(f.file) || f.file.startsWith('.')) { errors.push(`${where}: the file name "${f.file}" must be a plain file name inside public/templates (no folders).`); continue; }
    if (files.has(f.file)) errors.push(`${where}: the file ${f.file} is already used by another form.`); else files.set(f.file, i);
    const path = join(TEMPLATES_DIR, f.file);
    if (!existsSync(path)) { errors.push(`${where}: the file "${f.file}" is listed in the manifest but is not in public/templates.`); continue; }
    if (f.type === 'docx' && !f.file.toLowerCase().endsWith('.docx')) errors.push(`${where}: type is docx but the file "${f.file}" does not end in .docx.`);
    if (f.type === 'html' && !f.file.toLowerCase().endsWith('.html')) errors.push(`${where}: type is html but the file "${f.file}" does not end in .html.`);
    const label = `${f.code ?? f.file}`;
    try {
      if (f.type === 'docx') {
        const r = checkTags(docxParagraphs(readFileSync(path)), known, label);
        errors.push(...r.errors); warnings.push(...r.warnings);
      } else if (f.type === 'html') {
        const r = checkTags([{ part: f.file, text: readFileSync(path, 'utf8'), runs: [readFileSync(path, 'utf8')] }], known, label);
        errors.push(...r.errors);
      }
    } catch (e) { errors.push(`${label}: the file "${f.file}" could not be opened (${e.message}). Is it a valid Word file?`); }
  }
  if (!Array.isArray(f.categories)) errors.push(`${where}: "categories" must be a list (it can be empty).`);
  else for (const c of f.categories) {
    if (!c || typeof c.name !== 'string' || typeof c.mandatory !== 'boolean' || typeof c.order !== 'number') errors.push(`${where}: each category needs a name, "mandatory": true/false and a number "order".`);
    else if (!stdCats.has(c.name)) warnings.push(`${where}: the category "${c.name}" is not one of the standard categories. Devices that do not have a category with exactly this name will skip the rule.`);
  }
}

for (const f of listTemplateFiles(templatesDir)) {
  if (!files.has(f)) warnings.push(`The file "${f}" is in public/templates but not listed in manifest.json, so nobody will receive it.`);
}

  return { errors, warnings, forms: manifest.forms.length };
}
