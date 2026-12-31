import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { Badge, Banner, EmptyState, LoadingBlock } from '@/shared/ui';
import { useAuth } from '@/shared/auth/AuthContext';
import { useTown } from '@/shared/town/TownContext';
import { formatBuyerPaymentLabel } from '../lib/formatBuyerPaymentLabel';
import { useShop } from '../hooks/useShop';
import { prefetchOrderDetail, summaryToPreview } from '../hooks/useOrderDetail';
import { fetchWalletLoads, type OrderSummaryDto, type WalletLoadSummaryDto } from '../api/shopApi';
import { fetchMyLaundryOrders, type LaundryOrder } from '@/features/laundry/api/laundryApi';
import { beautyBookingTotal, beautyPaymentPlanView } from '@hlm-beauty';
import { fetchMyBeautyOrders, type BeautyOrder } from '@/features/beauty/api/beautyApi';
import { fetchMyDiagnosticsOrders, type DiagnosticsOrder } from '@/features/diagnostics/api/diagnosticsApi';
import { fetchMyDriverHireOrders, type DriverHireOrder } from '@/features/driver-hire/api/driverHireApi';
import { fetchHomeServiceOrders, type HomeServiceOrder } from '@/features/home-services/api/homeServicesApi';
import { diagnosticsReportReady } from '@/features/diagnostics/lib/diagnosticsOrderProgress';
import { useBuyerAlerts } from '../hooks/useBuyerAlerts';
import { BUYER_ORDER_LAYOUT_CSS } from '@/shared/layout/buyerOrderLayout';

const PAGE_SIZE = 20;

type PeriodKey = 'd30' | 'm3' | 'm6' | `y${number}`;

function statusTone(status: string): 'neutral' | 'success' | 'warning' | 'danger' | 'brand' {
  const s = status.toLowerCase();
  if (s.includes('deliver') || s.includes('complete') || s.includes('paid')) return 'success';
  if (s.includes('cancel') || s.includes('fail')) return 'danger';
  if (s.includes('pending') || s.includes('placed') || s.includes('confirm')) return 'brand';
  if (s.includes('cod') || s.includes('unpaid')) return 'warning';
  return 'neutral';
}

function formatWhen(value?: string): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type HistoryItem =
  | { kind: 'grocery'; at: number; order: OrderSummaryDto }
  | { kind: 'laundry'; at: number; order: LaundryOrder }
  | { kind: 'beauty'; at: number; order: BeautyOrder }
  | { kind: 'diagnostics'; at: number; order: DiagnosticsOrder }
  | { kind: 'driver-hire'; at: number; order: DriverHireOrder }
  | { kind: 'home-services'; at: number; order: HomeServiceOrder }
  | { kind: 'wallet-top-up'; at: number; order: WalletLoadSummaryDto };

