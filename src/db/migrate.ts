import type { Transaction } from 'dexie';
import type { AppliedRule, Category, DocTemplate, DocumentRule } from '../types';

/**
 * The document rules that every Phase 1–5 device was seeded with (code → categories, by name).
 * It is FROZEN history, used only to migrate a v1 database or an old backup: forms published in
 * the future are described by public/templates/manifest.json and never added here.
 */
export const LEGACY_RULES_V1: Record<string, string[]> = {
  'Direct Exporter': ['APP-02', 'AGR-01', 'KYC-01', 'AGR-02', 'ANX-01', 'UND-02', 'UND-01'],
  'DNK Aggregator': ['APP-02', 'AGR-01', 'DDP-01', 'ANX-01', 'KYC-01', 'UND-02', 'UND-01'],
  'Commercial Customer': ['APP-02', 'AGR-01', 'KYC-01', 'AGR-02', 'UND-01'],
  'BNPL / Corporate': ['APP-01', 'UND-01', 'KYC-01', 'AGR-01'],
  'Other': ['APP-01', 'KYC-01', 'UND-01'],
};

export const ruleKey = (code: string, categoryName: string): string => `${code.trim().toUpperCase()}@${categoryName.trim()}`;
export const normKey = (key: string): string => key.toLowerCase();

/** Every key that must count as "already applied" for a device holding these categories, templates and rules. */
export function legacyAppliedKeys(cats: Pick<Category, 'id' | 'name'>[], tpls: Pick<DocTemplate, 'id' | 'code'>[], rules: Pick<DocumentRule, 'categoryId' | 'templateId'>[]): string[] {
  const keys = new Set<string>();
  for (const c of cats) {
    const legacy = Object.entries(LEGACY_RULES_V1).find(([n]) => n.toLowerCase() === c.name.trim().toLowerCase());
    for (const code of legacy?.[1] ?? []) keys.add(ruleKey(code, c.name));
  }
  for (const r of rules) {
    const c = cats.find((x) => x.id === r.categoryId), t = tpls.find((x) => x.id === r.templateId);
    if (c && t) keys.add(ruleKey(t.code, c.name));
  }
  return [...keys];
}

/** Dexie v1 → v2 upgrade: nothing the ME has is changed; we only record which rules already existed (or were removed). */
export async function migrateV1toV2(tx: Transaction): Promise<void> {
  const [cats, tpls, rules] = await Promise.all([
    tx.table<Category>('categories').toArray(),
    tx.table<DocTemplate>('templates').toArray(),
    tx.table<DocumentRule>('documentRules').toArray(),
  ]);
  const at = new Date().toISOString();
  const rows: AppliedRule[] = legacyAppliedKeys(cats, tpls, rules).map((key) => ({ key, at }));
  if (rows.length) await tx.table<AppliedRule>('appliedRules').bulkPut(rows);
}
