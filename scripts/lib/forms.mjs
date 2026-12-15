// Shared helpers for the forms scripts (no dependencies except pizzip, which the app already uses).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import PizZip from 'pizzip';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const TEMPLATES_DIR = join(ROOT, 'public', 'templates');
export const MANIFEST = join(TEMPLATES_DIR, 'manifest.json');
export const BUILT = join(TEMPLATES_DIR, 'manifest.built.json');

/** Same rule as the app (src/lib/formSync.ts hashBytes): SHA-256, first 16 hex characters. */
export const hashBytes = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16);

export const readManifest = () => JSON.parse(readFileSync(MANIFEST, 'utf8'));

/** Every {{tag}} the app can fill: the tag catalogue plus the standard category-field tags. */
export function knownTags(root = ROOT) {
  const cat = readFileSync(join(root, 'src', 'lib', 'tagCatalog.ts'), 'utf8');
  const seed = readFileSync(join(root, 'src', 'db', 'seed.ts'), 'utf8');
  const tags = new Set([...cat.matchAll(/\btag:\s*'([a-z0-9_]+)'/g)].map((m) => m[1]));
  // same rule as keyToTag() in src/lib/tagCatalog.ts
  const keyToTag = (key) => key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();
  for (const m of seed.matchAll(/\bf\('([A-Za-z0-9]+)'/g)) tags.add(keyToTag(m[1]));
  return tags;
}

export function seedCategoryNames(root = ROOT) {
  const seed = readFileSync(join(root, 'src', 'db', 'seed.ts'), 'utf8');
  return new Set([...seed.matchAll(/^\s*name:\s*'([^']+)'/gm)].map((m) => m[1]));
}

/** Text of each paragraph in a .docx (body, headers, footers), plus whether any tag is split over several runs. */
export function docxParagraphs(buf) {
  const zip = new PizZip(buf);
  if (!zip.file('word/document.xml')) throw new Error('not a Word .docx file (no word/document.xml)');
  const out = [];
  for (const name of Object.keys(zip.files)) {
    if (!/^word\/(document|header\d*|footer\d*)\.xml$/.test(name)) continue;
    for (const para of zip.file(name).asText().split('</w:p>')) {
      const runs = [...para.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]);
      if (runs.length) out.push({ part: name, text: runs.join(''), runs });
    }
  }
  return out;
}

/**
 * Checks the tags in a list of paragraphs. Returns { errors, warnings, tags }.
 * Messages are written for the person publishing forms, not for programmers.
 */
export function checkTags(paragraphs, known, label) {
  const errors = [], warnings = [], tags = new Set(), stack = [];
  for (const p of paragraphs) {
    const text = p.text;
    const rest = text.replace(/\{\{([^{}]*)\}\}/g, (all, inner) => {
      const m = /^\s*([#/^]?)\s*([A-Za-z0-9_]+)\s*$/.exec(inner);
      if (!m) { errors.push(`${label}: "${all}" is not a valid tag. A tag looks like {{legal_name}} with letters, numbers and underscores only. Retype it in one go in Word.`); return ''; }
      const [, kind, name] = m;
      tags.add(name);
      if (!known.has(name)) errors.push(`${label}: {{${name}}} is not a tag the app knows. Check the spelling against the tag list (Forms & Templates → Placeholder tag reference), or add it to src/lib/tagCatalog.ts.`);
      if (kind === '#' || kind === '^') stack.push(name);
      else if (kind === '/') {
        const open = stack.pop();
        if (open === undefined) errors.push(`${label}: {{/${name}}} closes a section that was never opened.`);
        else if (open !== name) errors.push(`${label}: the section {{#${open}}} is closed with {{/${name}}}. The names must match.`);
      }
      if (p.runs.length > 1 && !p.runs.some((r) => r.includes(all))) warnings.push(`${label}: the tag ${all} is split over more than one text run in Word. It still works, but retype it in one go to be safe.`);
      return '';
    });
    if (rest.includes('{{')) errors.push(`${label}: a tag is opened with {{ but never closed with }} near "${text.slice(Math.max(0, text.indexOf('{{') - 10), text.indexOf('{{') + 30)}". Retype the whole tag in one go.`);
    if (rest.includes('}}')) errors.push(`${label}: a }} appears without a matching {{ near "${text.slice(Math.max(0, text.indexOf('}}') - 20), text.indexOf('}}') + 10)}".`);
  }
  for (const open of stack) errors.push(`${label}: the section {{#${open}}} is never closed with {{/${open}}}.`);
  return { errors, warnings, tags: [...tags] };
}

export function listTemplateFiles(dir = TEMPLATES_DIR) {
  return existsSync(dir) ? readdirSync(dir).filter((f) => !/^manifest(\.built)?\.json$/.test(f) && !f.startsWith('.')) : [];
}
