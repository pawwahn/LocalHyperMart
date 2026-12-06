import type { AdminOrderDetailDto, AdminOrderDto } from '../api/hubApi';

export type BulkAssignLine = {
  subOrderId: string;
  subOrderNumber: string;
  orderId: string;
  orderNumber: string;
  assignable: boolean;
};

export type VendorBulkGroup = {
  vendorId: string;
  shopName: string;
  lines: BulkAssignLine[];
};

export function orderNeedsBulkDetail(order: AdminOrderDto): boolean {
  if (order.vendorAgentDelivery) return false;
  if ((order.readySubOrderCount ?? 0) > 0) return true;
  return (order.assignments ?? []).some(
    (a) =>
      a.legType === 'PICKUP' &&
      (a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS'),
  );
}

function isActiveSub(status: string): boolean {
  return status !== 'VENDOR_REJECTED' && status !== 'BUYER_CANCELLED';
}

function pickupAssignment(detail: AdminOrderDetailDto, subOrderNumber: string) {
  return (detail.assignments ?? []).find(
    (a) => a.legType === 'PICKUP' && a.subOrderNumber === subOrderNumber,
  );
}

export function isSubOrderAssignable(
  sub: { status: string },
  pickup?: { status: string } | null,
): boolean {
  if (!isActiveSub(sub.status)) return false;
  if (sub.status === 'DELIVERY_BY_VENDOR_AGENT') return false;
  if (sub.status !== 'READY_FOR_PICKUP') return false;
  if (pickup?.status === 'COMPLETED') return false;
  if (pickup?.status === 'ASSIGNED' || pickup?.status === 'IN_PROGRESS') return false;
  return true;
}

export function buildVendorGroupsFromDetails(details: AdminOrderDetailDto[]): VendorBulkGroup[] {
  const byVendor = new Map<string, VendorBulkGroup>();

  for (const d of details) {
    for (const s of d.subOrders ?? []) {
      if (!isActiveSub(s.status)) continue;
      if (s.status === 'DELIVERY_BY_VENDOR_AGENT') continue;
      if (s.status !== 'READY_FOR_PICKUP') continue;

      const pickup = pickupAssignment(d, s.subOrderNumber);
      const assignable = isSubOrderAssignable(s, pickup);

      const vendorId = s.vendorId;
      const shopName = (s.shopName && s.shopName.trim()) || 'Shop';
      let group = byVendor.get(vendorId);
      if (!group) {
        group = { vendorId, shopName, lines: [] };
        byVendor.set(vendorId, group);
      }
      group.lines.push({
        subOrderId: s.subOrderId,
        subOrderNumber: s.subOrderNumber,
        orderId: d.orderId,
        orderNumber: d.orderNumber,
        assignable,
      });
    }
  }

  const groups = [...byVendor.values()].filter((g) => g.lines.length > 0);
  groups.sort((a, b) => a.shopName.localeCompare(b.shopName));
  for (const g of groups) {
    g.lines.sort(
      (a, b) =>
        a.orderNumber.localeCompare(b.orderNumber) ||
        a.subOrderNumber.localeCompare(b.subOrderNumber),
    );
  }
  return groups;
}

export function countOpenPickupsByAgent(details: AdminOrderDetailDto[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const d of details) {
    for (const a of d.assignments ?? []) {
      if (a.legType !== 'PICKUP') continue;
      if (a.status !== 'ASSIGNED' && a.status !== 'IN_PROGRESS') continue;
      counts.set(a.agentId, (counts.get(a.agentId) ?? 0) + 1);
    }
  }
  return counts;
}

export function assignableSubOrderIds(group: VendorBulkGroup): string[] {
  return group.lines.filter((l) => l.assignable).map((l) => l.subOrderId);
}

export function assignableCount(group: VendorBulkGroup): number {
  return group.lines.filter((l) => l.assignable).length;
}