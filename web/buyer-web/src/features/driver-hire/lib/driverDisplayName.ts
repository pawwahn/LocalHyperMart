/** Buyer-facing driver label before assignment — only first two characters visible. */
export function maskBuyerDriverName(displayName: string): string {
  const trimmed = displayName.trim();
  if (trimmed.length <= 2) return trimmed;
  return trimmed.slice(0, 2) + '*'.repeat(trimmed.length - 2);
}