import DOMPurify from 'dompurify';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import type { AppSettings, Category, Customer, DocTemplate } from '../types';
import { TAG_CATALOG, keyToTag } from './tagCatalog';
import { formatDMY, sanitizeFileName } from './utils';

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const BLANK = '________________';

const DELIMS = { start: '{{', end: '}}' } as const;

export interface RunMeta { documentDate: string; refNumber: string; place: string } // documentDate = yyyy-mm-dd
export type MergeData = Record<string, string>;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** "Plot 33, Adambakkam" + city/state/PIN → "Plot 33, Adambakkam, Chennai, Tamil Nadu – 600088" (skips parts already present). */
export function fullAddress(addr: string, c: Pick<Customer, 'city' | 'state' | 'pinCode'>): string {
  const base = (addr || '').trim().replace(/[,\s]+$/, '');
  const low = base.toLowerCase();
  const parts = [base];
  if (c.city && !low.includes(c.city.toLowerCase())) parts.push(c.city);
  if (c.state && !low.includes(c.state.toLowerCase())) parts.push(c.state);
  let out = parts.filter(Boolean).join(', ');
  if (c.pinCode && !low.includes(c.pinCode)) out += out ? ` – ${c.pinCode}` : c.pinCode;
  return out;
}

const yn = (b: boolean) => (b ? 'Yes' : 'No');

/** The single merge-data object used by .docx, HTML and the A4 fallback. Every value is a string. */
export function buildMergeData(c: Customer, cat: Category | undefined, s: AppSettings, run: RunMeta): MergeData {
  const d = new Date(run.documentDate + 'T00:00:00');
  const valid = !isNaN(d.getTime());
  const data: MergeData = {
    legal_name: c.legalName, trade_name: c.tradeName, gstin: c.gstin, iec: c.iec, pan: c.pan, cin: c.cin,
    constitution: c.constitution,
    registered_address: c.registeredAddress, business_address: c.businessAddress || c.registeredAddress,
    correspondence_address: c.correspondenceAddress || c.registeredAddress,
    registered_address_full: fullAddress(c.registeredAddress, c),
    business_address_full: fullAddress(c.businessAddress || c.registeredAddress, c),
    correspondence_address_full: fullAddress(c.correspondenceAddress || c.registeredAddress, c),
    city: c.city, state: c.state, pin_code: c.pinCode,
    country_of_establishment: c.countryOfEstablishment || 'India', ioss: c.ioss,
    contact_name: c.contactName, contact_designation: c.contactDesignation, mobile: c.mobile,
    alt_mobile: c.altMobile, email: c.email,
    signatory_name: c.signatoryName, signatory_designation: c.signatoryDesignation,
    signatory_capacity: c.signatoryCapacity || c.signatoryDesignation.toUpperCase(),
    services: c.services.join(', '), commercial_type: c.commercialType,
    national_account: yn(c.nationalAccount), booking_locations: c.bookingLocations,
    payment_mode: c.paymentMode, is_govt_entity: yn(c.isGovtEntity),
    expected_monthly_postage: c.expectedMonthlyPostage, monthly_articles: c.monthlyArticles,
    billing_cycle: c.billingCycle, agreement_term_years: String(c.agreementTermYears || 2),
    customer_id: c.postalCustomerId, contract_id: c.contractId, record_number: c.recordNumber,
    category_name: cat?.name ?? '',
    me_name: s.meName, me_designation: s.meDesignation, me_employee_id: s.meEmployeeId,
    office_name: s.officeName, division_name: s.divisionName, office_address: s.officeAddress, office_pin: s.officePin,
    // Witnesses differ per customer and sign by hand, so these print as blank lines.
    witness1_name: BLANK, witness1_address: BLANK,
    witness2_name: BLANK, witness2_address: BLANK,
    application_to_line1: (s.applicationTo ?? '').split('\n')[0] ?? '',
    application_to_line2: (s.applicationTo ?? '').split('\n').slice(1).join('\n'),
    document_date: valid ? formatDMY(run.documentDate) : '',
    agreement_day: valid ? ordinal(d.getDate()) : '',
    agreement_month: valid ? MONTHS[d.getMonth()] : '',
    agreement_year: valid ? String(d.getFullYear()) : '',
    agreement_start_date: formatDMY(c.agreementStart).replace('—', ''),
    agreement_end_date: formatDMY(c.agreementEnd).replace('—', ''),
    ref_number: run.refNumber, place: run.place,
  };
  // category fields: every custom field key → {{snake_case}} (empty string if unanswered)
  for (const f of cat?.customFields ?? []) data[keyToTag(f.key)] = '';
  for (const [k, v] of Object.entries(c.dynamicFields ?? {})) data[keyToTag(k)] = v ?? '';
  for (const t of TAG_CATALOG) if (!(t.tag in data)) data[t.tag] = '';
  return data;
}

/** Sample values for previews (from the tag catalog examples). */
export function sampleData(): MergeData {
  const o: MergeData = {};
  for (const t of TAG_CATALOG) o[t.tag] = t.example;
  return o;
}

