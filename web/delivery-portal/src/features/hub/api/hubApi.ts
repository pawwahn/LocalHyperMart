import { apiRequest, type PageData } from '@/shared/api/http';

export type HubMeDto = {
  hubId: string;
  townId: string;
  hubName: string;
  address?: string;
  phone?: string;
};

export type HubDashboardDto = {
  hubId: string;
  townId: string;
  hubName: string;
  activeAgents: number;
  orders: { readyForPickup: number; placedAwaitingDelivery: number };
  pickups: { assigned: number; inProgress: number; completedToday: number };
  lastMile: { assigned: number; inProgress: number; completedToday: number };
  activeAssignments: number;
  heavyBagItemWarningThreshold?: number;
};

export type AdminOrderDto = {
  orderId: string;
  orderNumber: string;
  buyerId: string;
  status: string;
  paymentStatus: string;
  totalAmount: number;
  placedAt?: string;
  subOrderCount: number;
  rejectedSubOrderCount?: number;
  buyerCancelledSubOrderCount?: number;
  readySubOrderCount: number;
  atHubSubOrderCount?: number;
  assignments?: Array<{
    legType: string;
    status: string;
    subOrderNumber?: string | null;
  }>;
  vendorAgentDelivery?: boolean;
  bagItemCounts?: Array<{ bagIndex: number; itemCount: number }>;
};

export type AdminOrderDetailDto = {
  orderId: string;
  orderNumber: string;
  townId: string;
  status: string;
  totalAmount: number;
  placedAt?: string;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  subOrders: Array<{
    subOrderId: string;
    subOrderNumber: string;
    vendorId: string;
    shopName?: string | null;
    status: string;
    subtotal: number;
    itemCount: number;
    cancelledItemCount?: number;
    readyForPickupAt?: string | null;
    items?: Array<{
      name: string;
      unitCode?: string | null;
      quantity: number;
      lineTotal?: number;
      status?: string;
    }>;
    vendorAlert?: {
      alertId: string;
      status: string;
      message?: string | null;
      createdAt?: string | null;
      acknowledgedAt?: string | null;
    } | null;
  }>;
  assignments: Array<{
    assignmentId: string;
    assignmentNumber: string;
    orderNumber: string;
    subOrderNumber?: string | null;
    agentId: string;
    agentName?: string | null;
    agentPhone?: string | null;
    legType: string;
    status: string;
    assignedAt?: string | null;
    startedAt?: string | null;
    completedAt?: string | null;
    events?: Array<{
      eventId: string;
      eventType: string;
      createdAt: string;
      createdBy?: string | null;
      metadata?: Record<string, unknown> | null;
    }>;
  }>;
};

export type AssignmentDto = {
  assignmentId: string;
  assignmentNumber: string;
  orderId: string;
  orderNumber: string;
  vendorSubOrderId?: string | null;
  subOrderNumber?: string | null;
  townId: string;
  hubId: string;
  agentId: string;
  legType: string;
  status: string;
  assignedAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  destinationLabel?: string | null;
  destinationName?: string | null;
  destinationPhone?: string | null;
  destinationAddress?: string | null;
  sourceShopName?: string | null;
  sourceShopPhone?: string | null;
  laundryTripKind?: string | null;
  paymentMethod?: string | null;
  collectCashAmount?: number | null;
  orderStatus?: string | null;
  laundryPaymentStatus?: string | null;
  events?: Array<{
    eventId: string;
    eventType: string;
    createdAt: string;
    createdBy?: string | null;
    metadata?: Record<string, unknown> | null;
  }>;
};

export type HubDashboardView = {
  hubName: string;
  hubId: string;
  townId: string;
  activeAgents: number;
  readyForPickup: number;
  awaitingDelivery: number;
  activeAssignments: number;
  pickupAssigned: number;
  lastMileAssigned: number;
  heavyBagItemWarningThreshold: number;
};

export type OrderAssignmentHint = {
  legType: string;
  status: string;
  subOrderNumber?: string | null;
};

export type OrderRowView = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  totalLabel: string;
  subOrderCount: number;
  rejectedSubOrderCount: number;
  buyerCancelledSubOrderCount: number;
  readySubOrderCount: number;
  atHubSubOrderCount: number;
  pickupReadiness: 'none' | 'partial' | 'all';
  assignments: OrderAssignmentHint[];
  vendorAgentDelivery: boolean;
  bagItemCounts: BagItemCountView[];
};

export type BagItemCountView = {
  bagIndex: number;
  itemCount: number;
};

