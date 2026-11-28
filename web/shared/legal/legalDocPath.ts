import type { LegalDocKey } from './legalApi';

/** Optional `back` query preserves return URL (e.g. `/login?mode=register`). */
export function legalDocPath(doc: LegalDocKey, backTo?: string | null): string {
  const base = `/legal/${doc}`;
  const back = backTo?.trim();
  if (!back) return base;
  return `${base}?back=${encodeURIComponent(back)}`;
}