// ── Tag scanning ───────────────────────────────────────────────
const TAG_RE = /\{\{\s*([#/^]?)\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function scanTagsInText(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(TAG_RE)) out.add(m[2]);
  return [...out];
}

export function scanDocxTags(buf: ArrayBuffer): string[] {
  const zip = new PizZip(buf);
  const out = new Set<string>();
  for (const name of Object.keys(zip.files)) {
    if (!/^word\/(document|header\d*|footer\d*)\.xml$/.test(name)) continue;
    const xml = zip.file(name)!.asText();
    for (const para of xml.split('</w:p>')) {
      const text = [...para.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
      scanTagsInText(text).forEach((t) => out.add(t));
    }
  }
  return [...out];
}

export function knownTagSet(cats: Category[]): Set<string> {
  const s = new Set(TAG_CATALOG.map((t) => t.tag));
  for (const c of cats) for (const f of c.customFields) s.add(keyToTag(f.key));
  return s;
}

// ── DOCX ───────────────────────────────────────────────────────
/** Turns docxtemplater's technical errors into plain English for the ME. */
export function explainDocxError(e: unknown): string[] {
  const err = e as { properties?: { errors?: { properties?: { explanation?: string; id?: string; xtag?: string; context?: string } }[] }; message?: string };
  const list = err?.properties?.errors;
  if (Array.isArray(list) && list.length) {
    return list.slice(0, 8).map((x) => {
      const p = x.properties ?? {};
      const where = p.xtag ? ` near "${p.xtag}"` : p.context ? ` near "${String(p.context).slice(0, 40)}"` : '';
      switch (p.id) {
        case 'unclosed_tag': return `A tag is opened with {{ but never closed with }}${where}. Retype the whole tag in one go in Word.`;
        case 'unopened_tag': return `A }} appears without a matching {{${where}.`;
        case 'duplicate_open_tag': case 'duplicate_close_tag': return `Two {{ or }} are placed together by mistake${where}.`;
        case 'unclosed_loop': return `A section starting with {{#…}} is never closed with {{/…}}${where}.`;
        case 'unopened_loop': return `A {{/…}} closes a section that was never opened${where}.`;
        case 'closing_tag_does_not_match_opening_tag': return `A {{#…}} section is closed with a different name${where}.`;
        default: return (p.explanation || 'Template problem') + where;
      }
    });
  }
  return [err?.message || 'The Word template could not be read. Is it a valid .docx file?'];
}

export function renderDocx(buf: ArrayBuffer, data: MergeData): Blob {
  const zip = new PizZip(buf);
  const doc = new Docxtemplater(zip, {
    delimiters: DELIMS, paragraphLoop: true, linebreaks: true,
    nullGetter: () => '',
  });
  doc.render(data);
  const out = doc.getZip().generate({ type: 'arraybuffer', mimeType: DOCX_MIME, compression: 'DEFLATE' });
  return new Blob([out], { type: DOCX_MIME }); // explicit MIME keeps iOS / Android from saving a .zip
}

/** Validates an uploaded .docx: opens as zip, compiles tags. Throws on problems. */
export function validateDocx(buf: ArrayBuffer): string[] {
  const zip = new PizZip(buf);
  if (!zip.file('word/document.xml')) throw new Error('This file is not a Word .docx document.');
  new Docxtemplater(zip, { delimiters: DELIMS, paragraphLoop: true, linebreaks: true });
  return scanDocxTags(buf);
}

// ── HTML templates ─────────────────────────────────────────────
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderHtml(tpl: string, data: MergeData): string {
  // {{#tag}}…{{/tag}} shows the block only when tag is non-empty; {{^tag}}…{{/tag}} when empty
  let out = tpl.replace(/\{\{\s*#\s*(\w+)\s*\}\}([\s\S]*?)\{\{\s*\/\s*\1\s*\}\}/g, (_m, k, body) => (data[k] ? body : ''));
  out = out.replace(/\{\{\s*\^\s*(\w+)\s*\}\}([\s\S]*?)\{\{\s*\/\s*\1\s*\}\}/g, (_m, k, body) => (data[k] ? '' : body));
  return out.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k) => esc(data[k] ?? '').replace(/\n/g, '<br>'));
}

/** Strips scripts, handlers and remote embeds so a restored/shared backup can't run code. */
// ── HTML sanitising ─────────────────────────────────────────────
// Every place that shows or prints template HTML (editor preview, Generate, print sheet, standalone .html downloads,
// templates restored from a backup) goes through sanitizeHtml(). It uses DOMPurify (an allow-list, maintained by security
// specialists) plus two rules of our own: nothing may load from the internet, and CSS may not fetch anything.
const REMOTE_URL = /^\s*(?:https?:)?\/\//i;
const URL_ATTRS = ['src', 'href', 'poster', 'background', 'xlink:href', 'data', 'action', 'formaction'];

/** Removes @import and every url(...) that is not an inline data:image. */
export function cleanCss(css: string): string {
  return css
    .replace(/@import[^;{}]*;?/gi, '')
    .replace(/url\(\s*(['"]?)\s*(?!data:image\/)[^)]*\)/gi, 'none');
}

let hooked = false;
function ensureHooks() {
  if (hooked) return;
  hooked = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (!(node instanceof Element)) return;
    if (node.tagName === 'STYLE') node.textContent = cleanCss(node.textContent ?? '');
    const style = node.getAttribute('style');
    if (style) node.setAttribute('style', cleanCss(style));
    for (const name of URL_ATTRS) {
      const v = node.getAttribute(name);
      if (v === null) continue;
      // links to other sites are fine to click; anything the page would LOAD by itself is not
      if (REMOTE_URL.test(v) && !(name === 'href' && node.tagName === 'A')) node.removeAttribute(name);
    }
    if (node.tagName === 'A') { node.setAttribute('rel', 'noopener noreferrer'); node.removeAttribute('target'); }
  });
}

export function sanitizeHtml(html: string): string {
  ensureHooks();
  const body = DOMPurify.sanitize(`<div>${html}</div>`, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['form', 'link', 'meta', 'base', 'iframe', 'object', 'embed', 'script'],
    FORBID_ATTR: ['srcset', 'ping', 'action', 'formaction'],
    ALLOW_DATA_ATTR: false,
    RETURN_DOM: true,
  }) as HTMLElement;
  return (body.firstElementChild as HTMLElement | null)?.innerHTML ?? '';
}

/** Printable A4 summary used when a template has no HTML version. */
export function fallbackSummaryHtml(title: string, data: MergeData): string {
  const rows: [string, string][] = [
    ['Customer', data.legal_name], ['Trade name', data.trade_name], ['GSTIN / IEC / PAN', [data.gstin, data.iec, data.pan].filter(Boolean).join(' / ')],
    ['Constitution', data.constitution], ['Registered address', data.registered_address_full],
    ['Business address', data.business_address_full], ['Contact', [data.contact_name, data.mobile, data.email].filter(Boolean).join(' · ')],
    ['Signatory', [data.signatory_name, data.signatory_designation].filter(Boolean).join(', ')],
    ['Services / payment', [data.services, data.payment_mode].filter(Boolean).join(' · ')],
    ['Customer ID / Contract ID', [data.customer_id, data.contract_id].filter(Boolean).join(' / ')],
    ['Reference / date / place', [data.ref_number, data.document_date, data.place].filter(Boolean).join(' · ')],
    ['Prepared by', [data.me_name, data.me_designation, data.office_name].filter(Boolean).join(', ')],
  ];
  return `<div class="doc"><h1>${esc(title)}</h1>
<p class="center" style="font-size:10pt">Summary sheet — the official form is a Word (.docx) file. Download it from Generate Docs to print the exact departmental format.</p>
<table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || '')}</td></tr>`).join('')}</table>
<div class="sig"><div>Date: ${esc(data.document_date)}<br>Place: ${esc(data.place)}</div><div class="right"><div class="line">Authorised Signatory<br>${esc(data.signatory_name)}</div></div></div></div>`;
}

// ── Output helpers ─────────────────────────────────────────────
export const docFileName = (c: Customer, t: DocTemplate, ext: string) =>
  `${sanitizeFileName(c.legalName || c.tradeName)}_${t.code}.${ext}`;

export function htmlAsStandaloneFile(inner: string, title: string): Blob {
  const css = `body{margin:0;background:#fff}.page{width:210mm;min-height:297mm;box-sizing:border-box;padding:18mm;margin:0 auto}@page{size:A4;margin:0}`;
  return new Blob([`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body><div class="page">${inner}</div></body></html>`], { type: 'text/html' });
}

export interface BuiltDoc { template: DocTemplate; filename: string; blob: Blob; kind: 'docx' | 'html' }
export interface BuildFailure { template: DocTemplate; messages: string[] }

/** Builds one document file (docx merged, or standalone HTML for built-in print templates). */
export function buildOne(c: Customer, t: DocTemplate, data: MergeData): BuiltDoc {
  if (t.type === 'docx') {
    if (!t.docxBlob) throw Object.assign(new Error('No Word file uploaded'), { plain: ['No .docx file has been uploaded for this template yet. Open Templates and upload it (or load the official starter forms).'] });
    return { template: t, kind: 'docx', filename: docFileName(c, t, 'docx'), blob: renderDocx(t.docxBlob, data) };
  }
  const html = sanitizeHtml(renderHtml(t.htmlContent ?? '', data));
  return { template: t, kind: 'html', filename: docFileName(c, t, 'html'), blob: htmlAsStandaloneFile(html, t.name) };
}

export function plainErrors(e: unknown): string[] {
  const p = (e as { plain?: string[] })?.plain;
  return p ?? explainDocxError(e);
}

export async function downloadOne(doc: BuiltDoc) { saveAs(doc.blob, doc.filename); }

export async function downloadZip(c: Customer, docs: BuiltDoc[]): Promise<string> {
  const zip = new JSZip();
  for (const d of docs) zip.file(d.filename, d.blob);
  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/zip', compression: 'DEFLATE' });
  const name = `${sanitizeFileName(c.legalName || c.tradeName)}_Enrolment_Docs.zip`;
  saveAs(blob, name);
  return name;
}
