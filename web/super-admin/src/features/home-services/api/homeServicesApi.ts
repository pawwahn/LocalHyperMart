import { apiRequest } from '@/shared/api/http';

export type PlatformHomeServicesSettings = {
  homeServicesMasterEnabled: boolean;
  servicesCodEnabled: boolean;
  servicesUpiEnabled: boolean;
  servicesPlatformFeeFlat: number;
  servicesBookingFeeFlat: number;
  servicesCodSurchargeAmount: number;
  servicesFreeCancelBeforeTravel: boolean;
  hubWalkInEnabled: boolean;
  femaleHelperEnabled: boolean;
  warrantyDays: number;
  labourCommissionPercent: number;
  instaAssistBuyerCommissionPercent: number;
  instaAssistLabourCommissionPercent: number;
  hubTechnicianApprovalEnabled?: boolean;
  inviteRingMinutes?: number;
};

export const HOME_SERVICE_SKILLS = [
  { code: 'INSTA_ASSIST', label: 'InstaAssist' },
  { code: 'AC', label: 'AC' },
  { code: 'REFRIGERATOR', label: 'Fridge' },
  { code: 'WASHING_MACHINE', label: 'Washing machine' },
  { code: 'TV', label: 'TV' },
] as const;

export type HomeServiceSkillCode = (typeof HOME_SERVICE_SKILLS)[number]['code'];

export const UPI_APPS = [
  { code: 'PAYTM', label: 'Paytm' },
  { code: 'GPAY', label: 'GPay' },
  { code: 'PHONEPE', label: 'PhonePe' },
] as const;

export type UpiAppCode = (typeof UPI_APPS)[number]['code'];

export type ServiceTechnicianProfile = {
  id: string;
  userId: string;
  townId: string;
  phone?: string | null;
  displayName: string;
  aadhaarMasked?: string | null;
  aadhaarNumber?: string | null;
  bankAccountMasked?: string | null;
  bankAccount?: string | null;
  ifsc?: string | null;
  upiPhone?: string | null;
  upiApps?: string[] | null;
  approvalStatus: string;
  rejectionReason?: string | null;
  appliedVia?: string | null;
  addressText?: string | null;
  lastModeratedByRole?: string | null;
  onlineStatus: boolean;
  skills: string[];
  updatedAt?: string | null;
};

export type CreateServiceTechnicianInput = {
  phone: string;
  password?: string;
  townId: string;
  displayName: string;
  skills: string[];
  aadhaarNumber: string;
  bankAccount?: string;
  ifsc?: string;
  upiPhone?: string;
  upiApps?: string[];
};

export async function getPlatformHomeServicesSettings(token: string) {
  return apiRequest<PlatformHomeServicesSettings | null>('/api/v1/admin/home-services/settings', { token });
}

export async function savePlatformHomeServicesSettings(
  token: string,
  body: Partial<PlatformHomeServicesSettings>,
): Promise<PlatformHomeServicesSettings> {
  return apiRequest<PlatformHomeServicesSettings>('/api/v1/admin/home-services/settings', {
    method: 'PUT',
    token,
    body,
  });
}

export type CatalogPriceItem = {
  code: string;
  price?: number;
  enabled?: boolean;
  inherit?: boolean;
};

export type HomeServiceCatalogOption = {
  group: string;
  groupLabel: string;
  code: string;
  name: string;
  price: number;
  priceMode: string;
  enabled: boolean;
  appPrice?: number;
  townPrice?: number | null;
  priceSource?: string;
};

export type HomeServiceRateCardLine = {
  code: string;
  name: string;
  kind: string;
  price: number;
  enabled: boolean;
  appPrice?: number;
  townPrice?: number | null;
  priceSource?: string;
};

export type HomeServiceCatalogJob = {
  code: string;
  name: string;
  pricingKind: string;
  defaultPrice: number;
  startsAt?: number;
  durationMinutes: number;
  enabled: boolean;
  appPrice?: number;
  townPrice?: number | null;
  priceSource?: string;
  options?: HomeServiceCatalogOption[];
  rateCard?: HomeServiceRateCardLine[];
};

export type HomeServiceCatalogCategory = {
  code: string;
  name: string;
  skillCode: string;
  enabled: boolean;
  subJobs: HomeServiceCatalogJob[];
};

export type HomeServiceCatalogResponse = {
  townId?: string | null;
  categories: HomeServiceCatalogCategory[];
};

