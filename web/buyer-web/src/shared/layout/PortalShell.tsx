import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { HeaderIconButton } from '@hlm-theme';
import { useAuth } from '@/shared/auth/AuthContext';
import { useBuyerDisplayName } from '@/features/auth/hooks/useBuyerProfile';
import { useTown } from '@/shared/town/TownContext';
import { StickyCartBar } from '@/features/shop/components/StickyCartBar';
import { useShop } from '@/features/shop/hooks/useShop';
import { AdSlot } from '@/features/ads/components/AdSlot';
import { TownPickerSheet } from '@/features/towns/components/TownPickerSheet';
import { APP_NAME } from '@/shared/brand';
import { IconBell, IconChevronDown, IconPin, IconRefresh } from '@/shared/ui/ChromeIcons';
import {
  IconBasket,
  IconGrid,
  IconHome,
  IconMore,
  IconServices,
  IconWallet,
} from '@/features/shop/components/NavIcons';
import { foodCartLandingPath } from '@/features/food/lib/foodCartLanding';
import { buildShopServiceBanners } from '@/features/shop/config/shopServiceBanners';
import { ServicesPickerSheet } from '@/features/shop/components/ServicesPickerSheet';
import { useBuyerAlerts } from '@/features/shop/hooks/useBuyerAlerts';
import { AccountRoleSwitch } from '@/features/auth/components/AccountRoleSwitch';
import {
  resolveBuyerActiveTabId,
  useBuyerTabGlide,
  type BuyerTabId,
} from '@/shared/layout/useBuyerTabGlide';

type Props = {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  onRefresh?: () => void | Promise<void>;
  cartCount?: number;
  cartTotalLabel?: string;
  showDeliveryBanner?: boolean;
  /** Town “Deliver to” control — keep on shop/cart; hide on order history. */
  showTownPicker?: boolean;
  showStickyCart?: boolean;
  hideTitle?: boolean;
  /** Shop home: location + search chrome, no brand lockup. */
  shopChrome?: boolean;
  footerSlot?: ReactNode;
  shellClassName?: string;
  shellStyle?: CSSProperties;
};

