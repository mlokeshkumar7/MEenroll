import { useEffect, useState } from 'react';

// Look of the app on THIS device: an accent colour and Light / Dark / Match my phone.
// Stored in localStorage (it is a display preference, not customer data). index.html applies it before first paint.

export type Mode = 'light' | 'dark' | 'system';
export const ACCENTS = [
  { id: 'post', label: 'India Post red', swatch: '#c4161c' },
  { id: 'ocean', label: 'Ocean blue', swatch: '#1d4ed8' },
  { id: 'forest', label: 'Forest green', swatch: '#15803d' },
  { id: 'violet', label: 'Violet', swatch: '#6d28d9' },
  { id: 'saffron', label: 'Saffron', swatch: '#c2410c' },
  { id: 'teal', label: 'Teal', swatch: '#0f766e' },
] as const;
export type AccentId = (typeof ACCENTS)[number]['id'];
export interface Theme { mode: Mode; accent: AccentId }

export const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'light', label: 'Light', hint: 'White screens' },
  { id: 'dark', label: 'Dark', hint: 'Easier on the eyes at night' },
  { id: 'system', label: 'Match my phone', hint: 'Follows your phone setting' },
];
export const DEFAULT_THEME: Theme = { mode: 'light', accent: 'post' };
export const THEME_KEY = 'me-theme';

/** Reads a stored value safely: anything unexpected falls back to the default, field by field. */
export function parseTheme(raw: string | null): Theme {
  try {
    const t = JSON.parse(raw ?? '{}') as Partial<Theme>;
    return {
      mode: MODES.some((m) => m.id === t.mode) ? (t.mode as Mode) : DEFAULT_THEME.mode,
      accent: ACCENTS.some((a) => a.id === t.accent) ? (t.accent as AccentId) : DEFAULT_THEME.accent,
    };
  } catch { return { ...DEFAULT_THEME }; }
}

export function loadTheme(): Theme {
  try { return parseTheme(localStorage.getItem(THEME_KEY)); } catch { return { ...DEFAULT_THEME }; }
}
/** false when the device would not let us remember the choice (for example private browsing). */
export function saveTheme(t: Theme): boolean {
  try { localStorage.setItem(THEME_KEY, JSON.stringify(t)); return true; } catch { return false; }
}

const prefersDark = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
export const isDark = (t: Theme, systemDark = prefersDark()) => t.mode === 'dark' || (t.mode === 'system' && systemDark);

/** Puts the theme on the page and colours the phone's status bar to match. */
export function applyTheme(t: Theme, doc: Document = document, systemDark = prefersDark()): void {
  const root = doc.documentElement, dark = isDark(t, systemDark);
  root.setAttribute('data-accent', t.accent);
  root.classList.toggle('dark', dark);
  const accent = ACCENTS.find((a) => a.id === t.accent)!;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1e293b' : accent.swatch);
}

/** Call once at start: applies the saved theme and follows the phone's light/dark setting when "Match my phone" is chosen. */
export function initTheme(): void {
  applyTheme(loadTheme());
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme(loadTheme()));
}

export function useTheme(): { theme: Theme; setTheme: (t: Theme) => boolean } {
  const [theme, set] = useState<Theme>(loadTheme);
  useEffect(() => { applyTheme(theme); }, [theme]);
  return { theme, setTheme: (t) => { set(t); return saveTheme(t); } };
}
