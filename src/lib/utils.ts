export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  // Union Territories
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi',
  'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

const p2 = (n: number) => String(n).padStart(2, '0');

/** Local-time yyyy-mm-dd (not UTC, so IST dates don't slip a day). */
export function localISODate(d = new Date()): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

export function formatDMY(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  if (isNaN(d.getTime())) return '—';
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function daysUntil(isoDate: string): number {
  const a = new Date(localISODate() + 'T00:00:00').getTime();
  const b = new Date(isoDate + 'T00:00:00').getTime();
  return Math.round((b - a) / 86_400_000);
}

export function daysSince(iso: string | null): number | null {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export const upper = (s: string) => s.toUpperCase();
export const digitsOnly = (s: string, max: number) => s.replace(/\D/g, '').slice(0, max);
export const alnumUpper = (s: string, max: number) => s.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, max);

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);

export function displayName(c: { legalName: string; tradeName: string }): string {
  return c.legalName.trim() || c.tradeName.trim() || '(Unnamed draft)';
}

export function sanitizeFileName(s: string): string {
  return (s || 'Customer').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'Customer';
}
