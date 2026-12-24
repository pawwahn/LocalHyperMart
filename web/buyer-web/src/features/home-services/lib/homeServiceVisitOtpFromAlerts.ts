import { listMyNotifications } from '@/features/shop/api/notificationsApi';

export type HomeServiceVisitOtpEvent =
  | 'HOME_SERVICE_VISIT_START_OTP'
  | 'HOME_SERVICE_VISIT_END_OTP';

export async function fetchLatestHomeServiceVisitOtp(
  token: string,
  orderId: string,
  eventCode: HomeServiceVisitOtpEvent,
): Promise<string | null> {
  const rows = await listMyNotifications(token, 60);
  for (const row of rows) {
    if (row.eventCode !== eventCode || row.orderId !== orderId || !row.body) continue;
    const match = row.body.match(/\b(\d{4})\b/);
    if (match) return match[1];
  }
  return null;
}