export type SubOrderItemView = {
  name: string;
  quantity: number;
  unitCode?: string;
  lineTotalLabel?: string;
  cancelled?: boolean;
};

export type VendorAlertView = {
  alertId: string;
  status: 'PENDING' | 'ACKNOWLEDGED' | string;
  createdAt?: string | null;
  acknowledgedAt?: string | null;
};

export type SubOrderRowView = {
  id: string;
  subOrderNumber: string;
  shopName: string;
  status: string;
  subtotalLabel: string;
  itemCount: number;
  cancelledItemCount: number;
  vendorId: string;
  items: SubOrderItemView[];
  vendorAlert?: VendorAlertView | null;
};

function money(v: number | null | undefined): string {
  return `₹${Number(v ?? 0).toFixed(2)}`;
}

export function toHubDashboardView(dto: HubDashboardDto): HubDashboardView {
  return {
    hubName: dto.hubName,
    hubId: dto.hubId,
    townId: dto.townId,
    activeAgents: dto.activeAgents ?? 0,
    readyForPickup: dto.orders?.readyForPickup ?? 0,
    awaitingDelivery: dto.orders?.placedAwaitingDelivery ?? 0,
    activeAssignments: dto.activeAssignments ?? 0,
    pickupAssigned: dto.pickups?.assigned ?? 0,
    lastMileAssigned: dto.lastMile?.assigned ?? 0,
    heavyBagItemWarningThreshold: dto.heavyBagItemWarningThreshold ?? 8,
  };
}

function mapBagItemCounts(
  rows?: Array<{ bagIndex?: number; itemCount?: number }> | null,
): BagItemCountView[] {
  if (!rows?.length) return [];
  return rows
    .map((r) => ({
      bagIndex: Number(r.bagIndex ?? 0),
      itemCount: Number(r.itemCount ?? 0),
    }))
    .filter((r) => r.bagIndex > 0)
    .sort((a, b) => a.bagIndex - b.bagIndex);
}

function bagItemCountsFromDetail(d: AdminOrderDetailDto): BagItemCountView[] {
  const active = (d.subOrders ?? []).filter(
    (s) => s.status !== 'VENDOR_REJECTED' && s.status !== 'BUYER_CANCELLED',
  );
  const sorted = [...active].sort((a, b) => a.subOrderNumber.localeCompare(b.subOrderNumber));
  return sorted.map((s, idx) => ({
    bagIndex: idx + 1,
    itemCount: s.itemCount ?? 0,
  }));
}

export function toOrderRow(dto: AdminOrderDto): OrderRowView {
  const ready = dto.readySubOrderCount ?? 0;
  const total = dto.subOrderCount ?? 0;
  const rejected = dto.rejectedSubOrderCount ?? 0;
  const buyerCancelled = dto.buyerCancelledSubOrderCount ?? 0;
  const assignments = dto.assignments ?? [];
  const atHubFromAssignments = assignments.filter(
    (a) => a.legType === 'PICKUP' && a.status === 'COMPLETED',
  ).length;
  const atHub = Math.max(dto.atHubSubOrderCount ?? 0, Math.min(atHubFromAssignments, total));
  const readyForShop = Math.max(0, ready - Math.min(ready, atHub));
  const pickupReadiness: OrderRowView['pickupReadiness'] =
    atHub >= total && total > 0
      ? 'none'
      : readyForShop <= 0
        ? 'none'
        : readyForShop >= Math.max(0, total - atHub)
          ? 'all'
          : 'partial';
  return {
    id: dto.orderId,
    orderNumber: dto.orderNumber,
    status: dto.status,
    paymentStatus: dto.paymentStatus,
    totalLabel: money(dto.totalAmount),
    subOrderCount: total,
    rejectedSubOrderCount: rejected,
    buyerCancelledSubOrderCount: buyerCancelled,
    readySubOrderCount: readyForShop,
    atHubSubOrderCount: atHub,
    pickupReadiness,
    assignments,
    vendorAgentDelivery: Boolean(dto.vendorAgentDelivery),
    bagItemCounts: mapBagItemCounts(dto.bagItemCounts),
  };
}

