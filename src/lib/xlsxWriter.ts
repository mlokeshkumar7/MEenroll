import JSZip from 'jszip';

// A tiny write-only .xlsx / .csv writer. It replaces the `xlsx` (SheetJS) package, which has a known high-severity
// advisory with no fixed release on npm. It can only WRITE (it never opens or parses a file), uses the JSZip that the
// app already ships, and adds no new dependency. Text is stored as plain text, so a cell such as "=1+1" is never a formula.

export type Cell = string | number | null | undefined;

const ILLEGAL_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
const MAX_CELL_CHARS = 32767; // Excel's limit for one cell
const esc = (s: string) => s.replace(ILLEGAL_XML, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 0 → A, 25 → Z, 26 → AA … */
export function columnName(index: number): string {
  let n = index + 1, s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

export interface XlsxOptions { sheetName?: string; autoFilter?: boolean }

/** Builds a one-sheet workbook: header row, data rows, column widths and a filter on the header. */
export async function buildXlsx(headers: string[], rows: Cell[][], opts: XlsxOptions = {}): Promise<Uint8Array> {
  const sheet = (opts.sheetName ?? 'Sheet1').replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Sheet1';
  const lastCol = columnName(Math.max(headers.length, 1) - 1), lastRow = Math.max(rows.length, 0) + 1;

  const cell = (v: Cell, c: number, r: number): string => {
    if (v === null || v === undefined || v === '') return '';
    const ref = `${columnName(c)}${r}`;
    if (typeof v === 'number') return Number.isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : '';
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v.slice(0, MAX_CELL_CHARS))}</t></is></c>`;
  };
  const rowXml = (cells: Cell[], r: number) => `<row r="${r}">${cells.map((v, c) => cell(v, c, r)).join('')}</row>`;

  const widths = headers.map((h, i) => {
    const longest = rows.reduce((m, r) => Math.max(m, String(r[i] ?? '').length), h.length);
    return Math.min(Math.max(longest + 2, 10), 40);
  });

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<worksheet xmlns="${NS}">`
    + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${rowXml(headers, 1)}${rows.map((r, i) => rowXml(r, i + 2)).join('')}</sheetData>`
    + (opts.autoFilter === false ? '' : `<autoFilter ref="A1:${lastCol}${lastRow}"/>`)
    + `</worksheet>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${NS}" xmlns:r="${REL}"><sheets><sheet name="${esc(sheet)}" sheetId="1" r:id="rId1"/></sheets>`
    + (opts.autoFilter === false ? '' : `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${esc(sheet)}'!$A$1:$${lastCol}$${lastRow}</definedName></definedNames>`)
    + `</workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`);
  zip.file('xl/worksheets/sheet1.xml', sheetXml);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/** RFC 4180 style CSV with "\n" between rows: a field is quoted when it holds a comma, a quote or a line break. */
export function toCsv(headers: string[], rows: Cell[][]): string {
  const field = (v: Cell) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((r) => r.map(field).join(',')).join('\n');
}
