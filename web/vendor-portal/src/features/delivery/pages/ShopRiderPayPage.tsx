import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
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
  const paidCountFocus = focusAgent ? focusAgent.trips.filter((t) => t.paid).length : 0;

  return (
    <div className="rp-root">
      <style>{RIDER_PAY_CSS}</style>
      <Card elevated className="rp-panel" style={styles.panel}>
        <header className="rp-hero">
          <div className="rp-heroCopy">
            <p className="rp-kicker">Shop cash only · not KoyaKart bank pay</p>
            <h2 className="rp-heroTitle">Agent pay</h2>
            <p className="rp-heroSub">
              Mark trips after you paid the rider from COD or cash you hold. Settled riders stay hidden so you cannot
              pay twice.
            </p>
          </div>
          <div className="rp-heroStats">
            <div className="rp-stat rp-statDue">
              <span className="rp-statLbl">Due this period</span>
              <strong className="rp-statVal">{money(totals.due)}</strong>
            </div>
            <div className="rp-stat rp-statPaid">
              <span className="rp-statLbl">Marked paid</span>
              <strong className="rp-statVal">{money(totals.paid)}</strong>
            </div>
            <div className="rp-stat rp-statRate">
              <span className="rp-statLbl">Town rate</span>
              <strong className="rp-statVal">{money(data?.ratePerDelivery ?? 0)}</strong>
              <span className="rp-statNote">per delivery</span>
            </div>
          </div>
        </header>

        <div className="rp-filters">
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
          <div className="rp-filterMeta">
            {data ? <span>{formatIsoDateRange(data.from, data.to)} · IST</span> : null}
            {!embedded ? (
              <Link to="/delivery-agents?tab=list">Manage all agents</Link>
            ) : null}
          </div>
        </div>

        {error ? <p className="rp-error">{error}</p> : null}
        {loading && !data ? <p className="rp-muted rp-loading">Loading rider pay…</p> : null}

        {!loading && data && agentsOwing.length === 0 ? (
          <div className="rp-empty">
            <div className="rp-emptyIcon" aria-hidden>
              ✓
            </div>
            <p className="rp-emptyTitle">All riders paid for this period</p>
            <p className="rp-muted">
              {totals.paid > 0
                ? `You marked ${money(totals.paid)} paid. Nothing left to pay.`
                : 'No vendor-agent trips need cash in this date range.'}
            </p>
          </div>
        ) : null}

        {agentsOwing.length > 0 ? (
          <>
            <p className="rp-sectionLbl">Who you still owe ({agentsOwing.length})</p>
            <div className="rp-riderRail" role="tablist" aria-label="Riders with balance due">
              {agentsOwing.map((a) => {
                const due = agentDueAmount(a);
                const dueTrips = a.trips.filter((t) => !t.paid).length;
                const active = a.agentId === focusAgentId;
                const initial = (a.agentName || '?').trim().charAt(0).toUpperCase();
                return (
                  <button
                    key={a.agentId}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={active ? 'rp-riderChip on' : 'rp-riderChip'}
                    onClick={() => setFocusAgentId(a.agentId)}
                  >
                    <span className="rp-avatar">{initial}</span>
                    <span className="rp-riderText">
                      <strong>{a.agentName}</strong>
                      <em>{a.agentPhone}</em>
                    </span>
                    <span className="rp-riderDue">
                      {money(due)}
                      <small>
                        {dueTrips} trip{dueTrips === 1 ? '' : 's'}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : null}

        {focusAgent ? (
          <section className="rp-workspace">
            <div className="rp-agentBar">
              <div className="rp-agentIdentity">
                <span className="rp-avatar rp-avatarLg">
                  {(focusAgent.agentName || '?').trim().charAt(0).toUpperCase()}
                </span>
                <div>
                  <h3 className="rp-agentName">{focusAgent.agentName}</h3>
                  <p className="rp-agentPhone">{focusAgent.agentPhone}</p>
                </div>
              </div>
              <div className="rp-payTarget">
                <span className="rp-payLbl">Pay this rider now</span>
                <strong className="rp-payAmt">{money(focusDue)}</strong>
                <span className="rp-paySub">
                  {unpaidTrips.length} due · {focusAgent.deliveries} delivered in period
                </span>
              </div>
            </div>

            {selectedTrips.length > 0 ? (
              <div className="rp-bulk">
                <span>
                  <strong>{selectedTrips.length}</strong> selected · <strong>{money(selectedTotal)}</strong>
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
              <p className="rp-muted">No due trips left for this rider.</p>
            ) : (
              <div className="rp-tableWrap">
                <table className="rp-table">
                  <thead>
                    <tr>
                      <th className="rp-thCheck">
                        <input
                          type="checkbox"
                          checked={allUnpaidSelected}
                          onChange={(e) => toggleAllUnpaid(e.target.checked)}
                          aria-label="Select all due trips"
                        />
                      </th>
                      <th>Order</th>
                      <th className="rp-thNum">Rider pay</th>
                      <th className="rp-thAct">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unpaidTrips.map((pick) => (
                      <tr key={pick.orderId} className="rp-rowDue">
                        <td>
                          <input
                            type="checkbox"
                            checked={selected.has(tripKey(pick))}
                            onChange={(e) => toggleTrip(pick, e.target.checked)}
                            aria-label={`Select ${pick.orderNumber}`}
                          />
                        </td>
                        <td>
                          <span className="rp-orderId">{pick.orderNumber}</span>
                          <span className="rp-rowTag">Due</span>
                        </td>
                        <td className="rp-thNum">
                          <strong className="rp-amt">{money(pick.amount)}</strong>
                        </td>
                        <td className="rp-thAct">
                          <Button size="sm" disabled={busy} onClick={() => setConfirmOne(pick)}>
                            Mark paid
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {paidCountFocus > 0 ? (
              <div className="rp-paidBlock">
                <button
                  type="button"
                  className="rp-paidToggle"
                  onClick={() => setShowPaidTrips((v) => !v)}
                >
                  {showPaidTrips ? '▾ Hide' : '▸ View'} marked paid ({paidCountFocus})
                </button>
                {showPaidTrips && paidTripsForFocus.length > 0 ? (
                  <div className="rp-tableWrap rp-tablePaid">
                    <table className="rp-table">
                      <thead>
                        <tr>
                          <th>Order</th>
                          <th className="rp-thNum">Paid amount</th>
                          <th className="rp-thAct">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paidTripsForFocus.map((trip) => (
                          <tr key={trip.orderId}>
                            <td>
                              <span className="rp-orderId">{trip.orderNumber}</span>
                            </td>
                            <td className="rp-thNum">{money(trip.amount)}</td>
                            <td className="rp-thAct">
                              <span className="rp-pillPaid">Paid</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="rp-paidNote">Read-only — cannot mark again here.</p>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {data && data.agents.length === 0 && !loading ? (
          <p className="rp-muted rp-pad">No rider trips in this period.</p>
        ) : null}
      </Card>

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

const styles: Record<string, CSSProperties> = {
  panel: { padding: 0, overflow: 'hidden', width: '100%' },
  confirmBody: { display: 'grid', gap: '0.35rem', textAlign: 'left' },
  confirmLead: { margin: 0, fontSize: '0.88rem', lineHeight: 1.45 },
  confirmSub: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' },
  confirmList: { margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem', fontWeight: 600 },
};

const RIDER_PAY_CSS = `
.rp-root { width: 100%; min-width: 0; }
.rp-panel { border-radius: var(--radius-lg); }
.rp-hero {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 0.75rem 1.25rem;
  padding: 1rem 1.1rem 1.05rem;
  background: linear-gradient(128deg, #034d12 0%, #0a7a22 42%, #0d9488 100%);
  color: #f0fdf4;
}
.rp-kicker {
  margin: 0 0 0.2rem;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  opacity: 0.88;
}
.rp-heroTitle {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.35rem;
  font-weight: 900;
  line-height: 1.15;
}
.rp-heroSub {
  margin: 0.35rem 0 0;
  max-width: 36rem;
  font-size: 0.78rem;
  font-weight: 600;
  line-height: 1.4;
  opacity: 0.92;
}
.rp-heroStats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}
.rp-stat {
  min-width: 7.5rem;
  padding: 0.45rem 0.6rem;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(6px);
}
.rp-statLbl {
  display: block;
  font-size: 0.6rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.85;
}
.rp-statVal {
  display: block;
  font-family: var(--font-display);
  font-size: 1.15rem;
  font-weight: 900;
  margin-top: 0.12rem;
}
.rp-statNote { font-size: 0.62rem; font-weight: 700; opacity: 0.8; }
.rp-statDue .rp-statVal { color: #fde68a; }
.rp-statPaid .rp-statVal { color: #bbf7d0; }
.rp-filters {
  padding: 0.65rem 1rem 0.5rem;
  border-bottom: 1px solid var(--border);
  background: linear-gradient(180deg, var(--bg-muted) 0%, var(--bg-elevated) 100%);
}
.rp-filterMeta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
  margin-top: 0.4rem;
  font-size: 0.72rem;
  font-weight: 650;
  color: var(--text-muted);
}
.rp-filterMeta a {
  color: var(--brand);
  font-weight: 800;
  text-decoration: none;
}
.rp-filterMeta a:hover { text-decoration: underline; }
.rp-error {
  margin: 0.5rem 1rem 0;
  color: var(--danger);
  font-weight: 700;
  font-size: 0.78rem;
}
.rp-muted {
  margin: 0;
  color: var(--text-muted);
  font-size: 0.78rem;
  font-weight: 600;
}
.rp-loading, .rp-pad { padding: 0.75rem 1rem 1rem; }
.rp-empty {
  margin: 0.75rem 1rem 1rem;
  padding: 1.5rem 1rem;
  text-align: center;
  border-radius: var(--radius-lg);
  border: 1px dashed color-mix(in srgb, var(--brand) 35%, var(--border));
  background: linear-gradient(165deg, #ecfdf5, var(--bg-elevated));
}
.rp-emptyIcon {
  width: 48px;
  height: 48px;
  margin: 0 auto 0.5rem;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 1.35rem;
  font-weight: 900;
  color: #15803d;
  background: #bbf7d0;
}
.rp-emptyTitle {
  margin: 0 0 0.3rem;
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 900;
}
.rp-sectionLbl {
  margin: 0.65rem 1rem 0.35rem;
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
}
.rp-riderRail {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  padding: 0 1rem 0.65rem;
}
.rp-riderChip {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.4rem 0.55rem 0.4rem 0.4rem;
  border-radius: 999px;
  border: 1.5px solid var(--border);
  background: var(--bg-elevated);
  cursor: pointer;
  font-family: inherit;
  text-align: left;
  transition: border-color 0.15s, box-shadow 0.15s, transform 0.12s;
}
.rp-riderChip:hover {
  border-color: color-mix(in srgb, var(--brand) 50%, var(--border));
  box-shadow: 0 6px 20px -12px rgba(0, 0, 0, 0.35);
}
.rp-riderChip.on {
  border-color: var(--brand);
  background: color-mix(in srgb, var(--brand) 9%, var(--bg-elevated));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--brand) 18%, transparent);
}
.rp-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 0.82rem;
  font-weight: 900;
  color: #fff;
  background: linear-gradient(145deg, #0a7a22, #14b8a6);
  flex-shrink: 0;
}
.rp-avatarLg { width: 44px; height: 44px; font-size: 1rem; }
.rp-riderText {
  display: grid;
  gap: 0.05rem;
  min-width: 0;
}
.rp-riderText strong {
  font-size: 0.82rem;
  font-weight: 800;
  color: var(--text);
}
.rp-riderText em {
  font-style: normal;
  font-size: 0.68rem;
  font-weight: 600;
  color: var(--text-muted);
}
.rp-riderDue {
  display: grid;
  text-align: right;
  font-size: 0.82rem;
  font-weight: 900;
  color: #c2410c;
  padding-left: 0.35rem;
  border-left: 1px solid var(--border);
}
.rp-riderDue small {
  font-size: 0.62rem;
  font-weight: 700;
  color: var(--text-muted);
}
.rp-workspace {
  margin: 0 1rem 1rem;
  padding: 0.65rem 0.75rem 0.75rem;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border);
  background: var(--bg);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.6);
}
.rp-agentBar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.65rem;
  padding-bottom: 0.55rem;
  margin-bottom: 0.55rem;
  border-bottom: 1px solid var(--border);
}
.rp-agentIdentity { display: flex; align-items: center; gap: 0.55rem; }
.rp-agentName {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 900;
}
.rp-agentPhone { margin: 0.1rem 0 0; font-size: 0.75rem; font-weight: 650; color: var(--text-muted); }
.rp-payTarget {
  text-align: right;
  padding: 0.45rem 0.7rem;
  border-radius: 14px;
  background: linear-gradient(145deg, #fff7ed, #ffedd5);
  border: 1px solid #fdba74;
}
.rp-payLbl {
  display: block;
  font-size: 0.6rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #9a3412;
}
.rp-payAmt {
  display: block;
  font-family: var(--font-display);
  font-size: 1.5rem;
  font-weight: 900;
  color: #c2410c;
  line-height: 1.05;
}
.rp-paySub {
  display: block;
  font-size: 0.68rem;
  font-weight: 600;
  color: #9a3412;
}
.rp-bulk {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.55rem;
  margin-bottom: 0.45rem;
  border-radius: 12px;
  background: color-mix(in srgb, var(--brand) 8%, var(--bg-muted));
  border: 1px solid color-mix(in srgb, var(--brand) 22%, var(--border));
  font-size: 0.78rem;
}
.rp-tableWrap {
  overflow-x: auto;
  border-radius: 12px;
  border: 1px solid var(--border);
}
.rp-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.8rem;
}
.rp-table thead th {
  padding: 0.45rem 0.55rem;
  text-align: left;
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
  background: var(--bg-muted);
  border-bottom: 1px solid var(--border);
}
.rp-table tbody td {
  padding: 0.5rem 0.55rem;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}
.rp-table tbody tr:last-child td { border-bottom: none; }
.rp-rowDue:hover td { background: color-mix(in srgb, var(--brand) 5%, var(--bg-elevated)); }
.rp-thCheck { width: 2.25rem; }
.rp-thNum { text-align: right; width: 6.5rem; }
.rp-thAct { text-align: right; width: 7.5rem; white-space: nowrap; }
.rp-orderId { font-weight: 800; font-variant-numeric: tabular-nums; }
.rp-rowTag {
  display: inline-block;
  margin-left: 0.35rem;
  padding: 0.1rem 0.35rem;
  border-radius: 6px;
  font-size: 0.58rem;
  font-weight: 800;
  text-transform: uppercase;
  color: #9a3412;
  background: #ffedd5;
  vertical-align: middle;
}
.rp-amt { font-family: var(--font-display); font-size: 0.95rem; color: #c2410c; }
.rp-paidBlock { margin-top: 0.65rem; }
.rp-paidToggle {
  border: none;
  background: transparent;
  padding: 0.25rem 0;
  font-size: 0.75rem;
  font-weight: 800;
  color: var(--brand);
  cursor: pointer;
  font-family: inherit;
}
.rp-tablePaid { margin-top: 0.35rem; opacity: 0.92; }
.rp-pillPaid {
  display: inline-block;
  padding: 0.18rem 0.5rem;
  border-radius: 999px;
  font-size: 0.65rem;
  font-weight: 800;
  color: #15803d;
  background: #dcfce7;
}
.rp-paidNote {
  margin: 0.35rem 0.45rem 0.5rem;
  font-size: 0.68rem;
  color: var(--text-muted);
  font-weight: 600;
}
@media (max-width: 640px) {
  .rp-hero { padding: 0.85rem; }
  .rp-heroTitle { font-size: 1.15rem; }
  .rp-workspace { margin: 0 0.55rem 0.75rem; }
  .rp-filters { padding: 0.55rem; }
  .rp-riderRail { padding: 0 0.55rem 0.55rem; }
}
`;