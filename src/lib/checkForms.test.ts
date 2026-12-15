import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runChecks } from '../../scripts/lib/check.mjs';
import { TEMPLATES_DIR } from '../../scripts/lib/forms.mjs';
import { makeDocx } from '../test/docxFixture';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'forms-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const form = (code: string, file: string, type: 'docx' | 'html' = 'docx') => ({ code, name: `Form ${code}`, file, type, description: '', categories: [{ name: 'Other', mandatory: true, order: 1 }] });
const writeManifest = (forms: unknown[]) => writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ schema: 1, forms }));
const writeDocx = (name: string, paras: (string | string[])[]) => writeFileSync(join(dir, name), makeDocx(paras));

describe('check:forms', () => {
  it('passes for the forms shipped in this project', () => {
    const r = runChecks(TEMPLATES_DIR);
    expect(r.errors).toEqual([]);
    expect(r.forms).toBe(10);
  });

  it('passes a good form', () => {
    writeDocx('a.docx', ['Name: {{legal_name}}  {{#cin}}CIN {{cin}}{{/cin}}']);
    writeManifest([form('APP-09', 'a.docx')]);
    expect(runChecks(dir).errors).toEqual([]);
  });

  it('says plainly when a file listed in the manifest is missing', () => {
    writeManifest([form('APP-09', 'nothere.docx')]);
    expect(runChecks(dir).errors).toEqual(['Form #1 (APP-09): the file "nothere.docx" is listed in the manifest but is not in public/templates.']);
  });

  it('reports a duplicated code', () => {
    writeDocx('a.docx', ['{{legal_name}}']); writeDocx('b.docx', ['{{legal_name}}']);
    writeManifest([form('APP-09', 'a.docx'), form('app-09', 'b.docx')]);
    expect(runChecks(dir).errors).toContain('The code app-09 is used by two forms (entries #1 and #2). Every form needs its own code.');
  });

  it('reports a malformed tag, an unclosed tag and an unknown tag', () => {
    writeDocx('a.docx', ['{{legal name}}', 'Oops {{gstin', 'Bad {{not_a_real_tag}}']);
    writeManifest([form('APP-09', 'a.docx')]);
    const e = runChecks(dir).errors;
    expect(e).toContain('APP-09: "{{legal name}}" is not a valid tag. A tag looks like {{legal_name}} with letters, numbers and underscores only. Retype it in one go in Word.');
    expect(e.some((m) => m.startsWith('APP-09: a tag is opened with {{ but never closed with }} near "Oops {{gstin"'))).toBe(true);
    expect(e).toContain('APP-09: {{not_a_real_tag}} is not a tag the app knows. Check the spelling against the tag list (Forms & Templates → Placeholder tag reference), or add it to src/lib/tagCatalog.ts.');
  });

  it('reports a section that is never closed or closed with the wrong name', () => {
    writeDocx('a.docx', ['{{#cin}}CIN {{cin}}', '{{#ioss}}x{{/cin}}']);
    writeManifest([form('APP-09', 'a.docx')]);
    const e = runChecks(dir).errors;
    expect(e).toContain('APP-09: the section {{#ioss}} is closed with {{/cin}}. The names must match.');
    expect(e).toContain('APP-09: the section {{#cin}} is never closed with {{/cin}}.');
  });

  it('only warns (does not fail) about a file that is not listed, and about a tag split over runs', () => {
    writeDocx('a.docx', [['{{legal', '_name}}']]); writeDocx('stray.docx', ['hello']);
    writeManifest([form('APP-09', 'a.docx')]);
    const r = runChecks(dir);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toContain('The file "stray.docx" is in public/templates but not listed in manifest.json, so nobody will receive it.');
    expect(r.warnings.some((w) => w.includes('split over more than one text run'))).toBe(true);
  });

  it('rejects a file that is not a Word document', () => {
    writeFileSync(join(dir, 'a.docx'), 'plain text');
    writeManifest([form('APP-09', 'a.docx')]);
    expect(runChecks(dir).errors[0]).toMatch(/^APP-09: the file "a.docx" could not be opened/);
  });
});
