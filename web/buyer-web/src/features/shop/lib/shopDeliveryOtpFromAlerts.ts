import { apiRequest } from '@/shared/api/http';
import { listMyNotifications } from '@/features/shop/api/notificationsApi';

/** Parse OTP from notification text (order numbers like AP-171126-0001 contain false 6-digit runs). */
export function extractDeliveryOtpFromNotificationBody(body: string): string | null {
  const trimmed = body.trim();
  const labeled = trimmed.match(/(?:Share\s+)?OTP\s+(\d{6})\b/i);
  if (labeled) return labeled[1];
  const runs = [...trimmed.matchAll(/\b(\d{6})\b/g)];
  if (runs.length === 0) return null;
  return runs[runs.length - 1][1];
}

/** Latest delivery OTP from buyer alerts / push log (OUT_FOR_DELIVERY). */
export async function fetchLatestDeliveryOtpForOrder(
  token: string,
  orderId: string,
): Promise<string | null> {
  try {
    const data = await apiRequest<{ otp?: string | null }>(
      `/api/v1/delivery/orders/${encodeURIComponent(orderId)}/buyer-delivery-otp`,
      { token },
    );
    const fromApi = (data?.otp ?? '').trim();
    if (fromApi) return fromApi;
  } catch {
    // Fall back to notifications when API unavailable or prod random OTP path.
  }
  const rows = await listMyNotifications(token, 80);
  for (const row of rows) {
    if (row.eventCode !== 'OUT_FOR_DELIVERY' || row.orderId !== orderId || !row.body) continue;
    const otp = extractDeliveryOtpFromNotificationBody(row.body);
    if (otp) return otp;
  }
  return null;
}