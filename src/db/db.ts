import Dexie, { type Table } from 'dexie';
import type {
  ActivityKind, ActivityLog, AppSettings, AppliedRule, Category, Customer, DocTemplate, DocumentRule, IssuedDocument, KycTemplateItem,
} from '../types';
import { migrateV1toV2 } from './migrate';

export class AppDB extends Dexie {
  customers!: Table<Customer, number>;
  categories!: Table<Category, number>;
  templates!: Table<DocTemplate, number>;
  documentRules!: Table<DocumentRule, number>;
  settings!: Table<AppSettings, number>;
  activityLog!: Table<ActivityLog, number>;
  appliedRules!: Table<AppliedRule, string>;
  issuedDocuments!: Table<IssuedDocument, number>;

  constructor() {
    super('ME_Customer_Enrolment_DB');
    this.version(1).stores({
      customers:
        '++id, &recordNumber, status, categoryId, legalName, tradeName, gstin, iec, mobile, createdAt, updatedAt, agreementEnd, followUpDate',
      categories: '++id, name',
      templates: '++id, code, type, status',
      documentRules: '++id, categoryId, templateId, [categoryId+templateId], sortOrder',
      settings: 'id',
      activityLog: '++id, customerId, at',
    });
    // v2 (app 1.2): only ADDS tables. Existing tables, rows and fields are untouched.
    this.version(2).stores({
      appliedRules: '&key',
      issuedDocuments: '++id, customerId, number, [customerId+code]',
    }).upgrade((tx) => migrateV1toV2(tx));
  }
}

export const db = new AppDB();

// ── Settings helpers ───────────────────────────────────────────
export const DEFAULT_SETTINGS: AppSettings = {
  id: 1,
  meName: '', meDesignation: 'Marketing Executive', meEmployeeId: '',
  officeName: '', divisionName: '', officeAddress: '', officePin: '',
  witness1Name: '', witness1Address: '', witness2Name: '', witness2Address: '',
  extraServices: '',
  applicationTo: 'The Superintendent,\nForeign Post, Chennai-1.',
  refPrefix: 'IBC/ME/2026-27/',
  nextRefSequence: 1,
  defaultPlace: '',
  defaultAgreementTermYears: 2,
  lastBackupDate: null,
  fieldConfig: {},
  kycItems: [],
};

export const DEFAULT_KYC_ITEMS: KycTemplateItem[] = [
  { item: 'GST Certificate', mandatory: true },
  { item: 'IEC Copy', mandatory: true },
  { item: 'PAN Card', mandatory: true },
  { item: 'Cancelled Cheque', mandatory: true },
  { item: 'Signatory ID / Auth Letter', mandatory: true },
  { item: 'Signed Application / Agreement', mandatory: false },
];

