import { apiRequest } from '@/shared/api/http';

export type ShopRiderPayWorkspace = {
  vendorId: string;
  from: string;
  to: string;
  ratePerDelivery: number;
  agents: Array<{
    agentId: string;
    agentName: string;
    agentPhone: string;
    deliveries: number;
    owed: number;
    paid: number;
    due: number;
    trips: Array<{
      orderId: string;
      orderNumber: string;
      completedAt?: string | null;
      amount: number;
      paid: boolean;
      paidAt?: string | null;
      paymentMethod?: string | null;
    }>;
  }>;
};

export async function fetchShopRiderPay(
  token: string,
  vendorId: string,
  townId: string,
  from?: string,
  to?: string,
): Promise<ShopRiderPayWorkspace> {
  const q = new URLSearchParams();
  if (from) q.set('from', from);
  if (to) q.set('to', to);
  const suffix = q.toString() ? `?${q.toString()}` : '';
  return apiRequest<ShopRiderPayWorkspace>(`/api/v1/payments/settlements/vendor/me/shop-rider-pay${suffix}`, {
    token,
    headers: { 'X-Vendor-Id': vendorId, 'X-Town-Id': townId },
  });
}

export async function recordShopRiderPay(
  token: string,
  vendorId: string,
  townId: string,
  body: {
    agentId: string;
    orderId: string;
    paymentMethod?: string;
    note?: string;
  },
): Promise<void> {
  await apiRequest(`/api/v1/payments/settlements/vendor/me/shop-rider-pay`, {
    method: 'POST',
    token,
    headers: { 'X-Vendor-Id': vendorId, 'X-Town-Id': townId },
    body,
  });
}