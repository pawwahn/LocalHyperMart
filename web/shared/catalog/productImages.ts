/** Grocery SKU photos on master items and vendor listings. */
export const MAX_PRODUCT_IMAGES = 10;

/** Filled slots plus the next empty add slot (max 10). */
export function productImageSlotIndexes(filledCount: number): number[] {
  const filled = Math.max(0, filledCount);
  const extra = filled < MAX_PRODUCT_IMAGES ? 1 : 0;
  return Array.from({ length: filled + extra }, (_, i) => i);
}
