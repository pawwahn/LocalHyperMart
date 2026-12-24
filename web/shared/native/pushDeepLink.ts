export type PushAppKind = 'BUYER' | 'VENDOR' | 'DELIVERY' | 'HUB';

/** In-app route when user taps a push notification (native only). */
export function pushDeepLinkPath(
  appKind: PushAppKind,
  eventCode: string | undefined,
  orderId?: string,
  portalRole?: string,
): string {
  const code = (eventCode ?? '').toUpperCase();

  if (appKind === 'BUYER') {
    if (orderId) {
      return `/orders/${orderId}`;
    }
    return '/alerts';
  }

  if (appKind === 'VENDOR') {
    return '/dashboard';
  }

  if (appKind === 'HUB') {
    if (code === 'VENDOR_SHOP_REJECTED' || code === 'ITEM_REMOVED_COD_REDUCED') {
      return '/hub/claims';
    }
    if (code.startsWith('TECHNICIAN_APPLICATION') || code.startsWith('HOME_SERVICE')) {
      return '/hub/home-services';
    }
    return '/hub';
  }

  if (code.startsWith('HOME_SERVICE') || portalRole === 'SERVICE_TECHNICIAN') {
    return '/tech';
  }
  if (code.startsWith('DRIVER_HIRE') || portalRole === 'HIRE_DRIVER') {
    return '/hire-driver';
  }
  return '/agent';
}