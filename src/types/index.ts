// ─────────────────────────────────────────────────────────────
// Shared domain types for ME Customer Enrolment Assistant
// ─────────────────────────────────────────────────────────────

export type CustomerStatus = 'Draft' | 'Completed';

export const CONSTITUTIONS = [
  'Proprietorship', 'Partnership', 'LLP', 'Pvt Ltd', 'Public Ltd', 'Trust/Society', 'Government', 'Other',
] as const;
export type Constitution = (typeof CONSTITUTIONS)[number];

export const SERVICES = ['International EMS', 'ITPS', 'Foreign Parcel', 'DDP / PDDP'] as const;
export type ServiceType = (typeof SERVICES)[number];

export const PAYMENT_MODES = ['Advance Deposit', 'BNPL', 'Pay at Booking'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const BILLING_CYCLES = ['', 'Fortnightly (15 days)', '30 Days'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export type KycStatus = 'Pending' | 'Collected' | 'Submitted';

export interface KycItem {
  item: string;
  status: KycStatus;
  updatedAt: string; // ISO
  mandatory?: boolean; // must be collected before the file is complete
}

/** Default checklist item offered to every new customer (editable in Settings → Form Fields). */
export interface KycTemplateItem { item: string; mandatory: boolean }

export interface Customer {
  id?: number;
  recordNumber: string; // e.g. CUST-2026-0001 (unique)
  status: CustomerStatus;
  categoryId: number | null;

  // Step 1 – Business identification
  legalName: string;
  tradeName: string;
  gstin: string;
  iec: string;
  pan: string;
  cin: string; // optional – for companies / LLPs
  constitution: Constitution | '';
  registeredAddress: string;
  businessAddress: string; // "address where articles will be generated"
  correspondenceAddress: string;
  city: string;
  state: string;
  pinCode: string;
  countryOfEstablishment: string; // default "India" (used in PDDP Annexure-A)
  ioss: string; // optional – EU IOSS number (PDDP Annexure-A)

  // Step 2 – Contact & signatory
  contactName: string;
  contactDesignation: string;
  mobile: string;
  altMobile: string;
  email: string;
  signatoryName: string;
  signatoryDesignation: string;
  signatoryCapacity: string; // e.g. PROPRIETOR / PARTNER / DIRECTOR (used in DDP addendum)

  // Contract profile (drives Application + Agreement forms)
  services: ServiceType[];
  commercialType: 'Commercial' | 'Non-Commercial';
  nationalAccount: boolean; // booking from more than one location
  bookingLocations: string; // names of booking locations / nodal office
  paymentMode: PaymentMode;
  isGovtEntity: boolean; // Central/State Govt / Bank / PSU
  expectedMonthlyPostage: string; // Rs.
  monthlyArticles: string; // approx. articles per month
  billingCycle: BillingCycle;
  agreementTermYears: number; // default 2
  agreementStart: string | null; // ISO date (yyyy-mm-dd)
  agreementEnd: string | null; // ISO date – auto-computed from start + term
  postalCustomerId: string; // India Post "Customer ID"
  contractId: string; // India Post "Contract ID"

  // Step 3 – Category dynamic answers
  dynamicFields: Record<string, string>;

  // Step 4 – KYC
  kycChecklist: KycItem[];

  // Extras: field productivity
  notes: string;
  followUpDate: string | null; // ISO date – shows in dashboard reminders
  lastDocGeneratedAt: string | null;

  createdAt: string;
  updatedAt: string;
}

export type CustomFieldType = 'text' | 'textarea' | 'number' | 'select';

export interface CustomField {
  key: string; // camelCase – becomes the {{snake_case}} tag
  label: string;
  type: CustomFieldType;
  options?: string[];
  required: boolean;
}

export interface Category {
  id?: number;
  name: string;
  description: string;
  customFields: CustomField[];
}

export type TemplateType = 'docx' | 'html';
export type TemplateStatus = 'Active' | 'Archived';

export interface DocTemplate {
  id?: number;
  name: string;
  code: string; // APP-01, UND-01, KYC-01 …
  type: TemplateType;
  docxBlob: ArrayBuffer | null; // uploaded official .docx
  htmlContent: string | null; // A4 print template with {{tags}}
  status: TemplateStatus;
  builtIn: boolean; // seeded by the app
  starterVersion?: number; // version of the shipped official .docx currently installed
  customised?: boolean; // the ME replaced / edited the shipped form, so app updates must not overwrite it silently
  manifestHash?: string; // content hash (from the built forms manifest) of the shipped file this template was installed from
  heldHash?: string; // a shipped version the ME declined (Keep mine, or Undo): do not apply it silently
  previousDocx?: ArrayBuffer | null; // file replaced by the last update, kept for one-tap Undo
  previousHtml?: string | null; // same, for HTML templates
  previousHash?: string; // manifestHash of the previous file
  previousAt?: string; // when the last update replaced it
  previousCustomised?: boolean; // was the previous file the ME's own? (restored by Undo)
  description: string;
  updatedAt: string;
}

export interface DocumentRule {
  id?: number;
  categoryId: number;
  templateId: number;
  isMandatory: boolean;
  sortOrder: number;
}

export interface AppSettings {
  id: 1;
  meName: string;
  meDesignation: string;
  meEmployeeId: string;
  officeName: string;
  divisionName: string;
  officeAddress: string;
  officePin: string;
  extraServices?: string; // one product name per line
  applicationTo?: string; // addressee printed on the application
  witness1Name: string;
  witness1Address: string;
  witness2Name: string;
  witness2Address: string;
  refPrefix: string; // default 'IBC/ME/2026-27/'
  nextRefSequence: number; // default 1
  defaultPlace: string; // default "Place of Execution"
  defaultAgreementTermYears: number;
  lastBackupDate: string | null;
  fieldConfig: import('../lib/formFields').FieldConfig; // per-field Required / Optional / Hidden / label overrides
  kycItems: KycTemplateItem[]; // checklist given to each new customer
  dashboardCategoryIds?: number[] | null; // categories shown as cards on the dashboard (null / missing = the busiest three)
}

/** Remembers a (form, category) rule the app has already added once, so an update never re-adds a rule the ME removed. */
export interface AppliedRule {
  key: string; // CODE@Category name, e.g. APP-02@Direct Exporter
  at: string;
}

/** One document number issued to a customer (shown on the customer page). */
export interface IssuedDocument {
  id?: number;
  customerId: number;
  code: string; // form code, e.g. AGR-01
  number: string; // reference number printed on the form
  documentDate: string; // yyyy-mm-dd
  issuedAt: string; // ISO
}

export type ActivityKind =
  | 'created' | 'updated' | 'status' | 'kyc' | 'docs' | 'followup' | 'restored';

export interface ActivityLog {
  id?: number;
  customerId: number;
  kind: ActivityKind;
  message: string;
  at: string;
}

// ── Backup file (Phase 4 uses this) ────────────────────────────
export interface BackupTemplate extends Omit<DocTemplate, 'docxBlob' | 'previousDocx' | 'previousHtml' | 'previousHash' | 'previousAt' | 'previousCustomised'> {
  docxBase64: string | null;
}
export interface BackupFile {
  app: 'me-customer-enrolment-assistant';
  schemaVersion: 1 | 2; // 2 adds appliedRules + issuedDocuments; version 1 files are still accepted
  exportedAt: string;
  customers: Customer[];
  categories: Category[];
  documentRules: DocumentRule[];
  settings: AppSettings;
  templates: BackupTemplate[];
  activityLog: ActivityLog[];
  appliedRules?: AppliedRule[]; // schema 2
  issuedDocuments?: IssuedDocument[]; // schema 2
}
