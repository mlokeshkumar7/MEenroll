import { describe, expect, it } from 'vitest';
import { crossFieldErrors, gstinCheckChar, liveMessages, panEntityHint, validateGstin, validateIec, validatePan } from './validators';
import { validateStep } from './formFields';
import { blankCustomer } from '../db/db';

describe('GSTIN', () => {
  it.each(['27AAPFU0939F1ZV', '29AABCT1332L1ZA', '07AAACR5055K1Z9', '33ALOPA7076K2ZT', '24AAACC1206D1ZM'])('accepts the valid GSTIN %s', (g) => {
    expect(validateGstin(g)).toBe('');
  });
  it('computes the check character', () => {
    expect(gstinCheckChar('27AAPFU0939F1Z')).toBe('V');
    expect(gstinCheckChar('33ALOPA7076K2Z')).toBe('T');
  });
  it('rejects a wrong check character (one mistyped character)', () => {
    expect(validateGstin('27AAPFU0939F1ZX')).toBe('This GSTIN does not pass its check, so a character is probably mistyped. Compare it with the GST certificate.');
    expect(validateGstin('27AAPFU0938F1ZV')).toMatch(/does not pass its check/);
  });
  it('rejects the wrong length and the wrong shape with plain messages', () => {
    expect(validateGstin('27AAPFU0939F1Z')).toBe('GSTIN must be 15 characters');
    expect(validateGstin('27aapfu0939f1zv')).toMatch(/^GSTIN format is not right/);
    expect(validateGstin('27AAPFU0939F1XV')).toMatch(/^GSTIN format is not right/); // 14th character must be Z
    expect(validateGstin('ABAAPFU0939F1ZV')).toMatch(/^GSTIN format is not right/);
  });
  it('rejects a first two digits that are not a state code, accepts 97 and 99', () => {
    const with99 = '99AAPFU0939F1Z' + gstinCheckChar('99AAPFU0939F1Z');
    expect(validateGstin(with99)).toBe('');
    const with40 = '40AAPFU0939F1Z' + gstinCheckChar('40AAPFU0939F1Z');
    expect(validateGstin(with40)).toBe('GSTIN starts with 40, which is not a state code. Check the first two digits.');
  });
});

describe('PAN and IEC', () => {
  it('PAN: 5 letters, 4 digits, 1 letter', () => {
    expect(validatePan('AAPFU0939F')).toBe('');
    for (const bad of ['AAPFU093F', 'AAPF10939F', 'AAPFU0939', '1APFU0939F', 'AAPFU09390']) expect(validatePan(bad)).toBe('PAN format is not right. It looks like ABCDE1234F: 5 letters, 4 digits, 1 letter.');
  });
  it('PAN 4th letter hint is gentle and only when it clearly does not fit', () => {
    expect(panEntityHint('AAPFU0939F', 'Partnership')).toBe(''); // F = firm
    expect(panEntityHint('AAPFU0939F', 'Proprietorship')).toBe('The 4th letter of this PAN (F) means a firm or LLP, but the business is a Proprietorship. Please double-check the PAN.');
    expect(panEntityHint('AAACR5055K', 'Pvt Ltd')).toBe(''); // C = company
    expect(panEntityHint('AAACR5055K', 'Other')).toBe(''); // no opinion on "Other"
    expect(panEntityHint('BAD', 'Pvt Ltd')).toBe(''); // malformed PAN is reported elsewhere
  });
  it('IEC: 10 letters or numbers', () => {
    expect(validateIec('AAACR5055K')).toBe('');
    expect(validateIec('0388012345')).toBe('');
    expect(validateIec('AAACR5055')).toBe('IEC must be 10 letters or numbers, for example AAACR5055K.');
    expect(validateIec('AAACR-5055K')).toBe('IEC must be 10 letters or numbers, for example AAACR5055K.');
  });
});

describe('fields read together', () => {
  it('flags a GSTIN whose state code does not match the chosen state', () => {
    expect(crossFieldErrors({ gstin: '33ALOPA7076K2ZT', pan: 'ALOPA7076K', state: 'Kerala' }).state)
      .toBe('The GSTIN starts with 33 (Tamil Nadu), but the state chosen is Kerala. One of them is wrong.');
    expect(crossFieldErrors({ gstin: '33ALOPA7076K2ZT', pan: 'ALOPA7076K', state: 'Tamil Nadu' })).toEqual({});
    expect(crossFieldErrors({ gstin: '33ALOPA7076K2ZT', pan: 'ALOPA7076K', state: '' })).toEqual({}); // no state yet: nothing to compare
  });
  it('accepts either Andhra Pradesh code (28 old, 37 new)', () => {
    const g28 = '28AAPFU0939F1Z' + gstinCheckChar('28AAPFU0939F1Z'), g37 = '37AAPFU0939F1Z' + gstinCheckChar('37AAPFU0939F1Z');
    expect(crossFieldErrors({ gstin: g28, pan: 'AAPFU0939F', state: 'Andhra Pradesh' })).toEqual({});
    expect(crossFieldErrors({ gstin: g37, pan: 'AAPFU0939F', state: 'Andhra Pradesh' })).toEqual({});
  });
  it('does not compare the state when the GSTIN is code 97 or 99', () => {
    const g = '99AAPFU0939F1Z' + gstinCheckChar('99AAPFU0939F1Z');
    expect(crossFieldErrors({ gstin: g, pan: 'AAPFU0939F', state: 'Kerala' })).toEqual({});
  });
  it('flags a PAN that differs from the PAN inside the GSTIN', () => {
    expect(crossFieldErrors({ gstin: '33ALOPA7076K2ZT', pan: 'ZZZZZ9999Z', state: 'Tamil Nadu' }).pan).toBe('This PAN does not match the PAN inside the GSTIN (characters 3 to 12). Check both.');
  });
});

describe('inline messages and the wizard step check', () => {
  const base = { ...blankCustomer('X'), constitution: 'Proprietorship' as const };
  it('live messages wait until a value is complete', () => {
    expect(liveMessages({ ...base, gstin: '33ALOP', pan: '', iec: '', state: '' }).errors).toEqual({});
    expect(liveMessages({ ...base, gstin: '33ALOPA7076K2ZX', pan: '', iec: '', state: '' }).errors.gstin).toMatch(/does not pass its check/);
  });
  it('step 1 blocks a bad GSTIN, a bad PAN and a state mismatch, and passes good ones', () => {
    const good = { ...base, gstin: '33ALOPA7076K2ZT', pan: 'ALOPA7076K', iec: 'AAACR5055K', state: 'Tamil Nadu', legalName: 'A', constitution: 'Proprietorship' as const };
    expect(validateStep(1, good, undefined)).toMatchObject({});
    expect(validateStep(1, good, undefined).gstin).toBeUndefined();
    expect(validateStep(1, good, undefined).pan).toBeUndefined();
    expect(validateStep(1, good, undefined).state).toBeUndefined();
    expect(validateStep(1, { ...good, gstin: '33ALOPA7076K2ZX' }, undefined).gstin).toMatch(/does not pass its check/);
    expect(validateStep(1, { ...good, state: 'Kerala' }, undefined).state).toMatch(/starts with 33 \(Tamil Nadu\)/);
    expect(validateStep(1, { ...good, pan: 'ALOPA7076' }, undefined).pan).toMatch(/PAN format is not right/);
  });
});
