import { listMyNotifications } from '@/features/shop/api/notificationsApi';

/** Latest delivery OTP from buyer alerts / push log (OUT_FOR_DELIVERY). */
export async function fetchLatestDeliveryOtpForOrder(
  token: string,
  orderId: string,
): Promise<string | null> {
  const rows = await listMyNotifications(token, 80);
  for (const row of rows) {
    if (row.eventCode !== 'OUT_FOR_DELIVERY' || row.orderId !== orderId || !row.body) continue;
    const match = row.body.match(/\b(\d{6})\b/);
    if (match) return match[1];
  }
  return null;
}