function placedMs(value?: string | null): number {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** Online orders stay PAYMENT_PENDING until paid — only {@code createdAt} is set until then. */
function groceryOrderHistoryAt(order: OrderSummaryDto): number {
  return placedMs(order.placedAt) || placedMs(order.createdAt);
}

function laundryPay(order: LaundryOrder): string {
  const method = order.paymentMethod === 'UPI' ? 'UPI' : 'Cash';
  if (order.paymentStatus === 'COLLECTED') return `${method} paid`;
  if (order.paymentStatus === 'DUE') return `${method} due`;
  if (order.paymentStatus === 'EXTRA_DUE') return `${method} extra due`;
  if (order.paymentStatus === 'REFUND_DUE') return `${method} refund due`;
  return method;
}

function laundryTotal(order: LaundryOrder): number {
  return Number(order.goodsAmount) + Number(order.platformFeeAmount || 0) + Number(order.codFee || 0);
}

function beautyTotal(order: BeautyOrder): number {
  return beautyBookingTotal(order);
}

function diagnosticsTotal(order: DiagnosticsOrder): number {
  return (
    Number(order.testsSubtotal ?? 0) +
    Number(order.homeCollectionFee ?? 0) +
    Number(order.platformFeeAmount ?? 0) +
    Number(order.codFee ?? 0)
  );
}

function diagnosticsHistoryAt(order: DiagnosticsOrder): number {
  return placedMs(order.placedAt) || placedMs(order.slotStart) || placedMs(order.slotEnd);
}

function walletLoadHistoryAt(order: WalletLoadSummaryDto): number {
  return placedMs(order.creditedAt) || placedMs(order.createdAt);
}

function walletLoadStatusLabel(status: string): string {
  const s = (status ?? '').toUpperCase();
  if (s === 'CREDITED') return 'Completed';
  if (s === 'FAILED') return 'Failed';
  if (s === 'PENDING') return 'Payment pending';
  return status || 'Pending';
}

function homeServicePayHint(order: HomeServiceOrder): string {
  const m = order.paymentMethod?.toUpperCase() ?? '';
  const ps = order.paymentStatus?.toUpperCase() ?? '';
  if (m === 'COD') {
    if (ps === 'COD_COLLECTED') return 'Cash collected';
    return 'Pay at visit (COD)';
  }
  if (ps === 'PAID') return 'Online · paid';
  if (order.status === 'AWAITING_PAYMENT') return 'Online · payment pending';
  return 'Online';
}

function diagnosticsPayHint(order: DiagnosticsOrder): string {
  const m = order.paymentMethod?.toUpperCase() ?? '';
  const ps = order.paymentStatus?.toUpperCase() ?? '';
  if (m === 'UPI' || m === 'ONLINE') {
    if (ps === 'PAID' || ps === 'COLLECTED') return 'Online · paid';
    if (order.status === 'AWAITING_PAYMENT') return 'Online · payment pending';
    return 'Online';
  }
  return 'Pay at doorstep (COD)';
}

function buildPeriodOptions(times: number[]): Array<{ key: PeriodKey; label: string }> {
  const now = new Date();
  const years = new Set<number>();
  years.add(now.getFullYear());
  for (const t of times) {
    if (t > 0) years.add(new Date(t).getFullYear());
  }
  // Offer a few recent years even if empty, like Amazon.
  for (let y = now.getFullYear() - 1; y >= now.getFullYear() - 3; y -= 1) {
    years.add(y);
  }

  const yearOpts = [...years]
    .sort((a, b) => b - a)
    .map((y) => ({ key: `y${y}` as PeriodKey, label: String(y) }));

  return [
    { key: 'd30', label: 'last 30 days' },
    { key: 'm3', label: 'past 3 months' },
    { key: 'm6', label: 'past 6 months' },
    ...yearOpts,
  ];
}

function matchesPeriod(at: number, period: PeriodKey, nowMs: number): boolean {
  if (at <= 0) return false;
  if (period === 'd30') return at >= nowMs - 30 * 24 * 60 * 60 * 1000;
  if (period === 'm3') return at >= nowMs - 90 * 24 * 60 * 60 * 1000;
  if (period === 'm6') return at >= nowMs - 182 * 24 * 60 * 60 * 1000;
  if (period.startsWith('y')) {
    const year = Number(period.slice(1));
    return new Date(at).getFullYear() === year;
  }
  return true;
}

function OrderUpdateDot({ show }: { show: boolean }) {
  if (!show) return null;
  return <span style={styles.alertDot} aria-label="New update" title="New update" />;
}

export function OrdersPage() {
  const navigate = useNavigate();
  const { session } = useAuth();
  const { hasUnreadOrder } = useBuyerAlerts();
  const { townId } = useTown();
  const { orders, cart, loading, error, reload } = useShop();
  const [laundryOrders, setLaundryOrders] = useState<LaundryOrder[]>([]);
  const [laundryLoading, setLaundryLoading] = useState(false);
  const [beautyOrders, setBeautyOrders] = useState<BeautyOrder[]>([]);
  const [diagOrders, setDiagOrders] = useState<DiagnosticsOrder[]>([]);
  const [driverHireOrders, setDriverHireOrders] = useState<DriverHireOrder[]>([]);
  const [homeServiceOrders, setHomeServiceOrders] = useState<HomeServiceOrder[]>([]);
  const [walletLoads, setWalletLoads] = useState<WalletLoadSummaryDto[]>([]);
  const [auxiliaryError, setAuxiliaryError] = useState<string | null>(null);
  const authExpired = Boolean(error && /sign-in expired|invalid jwt|unauthorized/i.test(error));
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<PeriodKey>('m6');
  const [visible, setVisible] = useState(PAGE_SIZE);

  const loadServiceOrders = useCallback(async () => {
    if (!session?.accessToken || !townId) {
      setLaundryOrders([]);
      setBeautyOrders([]);
      setDiagOrders([]);
      setDriverHireOrders([]);
      setHomeServiceOrders([]);
      setWalletLoads([]);
      setAuxiliaryError(null);
      return;
    }
    setLaundryLoading(true);
    setAuxiliaryError(null);
    const failures: string[] = [];
    const guarded = async <T,>(label: string, run: () => Promise<T>, empty: T): Promise<T> => {
      try {
        return await run();
      } catch {
        failures.push(label);
        return empty;
      }
    };
    const token = session.accessToken;
    const [laundry, beauty, diag, driverHire, homeServices, loads] = await Promise.all([
      guarded('laundry', () => fetchMyLaundryOrders(token, townId), [] as LaundryOrder[]),
      guarded('glam', () => fetchMyBeautyOrders(token, townId), [] as BeautyOrder[]),
      guarded('lab bookings', () => fetchMyDiagnosticsOrders(token, townId), [] as DiagnosticsOrder[]),
      guarded('driver hire', () => fetchMyDriverHireOrders(token, townId), [] as DriverHireOrder[]),
      guarded('home services', () => fetchHomeServiceOrders(token, townId), [] as HomeServiceOrder[]),
      guarded('wallet top-ups', () => fetchWalletLoads(token, townId), [] as WalletLoadSummaryDto[]),
    ]);
    setLaundryOrders(laundry);
    setBeautyOrders(beauty);
    setDiagOrders(diag);
    setDriverHireOrders(driverHire);
    setHomeServiceOrders(homeServices);
    setWalletLoads(loads);
    if (failures.length > 0) {
      setAuxiliaryError(`Couldn't load ${failures.join(', ')}. Tap refresh to try again.`);
    }
    setLaundryLoading(false);
  }, [session?.accessToken, townId]);

  useEffect(() => {
    void loadServiceOrders();
  }, [loadServiceOrders]);

  const refreshAll = useCallback(() => {
    void reload();
    void loadServiceOrders();
  }, [reload, loadServiceOrders]);

  function openOrder(o: OrderSummaryDto) {
    navigate(`/orders/${o.orderId}`, { state: { preview: summaryToPreview(o) } });
  }

  function warmOrder(o: OrderSummaryDto) {
    if (session?.accessToken) prefetchOrderDetail(session.accessToken, o.orderId);
  }

  const history = useMemo<HistoryItem[]>(() => {
    const rows: HistoryItem[] = [
      ...orders.map((order) => ({ kind: 'grocery' as const, at: groceryOrderHistoryAt(order), order })),
      ...laundryOrders.map((order) => ({ kind: 'laundry' as const, at: placedMs(order.placedAt), order })),
      ...beautyOrders.map((order) => ({ kind: 'beauty' as const, at: placedMs(order.placedAt), order })),
      ...diagOrders.map((order) => ({ kind: 'diagnostics' as const, at: diagnosticsHistoryAt(order), order })),
      ...driverHireOrders.map((order) => ({
        kind: 'driver-hire' as const,
        at: placedMs(order.placedAt),
        order,
      })),
      ...homeServiceOrders.map((order) => ({
        kind: 'home-services' as const,
        at: placedMs(order.placedAt),
        order,
      })),
      ...walletLoads.map((order) => ({
        kind: 'wallet-top-up' as const,
        at: walletLoadHistoryAt(order),
        order,
      })),
    ];
    rows.sort((a, b) => b.at - a.at);
    return rows;
  }, [laundryOrders, beautyOrders, diagOrders, driverHireOrders, homeServiceOrders, walletLoads, orders]);

  const periodOptions = useMemo(() => buildPeriodOptions(history.map((row) => row.at)), [history]);

  const filtered = useMemo(() => {
    const nowMs = Date.now();
    const q = query.trim().toLowerCase();
    return history.filter((row) => {
      if (!matchesPeriod(row.at, period, nowMs)) return false;
      if (!q) return true;
      if (row.kind === 'laundry') {
        const order = row.order;
        const hay = `${order.orderNumber} ${order.statusLabel} ${order.shopName} laundry ${laundryPay(order)}`.toLowerCase();
        return hay.includes(q);
      }
      if (row.kind === 'beauty') {
        const order = row.order;
        const hay = `${order.orderNumber} ${order.statusLabel} ${order.artistName} glam ${order.serviceLabel ?? order.serviceType}`.toLowerCase();
        return hay.includes(q);
      }
      if (row.kind === 'diagnostics') {
        const order = row.order;
        const hay = `${order.orderNumber} ${order.statusLabel} diagnostics lab ${order.shopName} ${diagnosticsPayHint(order)}`.toLowerCase();
        return hay.includes(q);
      }
      if (row.kind === 'driver-hire') {
        const order = row.order;
        const hay = `${order.orderNumber} ${order.statusLabel} driver hire chauffeur`.toLowerCase();
        return hay.includes(q);
      }
      if (row.kind === 'home-services') {
        const order = row.order;
        const hay = `${order.orderNumber} ${order.statusLabel} ${order.subJobName} home services instaassist ${homeServicePayHint(order)}`.toLowerCase();
        return hay.includes(q);
      }
      if (row.kind === 'wallet-top-up') {
        const order = row.order;
        const label = walletLoadStatusLabel(order.status);
        const hay = `${order.orderNumber} ${label} wallet top-up add money`.toLowerCase();
        return hay.includes(q);
      }
      const o = row.order;
      const pay = formatBuyerPaymentLabel({
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        orderStatus: o.status,
      });
      const hay = `${o.orderNumber} ${o.displayStatus || o.status} ${pay} ${o.totalAmount}`.toLowerCase();
      return hay.includes(q);
    });
  }, [history, query, period]);

  const shown = filtered.slice(0, visible);
  const remaining = Math.max(0, filtered.length - shown.length);
  const countLabel = `${filtered.length} order${filtered.length === 1 ? '' : 's'} placed in`;

  return (
    <PortalShell
      title="Orders"
      cartCount={cart?.itemCount ?? 0}
      onRefresh={refreshAll}
      showDeliveryBanner={false}
      showTownPicker={false}
    >
      <style>{BUYER_ORDER_LAYOUT_CSS}</style>
      {loading && history.length === 0 ? (
        <LoadingBlock variant="list" label="Loading your order history…" />
      ) : error && history.length === 0 && !laundryLoading ? (
        <EmptyState
          icon="⚠️"
          title={authExpired ? 'Please sign in again' : 'Couldn’t load your orders'}
          description={
            authExpired
              ? 'Your login session expired. Sign in again to see your order history.'
              : 'Something went wrong while fetching your order history. Please try again.'
          }
          actionLabel={authExpired ? 'Sign in' : 'Try again'}
          onAction={() => (authExpired ? navigate('/login') : void reload())}
        >
          {!authExpired ? <p style={styles.errorDetail}>{error}</p> : null}
        </EmptyState>
      ) : history.length === 0 && !laundryLoading ? (
        <EmptyState
          icon="📦"
          title="No orders yet"
          description="Grocery, wallet top-ups, glam, laundry, lab, and home-service bookings show up here."
          actionLabel="Shop now"
          onAction={() => navigate('/shop')}
        />
      ) : (
        <div className="hlm-buyer-orders-page" style={styles.wrap}>
          {error ? (
            <Banner tone="warning">
              Couldn’t refresh fully. Showing your last loaded orders.{' '}
              <button type="button" style={styles.linkBtn} onClick={refreshAll}>
                Retry
              </button>
            </Banner>
          ) : null}
          {auxiliaryError ? (
            <Banner tone="warning">
              {auxiliaryError}{' '}
              <button type="button" style={styles.linkBtn} onClick={refreshAll}>
                Retry
              </button>
            </Banner>
          ) : null}

          <div style={styles.periodRow}>
            <span style={styles.periodText}>{countLabel}</span>
            <label style={styles.periodLabel}>
              <select
                style={styles.periodSelect}
                value={period}
                aria-label="Filter orders by time period"
                onChange={(e) => {
                  setPeriod(e.target.value as PeriodKey);
                  setVisible(PAGE_SIZE);
                }}
              >
                {periodOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="hlm-buyer-orders-toolbar" style={styles.toolbar}>
            <input
              style={styles.search}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisible(PAGE_SIZE);
              }}
              placeholder="Search in this period…"
              aria-label="Search orders"
            />
          </div>

          {filtered.length === 0 ? (
            <p style={styles.emptyFilter}>
              {query.trim()
                ? `No matches for “${query.trim()}” in this period.`
                : 'No orders in this period.'}
            </p>
          ) : (
            <>
              <div className="hlm-buyer-orders-list" style={styles.list}>
                {shown.map((row, index) => {
                  if (row.kind === 'wallet-top-up') {
                    const order = row.order;
                    const label = walletLoadStatusLabel(order.status);
                    const when = order.creditedAt ?? order.createdAt;
                    const total = Number(order.amount ?? 0);
                    return (
                      <button
                        key={order.id}
                        type="button"
                        className="hlm-buyer-orders-row"
                        style={{
                          ...styles.row,
                          borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                        }}
                        onClick={() => navigate('/wallet')}
                      >
                        <div style={styles.rowMain}>
                          <div style={styles.metaRow}>
                            <span className="hlm-buyer-orders-order-no" style={styles.orderNo}>
                              {order.orderNumber}
                            </span>
                            <p className="hlm-buyer-orders-meta" style={styles.meta}>
                              {formatWhen(when)}
                              {' · '}
                              Wallet top-up · Online
                            </p>
                            <Badge tone={statusTone(label)}>{label}</Badge>
                          </div>
                        </div>
                        <div style={styles.rowSide}>
                          <p className="hlm-buyer-orders-amount" style={styles.amount}>
                            ₹{total.toFixed(2).replace(/\.00$/, '')}
                          </p>
                          <p style={styles.chevron}>›</p>
                        </div>
                      </button>
                    );
                  }
                  if (row.kind === 'home-services') {
                    const order = row.order;
                    const total = Number(order.buyerPayable ?? 0);
                    return (
                      <button
                        key={order.id}
                        type="button"
                        className="hlm-buyer-orders-row"
                        style={{
                          ...styles.row,
                          borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                        }}
                        onClick={() => navigate(`/services/orders/${order.id}`)}
                      >
                        <div style={styles.rowMain}>
                          <div style={styles.metaRow}>
                            <span className="hlm-buyer-orders-order-no" style={styles.orderNo}>
                              {order.orderNumber}
                            </span>
                            <p className="hlm-buyer-orders-meta" style={styles.meta}>
                              {formatWhen(order.placedAt)}
                              {' · '}
                              Home services · {order.subJobName}
                              {' · '}
                              {homeServicePayHint(order)}
                            </p>
                            <Badge tone={statusTone(order.statusLabel)}>{order.statusLabel}</Badge>
                          </div>
                        </div>
                        <div style={styles.rowSide}>
                          <p className="hlm-buyer-orders-amount" style={styles.amount}>
                            ₹{total.toFixed(2).replace(/\.00$/, '')}
                          </p>
                          <OrderUpdateDot show={hasUnreadOrder(order.id)} />
                          <p style={styles.chevron}>›</p>
                        </div>
                      </button>
                    );
                  }
                  if (row.kind === 'driver-hire') {
                    const order = row.order;
                    return (
                      <button
                        key={order.id}
                        type="button"
                        className="hlm-buyer-orders-row"
                        style={{
                          ...styles.row,
                          borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                        }}
                        onClick={() => navigate(`/driver-hire/orders/${order.id}`)}
                      >
                        <div style={styles.rowMain}>
                          <div style={styles.metaRow}>
                            <span className="hlm-buyer-orders-order-no" style={styles.orderNo}>
                              {order.orderNumber}
                            </span>
                            <p className="hlm-buyer-orders-meta" style={styles.meta}>
                              {formatWhen(order.placedAt)}
                              {' · '}
                              Hire a driver · booking fee paid
                            </p>
                            <Badge tone={statusTone(order.statusLabel)}>{order.statusLabel}</Badge>
                          </div>
                        </div>
                        <div style={styles.rowSide}>
                          <p className="hlm-buyer-orders-amount" style={styles.amount}>
                            ₹{Number(order.platformFeeAmount).toFixed(0)}
                          </p>
                          <OrderUpdateDot show={hasUnreadOrder(order.id)} />
                          <p style={styles.chevron}>›</p>
                        </div>
                      </button>
                    );
                  }
                  if (row.kind === 'diagnostics') {
                    const order = row.order;
                    const total = diagnosticsTotal(order);
                    const testsCount = order.lines?.length ?? 0;
                    const interimCount = diagnosticsReportReady(order)
                      ? 0
                      : (order.reportAttachments?.filter((a) => String(a.kind).toUpperCase() === 'INTERIM').length ?? 0);
                    return (
                      <button
                        key={order.id}
                        type="button"
                        className="hlm-buyer-orders-row"
                        style={{
                          ...styles.row,
                          borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                        }}
                        onClick={() => navigate(`/diagnostics/orders/${order.id}`)}
                      >
                        <div style={styles.rowMain}>
                          <div style={styles.metaRow}>
                            <span className="hlm-buyer-orders-order-no" style={styles.orderNo}>{order.orderNumber}</span>
                            <p className="hlm-buyer-orders-meta" style={styles.meta}>
                              {formatWhen(order.placedAt)}
                              {' · '}
                              Diagnostics · {testsCount} test{testsCount === 1 ? '' : 's'} · {order.shopName}
                              {' · '}
                              {diagnosticsPayHint(order)}
                            </p>
                            <Badge tone={statusTone(order.statusLabel)}>{order.statusLabel}</Badge>
                            {interimCount > 0 ? (
                              <Badge tone="warning">
                                {interimCount} interim report{interimCount === 1 ? '' : 's'}
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                        <div style={styles.rowSide}>
                          <p className="hlm-buyer-orders-amount" style={styles.amount}>₹{total.toFixed(2).replace(/\.00$/, '')}</p>
                          <OrderUpdateDot show={hasUnreadOrder(order.id)} />
                          <p style={styles.chevron}>›</p>
                        </div>
                      </button>
                    );
                  }
                  if (row.kind === 'beauty') {
                    const order = row.order;
                    const total = beautyTotal(order);
                    const payHint = beautyPaymentPlanView(order, 'buyer').listHint;
                    return (
                      <button
                        key={order.id}
                        type="button"
                        className="hlm-buyer-orders-row"
                        style={{
                          ...styles.row,
                          borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                        }}
                        onClick={() => navigate(`/beauty/orders/${order.id}`)}
                      >
                        <div style={styles.rowMain}>
                          <div style={styles.metaRow}>
                            <span className="hlm-buyer-orders-order-no" style={styles.orderNo}>{order.orderNumber}</span>
                            <p className="hlm-buyer-orders-meta" style={styles.meta}>
                              {formatWhen(order.placedAt ?? undefined)}
                              {' · '}
                              Glam · {order.serviceLabel ?? order.serviceType}
                              {' · '}
                              {order.artistName}
                            </p>
                            <Badge tone={statusTone(order.statusLabel)}>{order.statusLabel}</Badge>
                          </div>
                          <p style={styles.payHint}>{payHint}</p>
                        </div>
                        <div style={styles.rowSide}>
                          <p className="hlm-buyer-orders-amount" style={styles.amount}>₹{total.toFixed(2).replace(/\.00$/, '')}</p>
                          <OrderUpdateDot show={hasUnreadOrder(order.id)} />
                          <p style={styles.chevron}>›</p>
                        </div>
                      </button>
                    );
                  }
                  if (row.kind === 'laundry') {
                    const order = row.order;
                    const total = laundryTotal(order);
                    return (
                      <button
                        key={order.id}
                        type="button"
                        className="hlm-buyer-orders-row"
                        style={{
                          ...styles.row,
                          borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                        }}
                        onClick={() => navigate(`/laundry/orders/${order.id}`)}
                      >
                        <div style={styles.rowMain}>
                          <div style={styles.metaRow}>
                            <span className="hlm-buyer-orders-order-no" style={styles.orderNo}>{order.orderNumber}</span>
                            <p className="hlm-buyer-orders-meta" style={styles.meta}>
                              {formatWhen(order.placedAt)}
                              {' · '}
                              {order.pieceCount} piece{order.pieceCount === 1 ? '' : 's'}
                              {' · '}
                              {order.shopName}
                              {' · '}
                              {laundryPay(order)}
                            </p>
                            <Badge tone={statusTone(order.statusLabel)}>{order.statusLabel}</Badge>
                          </div>
                        </div>
                        <div style={styles.rowSide}>
                          <p className="hlm-buyer-orders-amount" style={styles.amount}>₹{total.toFixed(2).replace(/\.00$/, '')}</p>
                          <OrderUpdateDot show={hasUnreadOrder(order.id)} />
                          <p style={styles.chevron}>›</p>
                        </div>
                      </button>
                    );
                  }
                  const o = row.order;
                  const status = o.displayStatus || o.status;
                  const pay = formatBuyerPaymentLabel({
                    paymentMethod: o.paymentMethod,
                    paymentStatus: o.paymentStatus,
                    orderStatus: o.status,
                  });
                  return (
                    <button
                      key={o.orderId}
                      type="button"
                      className="hlm-buyer-orders-row"
                      style={{
                        ...styles.row,
                        borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                      }}
                      onPointerEnter={() => warmOrder(o)}
                      onFocus={() => warmOrder(o)}
                      onClick={() => openOrder(o)}
                    >
                      <div style={styles.rowMain}>
                        <div style={styles.metaRow}>
                          <span className="hlm-buyer-orders-order-no" style={styles.orderNo}>{o.orderNumber}</span>
                          <p className="hlm-buyer-orders-meta" style={styles.meta}>
                            {formatWhen(o.placedAt || o.createdAt)}
                            {' · '}
                            {o.itemCount} item{o.itemCount === 1 ? '' : 's'}
                            {' · '}
                            {pay}
                          </p>
                          <Badge tone={statusTone(status)}>{status}</Badge>
                        </div>
                      </div>
                      <div style={styles.rowSide}>
                        <p className="hlm-buyer-orders-amount" style={styles.amount}>₹{Number(o.totalAmount).toFixed(2).replace(/\.00$/, '')}</p>
                        <OrderUpdateDot show={hasUnreadOrder(o.orderId)} />
                        <p style={styles.chevron}>›</p>
                      </div>
                    </button>
                  );
                })}
              </div>
              {remaining > 0 ? (
                <button
                  type="button"
                  style={styles.moreBtn}
                  onClick={() => setVisible((n) => n + PAGE_SIZE)}
                >
                  Show {Math.min(PAGE_SIZE, remaining)} more · {remaining} left
                </button>
              ) : null}
            </>
          )}
        </div>
      )}
    </PortalShell>
  );
}

const styles: Record<string, CSSProperties> = {
  wrap: { display: 'grid', gap: '0.55rem' },
  periodRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.45rem',
  },
  periodText: {
    color: 'var(--text)',
    fontSize: '0.92rem',
    fontWeight: 650,
  },
  periodLabel: { display: 'inline-flex', margin: 0 },
  periodSelect: {
    appearance: 'auto',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    borderRadius: 'var(--radius-md)',
    padding: '0.35rem 0.55rem',
    fontSize: '0.9rem',
    fontWeight: 700,
    cursor: 'pointer',
  },
  toolbar: {
    display: 'flex',
    gap: '0.5rem',
    alignItems: 'center',
  },
  search: {
    flex: 1,
    minWidth: 0,
    boxSizing: 'border-box',
    padding: '0.55rem 0.75rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '0.88rem',
  },
  emptyFilter: { margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem' },
  list: {
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-lg)',
    background: 'var(--bg-elevated)',
    overflow: 'hidden',
  },
  row: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '0.65rem',
    alignItems: 'center',
    width: '100%',
    padding: '0.55rem 0.75rem',
    border: 'none',
    background: 'transparent',
    textAlign: 'left',
    cursor: 'pointer',
  },
  rowMain: { display: 'grid', gap: '0.2rem', minWidth: 0, flex: 1 },
  metaRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    minWidth: 0,
  },
  orderNo: {
    flexShrink: 0,
    fontFamily: 'var(--font-display)',
    fontWeight: 800,
    fontSize: '0.78rem',
    letterSpacing: '-0.02em',
    color: 'var(--text)',
    lineHeight: 1.2,
  },
  meta: {
    margin: 0,
    color: 'var(--text-muted)',
    fontSize: '0.75rem',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    minWidth: 0,
    flex: 1,
  },
  payHint: {
    margin: 0,
    fontSize: '0.68rem',
    fontWeight: 700,
    color: 'var(--accent)',
    lineHeight: 1.3,
  },
  rowSide: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
    flexShrink: 0,
  },
  amount: {
    margin: 0,
    color: 'var(--text)',
    fontFamily: 'var(--font-display)',
    fontWeight: 800,
    fontSize: '0.95rem',
  },
  chevron: { margin: 0, color: 'var(--text-muted)', fontSize: '1.1rem', fontWeight: 700 },
  alertDot: {
    width: 9,
    height: 9,
    borderRadius: 'var(--radius-full)',
    background: '#dc2626',
    flexShrink: 0,
    boxShadow: '0 0 0 2px var(--bg-elevated)',
  },
  moreBtn: {
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--accent-hover)',
    borderRadius: 'var(--radius-full)',
    padding: '0.45rem 0.9rem',
    fontWeight: 700,
    fontSize: '0.82rem',
    cursor: 'pointer',
    justifySelf: 'center',
  },
  errorDetail: { margin: '0.35rem 0 0', color: 'var(--danger)', fontSize: '0.85rem', fontWeight: 600 },
  linkBtn: {
    border: 'none',
    background: 'transparent',
    color: 'var(--accent)',
    fontWeight: 700,
    cursor: 'pointer',
    padding: 0,
    textDecoration: 'none',
  },
};
