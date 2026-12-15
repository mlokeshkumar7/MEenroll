import type { Category, Customer } from '../types';
import { localISODate } from './utils';

export const EXPIRING_AHEAD_DAYS = 60; // agreements ending within this many days are listed
export const EXPIRED_LOOKBACK_DAYS = 90; // …and so are agreements that ended within this many days ago
export const MAX_DASHBOARD_CARDS = 3;

const DAY = 86_400_000;
/** Whole days from `from` to `to` (both yyyy-mm-dd). Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / DAY);
}

export interface ExpiringResult { shown: Customer[]; hiddenOld: number }

/** Agreements ending in the next 60 days or in the last 90 days, soonest first. Older expiries are counted, not listed. */
export function expiringAgreements(customers: Customer[], today = localISODate()): ExpiringResult {
  const withEnd = customers.filter((c) => c.agreementEnd);
  const shown = withEnd
    .filter((c) => { const d = daysBetween(today, c.agreementEnd!); return d <= EXPIRING_AHEAD_DAYS && d >= -EXPIRED_LOOKBACK_DAYS; })
    .sort((a, b) => a.agreementEnd!.localeCompare(b.agreementEnd!));
  const hiddenOld = withEnd.filter((c) => daysBetween(today, c.agreementEnd!) < -EXPIRED_LOOKBACK_DAYS).length;
  return { shown, hiddenOld };
}

export interface DashboardCard { id: number; label: string; count: number }

/**
 * Category cards for the dashboard, from LIVE category data (so renaming a category keeps its count).
 * `selectedIds`: the ME's choice; null/undefined (or only deleted categories) means "the busiest categories".
 */
export function dashboardCards(customers: Pick<Customer, 'categoryId'>[], categories: Category[], selectedIds?: number[] | null): DashboardCard[] {
  const counts = new Map<number, number>();
  for (const c of customers) if (c.categoryId != null) counts.set(c.categoryId, (counts.get(c.categoryId) ?? 0) + 1);
  const all = categories.map((c) => ({ id: c.id!, label: c.name, count: counts.get(c.id!) ?? 0 }));
  const chosen = selectedIds ? selectedIds.map((id) => all.find((c) => c.id === id)).filter((c): c is DashboardCard => !!c) : [];
  if (selectedIds && selectedIds.length === 0) return [];
  if (chosen.length) return chosen.slice(0, MAX_DASHBOARD_CARDS);
  return [...all].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, MAX_DASHBOARD_CARDS);
}
