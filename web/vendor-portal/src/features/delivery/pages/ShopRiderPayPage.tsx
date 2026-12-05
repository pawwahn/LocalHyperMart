import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { usePortalChrome } from '@/shared/layout/PortalChromeContext';
import { useAuth } from '@/shared/auth/AuthContext';
import { useVendorShop } from '@/features/shop/hooks/useVendorShop';
import { ApiError } from '@/shared/api/http';
import { Button, Card, ConfirmDialog } from '@/shared/ui';
import { DateRangePresetBar } from '@hlm-dates/DateRangePresetBar';
import { formatIsoDateRange } from '@hlm-dates/formatDateRange';
import { DEFAULT_REPORT_DATE_PRESET, isoIstDate, rangeForReportPreset, type ReportDatePreset } from '@hlm-dates/istReportPresets';
import { fetchShopRiderPay, recordShopRiderPay, type ShopRiderPayWorkspace } from '../api/shopRiderPayApi';

export const RIDER_PAY_UPDATED_EVENT = 'hlm.vendor.riderPayUpdated';

function money(n: number): string {
  return `₹${Number(n || 0).toFixed(2).replace(/\.00$/, '')}`;
}

type TripPick = {
  agentId: string;
  orderId: string;
  orderNumber: string;
  amount: number;
};

function tripKey(t: TripPick) {
  return `${t.agentId}:${t.orderId}`;
}

type ShopRiderPayPageProps = {
  /** Rendered inside Delivery agents tabs — hides duplicate page title chrome. */
  embedded?: boolean;
};

