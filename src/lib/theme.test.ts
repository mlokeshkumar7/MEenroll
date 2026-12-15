// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { ACCENTS, DEFAULT_THEME, THEME_KEY, applyTheme, isDark, loadTheme, parseTheme, saveTheme } from './theme';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = ''; document.documentElement.removeAttribute('data-accent');
  document.head.innerHTML = '<meta name="theme-color" content="#c4161c">';
});

describe('theme storage', () => {
  it('starts as light India Post red', () => {
    expect(loadTheme()).toEqual({ mode: 'light', accent: 'post' });
  });
  it('round-trips a saved choice', () => {
    expect(saveTheme({ mode: 'dark', accent: 'teal' })).toBe(true);
    expect(localStorage.getItem(THEME_KEY)).toBe('{"mode":"dark","accent":"teal"}');
    expect(loadTheme()).toEqual({ mode: 'dark', accent: 'teal' });
  });
  it('ignores damaged or unknown stored values, field by field', () => {
    expect(parseTheme('not json')).toEqual(DEFAULT_THEME);
    expect(parseTheme('{"mode":"neon","accent":"ocean"}')).toEqual({ mode: 'light', accent: 'ocean' });
    expect(parseTheme('{"mode":"dark","accent":"pink"}')).toEqual({ mode: 'dark', accent: 'post' });
    expect(parseTheme(null)).toEqual(DEFAULT_THEME);
  });
  it('says so when the device will not store the choice', () => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error('quota'); };
    try { expect(saveTheme({ mode: 'dark', accent: 'post' })).toBe(false); } finally { Storage.prototype.setItem = real; }
  });
});

describe('applyTheme', () => {
  it('sets the accent and the dark class, and colours the status bar', () => {
    applyTheme({ mode: 'dark', accent: 'ocean' });
    expect(document.documentElement.getAttribute('data-accent')).toBe('ocean');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.querySelector('meta[name="theme-color"]')!.getAttribute('content')).toBe('#1e293b');
    applyTheme({ mode: 'light', accent: 'forest' });
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.querySelector('meta[name="theme-color"]')!.getAttribute('content')).toBe('#15803d');
  });
  it('"Match my phone" follows the phone', () => {
    expect(isDark({ mode: 'system', accent: 'post' }, true)).toBe(true);
    expect(isDark({ mode: 'system', accent: 'post' }, false)).toBe(false);
    applyTheme({ mode: 'system', accent: 'post' }, document, true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
  it('has six accents with unique ids', () => {
    expect(new Set(ACCENTS.map((a) => a.id)).size).toBe(6);
  });
});
