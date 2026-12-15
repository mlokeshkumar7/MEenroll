// Registry of every standard field in the enrolment wizard.
// The ME can switch each one between Required / Optional / Hidden (and rename it) in
// Settings → Form Fields. Only the CHANGES are stored on the device, so when a new field is
// added to this list on GitHub it shows up automatically for everyone after the next update.
import { crossFieldErrors, validateGstin, validateIec, validatePan } from './validators';
import type { Customer } from '../types';
import { isEmail } from './utils';

export type FieldStep = 1 | 2 | 3 | 4;
export const STEP_TITLES: Record<FieldStep, string> = {
  1: 'Step 1 – Business', 2: 'Step 2 – Contact & signatory', 3: 'Step 3 – Category & contract', 4: 'Step 4 – Review & follow-up',
};

export interface FieldDef {
  key: keyof Customer;
  label: string; // default label shown in the wizard
  name: string; // short name used in error messages
  step: FieldStep;
  defaultRequired: boolean;
  lockRequired?: boolean; // always required (the app cannot work without it)
  lockVisible?: boolean; // cannot be hidden
  visibleWhen?: (c: Customer) => boolean; // only shown for some customers
  note?: string;
  format?: (v: string) => string; // returns an error message when a FILLED value is malformed
}

const COMPANY = ['Pvt Ltd', 'Public Ltd', 'LLP'];

export const FIELD_REGISTRY: FieldDef[] = [
  // Step 1
  { key: 'legalName', label: 'Legal Name', name: 'Legal name', step: 1, defaultRequired: true, lockRequired: true, lockVisible: true },
  { key: 'tradeName', label: 'Trade Name', name: 'Trade name', step: 1, defaultRequired: false },
  { key: 'constitution', label: 'Business Constitution', name: 'Business constitution', step: 1, defaultRequired: true },
  { key: 'gstin', label: 'GSTIN (15 characters)', name: 'GSTIN', step: 1, defaultRequired: false,
    format: validateGstin },
  { key: 'pan', label: 'PAN (auto-filled from GSTIN)', name: 'PAN', step: 1, defaultRequired: true,
    format: validatePan },
  { key: 'iec', label: 'IEC Number (10 characters)', name: 'IEC number', step: 1, defaultRequired: false,
    format: validateIec },
  { key: 'cin', label: 'CIN / LLPIN', name: 'CIN / LLPIN', step: 1, defaultRequired: false, visibleWhen: (c) => COMPANY.includes(c.constitution), note: 'Shown only for Pvt Ltd, Public Ltd and LLP' },
  { key: 'registeredAddress', label: 'Registered Office Address', name: 'Registered office address', step: 1, defaultRequired: true },
  { key: 'businessAddress', label: 'Business Address (where articles are generated)', name: 'Business address', step: 1, defaultRequired: false },
  { key: 'city', label: 'City / District', name: 'City', step: 1, defaultRequired: false },
  { key: 'state', label: 'State / UT', name: 'State / UT', step: 1, defaultRequired: true },
  { key: 'pinCode', label: 'PIN Code', name: 'PIN code', step: 1, defaultRequired: true,
    format: (v) => (/^\d{6}$/.test(v) ? '' : 'Enter a 6-digit PIN code') },
  { key: 'countryOfEstablishment', label: 'Country of Establishment', name: 'Country of establishment', step: 1, defaultRequired: false, note: 'Used in the PDDP Annexure-A' },
  { key: 'ioss', label: 'IOSS Number (if applicable)', name: 'IOSS number', step: 1, defaultRequired: false, note: 'Used in the PDDP Annexure-A' },
  // Step 2
  { key: 'contactName', label: 'Contact Person Name', name: 'Contact person', step: 2, defaultRequired: true },
  { key: 'contactDesignation', label: 'Designation', name: 'Contact designation', step: 2, defaultRequired: false },
  { key: 'mobile', label: 'Mobile (10 digits)', name: 'Mobile number', step: 2, defaultRequired: true,
    format: (v) => (/^\d{10}$/.test(v) ? '' : 'Enter a 10-digit mobile number') },
  { key: 'altMobile', label: 'Alternate Mobile', name: 'Alternate mobile', step: 2, defaultRequired: false,
    format: (v) => (/^\d{10}$/.test(v) ? '' : 'Enter a 10-digit number') },
  { key: 'email', label: 'Email', name: 'Email', step: 2, defaultRequired: true,
    format: (v) => (isEmail(v) ? '' : 'Enter a valid email address') },
  { key: 'correspondenceAddress', label: 'Correspondence Address', name: 'Correspondence address', step: 2, defaultRequired: true },
  { key: 'signatoryName', label: 'Authorised Signatory Name', name: 'Signatory name', step: 2, defaultRequired: true },
  { key: 'signatoryDesignation', label: 'Signatory Designation', name: 'Signatory designation', step: 2, defaultRequired: true },
  { key: 'signatoryCapacity', label: 'Signatory Capacity', name: 'Signatory capacity', step: 2, defaultRequired: false, note: 'Used in the DDP addendum' },
  // Step 3
  { key: 'categoryId', label: 'Customer Category', name: 'Customer category', step: 3, defaultRequired: true, lockRequired: true, lockVisible: true, note: 'Decides which extra questions and documents apply' },
  { key: 'services', label: 'Services Required', name: 'Services', step: 3, defaultRequired: true, lockRequired: true, lockVisible: true },
  { key: 'commercialType', label: 'Category Type', name: 'Category type', step: 3, defaultRequired: false },
  { key: 'paymentMode', label: 'Mode of Payment', name: 'Mode of payment', step: 3, defaultRequired: false },
  { key: 'billingCycle', label: 'Billing Cycle', name: 'Billing cycle', step: 3, defaultRequired: false },
  { key: 'monthlyArticles', label: 'Approx. Articles / Month', name: 'Articles per month', step: 3, defaultRequired: false },
  { key: 'expectedMonthlyPostage', label: 'Expected Monthly Postage (Rs.)', name: 'Monthly postage', step: 3, defaultRequired: false },
  { key: 'agreementStart', label: 'Agreement Start', name: 'Agreement start date', step: 3, defaultRequired: false, note: 'Needed for “agreement expiring” reminders' },
  { key: 'postalCustomerId', label: 'India Post Customer ID', name: 'Customer ID', step: 3, defaultRequired: false },
  { key: 'contractId', label: 'Contract ID', name: 'Contract ID', step: 3, defaultRequired: false },
  // Step 4
  { key: 'followUpDate', label: 'Follow-up Date (shows on dashboard)', name: 'Follow-up date', step: 4, defaultRequired: false },
  { key: 'notes', label: 'Notes', name: 'Notes', step: 4, defaultRequired: false },
];

