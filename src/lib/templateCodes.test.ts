import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { codeProblem, createTemplate, nextFreeCode, updateTemplateChecked } from './templateCodes';
import type { DocTemplate } from '../types';

const t = (code: string, extra: Partial<DocTemplate> = {}): Omit<DocTemplate, 'id'> => ({ name: `Name ${code}`, code, type: 'html', docxBlob: null, htmlContent: '<p/>', status: 'Active', builtIn: false, description: '', updatedAt: 'x', ...extra });

beforeEach(async () => { await db.delete(); await db.open(); });

describe('template codes', () => {
  it('flags empty, odd and duplicate codes (ignoring capitals and spaces) with plain messages', () => {
    const list = [{ id: 1, code: 'APP-03', name: 'My form' }];
    expect(codeProblem('  ', list)).toBe('Enter a code for this form, for example APP-03.');
    expect(codeProblem('A/B', list)).toBe('Use only letters, numbers and dashes in the code (up to 20 characters).');
    expect(codeProblem('app-03', list)).toBe('The code APP-03 is already used by “My form”. Choose a different code.');
    expect(codeProblem('app 03', list)).toBe('The code APP-03 is already used by “My form”. Choose a different code.'); // a space becomes a dash
    expect(codeProblem('app 04', list)).toBe('');
  });

  it('createTemplate refuses a duplicate and stores the capitalised code', async () => {
    await createTemplate(t('app-09'));
    expect((await db.templates.toArray())[0].code).toBe('APP-09');
    await expect(createTemplate(t('APP-09'))).rejects.toThrow('The code APP-09 is already used by “Name app-09”. Choose a different code.');
    expect(await db.templates.count()).toBe(1);
  });

  it('renaming to another form’s code is refused; keeping your own code is fine', async () => {
    const a = await createTemplate(t('AAA-01')); await createTemplate(t('BBB-01'));
    await expect(updateTemplateChecked(a, { code: 'bbb-01' })).rejects.toThrow(/already used by/);
    await updateTemplateChecked(a, { code: 'aaa-01', name: 'Renamed' });
    expect((await db.templates.get(a))!.name).toBe('Renamed');
    await updateTemplateChecked(a, { code: 'CCC-01' });
    expect((await db.templates.get(a))!.code).toBe('CCC-01');
  });

  it('the code of an official (built-in) form cannot change', async () => {
    const id = await createTemplate(t('APP-02', { builtIn: true }));
    await expect(updateTemplateChecked(id, { code: 'APP-77' })).rejects.toThrow(/cannot be changed/);
    await updateTemplateChecked(id, { code: 'app-02', name: 'x' }); // same code, different capitals: fine
  });

  it('nextFreeCode skips codes already used, even after a rename', () => {
    expect(nextFreeCode([{ code: 'DOC-01' }, { code: 'doc-03' }])).toBe('DOC-02');
    expect(nextFreeCode([])).toBe('DOC-01');
  });
});
