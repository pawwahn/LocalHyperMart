import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { usePortalChrome } from '@/shared/layout/PortalChromeContext';
import { useAuth } from '@/shared/auth/AuthContext';
import { useVendorShop } from '@/features/shop/hooks/useVendorShop';
import { ApiError } from '@/shared/api/http';
import { Button, Card } from '@/shared/ui';
import { DateRangePresetBar } from '@hlm-dates/DateRangePresetBar';
import { formatIsoDateRange } from '@hlm-dates/formatDateRange';
import { DEFAULT_REPORT_DATE_PRESET, isoIstDate, rangeForReportPreset, type ReportDatePreset } from '@hlm-dates/istReportPresets';
import { fetchShopRiderPay, recordShopRiderPay, type ShopRiderPayWorkspace } from '../api/shopRiderPayApi';

function money(n: number): string {
  return `₹${Number(n || 0).toFixed(2).replace(/\.00$/, '')}`;
}

export function ShopRiderPayPage() {
  const { session } = useAuth();
  const { shop } = useVendorShop();
  usePortalChrome({ title: 'Pay delivery rider' });
  const initial = rangeForReportPreset(DEFAULT_REPORT_DATE_PRESET);
  const [preset, setPreset] = useState<ReportDatePreset>(DEFAULT_REPORT_DATE_PRESET);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [data, setData] = useState<ShopRiderPayWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyOrder, setBusyOrder] = useState<string | null>(null);

  const scope = useMemo(() => {
    if (!session || !shop?.shopId || !shop.townId) return null;
    return { token: session.accessToken, vendorId: session.vendorId, townId: shop.townId };
  }, [session, shop?.shopId, shop?.townId]);

  const load = useCallback(async () => {
    if (!scope) return;
    setLoading(true);
    setError(null);
    try {
      setData(await fetchShopRiderPay(scope.token, scope.vendorId, scope.townId, from, to));
    } catch (err) {
      setData(null);
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load rider pay');
    } finally {
      setLoading(false);
    }
  }, [scope, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  async function markPaid(agentId: string, orderId: string) {
    if (!scope) return;
    setBusyOrder(orderId);
    setError(null);
    try {
      await recordShopRiderPay(scope.token, scope.vendorId, scope.townId, {
        agentId,
        orderId,
        paymentMethod: 'CASH',
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusyOrder(null);
    }
  }

  return (
    <div style={styles.page}>
      <p style={styles.lead}>
        Mark when you paid your rider for a delivered trip. The rider sees the same on their pay screen.
      </p>
      <p style={styles.meta}>
        <Link to="/delivery-agents">Delivery agents</Link>
        {' · '}
        Rate {money(data?.ratePerDelivery ?? 0)} / delivery (town setting)
      </p>

      <DateRangePresetBar
        preset={preset}
        from={from}
        to={to}
        onPresetChange={setPreset}
        onFromChange={setFrom}
        onToChange={setTo}
        maxDate={isoIstDate()}
        ariaLabel="Rider pay period"
      />
      {data ? <p style={styles.range}>{formatIsoDateRange(data.from, data.to)} · IST</p> : null}
      {error ? <p style={styles.error}>{error}</p> : null}
      {loading && !data ? <p style={styles.muted}>Loading…</p> : null}

      {data?.agents.map((agent) => (
        <Card key={agent.agentId} style={styles.card}>
          <h2 style={styles.agentName}>
            {agent.agentName} · {agent.agentPhone}
          </h2>
          <p style={styles.agentMeta}>
            {agent.deliveries} trips · owed {money(agent.owed)} · paid {money(agent.paid)} · due{' '}
            <strong>{money(agent.due)}</strong>
          </p>
          {agent.trips.length === 0 ? (
            <p style={styles.muted}>No delivered trips in this period.</p>
          ) : (
            <ul style={styles.list}>
              {agent.trips.map((trip) => (
                <li key={trip.orderId} style={styles.row}>
                  <div>
                    <div style={styles.order}>{trip.orderNumber}</div>
                    <div style={styles.sub}>{trip.paid ? 'Paid' : 'Due'} · {money(trip.amount)}</div>
                  </div>
                  {trip.paid ? (
                    <span style={styles.paidPill}>Paid</span>
                  ) : (
                    <Button
                      size="sm"
                      disabled={busyOrder === trip.orderId}
                      onClick={() => void markPaid(agent.agentId, trip.orderId)}
                    >
                      {busyOrder === trip.orderId ? 'Saving…' : 'Mark paid'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}

      {data && data.agents.length === 0 ? (
        <p style={styles.muted}>No rider trips to pay in this period. Link agents under Delivery agents.</p>
      ) : null}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  page: { display: 'grid', gap: '0.55rem', maxWidth: 720 },
  lead: { margin: 0, fontSize: '0.82rem', fontWeight: 600, lineHeight: 1.4 },
  meta: { margin: 0, fontSize: '0.75rem', fontWeight: 600 },
  range: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 650 },
  error: { margin: 0, color: 'var(--danger)', fontWeight: 650, fontSize: '0.78rem' },
  muted: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 },
  card: { padding: '0.65rem 0.75rem' },
  agentName: { margin: 0, fontSize: '0.88rem', fontWeight: 800 },
  agentMeta: { margin: '0.25rem 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' },
  list: { margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '0.35rem' },
  row: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.5rem',
    padding: '0.4rem 0.5rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
  },
  order: { fontSize: '0.78rem', fontWeight: 800 },
  sub: { fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)' },
  paidPill: {
    fontSize: '0.65rem',
    fontWeight: 800,
    padding: '0.2rem 0.5rem',
    borderRadius: 999,
    background: '#f0fdf4',
    color: '#15803d',
  },
};