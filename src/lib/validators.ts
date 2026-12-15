// Real format and check-digit rules for Indian business identifiers. Pure functions, no network.
import type { Customer } from '../types';

const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** GST state / UT codes (first two characters of a GSTIN) → the state names used in this app. */
export const GST_STATE_NAMES: Record<string, string[]> = {
  '01': ['Jammu and Kashmir'], '02': ['Himachal Pradesh'], '03': ['Punjab'], '04': ['Chandigarh'], '05': ['Uttarakhand'],
  '06': ['Haryana'], '07': ['Delhi'], '08': ['Rajasthan'], '09': ['Uttar Pradesh'], '10': ['Bihar'], '11': ['Sikkim'],
  '12': ['Arunachal Pradesh'], '13': ['Nagaland'], '14': ['Manipur'], '15': ['Mizoram'], '16': ['Tripura'], '17': ['Meghalaya'],
  '18': ['Assam'], '19': ['West Bengal'], '20': ['Jharkhand'], '21': ['Odisha'], '22': ['Chhattisgarh'], '23': ['Madhya Pradesh'],
  '24': ['Gujarat'], '25': ['Dadra and Nagar Haveli and Daman and Diu'], '26': ['Dadra and Nagar Haveli and Daman and Diu'],
  '27': ['Maharashtra'], '28': ['Andhra Pradesh'], '29': ['Karnataka'], '30': ['Goa'], '31': ['Lakshadweep'], '32': ['Kerala'],
  '33': ['Tamil Nadu'], '34': ['Puducherry'], '35': ['Andaman and Nicobar Islands'], '36': ['Telangana'], '37': ['Andhra Pradesh'], '38': ['Ladakh'],
};
/** 97 = Other territory, 99 = Centre jurisdiction: valid GSTIN codes that say nothing about the state. */
const STATE_FREE_CODES = new Set(['97', '99']);

const GSTIN_FORMAT = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The GSTIN check character for the first 14 characters (modulus-36 weighted sum). */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = ALNUM.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(v / 36) + (v % 36);
  }
  return ALNUM[(36 - (sum % 36)) % 36];
}

export function validateGstin(v: string): string {
  if (v.length !== 15) return 'GSTIN must be 15 characters';
  if (!GSTIN_FORMAT.test(v)) return 'GSTIN format is not right. It looks like 33ALOPA7076K2ZT: 2 digits, 5 letters, 4 digits, 1 letter, a number or letter, Z, and a check character.';
  const code = v.slice(0, 2);
  if (!GST_STATE_NAMES[code] && !STATE_FREE_CODES.has(code)) return `GSTIN starts with ${code}, which is not a state code. Check the first two digits.`;
  if (gstinCheckChar(v.slice(0, 14)) !== v[14]) return 'This GSTIN does not pass its check, so a character is probably mistyped. Compare it with the GST certificate.';
  return '';
}

export function validatePan(v: string): string {
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v) ? '' : 'PAN format is not right. It looks like ABCDE1234F: 5 letters, 4 digits, 1 letter.';
}

export function validateIec(v: string): string {
  return /^[A-Z0-9]{10}$/.test(v) ? '' : 'IEC must be 10 letters or numbers, for example AAACR5055K.';
}

/** What the 4th letter of a PAN says about the holder. */
export const PAN_ENTITY: Record<string, string> = {
  P: 'an individual', C: 'a company', H: 'a Hindu undivided family', F: 'a firm or LLP', A: 'an association of persons',
  T: 'a trust', B: 'a body of individuals', L: 'a local authority', J: 'an artificial juridical person', G: 'a government body',
};
const EXPECTED_PAN_LETTER: Partial<Record<Customer['constitution'], string[]>> = {
  Proprietorship: ['P'], Partnership: ['F'], LLP: ['F'], 'Pvt Ltd': ['C'], 'Public Ltd': ['C'], 'Trust/Society': ['T', 'A', 'B'], Government: ['G', 'L'],
};

/** A gentle, non-blocking hint when the PAN's 4th letter does not fit the chosen constitution. */
export function panEntityHint(pan: string, constitution: Customer['constitution']): string {
  if (validatePan(pan)) return '';
  const letter = pan[3], expected = EXPECTED_PAN_LETTER[constitution];
  if (!expected || expected.includes(letter)) return '';
  const says = PAN_ENTITY[letter];
  return says ? `The 4th letter of this PAN (${letter}) means ${says}, but the business is a ${constitution}. Please double-check the PAN.` : '';
}

/** Mistakes that only show when two fields are read together. Keys are field keys. */
export function crossFieldErrors(f: Pick<Customer, 'gstin' | 'pan' | 'state'>): Record<string, string> {
  const e: Record<string, string> = {};
  if (f.gstin.length === 15 && !validateGstin(f.gstin)) {
    const code = f.gstin.slice(0, 2), names = GST_STATE_NAMES[code];
    if (names && f.state && !names.includes(f.state)) e.state = `The GSTIN starts with ${code} (${names.join(' / ')}), but the state chosen is ${f.state}. One of them is wrong.`;
    if (f.pan.length === 10 && f.pan !== f.gstin.slice(2, 12)) e.pan = 'This PAN does not match the PAN inside the GSTIN (characters 3 to 12). Check both.';
  }
  return e;
}

/** Messages to show while typing (only once a value is complete), plus the PAN hint. Never blocks saving a draft. */
export function liveMessages(f: Pick<Customer, 'gstin' | 'pan' | 'iec' | 'state' | 'constitution'>): { errors: Record<string, string>; hints: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (f.gstin.length === 15) { const m = validateGstin(f.gstin); if (m) errors.gstin = m; }
  if (f.pan.length === 10) { const m = validatePan(f.pan); if (m) errors.pan = m; }
  if (f.iec.length === 10) { const m = validateIec(f.iec); if (m) errors.iec = m; }
  for (const [k, v] of Object.entries(crossFieldErrors(f))) if (!errors[k]) errors[k] = v;
  const hint = panEntityHint(f.pan, f.constitution);
  return { errors, hints: hint ? { pan: hint } : {} };
}
