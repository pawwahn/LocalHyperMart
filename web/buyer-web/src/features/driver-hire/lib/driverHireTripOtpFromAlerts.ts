import { listMyNotifications } from '@/features/shop/api/notificationsApi';

export type DriverHireTripOtpEvent = 'DRIVER_HIRE_TRIP_OTP' | 'DRIVER_HIRE_TRIP_COMPLETE_OTP';

/** Latest trip OTP for this booking from buyer notification feed. */
export async function fetchLatestTripOtpForOrder(
  token: string,
  orderId: string,
  eventCode: DriverHireTripOtpEvent = 'DRIVER_HIRE_TRIP_OTP',
): Promise<string | null> {
  const rows = await listMyNotifications(token, 60);
  for (const row of rows) {
    if (row.eventCode !== eventCode || row.orderId !== orderId || !row.body) continue;
    const match = row.body.match(/\b(\d{6})\b/);
    if (match) return match[1];
  }
  return null;
}