export interface FieldOverride { required?: boolean; hidden?: boolean; label?: string }
export type FieldConfig = Record<string, FieldOverride>;

export interface ResolvedField { key: string; label: string; name: string; required: boolean; hidden: boolean; changed: boolean }

export function resolveField(def: FieldDef, cfg: FieldConfig | undefined): ResolvedField {
  const o = cfg?.[def.key as string] ?? {};
  const hidden = !def.lockVisible && !!o.hidden;
  const required = hidden ? false : def.lockRequired ? true : (o.required ?? def.defaultRequired);
  const custom = (o.label ?? '').trim();
  return {
    key: def.key as string, label: custom || def.label, name: custom || def.name, required, hidden,
    changed: !!custom || !!o.hidden || (o.required !== undefined && o.required !== def.defaultRequired),
  };
}

export const defOf = (key: string) => FIELD_REGISTRY.find((d) => d.key === key);

function isEmpty(f: Customer, key: keyof Customer): boolean {
  if (key === 'categoryId') return !f.categoryId;
  if (key === 'services') return f.services.length === 0;
  return !String(f[key] ?? '').trim();
}

/** Validates one wizard step against the ME's own required/optional/hidden choices. */
export function validateStep(step: FieldStep, f: Customer, cfg: FieldConfig | undefined): Record<string, string> {
  const e: Record<string, string> = {};
  for (const def of FIELD_REGISTRY.filter((d) => d.step === step)) {
    const r = resolveField(def, cfg);
    if (r.hidden || (def.visibleWhen && !def.visibleWhen(f))) continue;
    if (isEmpty(f, def.key)) {
      if (r.required) e[r.key] = def.key === 'categoryId' ? 'Select a customer category' : def.key === 'services' ? 'Select at least one service' : `${r.name} is required`;
      continue;
    }
    const bad = def.format?.(String(f[def.key] ?? ''));
    if (bad) e[r.key] = bad;
  }
  if (step === 1) for (const [k, m] of Object.entries(crossFieldErrors(f))) if (!e[k]) e[k] = m; // fields that only make sense together
  return e;
}

/** Counts customers' required-but-empty standard fields (used for the "incomplete" hints). */
export function missingRequired(f: Customer, cfg: FieldConfig | undefined): string[] {
  const out: string[] = [];
  for (const def of FIELD_REGISTRY) {
    const r = resolveField(def, cfg);
    if (r.hidden || !r.required || (def.visibleWhen && !def.visibleWhen(f))) continue;
    if (isEmpty(f, def.key)) out.push(r.name);
  }
  return out;
}