export function PortalShell({
  title,
  subtitle,
  children,
  onRefresh,
  cartCount,
  cartTotalLabel,
  showDeliveryBanner = true,
  showTownPicker = true,
  showStickyCart = true,
  hideTitle = false,
  shopChrome = false,
  footerSlot,
  shellClassName,
  shellStyle,
}: Props) {
  const { session, logout } = useAuth();
  const buyerName = useBuyerDisplayName();
  const {
    townLabel,
    openPicker,
    deliveryWindowLabel,
    laundryEnabled,
    laundryReady,
    beautyEnabled,
    beautyReady,
    diagnosticsEnabled,
    diagnosticsReady,
    homeServicesEnabled,
    homeServicesReady,
    foodDeliveryEnabled,
    foodDeliveryReady,
    driverHireEnabled,
    driverHireReady,
    groceryEnabled,
    groceryReady,
  } = useTown();
  const { cart, foodBasketActive } = useShop();
  const townServicesReady =
    laundryReady &&
    beautyReady &&
    diagnosticsReady &&
    homeServicesReady &&
    foodDeliveryReady &&
    driverHireReady &&
    groceryReady;
  const townServices = useMemo(() => {
    const banners = buildShopServiceBanners({
      groceryEnabled,
      beautyEnabled,
      laundryEnabled,
      diagnosticsEnabled,
      homeServicesEnabled,
      foodDeliveryEnabled,
      driverHireEnabled,
    });
    if (cart?.foodCart || foodBasketActive) {
      return banners.filter((b) => b.id === 'food');
    }
    return banners;
  }, [
    groceryEnabled,
    beautyEnabled,
    laundryEnabled,
    diagnosticsEnabled,
    homeServicesEnabled,
    foodDeliveryEnabled,
    driverHireEnabled,
    cart?.foodCart,
    foodBasketActive,
  ]);
  const foodLanding = foodCartLandingPath(cart, foodBasketActive);
  const homeTabTo = foodLanding ?? '/shop';
  const categoriesTabTo = foodLanding ?? '/categories';
  const showServicesTab = townServicesReady && townServices.length > 0;
  const tabCount = 5 + (showServicesTab ? 1 : 0);
  const [servicesSheetOpen, setServicesSheetOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const onServiceRoute =
    location.pathname.startsWith('/beauty') ||
    location.pathname.startsWith('/laundry') ||
    location.pathname.startsWith('/diagnostics') ||
    location.pathname.startsWith('/food');
  useEffect(() => {
    setServicesSheetOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!foodLanding) return;
    if (location.pathname === '/shop' || location.pathname === '/categories') {
      navigate(foodLanding, { replace: true });
    }
  }, [foodLanding, location.pathname, navigate]);
  const onCart = location.pathname.startsWith('/cart');
  const resolvedCount = cartCount ?? cart?.itemCount ?? 0;
  const resolvedTotal = cartTotalLabel ?? cart?.payableLabel;
  const showFloatingCart = showStickyCart && !onCart && resolvedCount > 0;
  const hasFooter = Boolean(footerSlot);
  const [refreshing, setRefreshing] = useState(false);
  const { unreadCount } = useBuyerAlerts();

  async function handleRefresh() {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  const shellRef = useRef<HTMLDivElement>(null);
  const shellClass = ['hlm-buyer-shell', shellClassName].filter(Boolean).join(' ');

  /** Sticky search `top` must match shop header height or Chrome inserts a blank band above search. */
  useEffect(() => {
    if (!shopChrome) return;
    const shell = shellRef.current;
    if (!shell) return;
    const header = shell.querySelector('header');
    if (!header) return;
    const sync = () => {
      const h = header.getBoundingClientRect().height;
      shell.style.setProperty('--hlm-shop-sticky-top', `calc(env(safe-area-inset-top, 0px) + ${h}px)`);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(header);
    window.addEventListener('resize', sync);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [shopChrome, townLabel, session, buyerName, deliveryWindowLabel]);

  const activeTabId = resolveBuyerActiveTabId({
    pathname: location.pathname,
    homeTabTo,
    categoriesTabTo,
    servicesSheetOpen,
    onServiceRoute,
    showServicesTab,
  });
  const tabNavRef = useRef<HTMLElement>(null);
  const tabGlide = useBuyerTabGlide(tabNavRef, activeTabId);

  useEffect(() => {
    if (!shopChrome) return;
    const shell = shellRef.current;
    if (!shell) return;
    const onScroll = () => {
      shell.classList.toggle('hlm-shop-header-compact', window.scrollY > 28);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [shopChrome, location.pathname]);

  return (
    <div
      ref={shellRef}
      className={shellClass}
      style={{
        ...styles.page,
        ...shellStyle,
        paddingBottom: showFloatingCart
          ? 'calc(var(--tabbar-h) + var(--sticky-cart-h) + env(safe-area-inset-bottom, 0px) + 0.4rem)'
          : hasFooter
            ? 'calc(var(--tabbar-h) + var(--glam-dock-h, 12.5rem) + env(safe-area-inset-bottom, 0px) + 0.75rem)'
            : 'calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px) + 0.75rem)',
      }}
    >
      <TownPickerSheet />
      <ServicesPickerSheet
        open={servicesSheetOpen}
        services={townServices}
        onClose={() => setServicesSheetOpen(false)}
      />
      <header style={shopChrome ? styles.headerShop : styles.header}>
        {shopChrome || onServiceRoute ? null : (
          <div style={styles.brandRow}>
            <div style={styles.brandLockup}>
              <p style={styles.brandMark}>{APP_NAME}</p>
              <span className="hlm-brand-tagline" style={styles.brandTagline}>
                <span style={styles.brandDash} aria-hidden>
                  —
                </span>
                Supporting your home town
              </span>
            </div>
            <div style={styles.headerActions}>
              {session ? (
                <HeaderIconButton
                  label={unreadCount > 0 ? `Order alerts, ${unreadCount} new` : 'Order alerts'}
                  onClick={() => navigate('/alerts')}
                  style={styles.headerIcon}
                >
                  <AlertBell unreadCount={unreadCount} />
                </HeaderIconButton>
              ) : null}
              {onRefresh ? (
                <HeaderIconButton
                  label={refreshing ? 'Refreshing…' : 'Refresh'}
                  onClick={() => void handleRefresh()}
                  disabled={refreshing}
                  style={{
                    ...styles.headerIcon,
                    ...(refreshing ? { opacity: 0.65 } : null),
                  }}
                >
                  <IconRefresh spinning={refreshing} />
                </HeaderIconButton>
              ) : null}
              {session ? (
                <HeaderIconButton label="Sign out" onClick={logout} style={styles.headerIcon}>
                  <span style={{ fontSize: '0.58rem', fontWeight: 800, letterSpacing: '0.02em' }}>OUT</span>
                </HeaderIconButton>
              ) : (
                <Link to="/login" style={styles.signIn}>
                  Login
                </Link>
              )}
            </div>
          </div>
        )}

        {showTownPicker ? (
          shopChrome ? (
            <div className="hlm-shop-chrome-card" style={styles.shopHeaderCard}>
              <div style={styles.shopHeaderRow}>
                <button
                  type="button"
                  style={styles.shopLocationBtn}
                  aria-label={`Change town. Currently ${townLabel}`}
                  title="Tap to change town"
                  onClick={openPicker}
                >
                  <span style={styles.shopLocPin} aria-hidden>
                    <IconPin style={{ width: 18, height: 18, color: 'var(--accent)' }} />
                  </span>
                  <span style={styles.shopLocCopy}>
                    <span style={styles.shopLocMeta}>
                      <span style={styles.shopEtaPill}>{deliveryWindowLabel || 'Today'}</span>
                      {session && buyerName ? (
                        <span style={styles.shopHiName}>Hi, {buyerName}</span>
                      ) : (
                        <span style={styles.shopHiName}>Your home town</span>
                      )}
                    </span>
                    <span className="hlm-shop-loc-title" style={styles.shopLocTitle}>
                      {townLabel}
                      <IconChevronDown style={{ color: 'var(--text-muted)' }} />
                    </span>
                  </span>
                </button>
                <div style={styles.shopHeaderActions}>
                  {session ? (
                    <>
                      <HeaderIconButton
                        label={unreadCount > 0 ? `Order alerts, ${unreadCount} new` : 'Order alerts'}
                        onClick={() => navigate('/alerts')}
                        style={styles.shopIconBtn}
                      >
                        <AlertBell unreadCount={unreadCount} />
                      </HeaderIconButton>
                      <button
                        type="button"
                        style={styles.shopAvatar}
                        aria-label="Account and settings"
                        onClick={() => navigate('/more')}
                      >
                        {(buyerName || 'U').charAt(0).toUpperCase()}
                      </button>
                    </>
                  ) : (
                    <Link to="/login" style={styles.shopLoginBtn}>
                      Login
                    </Link>
                  )}
                </div>
              </div>
              <div style={styles.shopLocalRow}>
                <p style={styles.shopLocalLine}>Orders stay in {townLabel} — local shops, local delivery.</p>
                {session ? <AccountRoleSwitch compact /> : null}
              </div>
            </div>
          ) : (
            <div>
              <button
                type="button"
                style={styles.locationBtn}
                aria-label={`Change town. Currently ${townLabel}`}
                title="Tap to change town"
                onClick={openPicker}
              >
                <span style={styles.pin} aria-hidden>
                  <IconPin style={{ width: 16, height: 16, color: 'var(--accent)' }} />
                </span>
                <span style={styles.locationCopy}>
                  <span style={styles.locationEyebrow}>Deliver to </span>
                  <span style={styles.locationValue}>
                    {townLabel}
                    <IconChevronDown style={{ color: 'var(--text-muted)' }} />
                  </span>
                </span>
              </button>
            </div>
          )
        ) : null}
      </header>

      {showDeliveryBanner ? <AdSlot slot="home_hero" variant="strip" /> : null}

      {!hideTitle && title ? (
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{title}</h1>
          {subtitle ? <p style={styles.sub}>{subtitle}</p> : null}
        </div>
      ) : null}

      <main key={location.pathname} className="hlm-buyer-main" style={styles.main}>
        {children}
      </main>

      {footerSlot ? createPortal(footerSlot, document.body) : null}

      {showFloatingCart ? (
        <StickyCartBar itemCount={resolvedCount} totalLabel={resolvedTotal} />
      ) : null}

      <nav
        ref={tabNavRef}
        className="hlm-buyer-tabbar"
        style={{
          ...styles.tabbar,
          gridTemplateColumns: `repeat(${tabCount}, 1fr)`,
        }}
        aria-label="Primary"
      >
        <span
          className="hlm-buyer-tabbar-glide"
          aria-hidden
          style={{
            transform: `translateX(${tabGlide.left}px)`,
            width: tabGlide.width,
            opacity: tabGlide.ready ? 1 : 0,
          }}
        />
        <Tab
          tabId="home"
          to={homeTabTo}
          current={location.pathname}
          label="Home"
          icon={(active) => <IconHome active={active} />}
          onSameRouteClick={() => navigate(homeTabTo, { replace: true, state: { shopHomeReset: true } })}
        />
        <Tab
          tabId="categories"
          to={categoriesTabTo}
          current={location.pathname}
          label="Categories"
          icon={(active) => <IconGrid active={active} />}
        />
        <Tab
          tabId="cart"
          to="/cart"
          current={location.pathname}
          label="Basket"
          badge={resolvedCount}
          icon={(active) => <IconBasket active={active} />}
        />
        {showServicesTab ? (
          <TabAction
            tabId="services"
            label="Services"
            active={servicesSheetOpen || onServiceRoute}
            icon={(active) => <IconServices active={active} />}
            onClick={() => {
              if (townServices.length === 1) {
                navigate(townServices[0].to);
                return;
              }
              setServicesSheetOpen(true);
            }}
          />
        ) : null}
        <Tab
          tabId="wallet"
          to="/wallet"
          current={location.pathname}
          label="Wallet"
          icon={(active) => <IconWallet active={active} />}
        />
        <Tab
          tabId="more"
          to="/more"
          current={location.pathname}
          label="More"
          icon={(active) => <IconMore active={active} />}
        />
      </nav>
    </div>
  );
}

function AlertBell({ unreadCount }: { unreadCount: number }) {
  return (
    <span style={styles.alertBellWrap}>
      <IconBell />
      {unreadCount > 0 ? (
        <span style={styles.alertBellBadge} aria-hidden>
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      ) : null}
    </span>
  );
}

function Tab({
  tabId,
  to,
  current,
  icon,
  label,
  badge = 0,
  onSameRouteClick,
}: {
  tabId: BuyerTabId;
  to: string;
  current: string;
  icon: (active: boolean) => ReactNode;
  label: string;
  badge?: number;
  onSameRouteClick?: () => void;
}) {
  const active =
    to === '/shop'
      ? current === '/shop' || current === '/'
      : current === to || current.startsWith(`${to}/`);
  return (
    <Link
      to={to}
      data-hlm-tab-id={tabId}
      className={active ? 'hlm-buyer-tab hlm-buyer-tab--active' : 'hlm-buyer-tab'}
      style={active ? styles.tabActive : styles.tab}
      onClick={(e) => {
        if (active && onSameRouteClick) {
          e.preventDefault();
          onSameRouteClick();
        }
      }}
    >
      <span style={styles.tabIcon} aria-hidden>
        {icon(active)}
        {badge > 0 ? <span style={styles.tabBadge}>{badge}</span> : null}
      </span>
      <span>{label}</span>
    </Link>
  );
}

function TabAction({
  tabId,
  icon,
  label,
  active,
  onClick,
}: {
  tabId: BuyerTabId;
  icon: (active: boolean) => ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-hlm-tab-id={tabId}
      className={active ? 'hlm-buyer-tab hlm-buyer-tab--active' : 'hlm-buyer-tab'}
      style={{ ...(active ? styles.tabActive : styles.tab), ...styles.tabButton }}
      onClick={onClick}
    >
      <span style={styles.tabIcon} aria-hidden>
        {icon(active)}
      </span>
      <span>{label}</span>
    </button>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    maxWidth: 'var(--shell-max)',
    width: '100%',
    margin: '0 auto',
    padding: '0.35rem var(--shell-pad) 0',
    minHeight: '100dvh',
    display: 'grid',
    gap: '0.55rem',
    alignContent: 'start',
    background: 'var(--bg)',
    overflowX: 'hidden',
    boxSizing: 'border-box',
  },
  header: {
    position: 'sticky',
    top: 0,
    zIndex: 40,
    margin: '0 calc(-1 * var(--shell-pad))',
    padding: '0.35rem var(--shell-pad) 0.4rem',
    background: 'color-mix(in srgb, var(--bg) 92%, transparent)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    display: 'grid',
    gap: '0.3rem',
    minWidth: 0,
  },
  headerShop: {
    position: 'sticky',
    top: 0,
    zIndex: 40,
    margin: '0 calc(-1 * var(--shell-pad))',
    padding: '0 var(--shell-pad) 0',
    background: 'color-mix(in srgb, var(--bg-elevated) 94%, transparent)',
    backdropFilter: 'blur(14px)',
    WebkitBackdropFilter: 'blur(14px)',
    minWidth: 0,
  },
  shopHeaderCard: {
    display: 'grid',
    gap: '0.35rem',
    padding: '0.5rem 0.55rem 0.45rem',
    borderRadius: '0 0 14px 14px',
    background: 'var(--bg-elevated)',
    boxShadow: 'var(--shadow-card)',
    color: 'var(--text)',
    border: '1px solid color-mix(in srgb, var(--border) 85%, transparent)',
    borderTop: 'none',
  },
  shopHeaderRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.45rem',
    minWidth: 0,
  },
  shopLocationBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    flex: '1 1 auto',
    minWidth: 0,
    border: 'none',
    background: 'transparent',
    padding: 0,
    margin: 0,
    textAlign: 'left',
    cursor: 'pointer',
    color: 'inherit',
  },
  shopLocPin: {
    display: 'grid',
    placeItems: 'center',
    width: 34,
    height: 34,
    borderRadius: 10,
    background: 'var(--accent-soft)',
    flexShrink: 0,
  },
  shopLocCopy: {
    display: 'grid',
    gap: '0.12rem',
    minWidth: 0,
    flex: '1 1 auto',
  },
  shopLocMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
    minWidth: 0,
    flexWrap: 'wrap',
  },
  shopEtaPill: {
    flexShrink: 0,
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg-muted))',
    color: 'var(--accent)',
    fontSize: '0.62rem',
    fontWeight: 700,
    letterSpacing: '0.02em',
    borderRadius: 6,
    padding: '0.2rem 0.42rem',
    lineHeight: 1.1,
  },
  shopHiName: {
    fontSize: '0.68rem',
    fontWeight: 600,
    color: 'var(--text-muted)',
    letterSpacing: '-0.01em',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    minWidth: 0,
  },
  shopLocTitle: {
    fontFamily: 'var(--font-display)',
    fontWeight: 700,
    fontSize: '1.05rem',
    letterSpacing: '-0.03em',
    lineHeight: 1.15,
    display: 'flex',
    alignItems: 'center',
    gap: '0.15rem',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  shopHeaderActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
    flexShrink: 0,
  },
  shopIconBtn: {
    width: 36,
    height: 36,
    minWidth: 36,
    fontSize: '0.95rem',
    background: 'var(--bg-muted)',
    border: '1px solid var(--border)',
    color: 'var(--text)',
  },
  shopAvatar: {
    width: 36,
    height: 36,
    borderRadius: 'var(--radius-full)',
    border: '2px solid color-mix(in srgb, var(--accent) 35%, var(--border))',
    background: 'var(--accent-soft)',
    color: '#009111',
    fontFamily: 'var(--font-display)',
    fontWeight: 800,
    fontSize: '0.88rem',
    cursor: 'pointer',
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
  },
  shopLoginBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '0.4rem 0.75rem',
    borderRadius: 999,
    background: 'var(--accent)',
    color: '#fff',
    textDecoration: 'none',
    fontWeight: 800,
    fontSize: '0.75rem',
    whiteSpace: 'nowrap',
    boxShadow: '0 4px 12px rgba(12, 131, 31, 0.22)',
  },
  shopLocalRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    minWidth: 0,
  },
  shopLocalLine: {
    margin: 0,
    fontSize: '0.68rem',
    fontWeight: 600,
    letterSpacing: '-0.01em',
    color: 'var(--text-muted)',
    lineHeight: 1.35,
    paddingLeft: '0.1rem',
    minWidth: 0,
    flex: '1 1 auto',
  },
  locationCopy: {
    display: 'grid',
    gap: '0.02rem',
    minWidth: 0,
    flex: '1 1 auto',
  },
  etaChip: {
    flexShrink: 0,
    background: 'var(--highlight)',
    color: '#1A1C1A',
    fontSize: '0.62rem',
    fontWeight: 800,
    letterSpacing: '0.03em',
    textTransform: 'uppercase',
    borderRadius: 7,
    padding: '0.28rem 0.4rem',
    lineHeight: 1.1,
  },
  brandRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.4rem',
    minWidth: 0,
  },
  brandLockup: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '0.3rem',
    minWidth: 0,
    flex: '1 1 auto',
  },
  brandMark: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '1.02rem',
    fontWeight: 800,
    letterSpacing: '-0.04em',
    color: 'var(--text)',
    flexShrink: 0,
  },
  brandTagline: {
    fontFamily: 'var(--font-display)',
    fontSize: '0.78rem',
    fontWeight: 600,
    fontStyle: 'italic',
    letterSpacing: '-0.005em',
    color: 'var(--text-muted)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    minWidth: 0,
  },
  brandDash: {
    marginRight: '0.22rem',
    color: 'var(--text-muted)',
    fontStyle: 'normal',
    fontWeight: 700,
  },
  headerActions: {
    display: 'flex',
    flexWrap: 'nowrap',
    gap: '0.22rem',
    alignItems: 'center',
    flexShrink: 0,
  },
  headerIcon: {
    width: 32,
    height: 32,
    minWidth: 32,
    fontSize: '0.9rem',
  },
  locationBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.3rem',
    width: '100%',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    padding: '0.35rem 0.65rem',
    minHeight: 36,
    textAlign: 'left',
    cursor: 'pointer',
    borderRadius: 10,
    boxSizing: 'border-box',
    minWidth: 0,
  },
  buyerName: {
    fontFamily: 'var(--font-display)',
    fontWeight: 800,
    fontSize: '0.88rem',
    color: 'var(--text)',
    letterSpacing: '-0.02em',
    lineHeight: 1.15,
    flexShrink: 0,
  },
  locationEyebrow: {
    fontWeight: 700,
    color: 'var(--text-muted)',
    textTransform: 'none',
    letterSpacing: '-0.01em',
    fontSize: '0.68rem',
    display: 'block',
  },
  pin: {
    fontSize: '0.85rem',
    lineHeight: 1,
    flexShrink: 0,
  },
  locationValue: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontWeight: 800,
    fontSize: '0.95rem',
    color: 'var(--text)',
    lineHeight: 1.2,
    letterSpacing: '-0.02em',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    gap: '0.2rem',
  },
  signIn: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '0.3rem 0.7rem',
    borderRadius: 10,
    background: 'var(--text)',
    color: 'var(--bg)',
    textDecoration: 'none',
    fontWeight: 800,
    fontSize: '0.75rem',
    letterSpacing: '-0.01em',
  },
  titleRow: { display: 'grid', gap: '0.15rem' },
  title: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '1.25rem',
    fontWeight: 800,
    letterSpacing: '-0.02em',
  },
  sub: { margin: 0, color: 'var(--text-muted)', fontSize: '0.82rem' },
  main: { display: 'grid', gap: '0.65rem', minWidth: 0, width: '100%', overflowX: 'hidden' },
  tabbar: {
    position: 'fixed',
    left: '50%',
    transform: 'translateX(-50%)',
    bottom: 0,
    width: '100%',
    maxWidth: 'var(--shell-max)',
    height: 'calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px))',
    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
    display: 'grid',
    gridTemplateColumns: 'repeat(5, 1fr)',
    background: 'color-mix(in srgb, var(--bg-elevated) 90%, transparent)',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
    borderTop: '1px solid color-mix(in srgb, var(--border) 75%, transparent)',
    boxShadow: '0 -4px 16px rgba(16, 24, 40, 0.04)',
    zIndex: 50,
    boxSizing: 'border-box',
  },
  tabButton: {
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    font: 'inherit',
    width: '100%',
  },
  tab: {
    display: 'grid',
    placeItems: 'center',
    gap: '0.12rem',
    textDecoration: 'none',
    color: 'var(--text-muted)',
    fontSize: '0.62rem',
    fontWeight: 600,
    padding: '0.4rem 0.1rem',
    minHeight: 'var(--touch-min)',
  },
  tabActive: {
    display: 'grid',
    placeItems: 'center',
    gap: '0.12rem',
    textDecoration: 'none',
    color: 'var(--accent)',
    fontSize: '0.62rem',
    fontWeight: 700,
    padding: '0.4rem 0.1rem',
    minHeight: 'var(--touch-min)',
  },
  tabIcon: { position: 'relative', lineHeight: 1 },
  alertBellWrap: { position: 'relative', display: 'inline-grid', placeItems: 'center', lineHeight: 1 },
  alertBellBadge: {
    position: 'absolute',
    top: -5,
    right: -7,
    minWidth: 15,
    height: 15,
    padding: '0 3px',
    borderRadius: 999,
    background: '#dc2626',
    color: '#fff',
    fontSize: '0.58rem',
    fontWeight: 800,
    display: 'inline-grid',
    placeItems: 'center',
    border: '1.5px solid var(--bg-elevated, #fff)',
    lineHeight: 1,
  },
  tabBadge: {
    position: 'absolute',
    top: -6,
    right: -10,
    minWidth: 16,
    height: 16,
    padding: '0 4px',
    borderRadius: 'var(--radius-full)',
    background: 'var(--accent)',
    color: '#fff',
    fontSize: '0.62rem',
    fontWeight: 800,
    display: 'inline-grid',
    placeItems: 'center',
  },
};
