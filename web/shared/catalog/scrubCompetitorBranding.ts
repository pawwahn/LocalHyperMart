/** Keep third-party grocery brand names out of admin/vendor UI and audit rendering. */
export function scrubCompetitorBranding(text: string | null | undefined): string {
  if (text == null) return '';
  return text
    .replace(/blinkit\s*:/gi, 'ext:')
    .replace(/blinkit\s+import/gi, 'External catalog import');
}

export function formatSearchNamesForUi(text: string | null | undefined): string {
  const s = scrubCompetitorBranding(text).trim();
  return s;
}