/** Hub phase banner — derived from order detail when list row is missing or filtered out. */
export function orderRowFromDetail(
  d: AdminOrderDetailDto,
  hints?: Pick<OrderRowView, 'paymentStatus' | 'vendorAgentDelivery'>,
): OrderRowView {
  const assignments = (d.assignments ?? []).map((a) => ({
    legType: a.legType,
    status: a.status,
    subOrderNumber: a.subOrderNumber,
  }));
  const allSubs = d.subOrders ?? [];
  const activeSubs = allSubs.filter((s) => s.status !== 'VENDOR_REJECTED' && s.status !== 'BUYER_CANCELLED');
  const rejected = allSubs.filter((s) => s.status === 'VENDOR_REJECTED').length;
  const buyerCancelled = allSubs.filter((s) => s.status === 'BUYER_CANCELLED').length;
  const total = activeSubs.length;
  const atHub = activeSubs.filter(
    (s) =>
      s.status === 'DELIVERED' ||
      assignments.some(
        (a) =>
          a.legType === 'PICKUP' &&
          a.status === 'COMPLETED' &&
          a.subOrderNumber === s.subOrderNumber,
      ),
  ).length;
  const readyRaw = activeSubs.filter((s) => s.status === 'READY_FOR_PICKUP').length;
  const readyForShop = Math.max(0, readyRaw - Math.min(readyRaw, atHub));
  const pickupReadiness: OrderRowView['pickupReadiness'] =
    atHub >= total && total > 0
      ? 'none'
      : readyForShop <= 0
        ? 'none'
        : readyForShop >= Math.max(0, total - atHub)
          ? 'all'
          : 'partial';
  return {
    id: d.orderId,
    orderNumber: d.orderNumber,
    status: d.status,
    paymentStatus: hints?.paymentStatus ?? '',
    totalLabel: money(d.totalAmount),
    subOrderCount: total,
    rejectedSubOrderCount: rejected,
    buyerCancelledSubOrderCount: buyerCancelled,
    readySubOrderCount: readyForShop,
    atHubSubOrderCount: atHub,
    pickupReadiness,
    assignments,
    vendorAgentDelivery: hints?.vendorAgentDelivery ?? false,
    bagItemCounts: bagItemCountsFromDetail(d),
  };
}

export async function fetchMyHub(token: string): Promise<HubMeDto> {
  return apiRequest<HubMeDto>('/api/v1/delivery/hubs/me', { token });
}

export type HubPinStatusDto = {
  configured: boolean;
  defaultPinActive: boolean;
};

export async function fetchHubPinStatus(token: string): Promise<HubPinStatusDto> {
  return apiRequest<HubPinStatusDto>('/api/v1/delivery/hubs/me/pin-status', { token });
}

export async function setHubPin(token: string, pin: string, otp: string): Promise<void> {
  await apiRequest<null>('/api/v1/delivery/hubs/me/pin', {
    method: 'PUT',
    token,
    body: { pin, otp },
  });
}

export async function fetchHubDashboard(token: string, hubId: string): Promise<HubDashboardView> {
  const data = await apiRequest<HubDashboardDto>(`/api/v1/delivery/hubs/${hubId}/dashboard`, { token });
  return toHubDashboardView(data);
}

export type HubReportDto = {
  hubId: string;
  townId: string;
  hubName: string;
  from: string;
  to: string;
  ordersPlaced: number;
  ordersDelivered: number;
  ordersCancelled: number;
  subOrdersPlaced: number;
  bagsMarkedReady: number;
  shopPickupsCompleted: number;
  homeDeliveriesCompleted: number;
  placedGmv?: number;
  deliveredGmv?: number;
  codGmv?: number;
  agents: Array<{
    agentId: string;
    name: string;
    phone: string;
    status: string;
    shopPickupsCompleted: number;
    homeDeliveriesCompleted: number;
    totalCompleted: number;
  }>;
};

export async function fetchHubReport(
  token: string,
  hubId: string,
  from: string,
  to: string,
): Promise<HubReportDto> {
  return apiRequest<HubReportDto>(
    `/api/v1/delivery/hubs/${hubId}/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    { token },
  );
}

export type HubDailyOrdersReportDto = {
  hubId: string;
  townId: string;
  from: string;
  to: string;
  days: Array<{
    date: string;
    ordersPlaced: number;
    ordersDelivered: number;
    ordersCancelled: number;
    deliveredGmv: number;
    codDeliveredGmv: number;
  }>;
};

export async function fetchHubDailyOrdersReport(
  token: string,
  hubId: string,
  from: string,
  to: string,
): Promise<HubDailyOrdersReportDto> {
  return apiRequest<HubDailyOrdersReportDto>(
    `/api/v1/delivery/hubs/${hubId}/reports/daily-orders?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    { token },
  );
}

