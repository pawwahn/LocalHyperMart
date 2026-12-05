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

type AgentRow = ShopRiderPayWorkspace['agents'][number];

function money(n: number): string {
  return `₹${Number(n || 0).toFixed(2).replace(/\.00$/, '')}`;
}

function agentHasUnpaid(agent: AgentRow): boolean {
  return agent.trips.some((t) => !t.paid);
}

function agentDueAmount(agent: AgentRow): number {
  const fromTrips = agent.trips.filter((t) => !t.paid).reduce((s, t) => s + Number(t.amount || 0), 0);
  const fromRow = Number(agent.due || 0);
  return fromRow > 0 ? fromRow : fromTrips;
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
  const [focusAgentId, setFocusAgentId] = useState('');
  const [showPaidTrips, setShowPaidTrips] = useState(false);

  const scope = useMemo(() => {
    if (!session || !shop?.shopId || !shop.townId) return null;
    return { token: session.accessToken, vendorId: session.vendorId, townId: shop.townId };
  }, [session, shop?.shopId, shop?.townId]);

  /** Riders who still need shop cash in this period — hide fully settled names to avoid double pay. */
  const agentsOwing = useMemo(() => {
    if (!data) return [] as AgentRow[];
    return data.agents.filter((a) => agentHasUnpaid(a) && agentDueAmount(a) > 0);
  }, [data]);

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

  const focusAgent = useMemo(
    () => agentsOwing.find((a) => a.agentId === focusAgentId) ?? null,
    [agentsOwing, focusAgentId],
  );

  const unpaidTrips = useMemo(() => {
    if (!focusAgent) return [] as TripPick[];
    const out: TripPick[] = [];
    for (const trip of focusAgent.trips) {
      if (!trip.paid) {
        out.push({
          agentId: focusAgent.agentId,
          orderId: trip.orderId,
          orderNumber: trip.orderNumber,
          amount: Number(trip.amount || 0),
        });
      }
    }
    return out;
  }, [focusAgent]);

  const paidTripsForFocus = useMemo(() => {
    if (!focusAgent || !showPaidTrips) return [];
    return focusAgent.trips.filter((t) => t.paid);
  }, [focusAgent, showPaidTrips]);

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

  useEffect(() => {
    if (agentsOwing.length === 0) {
      setFocusAgentId('');
      return;
    }
    const stillValid = agentsOwing.some((a) => a.agentId === focusAgentId);
    if (!stillValid) setFocusAgentId(agentsOwing[0].agentId);
  }, [agentsOwing, focusAgentId]);

  useEffect(() => {
    setSelected(new Set());
    setShowPaidTrips(false);
  }, [focusAgentId, from, to]);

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

  function toggleAllUnpaid(on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const t of unpaidTrips) {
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

  const allUnpaidSelected =
    unpaidTrips.length > 0 && unpaidTrips.every((t) => selected.has(tripKey(t)));

  const focusDue = focusAgent ? agentDueAmount(focusAgent) : 0;

  return (
    <div style={styles.shell}>
      <aside style={styles.sidebar}>
        <div style={styles.notice}>
          <strong>Shop cash only</strong> — not KoyaKart bank pay. Mark trips only after you paid the rider from
          COD / cash you hold.
        </div>

        <Stack style={styles.sidebarStats}>
          <div style={styles.statDue}>
            <span style={styles.statLabel}>Total due (period)</span>
            <strong style={styles.statValueDue}>{money(totals.due)}</strong>
          </div>
          <div style={styles.statPaid}>
            <span style={styles.statLabel}>Marked paid</span>
            <strong style={styles.statValuePaid}>{money(totals.paid)}</strong>
          </div>
        </Stack>

        <Card style={styles.sidebarCard}>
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
          <p style={styles.meta}>
            Town rate {money(data?.ratePerDelivery ?? 0)} / delivery{' '}
            {!embedded ? (
              <>
                · <Link to="/delivery-agents?tab=list">All agents</Link>
              </>
            ) : null}
          </p>

          <label style={styles.selectWrap}>
            <span style={styles.selectLabel}>Rider to pay (due only)</span>
            <select
              style={styles.select}
              value={focusAgentId}
              disabled={agentsOwing.length === 0 || loading}
              onChange={(e) => setFocusAgentId(e.target.value)}
              aria-label="Select rider with balance due"
            >
              {agentsOwing.length === 0 ? (
                <option value="">No rider balance due</option>
              ) : (
                agentsOwing.map((a) => (
                  <option key={a.agentId} value={a.agentId}>
                    {a.agentName} · {a.agentPhone} — due {money(agentDueAmount(a))} (
                    {a.trips.filter((t) => !t.paid).length} trip
                    {a.trips.filter((t) => !t.paid).length === 1 ? '' : 's'})
                  </option>
                ))
              )}
            </select>
          </label>
          {agentsOwing.length > 0 ? (
            <p style={styles.selectHint}>
              Fully paid riders are hidden here so you cannot mark the same trip twice.
            </p>
          ) : null}
        </Card>
      </aside>

      <main style={styles.main}>
        {error ? <p style={styles.error}>{error}</p> : null}
        {loading && !data ? <p style={styles.muted}>Loading…</p> : null}

        {!loading && data && agentsOwing.length === 0 ? (
          <Card style={styles.emptyHero}>
            <p style={styles.emptyTitle}>All caught up</p>
            <p style={styles.muted}>
              No delivery agent needs payment in this period
              {totals.paid > 0 ? ` — you already marked ${money(totals.paid)} paid` : ''}.
            </p>
            <p style={styles.muted}>Change the date range to see other trips, or check Payouts for KoyaKart bills.</p>
          </Card>
        ) : null}

        {focusAgent ? (
          <Card style={styles.detailCard}>
            <div style={styles.detailHead}>
              <div>
                <h2 style={styles.agentName}>{focusAgent.agentName}</h2>
                <p style={styles.agentPhone}>{focusAgent.agentPhone}</p>
              </div>
              <div style={styles.dueBadge}>
                <span style={styles.dueBadgeLabel}>Pay this rider</span>
                <strong style={styles.dueBadgeAmt}>{money(focusDue)}</strong>
                <span style={styles.dueBadgeSub}>
                  {unpaidTrips.length} due trip{unpaidTrips.length === 1 ? '' : 's'} · {focusAgent.deliveries} delivered
                  in period
                </span>
              </div>
            </div>

            {selectedTrips.length > 0 ? (
              <div style={styles.bulkBar}>
                <span style={styles.bulkText}>
                  {selectedTrips.length} selected · {money(selectedTotal)}
                </span>
                <Button size="sm" disabled={busy} onClick={() => setConfirmBulk([...selectedTrips])}>
                  Mark selected paid
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelected(new Set())}>
                  Clear
                </Button>
              </div>
            ) : null}

            {unpaidTrips.length === 0 ? (
              <p style={styles.muted}>No due trips — this rider should drop from the list after refresh.</p>
            ) : (
              <ul style={styles.list}>
                <li style={styles.selectAllRow}>
                  <label style={styles.checkLabel}>
                    <input
                      type="checkbox"
                      checked={allUnpaidSelected}
                      onChange={(e) => toggleAllUnpaid(e.target.checked)}
                    />
                    Select all due trips
                  </label>
                </li>
                {unpaidTrips.map((pick) => (
                  <li key={pick.orderId} style={styles.row}>
                    <div style={styles.rowMain}>
                      <input
                        type="checkbox"
                        checked={selected.has(tripKey(pick))}
                        onChange={(e) => toggleTrip(pick, e.target.checked)}
                        aria-label={`Select ${pick.orderNumber}`}
                      />
                      <div>
                        <div style={styles.order}>{pick.orderNumber}</div>
                        <div style={styles.sub}>Due to rider · {money(pick.amount)}</div>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setConfirmOne(pick)}
                    >
                      Mark paid
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            {focusAgent.paid > 0 || focusAgent.trips.some((t) => t.paid) ? (
              <Stack style={styles.paidSection}>
                <button
                  type="button"
                  style={styles.paidToggle}
                  onClick={() => setShowPaidTrips((v) => !v)}
                >
                  {showPaidTrips ? 'Hide' : 'View'} trips already marked paid ({focusAgent.trips.filter((t) => t.paid).length})
                </button>
                {showPaidTrips && paidTripsForFocus.length > 0 ? (
                  <ul style={styles.paidList}>
                    {paidTripsForFocus.map((trip) => (
                      <li key={trip.orderId} style={styles.rowPaid}>
                        <div>
                          <div style={styles.order}>{trip.orderNumber}</div>
                          <div style={styles.sub}>Paid to rider · {money(trip.amount)}</div>
                        </div>
                        <span style={styles.paidPill}>Paid</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {showPaidTrips ? (
                  <p style={styles.paidWarn}>Read-only — use Mark paid only on due trips above.</p>
                ) : null}
              </Stack>
            ) : null}
          </Card>
        ) : null}

        {data && data.agents.length === 0 && !loading ? (
          <p style={styles.muted}>No rider trips in this period. Add agents under the Agents tab.</p>
        ) : null}
      </main>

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
                Total <strong>{money(confirmBulk.reduce((s, t) => s + t.amount, 0))}</strong> from shop cash to your
                rider. Not a KoyaKart bank payment.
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

function Stack({ style, children }: { style?: CSSProperties; children: ReactNode }) {
  return <div style={style}>{children}</div>;
}

const styles: Record<string, CSSProperties> = {
  shell: {
    display: 'grid',
    gridTemplateColumns: 'minmax(260px, 320px) minmax(0, 1fr)',
    gap: '0.75rem',
    alignItems: 'start',
    width: '100%',
    maxWidth: 'min(1180px, 100%)',
  },
  sidebar: { display: 'grid', gap: '0.5rem', minWidth: 0 },
  main: { display: 'grid', gap: '0.5rem', minWidth: 0 },
  notice: {
    margin: 0,
    padding: '0.45rem 0.55rem',
    borderRadius: 12,
    border: '1px solid color-mix(in srgb, var(--brand, #009111) 28%, var(--border))',
    background: 'color-mix(in srgb, var(--brand, #009111) 7%, var(--bg-elevated))',
    fontSize: '0.72rem',
    fontWeight: 600,
    lineHeight: 1.4,
  },
  sidebarStats: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '0.4rem',
  },
  statDue: {
    padding: '0.45rem 0.5rem',
    borderRadius: 12,
    border: '1px solid #fed7aa',
    background: 'linear-gradient(160deg, #fff7ed 0%, #fff 85%)',
  },
  statPaid: {
    padding: '0.45rem 0.5rem',
    borderRadius: 12,
    border: '1px solid #bbf7d0',
    background: 'linear-gradient(160deg, #ecfdf5 0%, #fff 85%)',
  },
  statLabel: {
    display: 'block',
    fontSize: '0.62rem',
    fontWeight: 800,
    color: 'var(--text-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  statValueDue: { display: 'block', fontSize: '1.1rem', fontWeight: 900, color: '#c2410c', marginTop: '0.1rem' },
  statValuePaid: { display: 'block', fontSize: '1.1rem', fontWeight: 900, color: '#15803d', marginTop: '0.1rem' },
  sidebarCard: { padding: '0.55rem 0.65rem', display: 'grid', gap: '0.45rem' },
  range: { margin: 0, fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 650 },
  meta: { margin: 0, fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)' },
  selectWrap: { display: 'grid', gap: '0.25rem' },
  selectLabel: { fontSize: '0.7rem', fontWeight: 800, color: 'var(--text)' },
  select: {
    width: '100%',
    padding: '0.45rem 0.5rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    fontSize: '0.78rem',
    fontWeight: 600,
  },
  selectHint: { margin: 0, fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600, lineHeight: 1.35 },
  detailCard: {
    padding: '0.75rem 0.85rem',
    border: '1px solid var(--border)',
    boxShadow: '0 12px 40px -28px rgba(15, 23, 20, 0.35)',
  },
  detailHead: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '0.65rem',
    marginBottom: '0.55rem',
    paddingBottom: '0.55rem',
    borderBottom: '1px solid var(--border)',
  },
  agentName: { margin: 0, fontSize: '1.05rem', fontWeight: 900 },
  agentPhone: { margin: '0.15rem 0 0', fontSize: '0.78rem', fontWeight: 650, color: 'var(--text-muted)' },
  dueBadge: {
    textAlign: 'right',
    padding: '0.45rem 0.65rem',
    borderRadius: 14,
    background: 'linear-gradient(145deg, #fff7ed, #ffedd5)',
    border: '1px solid #fdba74',
    minWidth: 140,
  },
  dueBadgeLabel: {
    display: 'block',
    fontSize: '0.62rem',
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: '#9a3412',
  },
  dueBadgeAmt: { display: 'block', fontSize: '1.45rem', fontWeight: 900, color: '#c2410c', lineHeight: 1.1 },
  dueBadgeSub: { display: 'block', fontSize: '0.68rem', fontWeight: 600, color: '#9a3412', marginTop: '0.15rem' },
  emptyHero: {
    padding: '1.25rem 1rem',
    textAlign: 'center',
    background: 'linear-gradient(165deg, #f0fdf4, var(--bg-elevated))',
  },
  emptyTitle: { margin: '0 0 0.35rem', fontSize: '1.05rem', fontWeight: 900 },
  bulkBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.45rem',
    padding: '0.4rem 0.5rem',
    borderRadius: 10,
    background: 'var(--bg-muted)',
    border: '1px solid var(--border)',
    marginBottom: '0.45rem',
  },
  bulkText: { flex: 1, fontSize: '0.78rem', fontWeight: 700 },
  error: { margin: 0, color: 'var(--danger)', fontWeight: 650, fontSize: '0.78rem' },
  muted: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 },
  list: { margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '0.35rem' },
  selectAllRow: {
    padding: '0.2rem 0.35rem',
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
    padding: '0.5rem 0.55rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
  },
  rowMain: { display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 },
  order: { fontSize: '0.8rem', fontWeight: 800 },
  sub: { fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)' },
  paidSection: { marginTop: '0.65rem', paddingTop: '0.5rem', borderTop: '1px dashed var(--border)' },
  paidToggle: {
    border: 'none',
    background: 'transparent',
    padding: 0,
    fontSize: '0.72rem',
    fontWeight: 700,
    color: 'var(--brand)',
    cursor: 'pointer',
    textDecoration: 'underline',
    textUnderlineOffset: '2px',
  },
  paidList: { margin: '0.35rem 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: '0.3rem' },
  rowPaid: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.5rem',
    padding: '0.4rem 0.5rem',
    borderRadius: 8,
    background: 'color-mix(in srgb, #f0fdf4 55%, var(--bg))',
    opacity: 0.95,
  },
  paidPill: {
    fontSize: '0.65rem',
    fontWeight: 800,
    padding: '0.2rem 0.5rem',
    borderRadius: 999,
    background: '#dcfce7',
    color: '#15803d',
  },
  paidWarn: { margin: '0.35rem 0 0', fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 },
  confirmBody: { display: 'grid', gap: '0.35rem', textAlign: 'left' },
  confirmLead: { margin: 0, fontSize: '0.88rem', lineHeight: 1.45 },
  confirmSub: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' },
  confirmList: { margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem', fontWeight: 600 },
};