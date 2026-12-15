import { db, DEFAULT_SETTINGS } from './db';
import type { Category, CustomField } from '../types';
import { runFormSync } from '../lib/formSync';

// ── Category field presets ─────────────────────────────────────
const f = (key: string, label: string, type: CustomField['type'], required = false, options?: string[]): CustomField =>
  ({ key, label, type, required, ...(options ? { options } : {}) });

export const CATEGORY_SEED: Omit<Category, 'id'>[] = [
  {
    name: 'Direct Exporter',
    description: 'Manufacturer / merchant exporter booking own consignments with IEC.',
    customFields: [
      f('natureOfBusiness', 'Nature of business', 'text', true),
      f('productsExported', 'Products exported', 'textarea', true),
      f('hsCodes', 'Typical HS codes (8-digit ITC-HS)', 'text'),
      f('monthlyVolume', 'Expected articles per month', 'number', true),
      f('destinationCountries', 'Main destination countries', 'textarea'),
      f('usShipments', 'Ships to USA?', 'select', false, ['Yes', 'No']),
    ],
  },
  {
    name: 'DNK Aggregator',
    description: 'Aggregator / platform booking on behalf of many sellers via the DNK portal.',
    customFields: [
      f('natureOfBusiness', 'Nature of business', 'text', true),
      f('platformName', 'Platform / brand name', 'text'),
      f('sellerCount', 'Approx. number of sellers', 'number'),
      f('monthlyVolume', 'Expected articles per month', 'number', true),
      f('destinationCountries', 'Main destination countries', 'textarea'),
      f('businessPlanSummary', 'Business plan summary', 'textarea'),
    ],
  },
  {
    name: 'Commercial Customer',
    description: 'Commercial contractual customer (EMS / ITPS / Foreign Parcel).',
    customFields: [
      f('natureOfBusiness', 'Nature of business', 'text', true),
      f('productsExported', 'Products sent', 'textarea'),
      f('monthlyVolume', 'Expected articles per month', 'number', true),
      f('businessPlanSummary', 'Business plan summary', 'textarea'),
    ],
  },
  {
    name: 'BNPL / Corporate',
    description: 'Corporate / Government customers on Book-Now-Pay-Later credit.',
    customFields: [
      f('natureOfBusiness', 'Nature of business', 'text', true),
      f('monthlyVolume', 'Expected articles per month', 'number'),
      f('creditLimitRequested', 'Credit limit requested (Rs.)', 'number', true),
      f('securityDeposit', 'Security deposit offered (Rs.)', 'number'),
      f('businessPlanSummary', 'Business plan summary', 'textarea'),
    ],
  },
  {
    name: 'Other',
    description: 'Anything that does not fit the standard categories.',
    customFields: [
      f('natureOfBusiness', 'Nature of business', 'text'),
      f('businessPlanSummary', 'Details / remarks', 'textarea'),
    ],
  },
];

// The forms themselves (HTML and Word) and which category uses them live in public/templates/manifest.json.
// Nothing about forms is hard-coded here: see src/lib/formSync.ts.

/** Runs once: creates the settings row and the standard categories on a brand-new device. Safe to call on every launch. */
export async function seedIfEmpty(): Promise<void> {
  await db.transaction('rw', db.categories, db.templates, db.settings, async () => {
    if ((await db.settings.count()) === 0) await db.settings.put({ ...DEFAULT_SETTINGS });
    const seeded = (await db.categories.count()) > 0 || (await db.templates.count()) > 0;
    if (seeded) return;
    for (const c of CATEGORY_SEED) await db.categories.add({ ...c });
  });
}

export interface InitResult { persisted: boolean; persistSupported: boolean }

/** Call once at startup: seeds DB and asks the browser not to evict our data. */
export async function initApp(): Promise<InitResult> {
  await seedIfEmpty();
  let persisted = false;
  const persistSupported = !!navigator.storage?.persist;
  try {
    if (persistSupported) persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch { /* ignore – best effort */ }
  // Bring the forms in line with the manifest (new forms, silent updates, rules added once).
  // Give it a moment so a brand-new device usually has its forms on first paint; it carries on in the background otherwise.
  await Promise.race([runFormSync(), new Promise((r) => setTimeout(r, 1500))]);
  return { persisted, persistSupported };
}