export type HubAssignmentReportDto = {
  hubId: string;
  from: string;
  to: string;
  trips: Array<{
    assignmentId: string;
    assignmentNumber?: string | null;
    orderNumber?: string | null;
    subOrderNumber?: string | null;
    agentId: string;
    agentName?: string | null;
    agentPhone?: string | null;
    legType: string;
    completedAt?: string | null;
  }>;
};

export async function fetchHubAssignmentReport(
  token: string,
  hubId: string,
  from: string,
  to: string,
  agentId?: string,
): Promise<HubAssignmentReportDto> {
  const agentQ =
    agentId && agentId !== 'all' ? `&agentId=${encodeURIComponent(agentId)}` : '';
  return apiRequest<HubAssignmentReportDto>(
    `/api/v1/delivery/hubs/${hubId}/reports/assignments?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${agentQ}`,
    { token },
  );
}

export type HubPaymentMixReportDto = {
  hubId: string;
  townId: string;
  from: string;
  to: string;
  deliveredOrders: number;
  codDeliveredOrders: number;
  onlineDeliveredOrders: number;
  deliveredGmv: number;
  codDeliveredGmv: number;
  onlineDeliveredGmv: number;
};

export async function fetchHubPaymentMixReport(
  token: string,
  hubId: string,
  from: string,
  to: string,
): Promise<HubPaymentMixReportDto> {
  return apiRequest<HubPaymentMixReportDto>(
    `/api/v1/delivery/hubs/${hubId}/reports/payment-mix?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    { token },
  );
}

export type HubQualityReportDto = {
  hubId: string;
  townId: string;
  from: string;
  to: string;
  ordersCancelled: number;
  shopBagsPlaced: number;
  shopBagsRejected: number;
  rejectRatePercent: number;
  cancelReasons: Array<{ reason: string; count: number }>;
};

export async function fetchHubQualityReport(
  token: string,
  hubId: string,
  from: string,
  to: string,
): Promise<HubQualityReportDto> {
  return apiRequest<HubQualityReportDto>(
    `/api/v1/delivery/hubs/${hubId}/reports/quality?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    { token },
  );
}

export async function fetchAdminOrders(
  token: string,
  townId: string,
  options?: { page?: number; size?: number; status?: string },
): Promise<PageData<AdminOrderDto>> {
  const page = options?.page ?? 0;
  const size = options?.size ?? 20;
  const statusQ = options?.status ? `&status=${encodeURIComponent(options.status)}` : '';
  return apiRequest<PageData<AdminOrderDto>>(
    `/api/v1/orders/admin?townId=${townId}&page=${page}&size=${size}${statusQ}`,
    { token },
  );
}

export async function fetchAdminOrderDetail(
  token: string,
  townId: string,
  orderId: string,
): Promise<AdminOrderDetailDto> {
  return apiRequest<AdminOrderDetailDto>(`/api/v1/orders/admin/${orderId}?townId=${townId}`, {
    token,
  });
}

export type ClaimDto = {
  claimId: string;
  orderId: string;
  orderNumber?: string | null;
  orderItemId?: string | null;
  itemName?: string | null;
  shopName?: string | null;
  quantity?: number | null;
  unitCode?: string | null;
  suggestedCreditAmount?: number | null;
  buyerId: string;
  townId: string;
  claimType: string;
  status: string;
  reason: string;
  resolution?: string | null;
  resolvedAmount?: number | null;
  resolutionNote?: string | null;
  createdAt?: string;
  resolvedAt?: string | null;
};

export async function fetchHubClaims(
  token: string,
  townId: string,
  options?: { page?: number; size?: number; status?: string },
): Promise<PageData<ClaimDto>> {
  const page = options?.page ?? 0;
  const size = options?.size ?? 20;
  const statusQ = options?.status ? `&status=${encodeURIComponent(options.status)}` : '';
  return apiRequest<PageData<ClaimDto>>(
    `/api/v1/orders/admin/claims?townId=${townId}&page=${page}&size=${size}${statusQ}`,
    { token },
  );
}

export async function resolveHubClaim(
  token: string,
  townId: string,
  claimId: string,
  body: { resolution: 'WALLET_CREDIT' | 'NONE'; amount?: number; note?: string },
): Promise<ClaimDto> {
  return apiRequest<ClaimDto>(
    `/api/v1/orders/admin/claims/${claimId}/resolve?townId=${townId}`,
    { method: 'POST', token, body },
  );
}

