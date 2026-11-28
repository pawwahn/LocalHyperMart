import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DriverShell } from '../layout/DriverShell';
import { useAuth } from '@/shared/auth/AuthContext';
import {
  fetchDriverSubscriptionHistory,
  fetchDriverTripFeeBills,
  fetchTripHistory,
  payDriverTripFeeBill,
  type DriverHireTrip,
  type DriverSubscriptionPaymentRow,
  type DriverTripFeeBill,
} from '../api/driverHireDriverApi';
import { DriverTripFeeBillPayDialog } from '../components/DriverTripFeeBillPayDialog';
import { driverTripEndIso, formatDriverTripWhen } from '../lib/driverTripSchedule';
import { normalizeTripType, tripTypeLabel } from '../lib/driverHireTripType';
import { formatRupee } from '../lib/driverMoney';

type HistoryTab = 'bills' | 'trips' | 'plan';

const TAB_HINT: Record<HistoryTab, string> = {
  bills: 'Trip fee bills Koyakart sent you',
  trips: 'Finished rides and fare breakdown',
  plan: 'Driver subscription receipts',
};

export function DriverHistoryPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [history, setHistory] = useState<DriverHireTrip[]>([]);
  const [subPayments, setSubPayments] = useState<DriverSubscriptionPaymentRow[]>([]);
  const [tripFeeBills, setTripFeeBills] = useState<DriverTripFeeBill[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [payBill, setPayBill] = useState<DriverTripFeeBill | null>(null);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [tab, setTab] = useState<HistoryTab>('trips');
  const tabPinned = useRef(false);

  const billsBadge = tripFeeBills.length;

  const reload = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const [hist, subs, bills] = await Promise.all([
        fetchTripHistory(token).catch(() => [] as DriverHireTrip[]),
        fetchDriverSubscriptionHistory(token).catch(() => [] as DriverSubscriptionPaymentRow[]),
        fetchDriverTripFeeBills(token).catch(() => [] as DriverTripFeeBill[]),
      ]);
      setHistory(hist);
      setSubPayments(subs);
      setTripFeeBills(bills);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load history');
    }
  }, [token]);

  useEffect(() => {
    if (tabPinned.current) return;
    setTab(tripFeeBills.length > 0 ? 'bills' : 'trips');
  }, [tripFeeBills.length]);

  async function submitBillPayment(input: {
    payoutMethod: string;
    transactionReference: string;
    transactionNotes?: string;
  }) {
    if (!token || !payBill) return;
    setPaying(true);
    setPayError(null);
    try {
      const updated = await payDriverTripFeeBill(token, payBill.id, input);
      setTripFeeBills((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
      setPayBill(null);
    } catch (e) {
      setPayError(e instanceof Error ? e.message : 'Could not submit payment');
    } finally {
      setPaying(false);
    }
  }

  useEffect(() => {
    void reload();
  }, [reload]);

  function pickTab(next: HistoryTab) {
    tabPinned.current = true;
    setTab(next);
  }

  return (
    <DriverShell title="History & pay" subtitle={TAB_HINT[tab]} onRefresh={() => void reload()}>
      <div style={styles.page}>
        <div role="tablist" aria-label="History sections" style={styles.tabBar}>
          <HistoryTabButton
            id="bills"
            selected={tab === 'bills'}
            badge={billsBadge}
            onClick={() => pickTab('bills')}
          >
            Bills
          </HistoryTabButton>
          <HistoryTabButton id="trips" selected={tab === 'trips'} onClick={() => pickTab('trips')}>
            Trips
          </HistoryTabButton>
          <HistoryTabButton id="plan" selected={tab === 'plan'} onClick={() => pickTab('plan')}>
            Plan
          </HistoryTabButton>
        </div>

        {error ? <p style={styles.err}>{error}</p> : null}

        {tab === 'bills' ? (
          <section
            id="dh-history-panel-bills"
            role="tabpanel"
            aria-labelledby="dh-history-tab-bills"
            style={styles.billsSection}
          >
            {tripFeeBills.length === 0 ? (
              <p style={styles.empty}>No open bills. When Koyakart sends a trip fee bill, it appears here.</p>
            ) : (
              <div style={styles.list}>
                {tripFeeBills.map((bill) => {
                  const awaiting = Boolean(bill.vendorPaidAt) && bill.status !== 'PAID';
                  const rejected = Boolean(bill.vendorPaymentRejectedAt);
                  return (
                    <div key={bill.id} style={styles.billRow}>
                      <div style={styles.billTop}>
                        <span style={styles.billAmt}>{formatRupee(Number(bill.netAmount ?? 0))}</span>
                        <span style={styles.billInv}>{bill.serviceInvoiceNumber ?? 'Bill'}</span>
                      </div>
                      <p style={styles.billPeriod}>
                        {formatBillPeriod(bill.periodStart, bill.periodEnd)}
                        {(bill.lines?.length ?? 0) > 0
                          ? ` · ${bill.lines!.length} trip${bill.lines!.length === 1 ? '' : 's'}`
                          : ''}
                      </p>
                      {awaiting ? (
                        <p style={styles.awaiting}>
                          Payment reported ({bill.vendorPaymentReference ?? '—'}) · awaiting Koyakart confirmation
                        </p>
                      ) : rejected ? (
                        <p style={styles.billReject}>Payment not received — tap Pay to send again</p>
                      ) : null}
                      <button
                        type="button"
                        style={styles.payBtn}
                        onClick={() => {
                          setPayError(null);
                          setPayBill(bill);
                        }}
                      >
                        {awaiting ? 'Update payment' : rejected ? 'Pay again' : 'Pay bill'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}

        {tab === 'plan' ? (
          <section id="dh-history-panel-plan" role="tabpanel" aria-labelledby="dh-history-tab-plan" style={styles.card}>
            {subPayments.length === 0 ? (
              <p style={styles.empty}>No subscription payments on record yet.</p>
            ) : (
              <div style={styles.list}>
                {subPayments.map((p) => (
                  <div key={p.purchaseId} style={styles.payRow}>
                    <p style={styles.payRowMain}>
                      {p.plan === 'YEARLY' ? 'Yearly' : 'Monthly'} plan · {formatRupee(p.amount)}
                    </p>
                    <p style={styles.payRowSub}>
                      {p.paidAt ? formatDriverTripWhen(p.paidAt) : formatDriverTripWhen(p.createdAt)} · {p.status}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {tab === 'trips' ? (
          <section id="dh-history-panel-trips" role="tabpanel" aria-labelledby="dh-history-tab-trips" style={styles.card}>
            {history.length === 0 ? (
              <p style={styles.empty}>No completed trips yet. Finish a ride to see it here.</p>
            ) : (
              <div style={styles.list}>
                {history.map((row) => (
                  <Link key={row.id} to={`/hire-driver/trip/${row.id}`} className="hlm-dh-trip-link" style={styles.tripLink}>
                    <div style={styles.tripTop}>
                      <span style={styles.tripId}>{row.orderNumber}</span>
                      <TripTypeBadge row={row} />
                      <span style={styles.tripPill}>{row.statusLabel}</span>
                    </div>
                    <p style={styles.route}>
                      {row.pickupText} → {row.dropText}
                    </p>
                    <p style={styles.when}>
                      Start {formatDriverTripWhen(row.tripStartAt)}
                      {driverTripEndIso(row) ? ` · End ${formatDriverTripWhen(driverTripEndIso(row)!)}` : ''}
                    </p>
                    {row.completedAt ? (
                      <p style={styles.completed}>Finished {formatDriverTripWhen(row.completedAt)}</p>
                    ) : null}
                    <div style={styles.money}>
                      {row.estimatedFareAmount != null && row.estimatedFareAmount > 0 ? (
                        <span style={styles.earn}>Customer fare (est.) {formatRupee(row.estimatedFareAmount)}</span>
                      ) : null}
                      {row.driverPerRidePlatformFee != null && row.driverPerRidePlatformFee > 0 ? (
                        <span style={styles.fee}>
                          Koyakart trip fee {formatRupee(row.driverPerRidePlatformFee)}
                          {row.driverPerRidePlatformFeeBilled ? ' · Billed' : ' · Bill pending'}
                        </span>
                      ) : null}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </div>
      <DriverTripFeeBillPayDialog
        open={payBill != null}
        bill={payBill}
        busy={paying}
        error={payError}
        onClose={() => {
          if (!paying) setPayBill(null);
        }}
        onSubmit={(input) => void submitBillPayment(input)}
      />
    </DriverShell>
  );
}

function HistoryTabButton({
  id,
  selected,
  badge,
  onClick,
  children,
}: {
  id: HistoryTab;
  selected: boolean;
  badge?: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      id={`dh-history-tab-${id}`}
      aria-selected={selected}
      aria-controls={`dh-history-panel-${id}`}
      style={{ ...styles.tabBtn, ...(selected ? styles.tabBtnOn : null) }}
      onClick={onClick}
    >
      <span>{children}</span>
      {badge != null && badge > 0 ? <span style={styles.tabBadge}>{badge}</span> : null}
    </button>
  );
}

function formatBillPeriod(start?: string | null, end?: string | null): string {
  if (!start) return 'Period';
  const fmt = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  if (!end || end === start) return fmt(start);
  return `${fmt(start)} – ${fmt(end)}`;
}

function TripTypeBadge({ row }: { row: DriverHireTrip }) {
  const type = normalizeTripType(row.tripType);
  const typeLabel = row.tripTypeLabel ?? tripTypeLabel(type);
  const oneWay = type === 'ONE_WAY';
  return (
    <span
      style={{
        ...styles.typeBadge,
        ...(oneWay ? styles.typeOneWay : styles.typeRound),
      }}
    >
      {typeLabel}
    </span>
  );
}

const styles: Record<string, CSSProperties> = {
  page: { display: 'grid', gap: '0.45rem' },
  tabBar: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr 1fr',
    gap: '0.28rem',
    padding: '0.22rem',
    borderRadius: 12,
    background: 'var(--bg-muted)',
    border: '1px solid var(--border)',
  },
  tabBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.28rem',
    padding: '0.38rem 0.35rem',
    borderRadius: 10,
    border: 'none',
    background: 'transparent',
    fontSize: '0.72rem',
    fontWeight: 800,
    color: 'var(--text-muted)',
    cursor: 'pointer',
  },
  tabBtnOn: {
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    boxShadow: 'var(--shadow-soft)',
  },
  tabBadge: {
    minWidth: '1.05rem',
    padding: '0.05rem 0.28rem',
    borderRadius: 999,
    background: '#b45309',
    color: '#fff',
    fontSize: '0.58rem',
    fontWeight: 900,
    lineHeight: 1.2,
  },
  err: { margin: 0, fontSize: '0.78rem', color: '#b91c1c', fontWeight: 700 },
  card: {
    padding: '0.65rem',
    borderRadius: 'var(--radius-lg)',
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-soft)',
    display: 'grid',
    gap: '0.45rem',
  },
  empty: {
    margin: 0,
    fontSize: '0.78rem',
    color: 'var(--text-muted)',
    lineHeight: 1.4,
  },
  list: { display: 'grid', gap: '0.45rem' },
  tripLink: {
    display: 'grid',
    gap: '0.28rem',
    padding: '0.5rem',
    borderRadius: 12,
    background: 'var(--bg-muted)',
    border: '1px solid var(--border)',
    textDecoration: 'none',
    color: 'inherit',
  },
  tripTop: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.35rem',
  },
  tripId: { fontSize: '0.82rem', fontWeight: 900, color: 'var(--text)' },
  typeBadge: {
    fontSize: '0.58rem',
    fontWeight: 800,
    padding: '0.15rem 0.38rem',
    borderRadius: 999,
  },
  typeRound: {
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg-elevated))',
    color: 'var(--accent-hover)',
  },
  typeOneWay: {
    background: 'color-mix(in srgb, var(--danger) 10%, var(--bg-elevated))',
    color: '#b91c1c',
  },
  tripPill: {
    marginLeft: 'auto',
    fontSize: '0.58rem',
    fontWeight: 800,
    padding: '0.2rem 0.4rem',
    borderRadius: 999,
    background: 'var(--bg-elevated)',
    color: 'var(--text-muted)',
    border: '1px solid var(--border)',
  },
  route: { margin: 0, fontSize: '0.78rem', fontWeight: 800, lineHeight: 1.3 },
  when: { margin: 0, fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)' },
  completed: { margin: 0, fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)' },
  money: { display: 'grid', gap: '0.15rem', fontSize: '0.72rem', fontWeight: 800 },
  earn: { color: 'var(--accent-hover)' },
  fee: { color: '#b45309' },
  payRow: {
    padding: '0.35rem 0',
    borderBottom: '1px solid color-mix(in srgb, var(--border) 85%, transparent)',
  },
  payRowMain: { margin: 0, fontSize: '0.78rem', fontWeight: 800 },
  payRowSub: { margin: '0.12rem 0 0', fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 },
  billsSection: {
    padding: '0.65rem',
    borderRadius: 'var(--radius-lg)',
    background: 'color-mix(in srgb, #b45309 8%, var(--bg-elevated))',
    border: '1px solid color-mix(in srgb, #b45309 35%, var(--border))',
    display: 'grid',
    gap: '0.45rem',
  },
  billRow: {
    padding: '0.5rem',
    borderRadius: 12,
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    display: 'grid',
    gap: '0.28rem',
  },
  billTop: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0.35rem' },
  billAmt: { fontSize: '0.95rem', fontWeight: 900, color: '#b45309' },
  billInv: { fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' },
  billPeriod: { margin: 0, fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)' },
  awaiting: { margin: 0, fontSize: '0.68rem', fontWeight: 700, color: 'var(--accent-hover)' },
  billReject: { margin: 0, fontSize: '0.68rem', fontWeight: 700, color: '#b91c1c' },
  payBtn: {
    justifySelf: 'start',
    marginTop: '0.15rem',
    padding: '0.38rem 0.65rem',
    borderRadius: 999,
    border: 'none',
    background: 'var(--accent)',
    color: 'var(--accent-fg, #fff)',
    fontSize: '0.72rem',
    fontWeight: 900,
    cursor: 'pointer',
  },
};