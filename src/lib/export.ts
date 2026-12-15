import { saveAs } from 'file-saver';
import type { Category, Customer } from '../types';
import { formatDMY } from './utils';
import { buildXlsx, toCsv } from './xlsxWriter';

export type ExportFormat = 'xlsx' | 'csv';
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type Cell = string | number;

interface Built { headers: string[]; rows: Cell[][] }

const date = (iso: string | null) => (iso ? formatDMY(iso).replace('—', '') : '');

/** Flattens customers into a header row + data rows (dynamic fields and KYC counts become columns). */
export function buildTable(customers: Customer[], categories: Category[]): Built {
  const catName = (id: number | null) => categories.find((c) => c.id === id)?.name ?? '';

  // One column per category-specific field key found in the exported customers.
  // Labels come from any category that defines the key; stored answers whose field was later removed get a readable fallback.
  const labelByKey = new Map<string, string>();
  for (const cat of categories) for (const f of cat.customFields) if (!labelByKey.has(f.key)) labelByKey.set(f.key, f.label);
  const humanize = (k: string) => k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (m) => m.toUpperCase());
  const dyn = new Map<string, string>(); // key -> header label
  for (const c of customers) {
    const cat = categories.find((x) => x.id === c.categoryId);
    for (const f of cat?.customFields ?? []) if (!dyn.has(f.key)) dyn.set(f.key, f.label);
    for (const k of Object.keys(c.dynamicFields ?? {})) if (!dyn.has(k)) dyn.set(k, labelByKey.get(k) ?? humanize(k));
  }
  const dynKeys = [...dyn.keys()];

  const headers = [
    'Record No', 'Status', 'Category', 'Legal Name', 'Trade Name', 'GSTIN', 'IEC', 'PAN', 'CIN', 'Constitution',
    'Registered Address', 'Business Address', 'Correspondence Address', 'City', 'State', 'PIN Code',
    'Contact Person', 'Contact Designation', 'Mobile', 'Alternate Mobile', 'Email',
    'Signatory Name', 'Signatory Designation', 'Signatory Capacity',
    'Services', 'Commercial Type', 'Payment Mode', 'Billing Cycle', 'National Account', 'Booking Locations',
    'Govt / PSU / Bank', 'Expected Monthly Postage (Rs)', 'Articles / Month',
    'Agreement Start', 'Agreement End', 'Term (years)', 'India Post Customer ID', 'Contract ID',
    ...dynKeys.map((k) => dyn.get(k)!),
    'KYC Total', 'KYC Pending', 'KYC Collected', 'KYC Submitted', 'KYC Pending Items',
    'Follow-up Date', 'Notes', 'Enrolled On', 'Last Updated', 'Docs Last Generated',
  ];

  const rows = customers.map((c): Cell[] => {
    const k = c.kycChecklist ?? [];
    const count = (s: string) => k.filter((x) => x.status === s).length;
    return [
      c.recordNumber, c.status, catName(c.categoryId), c.legalName, c.tradeName, c.gstin, c.iec, c.pan, c.cin, c.constitution,
      c.registeredAddress, c.businessAddress, c.correspondenceAddress, c.city, c.state, c.pinCode,
      c.contactName, c.contactDesignation, c.mobile, c.altMobile, c.email,
      c.signatoryName, c.signatoryDesignation, c.signatoryCapacity,
      c.services.join(', '), c.commercialType, c.paymentMode, c.billingCycle, c.nationalAccount ? 'Yes' : 'No', c.bookingLocations,
      c.isGovtEntity ? 'Yes' : 'No', c.expectedMonthlyPostage, c.monthlyArticles,
      date(c.agreementStart), date(c.agreementEnd), c.agreementStart ? c.agreementTermYears : '', c.postalCustomerId, c.contractId,
      ...dynKeys.map((key) => c.dynamicFields?.[key] ?? ''),
      k.length, count('Pending'), count('Collected'), count('Submitted'),
      k.filter((x) => x.status === 'Pending').map((x) => x.item).join('; '),
      date(c.followUpDate), c.notes, date(c.createdAt), date(c.updatedAt), date(c.lastDocGeneratedAt),
    ];
  });
  return { headers, rows };
}

/** Stops Excel treating text such as "=1+1" or "-abc" in a CSV as a formula. */
const csvSafe = (v: Cell): Cell => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

export const exportFileName = (ext: string, d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `ME_Customers_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
};

/** Builds and saves .xlsx or .csv. Returns the file name. */
export async function exportCustomers(customers: Customer[], categories: Category[], format: ExportFormat): Promise<string> {
  const { headers, rows } = buildTable(customers, categories);

  if (format === 'csv') {
    const csv = toCsv(headers, rows.map((r) => r.map(csvSafe)));
    const name = exportFileName('csv');
    saveAs(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), name); // BOM keeps ₹ / Tamil text intact in Excel
    return name;
  }

  const out = await buildXlsx(headers, rows, { sheetName: 'Customers' });
  const name = exportFileName('xlsx');
  saveAs(new Blob([out.slice().buffer as ArrayBuffer], { type: XLSX_MIME }), name); // explicit MIME so phones keep the .xlsx extension
  return name;
}