export async function assignPickup(
  token: string,
  vendorSubOrderId: string,
  agentId: string,
): Promise<AssignmentDto> {
  return apiRequest<AssignmentDto>('/api/v1/delivery/assignments/pickup', {
    method: 'POST',
    token,
    body: { vendorSubOrderId, agentId },
  });
}

export async function assignLastMile(token: string, orderId: string, agentId: string): Promise<AssignmentDto> {
  return apiRequest<AssignmentDto>('/api/v1/delivery/assignments/last-mile', {
    method: 'POST',
    token,
    body: { orderId, agentId },
  });
}

export async function reassignAssignment(
  token: string,
  assignmentId: string,
  newAgentId: string,
  reason = 'Changed by hub',
): Promise<AssignmentDto> {
  return apiRequest<AssignmentDto>(`/api/v1/delivery/assignments/${assignmentId}/reassign`, {
    method: 'PATCH',
    token,
    body: { newAgentId, reason },
  });
}

export type AgentDto = {
  agentId: string;
  userId?: string;
  hubId?: string;
  hubName?: string | null;
  name: string;
  phone: string;
  status: string;
  govtIdType?: string | null;
  govtIdNumber?: string | null;
  reference1Name?: string | null;
  reference1Phone?: string | null;
  reference2Name?: string | null;
  reference2Phone?: string | null;
};

export type CreateAgentInput = {
  name: string;
  phone: string;
  password: string;
  govtIdType: 'AADHAAR' | 'VOTER_ID' | 'DRIVING_LICENSE' | 'PAN' | 'OTHER';
  govtIdNumber: string;
  reference1Name: string;
  reference1Phone: string;
  reference2Name: string;
  reference2Phone: string;
};

export async function fetchHubAgents(token: string, hubId: string): Promise<AgentDto[]> {
  const data = await apiRequest<AgentDto[]>(`/api/v1/delivery/agents?hubId=${encodeURIComponent(hubId)}`, {
    token,
  });
  return data ?? [];
}

export async function createHubAgent(token: string, body: CreateAgentInput): Promise<AgentDto> {
  return apiRequest<AgentDto>('/api/v1/delivery/agents', {
    method: 'POST',
    token,
    body,
  });
}

export async function resetHubAgentPassword(token: string, agentId: string, password: string): Promise<void> {
  await apiRequest(`/api/v1/delivery/agents/${agentId}/login-password`, {
    method: 'PUT',
    token,
    body: { password: password.trim() },
  });
}

export async function updateHubAgentStatus(
  token: string,
  agentId: string,
  status: 'ACTIVE' | 'INACTIVE',
): Promise<AgentDto> {
  return apiRequest<AgentDto>(`/api/v1/delivery/agents/${agentId}/status`, {
    method: 'PATCH',
    token,
    body: { status },
  });
}

export async function alertVendor(
  token: string,
  townId: string,
  subOrderId: string,
): Promise<{ alertId: string; status: string }> {
  return apiRequest(`/api/v1/orders/admin/sub-orders/${subOrderId}/alerts?townId=${townId}`, {
    method: 'POST',
    token,
    body: {},
  });
}

export async function markSubOrderAtHub(
  token: string,
  vendorSubOrderId: string,
  signal?: AbortSignal,
): Promise<AssignmentDto> {
  return apiRequest<AssignmentDto>(`/api/v1/delivery/sub-orders/${vendorSubOrderId}/at-hub`, {
    method: 'POST',
    token,
    signal,
    timeoutMs: 8_000,
  });
}

export type AgentRatingVm = {
  ratingId: string;
  orderId: string;
  orderNumber?: string | null;
  stars: number;
  comment?: string | null;
  createdAt?: string | null;
};

export type AgentRatingListVm = {
  averageStars: number;
  ratingCount: number;
  visibleToHub: boolean;
  items: AgentRatingVm[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

export async function listAgentRatings(
  token: string,
  agentId: string,
  page = 0,
): Promise<AgentRatingListVm> {
  const data = await apiRequest<AgentRatingListVm>(
    `/api/v1/orders/admin/delivery-agent-ratings?agentId=${encodeURIComponent(agentId)}&page=${page}&size=20`,
    { token },
  );
  return {
    averageStars: Number(data.averageStars ?? 0),
    ratingCount: Number(data.ratingCount ?? 0),
    visibleToHub: Boolean(data.visibleToHub),
    items: data.items ?? [],
    page: data.page ?? 0,
    size: data.size ?? 20,
    totalElements: data.totalElements ?? 0,
    totalPages: Math.max(data.totalPages ?? 1, 1),
  };
}
