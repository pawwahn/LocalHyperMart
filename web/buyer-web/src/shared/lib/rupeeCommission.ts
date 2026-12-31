/** Whole-rupee commission: fractional part ≥ ₹0.50 rounds up, otherwise down. */
export function rupeeCommission(amount: number, percent: number): number {
  const raw = (Number(amount || 0) * Number(percent || 0)) / 100;
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  const floor = Math.floor(raw);
  const fraction = raw - floor;
  return fraction >= 0.5 ? Math.ceil(raw) : floor;
}