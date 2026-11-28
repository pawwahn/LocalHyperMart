import { useEffect, useState } from 'react';
import { apiRequest } from '@/shared/api/http';
import { useAuth } from '@/shared/auth/AuthContext';

const CACHE_KEY = 'hlm.vendor.hidesListings';

type MeHint = { hidesListings?: boolean; serviceName?: string | null };

function isLaundryService(name: string | null | undefined): boolean {
  return /laundry/i.test(name ?? '');
}

function isBeautyService(name: string | null | undefined): boolean {
  return /beauty|makeup|glam/i.test(name ?? '');
}

function isDiagnosticsService(name: string | null | undefined): boolean {
  return /diagnostic|lab/i.test(name ?? '');
}

function isFoodService(name: string | null | undefined): boolean {
  return /food/i.test(name ?? '');
}

export function catalogHiddenForVendor(me: MeHint | null | undefined): boolean {
  if (!me) return false;
  return (
    Boolean(me.hidesListings) ||
    isLaundryService(me.serviceName) ||
    isBeautyService(me.serviceName) ||
    isDiagnosticsService(me.serviceName) ||
    isFoodService(me.serviceName)
  );
}

export function isFoodVendor(serviceName: string | undefined): boolean {
  return isFoodService(serviceName);
}

export function isGlamVendor(serviceName: string | undefined): boolean {
  return isBeautyService(serviceName);
}

export function isLaundryVendor(serviceName: string | undefined): boolean {
  return isLaundryService(serviceName);
}

export function isDiagnosticsVendor(serviceName: string | undefined): boolean {
  return isDiagnosticsService(serviceName);
}

export const VENDOR_DESK_ROUTES = ['/laundry', '/glam', '/diagnostics', '/food'] as const;

export type VendorDeskRoute = (typeof VENDOR_DESK_ROUTES)[number];

/** At most one specialty desk (laundry / glam / diagnostics / food menu) per vendor. */
export function vendorDeskPath(serviceName: string | undefined): VendorDeskRoute | null {
  if (isFoodService(serviceName)) return '/food';
  if (isLaundryService(serviceName)) return '/laundry';
  if (isBeautyService(serviceName)) return '/glam';
  if (isDiagnosticsService(serviceName)) return '/diagnostics';
  return null;
}

function readCached(vendorId: string | undefined): boolean {
  if (!vendorId) return false;
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '') as {
      vendorId?: string;
      hides?: boolean;
      serviceName?: string;
    };
    if (parsed.vendorId !== vendorId) return false;
    return catalogHiddenForVendor({ hidesListings: parsed.hides, serviceName: parsed.serviceName });
  } catch {
    return false;
  }
}

function writeCached(vendorId: string, me: MeHint) {
  localStorage.setItem(
    CACHE_KEY,
    JSON.stringify({ vendorId, hides: catalogHiddenForVendor(me), serviceName: me.serviceName ?? '' }),
  );
}

/** True for laundry vendors: no grocery Listings or Sellers. */
export function useHidesListings(): boolean {
  const { session, updateSession } = useAuth();
  const token = session?.accessToken;
  const vendorId = session?.vendorId;
  const fromSession = catalogHiddenForVendor({
    hidesListings: session?.hidesListings,
    serviceName: session?.serviceName,
  });
  const [hidesListings, setHidesListings] = useState(() => fromSession || readCached(vendorId));

  useEffect(() => {
    const next = fromSession || readCached(vendorId);
    setHidesListings(next);
    if (!token || !vendorId) return;
    let cancelled = false;
    void apiRequest<MeHint>('/api/v1/vendors/me', { token })
      .then((me) => {
        const hides = catalogHiddenForVendor(me);
        writeCached(vendorId, me);
        updateSession({
          hidesListings: hides,
          serviceName: me.serviceName ?? session?.serviceName,
        });
        if (!cancelled) setHidesListings(hides);
      })
      .catch(() => {
        if (!cancelled) setHidesListings(fromSession || readCached(vendorId));
      });
    return () => {
      cancelled = true;
    };
  }, [token, vendorId, fromSession, session?.serviceName, updateSession]);

  return hidesListings;
}
