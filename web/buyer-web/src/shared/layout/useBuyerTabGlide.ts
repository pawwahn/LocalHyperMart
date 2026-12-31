import { useCallback, useLayoutEffect, useState, type RefObject } from 'react';

export type BuyerTabId = 'home' | 'categories' | 'cart' | 'services' | 'wallet' | 'more';

type Glide = { left: number; width: number; ready: boolean };

export function useBuyerTabGlide(navRef: RefObject<HTMLElement | null>, activeId: BuyerTabId): Glide {
  const [glide, setGlide] = useState<Glide>({ left: 0, width: 0, ready: false });

  const measure = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const el = nav.querySelector<HTMLElement>(`[data-hlm-tab-id="${activeId}"]`);
    if (!el) {
      setGlide((g) => (g.ready ? { ...g, ready: false } : g));
      return;
    }
    const nr = nav.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    setGlide({
      left: er.left - nr.left + nav.scrollLeft,
      width: er.width,
      ready: true,
    });
  }, [activeId, navRef]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(nav);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure, navRef]);

  return glide;
}

export function resolveBuyerActiveTabId(input: {
  pathname: string;
  homeTabTo: string;
  categoriesTabTo: string;
  servicesSheetOpen: boolean;
  onServiceRoute: boolean;
  showServicesTab: boolean;
}): BuyerTabId {
  const { pathname, homeTabTo, categoriesTabTo, servicesSheetOpen, onServiceRoute, showServicesTab } = input;
  if (pathname === '/cart' || pathname.startsWith('/cart/')) return 'cart';
  if (pathname === '/wallet' || pathname.startsWith('/wallet/')) return 'wallet';
  if (pathname === '/more' || pathname.startsWith('/more/')) return 'more';
  if (pathname === '/categories' || pathname === categoriesTabTo) return 'categories';
  if (showServicesTab && (servicesSheetOpen || onServiceRoute)) return 'services';
  if (pathname === '/' || pathname === '/shop' || pathname === homeTabTo || pathname.startsWith(`${homeTabTo}/`)) {
    return 'home';
  }
  return 'home';
}