/** Settings saved by older versions miss newer keys, so always merge over the defaults. */
export async function getSettings(): Promise<AppSettings> {
  const s = await db.settings.get(1);
  const merged = { ...DEFAULT_SETTINGS, ...(s ?? {}), id: 1 as const };
  if (!Array.isArray(merged.kycItems) || merged.kycItems.length === 0) merged.kycItems = s?.kycItems ? [] : DEFAULT_KYC_ITEMS;
  if (!merged.fieldConfig || typeof merged.fieldConfig !== 'object') merged.fieldConfig = {};
  return merged;
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<void> {
  const current = await getSettings();
  await db.settings.put({ ...current, ...patch, id: 1 });
}

/** Preview the next reference number WITHOUT consuming it. Pure: never writes anything. */
export function formatReference(s: Pick<AppSettings, 'refPrefix' | 'nextRefSequence'>, seq = s.nextRefSequence): string {
  return `${s.refPrefix}${String(seq).padStart(4, '0')}`;
}

/** Return the current reference number and atomically bump the sequence. Prefer issueNumber(); this is the raw counter. */
export async function consumeReference(): Promise<string> {
  return db.transaction('rw', db.settings, async () => {
    const s = await getSettings();
    const ref = formatReference(s);
    await db.settings.put({ ...s, nextRefSequence: s.nextRefSequence + 1 });
    return ref;
  });
}

// ── Issued document numbers ────────────────────────────────────
export interface IssueOptions {
  customerId: number;
  codes: string[]; // form codes being generated or printed now
  documentDate: string; // yyyy-mm-dd
  manualRef?: string; // a number the ME typed instead of using the counter
  forceNew?: boolean; // "Use a new number": ignore numbers already issued to this customer
}
export interface IssueResult { number: string; reused: boolean; consumed: boolean }

/** The number a run WOULD get. Reads only: previews never use up a number. */
export async function previewNumber(customerId: number, codes: string[], opts: { forceNew?: boolean } = {}): Promise<{ number: string; reused: boolean }> {
  if (!opts.forceNew) {
    const have = await existingNumber(customerId, codes);
    if (have) return { number: have, reused: true };
  }
  const s = await getSettings();
  let seq = s.nextRefSequence, number = formatReference(s, seq);
  while ((await db.issuedDocuments.where('number').equals(number).count()) > 0) { seq += 1; number = formatReference(s, seq); }
  return { number, reused: false };
}

/** Who already holds this number (a different customer)? */
export async function numberOwner(number: string, exceptCustomerId?: number): Promise<IssuedDocument | undefined> {
  const hits = await db.issuedDocuments.where('number').equals(number).toArray();
  return hits.find((h) => h.customerId !== exceptCustomerId);
}

/** The number this customer already holds for any of these forms (latest first), if any. */
export async function existingNumber(customerId: number, codes: string[]): Promise<string | undefined> {
  const rows = await db.issuedDocuments.where('customerId').equals(customerId).toArray();
  const hit = rows.filter((r) => codes.includes(r.code)).sort((a, b) => (b.id ?? 0) - (a.id ?? 0))[0];
  return hit?.number;
}

/**
 * Allocates (or reuses) the reference number for a run that is ACTUALLY being generated or printed, and records it
 * against the customer. Previews never call this. Runs in one transaction, so two numbers can never collide.
 */
export async function issueNumber(o: IssueOptions): Promise<IssueResult> {
  return db.transaction('rw', db.settings, db.issuedDocuments, async () => {
    let number: string | undefined, reused = false, consumed = false;
    if (o.manualRef?.trim()) {
      number = o.manualRef.trim();
      const owner = await numberOwner(number, o.customerId);
      if (owner) throw new Error(`The number ${number} was already issued to another customer. Choose a different number.`);
      reused = !!(await existingNumber(o.customerId, o.codes)) && (await existingNumber(o.customerId, o.codes)) === number;
    } else if (!o.forceNew && (number = await existingNumber(o.customerId, o.codes))) {
      reused = true;
    } else {
      const s = await getSettings();
      let seq = s.nextRefSequence;
      number = formatReference(s, seq);
      // skip any number already handed out (for example one typed by hand or restored from a backup)
      while ((await db.issuedDocuments.where('number').equals(number).count()) > 0) { seq += 1; number = formatReference(s, seq); }
      await db.settings.put({ ...s, nextRefSequence: seq + 1 });
      consumed = true;
    }
    const have = new Set((await db.issuedDocuments.where('customerId').equals(o.customerId).toArray()).filter((r) => r.number === number).map((r) => r.code));
    const issuedAt = new Date().toISOString();
    for (const code of o.codes) {
      if (!have.has(code)) await db.issuedDocuments.add({ customerId: o.customerId, code, number: number!, documentDate: o.documentDate, issuedAt });
    }
    return { number: number!, reused, consumed };
  });
}

// ── Customer helpers ───────────────────────────────────────────
/** CUST-YYYY-#### — sequence resets each calendar year. */
export async function generateRecordNumber(date = new Date()): Promise<string> {
  const year = date.getFullYear();
  const prefix = `CUST-${year}-`;
  const keys = await db.customers.where('recordNumber').startsWith(prefix).toArray();
  const max = keys.reduce((m, c) => Math.max(m, parseInt(c.recordNumber.slice(prefix.length), 10) || 0), 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

/** Find another customer with the same GSTIN or IEC (case-insensitive). */
export async function findDuplicate(
  field: 'gstin' | 'iec',
  value: string,
  excludeId?: number,
): Promise<Customer | undefined> {
  const v = value.trim().toUpperCase();
  if (!v) return undefined;
  const matches = await db.customers.where(field).equals(v).toArray();
  return matches.find((c) => c.id !== excludeId);
}

export async function logActivity(customerId: number, kind: ActivityKind, message: string): Promise<void> {
  await db.activityLog.add({ customerId, kind, message, at: new Date().toISOString() });
}

/** yyyy-mm-dd + N years − 1 day  (an agreement starting 12-Dec-2026 for 2 yrs ends 11-Dec-2028). */
export function computeAgreementEnd(startISO: string | null, years: number): string | null {
  if (!startISO) return null;
  const d = new Date(startISO + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  d.setFullYear(d.getFullYear() + years);
  d.setDate(d.getDate() - 1);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function blankCustomer(recordNumber: string, defaults?: Partial<Customer>): Customer {
  const now = new Date().toISOString();
  return {
    recordNumber, status: 'Draft', categoryId: null,
    legalName: '', tradeName: '', gstin: '', iec: '', pan: '', cin: '', constitution: '',
    registeredAddress: '', businessAddress: '', correspondenceAddress: '',
    city: '', state: '', pinCode: '', countryOfEstablishment: 'India', ioss: '',
    contactName: '', contactDesignation: '', mobile: '', altMobile: '', email: '',
    signatoryName: '', signatoryDesignation: '', signatoryCapacity: '',
    services: [], commercialType: 'Commercial', nationalAccount: false, bookingLocations: '',
    paymentMode: 'Advance Deposit', isGovtEntity: false, expectedMonthlyPostage: '',
    monthlyArticles: '', billingCycle: '', agreementTermYears: 2,
    agreementStart: null, agreementEnd: null, postalCustomerId: '', contractId: '',
    dynamicFields: {}, kycChecklist: [],
    notes: '', followUpDate: null, lastDocGeneratedAt: null,
    createdAt: now, updatedAt: now,
    ...defaults,
  };
}

