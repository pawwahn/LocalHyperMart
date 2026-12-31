import { apiRequest } from '@/shared/api/http';

export type HomeServiceOption = {
  group: string;
  groupLabel: string;
  code: string;
  name: string;
  price: number;
  priceMode: string;
  enabled: boolean;
};

export type HomeServiceRateCardLine = {
  code: string;
  name: string;
  kind: string;
  price: number;
  enabled: boolean;
};

export type HomeServiceSubJob = {
  code: string;
  name: string;
  pricingKind: string;
  defaultPrice: number;
  startsAt?: number;
  durationMinutes: number;
  enabled: boolean;
  options?: HomeServiceOption[];
  rateCard?: HomeServiceRateCardLine[];
};

export type HomeServiceCategory = {
  code: string;
  name: string;
  skillCode: string;
  subJobs: HomeServiceSubJob[];
};

export type HomeServiceOrder = {
  id: string;
  orderNumber: string;
  townId: string;
  categoryCode: string;
  subJobCode: string;
  subJobName: string;
  pricingKind: string;
  skillCode: string;
  status: string;
  statusLabel: string;
  paymentMethod: string;
  paymentStatus: string;
  visitOrFixedAmount: number;
  labourAmount?: number;
  partsAmount?: number;
  platformFeeAmount?: number;
  bookingFeeAmount?: number;
  buyerCommissionPercent?: number;
  buyerCommissionAmount?: number;
  codFee?: number | null;
  amountCollected?: number;
  buyerPayable?: number;
  walletAppliedAmount?: number;
  onlineAmountDue?: number;
  visitCashAtDoor?: boolean;
  cashDueAtVisit?: number;
  labourCommissionPercent?: number;
  labourCommissionAmount?: number;
  addressText: string;
  contactName?: string | null;
  contactPhone?: string | null;
  slotStart?: string | null;
  slotEnd?: string | null;
  canRealertHelpers?: boolean;
  realertHelpersAvailableAt?: string | null;
  noTechnicianRefundToWallet?: boolean;
  searchExhausted?: boolean;
  noTechnicianRefundCredited?: boolean;
  canRefundNoTechnicianToWallet?: boolean;
  technicianUserId?: string | null;
  technicianDisplayName?: string | null;
  technicianPhone?: string | null;
  technicianDisplayRating?: number | null;
  technicianRatingCount?: number | null;
  myRatingStars?: number | null;
  myRatingComment?: string | null;
  canRateBooking?: boolean;
  freeCancelBeforeTravel?: boolean;
  placedAt: string;
  assignedAt?: string | null;
  enRouteAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  buyerWorkNote?: string | null;
  startOtpRequested?: boolean;
  completeOtpRequested?: boolean;
  startOtpRequestedAt?: string | null;
  completeOtpRequestedAt?: string | null;
  timeline?: Array<{ code: string; label: string; at: string }>;
  payment?: {
    paymentId?: string;
    checkout?: {
      keyId?: string | null;
      gatewayOrderId: string;
      amountPaise: number;
      currency: string;
      name: string;
      description?: string | null;
    };
  };
};

export async function fetchHomeServicesCatalog(token: string, townId: string) {
  return apiRequest<HomeServiceCategory[]>(
    `/api/v1/orders/home-services/catalog?townId=${encodeURIComponent(townId)}`,
    { token },
  );
}

export async function placeHomeServiceOrder(
  token: string,
  body: {
    townId: string;
    subJobCode: string;
    addressId: string;
    slotStart: string;
    slotEnd: string;
    paymentMethod: string;
    paymentGateway?: string;
    contactPhone?: string;
    optionCodes?: string[];
    useWallet?: boolean;
    noTechnicianRefundToWalletAck?: boolean;
    buyerWorkNote?: string;
  },
): Promise<HomeServiceOrder> {
  return apiRequest<HomeServiceOrder>('/api/v1/orders/home-services', {
    method: 'POST',
    token,
    body,
  });
}

export async function fetchHomeServiceOrders(token: string, townId: string) {
  return apiRequest<HomeServiceOrder[]>(
    `/api/v1/orders/home-services?townId=${encodeURIComponent(townId)}`,
    { token },
  );
}

export async function fetchHomeServiceOrder(token: string, orderId: string) {
  return apiRequest<HomeServiceOrder>(`/api/v1/orders/home-services/${orderId}`, { token });
}

export async function realertHomeServiceHelpers(token: string, orderId: string) {
  return apiRequest<HomeServiceOrder>(`/api/v1/orders/home-services/${orderId}/realert-helpers`, {
    method: 'POST',
    token,
    body: {},
  });
}

export async function refundHomeServiceNoTechnicianWallet(token: string, orderId: string) {
  return apiRequest<HomeServiceOrder>(
    `/api/v1/orders/home-services/${orderId}/refund-no-technician-wallet`,
    { method: 'POST', token, body: {} },
  );
}

export async function syncHomeServicePayment(token: string, orderId: string) {
  return apiRequest<HomeServiceOrder>(`/api/v1/orders/home-services/${orderId}/payments/sync`, {
    method: 'POST',
    token,
    body: {},
  });
}

export async function retryHomeServicePayment(token: string, orderId: string, gateway?: string) {
  const q = gateway ? `?gateway=${encodeURIComponent(gateway)}` : '';
  return apiRequest<NonNullable<HomeServiceOrder['payment']>>(
    `/api/v1/orders/home-services/${orderId}/payments/retry${q}`,
    { method: 'POST', token, body: {} },
  );
}

export async function requestHomeServiceStartOtp(token: string, orderId: string) {
  return apiRequest<HomeServiceOrder>(`/api/v1/orders/home-services/${orderId}/otp/request-start`, {
    method: 'POST',
    token,
    body: {},
  });
}

export async function requestHomeServiceCompleteOtp(token: string, orderId: string) {
  return apiRequest<HomeServiceOrder>(`/api/v1/orders/home-services/${orderId}/otp/request-complete`, {
    method: 'POST',
    token,
    body: {},
  });
}

export async function rateHomeServiceBooking(
  token: string,
  orderId: string,
  body: { stars: number; comment?: string },
) {
  return apiRequest<HomeServiceOrder>(`/api/v1/orders/home-services/${orderId}/rating`, {
    method: 'POST',
    token,
    body,
  });
}