export async function getHomeServicesCatalog(token: string, townId?: string) {
  const path = townId
    ? `/api/v1/admin/home-services/towns/${encodeURIComponent(townId)}/catalog`
    : '/api/v1/admin/home-services/catalog';
  return apiRequest<HomeServiceCatalogResponse>(path, { token });
}

export async function saveHomeServicesCatalog(
  token: string,
  items: CatalogPriceItem[],
  townId?: string,
) {
  const path = townId
    ? `/api/v1/admin/home-services/towns/${encodeURIComponent(townId)}/catalog`
    : '/api/v1/admin/home-services/catalog';
  return apiRequest<HomeServiceCatalogResponse>(path, {
    method: 'PUT',
    token,
    body: { items },
  });
}

export async function addHomeServiceCategory(token: string, name: string, skillCode = 'INSTA_ASSIST') {
  return apiRequest<HomeServiceCatalogResponse>('/api/v1/admin/home-services/catalog/categories', {
    method: 'POST',
    token,
    body: { name, skillCode },
  });
}

export async function addHomeServiceJob(
  token: string,
  body: { categoryCode: string; name: string; price: number; durationMinutes: number },
) {
  return apiRequest<HomeServiceCatalogResponse>('/api/v1/admin/home-services/catalog/jobs', {
    method: 'POST',
    token,
    body,
  });
}

export async function addHomeServiceOption(token: string, jobCode: string, name: string, price: number) {
  return apiRequest<HomeServiceCatalogResponse>(
    `/api/v1/admin/home-services/catalog/jobs/${encodeURIComponent(jobCode)}/options`,
    {
      method: 'POST',
      token,
      body: { name, price },
    },
  );
}

export async function addHomeServiceRateLine(
  token: string,
  jobCode: string,
  name: string,
  price: number,
  kind: 'LABOUR' | 'PARTS',
) {
  return apiRequest<HomeServiceCatalogResponse>(
    `/api/v1/admin/home-services/catalog/jobs/${encodeURIComponent(jobCode)}/rate-card`,
    {
      method: 'POST',
      token,
      body: { name, price, kind },
    },
  );
}

export async function deleteHomeServiceRow(token: string, code: string) {
  return apiRequest<HomeServiceCatalogResponse>(
    `/api/v1/admin/home-services/catalog/rows/${encodeURIComponent(code)}`,
    { method: 'DELETE', token },
  );
}

export async function listServiceTechnicians(token: string, townId?: string) {
  const q = townId ? `?townId=${encodeURIComponent(townId)}` : '';
  return apiRequest<ServiceTechnicianProfile[]>(`/api/v1/admin/service-technicians${q}`, { token });
}

export type HomeServiceWorkforceMetrics = {
  from: string;
  to: string;
  summary: {
    completedInRange: number;
    instaAssistCompletedInRange: number;
    applianceCompletedInRange: number;
  };
  rows: Array<{
    technicianUserId: string;
    completedInRange: number;
    instaAssistCompletedInRange: number;
    applianceCompletedInRange: number;
    lifetimeCompleted: number;
  }>;
};

export async function fetchHomeServiceWorkforceMetrics(
  token: string,
  query: { townId: string; from: string; to: string },
) {
  const q = new URLSearchParams({
    townId: query.townId,
    from: query.from,
    to: query.to,
  });
  return apiRequest<HomeServiceWorkforceMetrics>(
    `/api/v1/orders/admin/home-services/workforce-metrics?${q}`,
    { token },
  );
}

export async function createServiceTechnician(token: string, body: CreateServiceTechnicianInput) {
  return apiRequest<ServiceTechnicianProfile>('/api/v1/admin/service-technicians', {
    method: 'POST',
    token,
    body,
  });
}

export async function updateServiceTechnician(
  token: string,
  profileId: string,
  body: {
    displayName?: string;
    phone?: string;
    townId?: string;
    addressText?: string;
    skills?: string[];
    aadhaarNumber?: string;
    bankAccount?: string;
    ifsc?: string;
    upiPhone?: string;
    upiApps?: string[];
  },
) {
  return apiRequest<ServiceTechnicianProfile>(`/api/v1/admin/service-technicians/${profileId}`, {
    method: 'PATCH',
    token,
    body,
  });
}

export async function moderateServiceTechnician(
  token: string,
  profileId: string,
  approvalStatus: 'APPROVED' | 'REJECTED',
  rejectionReason?: string,
) {
  return apiRequest<ServiceTechnicianProfile>(`/api/v1/admin/service-technicians/${profileId}/approval`, {
    method: 'PATCH',
    token,
    body: { approvalStatus, comment: rejectionReason, rejectionReason },
  });
}
