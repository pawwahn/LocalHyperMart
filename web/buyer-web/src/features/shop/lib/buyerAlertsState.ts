import type { BuyerNotificationDto } from '../api/notificationsApi';
import type { HomeServiceOrder } from '@/features/home-services/api/homeServicesApi';

const GLOBAL_SEEN_KEY = 'hlm.buyer.alerts.globalSeenAt';
const ORDER_SEEN_KEY = 'hlm.buyer.alerts.orderSeenAt';

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function readAlertsGlobalSeenAt(): number {
  const raw = localStorage.getItem(GLOBAL_SEEN_KEY);
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export function markAlertsGlobalSeenAt(at = Date.now()) {
  localStorage.setItem(GLOBAL_SEEN_KEY, new Date(at).toISOString());
}

export function readOrderAlertsSeenAt(orderId: string): number {
  const map = readJson<Record<string, string>>(ORDER_SEEN_KEY) ?? {};
  const raw = map[orderId];
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export function markOrderAlertsSeen(orderId: string, at = Date.now()) {
  const map = readJson<Record<string, string>>(ORDER_SEEN_KEY) ?? {};
  map[orderId] = new Date(at).toISOString();
  localStorage.setItem(ORDER_SEEN_KEY, JSON.stringify(map));
}

/**
 * Shopper Alerts is grocery / glam / laundry / diagnostics / home-service / hire-driver
 * for this buyer. Hub and technician staff events share the same phone inbox when the
 * account also has HUB_ADMIN or SERVICE_TECHNICIAN — keep those off this screen.
 */
export function isBuyerFacingAlert(eventCode?: string | null): boolean {
  const code = (eventCode ?? '').trim().toUpperCase();
  if (!code) return false;
  if (code === 'TECHNICIAN_APPLICATION' || code.startsWith('TECHNICIAN_APPLICATION')) return false;
  if (code === 'HOME_SERVICE_INVITE' || code.startsWith('HOME_SERVICE_INVITE')) return false;
  if (code.startsWith('AGENT_') || code.startsWith('DELIVERY_') || code.startsWith('VENDOR_')) return false;
  if (code.startsWith('HUB_')) return false;
  if (code.startsWith('DRIVER_HIRE_REQUEST') || code.startsWith('DRIVER_HIRE_ACCEPTED_OTHER')) return false;
  return true;
}

/** One row per status event — prefer PUSH over duplicate SMS. */
export function dedupeBuyerInbox(items: BuyerNotificationDto[]): BuyerNotificationDto[] {
  const byKey = new Map<string, BuyerNotificationDto>();
  for (const n of items) {
    if (!isBuyerFacingAlert(n.eventCode)) continue;
    const channel = n.channel.toUpperCase();
    if (channel !== 'PUSH' && channel !== 'SMS') continue;
    const at = new Date(n.createdAt).getTime();
    const bucket = Number.isNaN(at) ? n.id : Math.floor(at / 1000);
    const key = `${n.orderId ?? n.id}:${n.eventCode}:${bucket}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, n);
      continue;
    }
    if (channel === 'PUSH' && existing.channel.toUpperCase() !== 'PUSH') {
      byKey.set(key, n);
    }
  }
  return [...byKey.values()].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function notificationCreatedMs(n: BuyerNotificationDto): number {
  const t = new Date(n.createdAt).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export function isNotificationUnread(n: BuyerNotificationDto, globalSeenAt: number): boolean {
  const at = notificationCreatedMs(n);
  if (at <= 0) return false;
  const orderSeen = n.orderId ? readOrderAlertsSeenAt(n.orderId) : 0;
  const seenAt = Math.max(globalSeenAt, orderSeen);
  return at > seenAt;
}

export function buyerOrderPath(orderId: string, body?: string | null): string {
  const text = body ?? '';
  const head = text.split('·')[0]?.trim().toLowerCase() ?? '';
  if (head.startsWith('diagnostics')) return `/diagnostics/orders/${orderId}`;
  if (head.startsWith('laundry')) return `/laundry/orders/${orderId}`;
  if (head.startsWith('beauty') || head.startsWith('glam')) return `/beauty/orders/${orderId}`;
  if (isHomeServiceAlertBody(text)) return `/services/orders/${orderId}`;
  return `/orders/${orderId}`;
}

export function isHomeServiceAlertBody(body?: string | null): boolean {
  const text = (body ?? '').trim();
  if (!text) return false;
  const head = text.split('·')[0]?.trim().toLowerCase() ?? '';
  if (head.startsWith('home services') || head.startsWith('instaassist') || head.startsWith('koya home')) {
    return true;
  }
  return /\bHS\d{10}\b/i.test(text);
}

export function homeServiceBookingToAlert(order: HomeServiceOrder): BuyerNotificationDto {
  const total = Number(order.buyerPayable ?? 0).toFixed(2);
  const searching = order.status === 'SEARCHING' || order.status === 'AWAITING_PAYMENT';
  return {
    id: `hs-booking-${order.id}`,
    orderId: order.id,
    eventCode: searching ? 'ORDER_PLACED' : 'ORDER_STATUS_UPDATED',
    channel: 'PUSH',
    body: `Home services · ${order.orderNumber}: ${order.statusLabel}. ${order.subJobName}. Total Rs ${total}.`,
    status: 'DELIVERED',
    createdAt: order.placedAt,
  };
}

/** Inbox is notification-log based; surface home-service bookings that never got a push row. */
export function mergeHomeServiceBookingAlerts(
  inbox: BuyerNotificationDto[],
  bookings: HomeServiceOrder[],
): BuyerNotificationDto[] {
  const known = new Set(inbox.map((n) => n.orderId).filter((id): id is string => Boolean(id)));
  const extra = bookings.filter((b) => !known.has(b.id)).map(homeServiceBookingToAlert);
  if (extra.length === 0) return inbox;
  return [...inbox, ...extra].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}
