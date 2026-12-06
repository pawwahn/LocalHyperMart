import { useCallback, useEffect, useState } from 'react';
import type { AuthSession } from '@/shared/auth/session';
import { ApiError } from '@/shared/api/http';
import { fetchAdminOrderDetail, fetchAdminOrders, type AdminOrderDto } from '../api/hubApi';
import {
  buildVendorGroupsFromDetails,
  countOpenPickupsByAgent,
  orderNeedsBulkDetail,
  type VendorBulkGroup,
} from '../lib/hubBulkAssignModel';

const LIST_PAGE_SIZE = 50;
const DETAIL_CONCURRENCY = 6;

async function fetchAllPlacedOrders(token: string, townId: string): Promise<AdminOrderDto[]> {
  const all: AdminOrderDto[] = [];
  let page = 0;
  let totalPages = 1;
  while (page < totalPages) {
    const list = await fetchAdminOrders(token, townId, {
      page,
      size: LIST_PAGE_SIZE,
      status: 'PLACED',
    });
    all.push(...(list.items ?? []));
    totalPages = Math.max(1, list.totalPages ?? 1);
    page += 1;
  }
  return all;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next;
      next += 1;
      results[i] = await fn(items[i]);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

export function useHubBulkAssign(
  session: AuthSession | null,
  townId: string | undefined,
  enabled: boolean,
) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vendorGroups, setVendorGroups] = useState<VendorBulkGroup[]>([]);
  const [openPickupByAgent, setOpenPickupByAgent] = useState<Map<string, number>>(new Map());

  const reload = useCallback(async () => {
    if (!session || !townId || !enabled) return;
    setLoading(true);
    setError(null);
    try {
      const orders = await fetchAllPlacedOrders(session.accessToken, townId);
      const candidates = orders.filter(orderNeedsBulkDetail);
      const details = await mapWithConcurrency(candidates, DETAIL_CONCURRENCY, (o) =>
        fetchAdminOrderDetail(session.accessToken, townId, o.orderId),
      );
      const vendorAgentByOrder = new Map(
        orders.map((o) => [o.orderId, Boolean(o.vendorAgentDelivery)]),
      );
      const filteredDetails = details.filter((d) => !vendorAgentByOrder.get(d.orderId));
      setVendorGroups(buildVendorGroupsFromDetails(filteredDetails));
      setOpenPickupByAgent(countOpenPickupsByAgent(filteredDetails));
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load shops');
      setVendorGroups([]);
      setOpenPickupByAgent(new Map());
    } finally {
      setLoading(false);
    }
  }, [session, townId, enabled]);

  useEffect(() => {
    if (!enabled) return;
    void reload();
  }, [enabled, reload]);

  return { loading, error, vendorGroups, openPickupByAgent, reload };
}