export type BagItemCount = {
  bagIndex: number;
  itemCount: number;
};

export function orderHasHeavyBag(bags: BagItemCount[], threshold: number): boolean {
  return bags.some((b) => b.itemCount > threshold);
}

export function isHeavyBag(itemCount: number, threshold: number): boolean {
  return itemCount > threshold;
}