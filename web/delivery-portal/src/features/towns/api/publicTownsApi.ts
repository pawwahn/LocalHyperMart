import { apiRequest } from '@/shared/api/http';

export type PublicTownVm = {
  id: string;
  displayName: string;
  townCode: string;
  stateCode: string;
  status: string;
  acceptingOrders: boolean;
};

type TownListResponse = { items: PublicTownVm[] };

/** Public list — enabled, order-accepting towns (no auth). */
export async function listActiveTownsForRegistration(): Promise<PublicTownVm[]> {
  const data = await apiRequest<TownListResponse>('/api/v1/towns');
  const items = data.items ?? [];
  return items
    .filter((t) => t.status === 'ENABLED' && t.acceptingOrders !== false)
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'en'));
}