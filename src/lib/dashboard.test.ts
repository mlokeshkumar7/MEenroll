import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blankCustomer } from '../db/db';
import { dashboardCards, daysBetween, expiringAgreements } from './dashboard';
import type { Category } from '../types';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-14T09:00:00')); });
afterEach(() => vi.useRealTimers());

const cust = (n: number, end: string | null, categoryId: number | null = null) => blankCustomer(`CUST-2026-${String(n).padStart(4, '0')}`, { legalName: `C${n}`, agreementEnd: end, categoryId });
const cat = (id: number, name: string): Category => ({ id, name, description: '', customFields: [] });

describe('expiring agreements', () => {
  it('counts days between dates', () => {
    expect(daysBetween('2026-12-14', '2027-02-12')).toBe(60);
    expect(daysBetween('2026-12-14', '2026-09-15')).toBe(-90);
  });

  it('lists agreements ending within 60 days or expired within the last 90 days, soonest first; counts older ones', () => {
    const list = [
      cust(1, '2027-02-12'), // +60 → in
      cust(2, '2027-02-13'), // +61 → out (not due yet)
      cust(3, '2026-09-15'), // -90 → in
      cust(4, '2026-09-14'), // -91 → hidden as old
      cust(5, '2019-01-01'), // very old → hidden as old
      cust(6, null),
      cust(7, '2026-12-20'),
    ];
    const r = expiringAgreements(list);
    expect(r.shown.map((c) => c.recordNumber)).toEqual(['CUST-2026-0003', 'CUST-2026-0007', 'CUST-2026-0001']);
    expect(r.hiddenOld).toBe(2);
  });
});

describe('dashboard cards come from live category data', () => {
  const customers = [...[1, 1, 1, 2, 2, 3].map((id, i) => cust(i + 1, null, id)), cust(9, null, null)];

  it('shows the busiest categories by default and follows a rename', () => {
    expect(dashboardCards(customers, [cat(1, 'Direct Exporter'), cat(2, 'DNK Aggregator'), cat(3, 'Commercial Customer'), cat(4, 'Other')])
      .map((c) => [c.label, c.count])).toEqual([['Direct Exporter', 3], ['DNK Aggregator', 2], ['Commercial Customer', 1]]);
    // the ME renames category 1: the card keeps its count (the old code looked the name up and showed 0)
    expect(dashboardCards(customers, [cat(1, 'Exporters (direct)'), cat(2, 'DNK Aggregator'), cat(3, 'Commercial Customer')])[0]).toEqual({ id: 1, label: 'Exporters (direct)', count: 3 });
  });

  it('shows the categories the ME chose, in their order, up to three', () => {
    const cats = [cat(1, 'A'), cat(2, 'B'), cat(3, 'C'), cat(4, 'D')];
    expect(dashboardCards(customers, cats, [3, 1]).map((c) => c.label)).toEqual(['C', 'A']);
    expect(dashboardCards(customers, cats, [4, 3, 2, 1]).map((c) => c.label)).toEqual(['D', 'C', 'B']);
    expect(dashboardCards(customers, cats, [])).toEqual([]);
  });

  it('falls back to the busiest when every chosen category has been deleted', () => {
    expect(dashboardCards(customers, [cat(1, 'A'), cat(2, 'B')], [77]).map((c) => c.label)).toEqual(['A', 'B']);
  });
});