export function ShopRiderPayPage({ embedded }: ShopRiderPayPageProps) {
  const { session } = useAuth();
  const { shop } = useVendorShop();
  usePortalChrome({ title: 'Agent pay' }, !embedded);
  const initial = rangeForReportPreset(DEFAULT_REPORT_DATE_PRESET);
  const [preset, setPreset] = useState<ReportDatePreset>(DEFAULT_REPORT_DATE_PRESET);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [data, setData] = useState<ShopRiderPayWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirmOne, setConfirmOne] = useState<TripPick | null>(null);
  const [confirmBulk, setConfirmBulk] = useState<TripPick[] | null>(null);

  const scope = useMemo(() => {
    if (!session || !shop?.shopId || !shop.townId) return null;
    return { token: session.accessToken, vendorId: session.vendorId, townId: shop.townId };
  }, [session, shop?.shopId, shop?.townId]);

  const totals = useMemo(() => {
    if (!data) return { owed: 0, paid: 0, due: 0 };
    let owed = 0;
    let paid = 0;
    let due = 0;
    for (const agent of data.agents) {
      owed += Number(agent.owed || 0);
      paid += Number(agent.paid || 0);
      due += Number(agent.due || 0);
    }
    return { owed, paid, due };
  }, [data]);

  const unpaidTrips = useMemo(() => {
    if (!data) return [] as TripPick[];
    const out: TripPick[] = [];
    for (const agent of data.agents) {
      for (const trip of agent.trips) {
        if (!trip.paid) {
          out.push({
            agentId: agent.agentId,
            orderId: trip.orderId,
            orderNumber: trip.orderNumber,
            amount: Number(trip.amount || 0),
          });
        }
      }
    }
    return out;
  }, [data]);

  const load = useCallback(async () => {
    if (!scope) return;
    setLoading(true);
    setError(null);
    try {
      setData(await fetchShopRiderPay(scope.token, scope.vendorId, scope.townId, from, to));
      setSelected(new Set());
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

  async function persistPaid(trips: TripPick[]) {
    if (!scope || trips.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (const trip of trips) {
        await recordShopRiderPay(scope.token, scope.vendorId, scope.townId, {
          agentId: trip.agentId,
          orderId: trip.orderId,
          paymentMethod: 'CASH',
        });
      }
      window.dispatchEvent(new CustomEvent(RIDER_PAY_UPDATED_EVENT));
      await load();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(false);
      setConfirmOne(null);
      setConfirmBulk(null);
    }
  }

  function toggleTrip(trip: TripPick, on: boolean) {
    const key = tripKey(trip);
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function toggleAgentUnpaid(agentId: string, on: boolean) {
    const trips = unpaidTrips.filter((t) => t.agentId === agentId);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const t of trips) {
        const key = tripKey(t);
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }

  const selectedTrips = useMemo(
    () => unpaidTrips.filter((t) => selected.has(tripKey(t))),
    [unpaidTrips, selected],
  );

  const selectedTotal = useMemo(
    () => selectedTrips.reduce((s, t) => s + t.amount, 0),
    [selectedTrips],
  );

  return (
    <div style={styles.page}>
      <div style={styles.notice}>
        <strong>Shop cash only — not a KoyaKart payout.</strong> You pay your rider from COD / money you
        collected. This does not create or clear a KoyaKart bank bill (online and hub-COD trips use a separate
        KoyaKart → shop flow when applicable).
      </div>

      <div style={styles.summaryRow}>
        <SummaryTile style={styles.summaryDue}>
          <span style={styles.summaryLabel}>Still to pay rider</span>
          <strong style={styles.summaryValue}>{money(totals.due)}</strong>
        </SummaryTile>
        <SummaryTile style={styles.summaryPaid}>
          <span style={styles.summaryLabel}>Marked paid (this period)</span>
          <strong style={styles.summaryValue}>{money(totals.paid)}</strong>
        </SummaryTile>
      </div>

      <p style={styles.lead}>
        Mark when you paid your rider for a delivered trip. The rider sees it on their pay screen; Payouts shows
        rider balance separately from &quot;You pay KK&quot; bills.
      </p>
      {!embedded ? (
        <p style={styles.meta}>
          <Link to="/delivery-agents">Delivery agents</Link>
          {' · '}
          Town rate {money(data?.ratePerDelivery ?? 0)} / delivery (locked per trip at assign time)
        </p>
      ) : (
        <p style={styles.meta}>Town rate {money(data?.ratePerDelivery ?? 0)} / delivery</p>
      )}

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

      {selectedTrips.length > 0 ? (
        <div style={styles.bulkBar}>
          <span style={styles.bulkText}>
            {selectedTrips.length} trip{selectedTrips.length === 1 ? '' : 's'} · {money(selectedTotal)}
          </span>
          <Button
            size="sm"
            disabled={busy}
            onClick={() => setConfirmBulk([...selectedTrips])}
          >
            Mark selected paid
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      ) : null}

      {error ? <p style={styles.error}>{error}</p> : null}
      {loading && !data ? <p style={styles.muted}>Loading…</p> : null}

      {data?.agents.map((agent) => {
        const agentUnpaid = unpaidTrips.filter((t) => t.agentId === agent.agentId);
        const allSelected =
          agentUnpaid.length > 0 && agentUnpaid.every((t) => selected.has(tripKey(t)));
        return (
          <Card key={agent.agentId} style={styles.card}>
            <h2 style={styles.agentName}>
              {agent.agentName} · {agent.agentPhone}
            </h2>
            <p style={styles.agentMeta}>
              {agent.deliveries} trips · earned {money(agent.owed)} · you paid {money(agent.paid)} · due{' '}
              <strong>{money(agent.due)}</strong>
            </p>
            {agent.trips.length === 0 ? (
              <p style={styles.muted}>No delivered trips in this period.</p>
            ) : (
              <ul style={styles.list}>
                {agentUnpaid.length > 0 ? (
                  <li style={styles.selectAllRow}>
                    <label style={styles.checkLabel}>
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={(e) => toggleAgentUnpaid(agent.agentId, e.target.checked)}
                      />
                      Select all due trips for this rider
                    </label>
                  </li>
                ) : null}
                {agent.trips.map((trip) => {
                  const pick: TripPick = {
                    agentId: agent.agentId,
                    orderId: trip.orderId,
                    orderNumber: trip.orderNumber,
                    amount: Number(trip.amount || 0),
                  };
                  return (
                    <li
                      key={trip.orderId}
                      style={{
                        ...styles.row,
                        ...(trip.paid ? styles.rowPaid : null),
                      }}
                    >
                      <div style={styles.rowMain}>
                        {!trip.paid ? (
                          <input
                            type="checkbox"
                            checked={selected.has(tripKey(pick))}
                            onChange={(e) => toggleTrip(pick, e.target.checked)}
                            aria-label={`Select ${trip.orderNumber}`}
                          />
                        ) : (
                          <span style={styles.paidDot} aria-hidden />
                        )}
                        <div>
                          <div style={styles.order}>{trip.orderNumber}</div>
                          <div style={styles.sub}>
                            {trip.paid ? 'Paid to rider' : 'Due to rider'} · {money(trip.amount)}
                          </div>
                        </div>
                      </div>
                      {trip.paid ? (
                        <span style={styles.paidPill}>Paid</span>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => setConfirmOne(pick)}
                        >
                          Mark paid
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        );
      })}

      {data && data.agents.length === 0 ? (
        <p style={styles.muted}>No rider trips in this period. Add agents under the Agents tab.</p>
      ) : null}

      <ConfirmDialog
        open={confirmOne != null}
        title="Mark rider as paid?"
        description={
          confirmOne ? (
            <div style={styles.confirmBody}>
              <p style={styles.confirmLead}>
                Record that you paid <strong>{money(confirmOne.amount)}</strong> to your rider for{' '}
                <strong>{confirmOne.orderNumber}</strong> from shop cash / UPI (not KoyaKart).
              </p>
              <p style={styles.confirmSub}>The rider will see this on their pay screen. This cannot be undone here.</p>
            </div>
          ) : null
        }
        confirmLabel="Yes, mark paid"
        cancelLabel="Cancel"
        busy={busy}
        onConfirm={() => {
          if (confirmOne) void persistPaid([confirmOne]);
        }}
        onClose={() => {
          if (!busy) setConfirmOne(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulk != null && confirmBulk.length > 0}
        title={`Mark ${confirmBulk?.length ?? 0} trip${confirmBulk?.length === 1 ? '' : 's'} paid?`}
        description={
          confirmBulk ? (
            <div style={styles.confirmBody}>
              <p style={styles.confirmLead}>
                Total <strong>{money(confirmBulk.reduce((s, t) => s + t.amount, 0))}</strong> from shop cash to
                your rider(s). Not a KoyaKart bank payment.
              </p>
              <ul style={styles.confirmList}>
                {confirmBulk.slice(0, 8).map((t) => (
                  <li key={tripKey(t)}>
                    {t.orderNumber} · {money(t.amount)}
                  </li>
                ))}
                {confirmBulk.length > 8 ? <li>…and {confirmBulk.length - 8} more</li> : null}
              </ul>
            </div>
          ) : null
        }
        confirmLabel="Yes, mark all paid"
        cancelLabel="Cancel"
        busy={busy}
        onConfirm={() => {
          if (confirmBulk) void persistPaid(confirmBulk);
        }}
        onClose={() => {
          if (!busy) setConfirmBulk(null);
        }}
      />
    </div>
  );
}

function SummaryTile({ style, children }: { style?: CSSProperties; children: ReactNode }) {
  return <div style={style}>{children}</div>;
}

const styles: Record<string, CSSProperties> = {
  page: { display: 'grid', gap: '0.55rem', maxWidth: 720 },
  notice: {
    margin: 0,
    padding: '0.55rem 0.65rem',
    borderRadius: 12,
    border: '1px solid color-mix(in srgb, var(--brand, #009111) 28%, var(--border))',
    background: 'color-mix(in srgb, var(--brand, #009111) 7%, var(--bg-elevated))',
    fontSize: '0.76rem',
    fontWeight: 600,
    lineHeight: 1.45,
  },
  summaryRow: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' },
  summaryDue: {
    padding: '0.5rem 0.6rem',
    borderRadius: 12,
    border: '1px solid #fecaca',
    background: 'linear-gradient(165deg, #fff7ed, #fff)',
  },
  summaryPaid: {
    padding: '0.5rem 0.6rem',
    borderRadius: 12,
    border: '1px solid #bbf7d0',
    background: 'linear-gradient(165deg, #f0fdf4, #fff)',
  },
  summaryLabel: { display: 'block', fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' },
  summaryValue: { fontSize: '1.15rem', fontWeight: 800, color: 'var(--text)' },
  lead: { margin: 0, fontSize: '0.82rem', fontWeight: 600, lineHeight: 1.4 },
  meta: { margin: 0, fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' },
  range: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 650 },
  bulkBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.45rem',
    padding: '0.45rem 0.55rem',
    borderRadius: 12,
    background: 'var(--bg-muted)',
    border: '1px solid var(--border)',
  },
  bulkText: { flex: 1, fontSize: '0.78rem', fontWeight: 700 },
  error: { margin: 0, color: 'var(--danger)', fontWeight: 650, fontSize: '0.78rem' },
  muted: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 },
  card: { padding: '0.65rem 0.75rem' },
  agentName: { margin: 0, fontSize: '0.88rem', fontWeight: 800 },
  agentMeta: { margin: '0.25rem 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' },
  list: { margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '0.35rem' },
  selectAllRow: {
    padding: '0.25rem 0.35rem',
    fontSize: '0.72rem',
    fontWeight: 650,
    color: 'var(--text-muted)',
  },
  checkLabel: { display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' },
  row: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.5rem',
    padding: '0.45rem 0.5rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
  },
  rowPaid: { opacity: 0.92, background: 'color-mix(in srgb, #f0fdf4 40%, var(--bg))' },
  rowMain: { display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 },
  paidDot: { width: 16, height: 16, borderRadius: 4, background: '#86efac', flexShrink: 0 },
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
  confirmBody: { display: 'grid', gap: '0.35rem', textAlign: 'left' },
  confirmLead: { margin: 0, fontSize: '0.88rem', lineHeight: 1.45 },
  confirmSub: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' },
  confirmList: { margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem', fontWeight: 600 },
};