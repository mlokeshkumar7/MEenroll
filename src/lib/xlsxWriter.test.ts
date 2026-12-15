import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { blankCustomer } from '../db/db';
import { buildTable } from './export';
import { buildXlsx, columnName, toCsv } from './xlsxWriter';

const read = async (bytes: Uint8Array) => {
  const zip = await JSZip.loadAsync(bytes);
  return { names: Object.keys(zip.files).sort(), sheet: await zip.file('xl/worksheets/sheet1.xml')!.async('string'), book: await zip.file('xl/workbook.xml')!.async('string') };
};

describe('columnName', () => {
  it('counts like a spreadsheet', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnName)).toEqual(['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']);
  });
});

describe('buildXlsx', () => {
  it('writes a valid package with header, rows, widths and a filter', async () => {
    const { names, sheet, book } = await read(await buildXlsx(['Name', 'Qty'], [['Tea & Co <x>', 3], ['Raydiant', 12.5]], { sheetName: 'Customers' }));
    expect(names).toEqual(['[Content_Types].xml', '_rels/', '_rels/.rels', 'xl/', 'xl/_rels/', 'xl/_rels/workbook.xml.rels', 'xl/workbook.xml', 'xl/worksheets/', 'xl/worksheets/sheet1.xml']);
    expect(sheet).toContain('<c r="A1" t="inlineStr"><is><t xml:space="preserve">Name</t></is></c><c r="B1" t="inlineStr">');
    expect(sheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">Tea &amp; Co &lt;x&gt;</t></is></c><c r="B2"><v>3</v></c>');
    expect(sheet).toContain('<c r="B3"><v>12.5</v></c>');
    expect(sheet).toContain('<autoFilter ref="A1:B3"/>');
    expect(sheet).toContain('<col min="1" max="1" width="14" customWidth="1"/>'); // longest 12 + 2
    expect(book).toContain('<sheet name="Customers" sheetId="1" r:id="rId1"/>');
    expect(book).toContain("'Customers'!$A$1:$B$3");
  });

  it('stores formula-looking text as text, drops characters Excel cannot hold, and skips empty cells', async () => {
    const { sheet } = await read(await buildXlsx(['A', 'B', 'C'], [['=1+1', 'a\u0000b\u0007c', '']]));
    expect(sheet).toContain('t="inlineStr"><is><t xml:space="preserve">=1+1</t>'); // text cell, never <f>
    expect(sheet).not.toContain('<f>');
    expect(sheet).toContain('>abc</t>');
    expect(sheet).not.toContain('r="C2"');
  });

  it('keeps Tamil and rupee text and a very long note within the 32767-character cell limit', async () => {
    const { sheet } = await read(await buildXlsx(['Note'], [['₹ 1,000 – தமிழ்'], ['x'.repeat(40_000)]]));
    expect(sheet).toContain('₹ 1,000 – தமிழ்');
    const long = /<c r="A3"[^>]*><is><t[^>]*>(x+)<\/t>/.exec(sheet)![1];
    expect(long.length).toBe(32767);
  });

  it('sanitises the sheet name', async () => {
    const { book } = await read(await buildXlsx(['A'], [], { sheetName: 'My/Sheet:[1]' }));
    expect(book).toContain('name="My Sheet  1 "');
  });

  it('keeps exactly the export columns of the customer table', async () => {
    const t = buildTable([blankCustomer('CUST-2026-0001', { legalName: 'Raydiant', mobile: '9876543210' })], []);
    expect(t.headers).toHaveLength(t.rows[0].length);
    expect(t.headers.slice(0, 5)).toEqual(['Record No', 'Status', 'Category', 'Legal Name', 'Trade Name']);
    expect(t.headers.slice(-6)).toEqual(['KYC Pending Items', 'Follow-up Date', 'Notes', 'Enrolled On', 'Last Updated', 'Docs Last Generated']);
    expect(t.headers).toHaveLength(48);
    const { sheet } = await read(await buildXlsx(t.headers, t.rows));
    expect(sheet).toContain('<autoFilter ref="A1:AV2"/>');
  });
});

describe('toCsv', () => {
  it('quotes only when needed and doubles quotes', () => {
    expect(toCsv(['A', 'B'], [['x,y', 'He said "hi"'], [1, 'line\nbreak'], ['plain', null]])).toBe('A,B\n"x,y","He said ""hi"""\n1,"line\nbreak"\nplain,');
  });
});
