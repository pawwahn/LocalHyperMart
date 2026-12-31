import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  DEFAULT_REPORT_DATE_PRESET,
  applyReportDatePreset,
  rangeForReportPreset,
  type ReportDatePreset,
} from '@hlm-dates/istReportPresets';
import { DateRangePresetBar } from '@hlm-dates/DateRangePresetBar';
import { DriverShell } from '../layout/DriverShell';
import { useAuth } from '@/shared/auth/AuthContext';
import {
  fetchDriverSubscriptionHistory,
  fetchDriverTripEarningsSummary,
  fetchDriverTripFeeBillHistory,
  fetchDriverTripFeeBills,
  fetchDriverTripPlatformFees,
  fetchTripHistory,
  payDriverTripFeeBill,
  type DriverHireTrip,
  type DriverSubscriptionPaymentRow,
  type DriverTripEarningsSummary,
  type DriverTripFeeBill,
  type DriverTripPlatformFeeRow,
} from '../api/driverHireDriverApi';
import { DriverTripFeeBillPayDialog } from '../components/DriverTripFeeBillPayDialog';
import { driverTripEndIso, formatDriverTripWhen } from '../lib/driverTripSchedule';
import { normalizeTripType, tripTypeLabel } from '../lib/driverHireTripType';
import { formatRupee } from '../lib/driverMoney';

type HistoryTab = 'bills' | 'trips' | 'plan';
type BillsSubTab = 'open' | 'fees' | 'paid';

const TAB_HINT: Record<HistoryTab, string> = {
  bills: 'Open trip fee bills and past payments to Koyakart',
  trips: 'Earnings for a date range and finished rides',
  plan: 'Monthly / yearly driver plan payments',
};

const BILLS_SUB_HINT: Record<BillsSubTab, string> = {
  open: 'Invoices waiting for your payment',
  fees: 'Per-trip Koyakart charges on customer rides',
  paid: 'Trip-fee bills and driver plan payments',
};

const LIST_PAGE = 20;

const HISTORY_UI_CSS = `
  .hlm-dh-history-seg button {
    transition: color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
  }
  .hlm-dh-bills-chips button {
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }
  .hlm-dh-ledger-row {
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .hlm-dh-trip-link {
    transition: box-shadow 0.15s ease, transform 0.15s ease, border-color 0.15s ease;
  }
  .hlm-dh-trip-link:hover {
    box-shadow: var(--shadow-elevated);
    border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
    transform: translateY(-1px);
  }
`;

export function DriverHistoryPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [history, setHistory] = useState<DriverHireTrip[]>([]);
  const [subPayments, setSubPayments] = useState<DriverSubscriptionPaymentRow[]>([]);
  const [tripFeeBills, setTripFeeBills] = useState<DriverTripFeeBill[]>([]);
  const [paidBills, setPaidBills] = useState<DriverTripFeeBill[]>([]);
  const [tripFees, setTripFees] = useState<DriverTripPlatformFeeRow[]>([]);
  const [billHistoryUnavailable, setBillHistoryUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payBill, setPayBill] = useState<DriverTripFeeBill | null>(null);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [tab, setTab] = useState<HistoryTab>('trips');
  const tabPinned = useRef(false);
  const [billsSubTab, setBillsSubTab] = useState<BillsSubTab>('open');
  const billsSubPinned = useRef(false);
  const [feesShown, setFeesShown] = useState(LIST_PAGE);
  const [paidShown, setPaidShown] = useState(LIST_PAGE);
  const [tripsShown, setTripsShown] = useState(LIST_PAGE);
  const [planShown, setPlanShown] = useState(LIST_PAGE);
  const initialRange = rangeForReportPreset(DEFAULT_REPORT_DATE_PRESET);
  const [datePreset, setDatePreset] = useState<ReportDatePreset>(DEFAULT_REPORT_DATE_PRESET);
  const [fromYmd, setFromYmd] = useState(initialRange.from);
  const [toYmd, setToYmd] = useState(initialRange.to);
  const [earnings, setEarnings] = useState<DriverTripEarningsSummary | null>(null);
  const [tripsLoadError, setTripsLoadError] = useState<string | null>(null);
  const [earningsLoadError, setEarningsLoadError] = useState<string | null>(null);

  const billsBadge = tripFeeBills.length;

  const reloadTrips = useCallback(async () => {
    if (!token || !fromYmd || !toYmd) return;
    setTripsLoadError(null);
    setEarningsLoadError(null);
    try {
      const hist = await fetchTripHistory(token, { from: fromYmd, to: toYmd, limit: 100 });
      setHistory(hist);
      setTripsShown(LIST_PAGE);
    } catch (e) {
      setTripsLoadError(e instanceof Error ? e.message : 'Could not load trips');
      setHistory([]);
    }
    try {
      const summary = await fetchDriverTripEarningsSummary(token, fromYmd, toYmd);
      setEarnings(summary);
    } catch (e) {
      setEarningsLoadError(e instanceof Error ? e.message : 'Could not load earnings summary');
      setEarnings(null);
    }
  }, [token, fromYmd, toYmd]);

  const reloadBills = useCallback(async () => {
    if (!token) return;
    setError(null);
    setBillHistoryUnavailable(false);
    try {
      const [subs, bills, fees, paidResult] = await Promise.all([
        fetchDriverSubscriptionHistory(token).catch((e) => {
          throw e;
        }),
        fetchDriverTripFeeBills(token),
        fetchDriverTripPlatformFees(token),
        fetchDriverTripFeeBillHistory(token)
          .then((rows) => ({ rows, failed: false as const }))
          .catch(() => ({ rows: [] as DriverTripFeeBill[], failed: true as const })),
      ]);
      setSubPayments(subs);
      setTripFeeBills(bills);
      setTripFees(fees);
      setPaidBills(paidResult.rows);
      setBillHistoryUnavailable(paidResult.failed);
      setFeesShown(LIST_PAGE);
      setPaidShown(LIST_PAGE);
      setPlanShown(LIST_PAGE);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load bills');
    }
  }, [token]);

  const reload = useCallback(async () => {
    await Promise.all([reloadBills(), reloadTrips()]);
  }, [reloadBills, reloadTrips]);

  const paymentLedger = buildPaymentLedger(subPayments, paidBills);

  useEffect(() => {
    if (tabPinned.current) return;
    if (tripFeeBills.length > 0) setTab('bills');
  }, [tripFeeBills.length]);

  useEffect(() => {
    if (billsSubPinned.current || tab !== 'bills') return;
    if (tripFeeBills.length > 0) setBillsSubTab('open');
    else if (tripFees.length > 0) setBillsSubTab('fees');
    else setBillsSubTab('paid');
  }, [tab, tripFeeBills.length, tripFees.length]);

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
    void reloadBills();
  }, [reloadBills]);

  useEffect(() => {
    void reloadTrips();
  }, [reloadTrips]);

  function pickTab(next: HistoryTab) {
    tabPinned.current = true;
    setTab(next);
  }

  function pickBillsSub(next: BillsSubTab) {
    billsSubPinned.current = true;
    setBillsSubTab(next);
  }

  const shellSubtitle = tab === 'bills' ? BILLS_SUB_HINT[billsSubTab] : TAB_HINT[tab];

  return (
    <DriverShell title="History & pay" subtitle={shellSubtitle} onRefresh={() => void reload()}>
      <style>{HISTORY_UI_CSS}</style>
      <div style={styles.page}>
        <div style={styles.shellCard}>
          <div role="tablist" aria-label="History sections" className="hlm-dh-history-seg" style={styles.tabBar}>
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
              style={styles.panelBody}
            >
            <div style={styles.billsFilterBlock}>
              <p style={styles.billsFilterLabel}>In bills</p>
              <div role="tablist" aria-label="Bill categories" className="hlm-dh-bills-chips" style={styles.billsSubBar}>
                <BillsSubTabButton
                  id="open"
                  selected={billsSubTab === 'open'}
                  count={tripFeeBills.length}
                  emphasis={tripFeeBills.length > 0}
                  onClick={() => pickBillsSub('open')}
                >
                  To pay
                </BillsSubTabButton>
                <BillsSubTabButton
                  id="fees"
                  selected={billsSubTab === 'fees'}
                  count={tripFees.length}
                  onClick={() => pickBillsSub('fees')}
                >
                  Trip fees
                </BillsSubTabButton>
                <BillsSubTabButton
                  id="paid"
                  selected={billsSubTab === 'paid'}
                  count={paymentLedger.length}
                  onClick={() => pickBillsSub('paid')}
                >
                  Paid
                </BillsSubTabButton>
              </div>
            </div>

            {billsSubTab === 'open' ? (
              <div
                id="dh-bills-panel-open"
                role="tabpanel"
                aria-labelledby="dh-bills-tab-open"
                style={styles.billsPanel}
              >
                {tripFeeBills.length === 0 ? (
                  <div style={styles.emptyCard}>
                    <p style={styles.emptyTitle}>Nothing due</p>
                    <p style={styles.empty}>
                      When Koyakart sends a trip-fee bill, it appears here with a Pay button.
                    </p>
                  </div>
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
                              Payment reported ({bill.vendorPaymentReference ?? '—'}) · awaiting Koyakart
                              confirmation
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
              </div>
            ) : null}

            {billsSubTab === 'fees' ? (
              <div
                id="dh-bills-panel-fees"
                role="tabpanel"
                aria-labelledby="dh-bills-tab-fees"
                style={styles.billsPanel}
              >
                {tripFees.length > 0 ? <p style={styles.panelMeta}>{tripFees.length} per-trip charges</p> : null}
                {tripFees.length === 0 ? (
                  <div style={styles.emptyCard}>
                    <p style={styles.emptyTitle}>No trip fees yet</p>
                    <p style={styles.empty}>Fees appear after you start customer trips.</p>
                  </div>
                ) : (
                  <>
                    <div style={styles.listScroll}>
                      <div style={styles.list}>
                        {tripFees.slice(0, feesShown).map((fee) => (
                          <div key={fee.orderId} style={styles.feeRow}>
                            <div style={styles.feeRowHead}>
                              <span style={styles.tripFeeId}>{fee.orderNumber}</span>
                              <span style={styles.feeAmt}>{formatRupee(fee.amount)}</span>
                            </div>
                            <div style={styles.feeRowFoot}>
                              <span style={styles.feeWhen}>{formatDriverTripWhen(fee.recordedAt)}</span>
                              <StatusPill tone={fee.billedToDriver ? 'ok' : 'pending'}>
                                {fee.billedToDriver ? 'On bill' : 'Pending'}
                              </StatusPill>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <ListFooter
                      total={tripFees.length}
                      shown={feesShown}
                      pageSize={LIST_PAGE}
                      onMore={() => setFeesShown((n) => n + LIST_PAGE)}
                    />
                  </>
                )}
              </div>
            ) : null}

            {billsSubTab === 'paid' ? (
              <div
                id="dh-bills-panel-paid"
                role="tabpanel"
                aria-labelledby="dh-bills-tab-paid"
                style={styles.billsPanel}
              >
                {billHistoryUnavailable ? (
                  <HistoryNotice
                    title="Some history unavailable"
                    body="Paid bill history did not load — restart payment-service (port 8087) or run start-dev, then refresh. Trip fees and open bills above are still current."
                  />
                ) : null}
                {paymentLedger.length === 0 ? (
                  <div style={styles.emptyCard}>
                    <p style={styles.emptyTitle}>No payments yet</p>
                    <p style={styles.empty}>
                      Trip-fee bills and driver plan payments show here after you pay or Koyakart confirms.
                    </p>
                  </div>
                ) : (
                  <>
                    <div style={styles.listScroll}>
                      <div style={styles.list}>
                        {paymentLedger.slice(0, paidShown).map((row) =>
                          row.kind === 'plan' ? (
                            <LedgerRow
                              key={`plan-${row.id}`}
                              title={`Driver plan · ${row.planLabel}`}
                              amount={formatRupee(row.amount)}
                              when={formatDriverTripWhen(row.at)}
                              status={row.status}
                              paid
                            />
                          ) : (
                            <LedgerRow
                              key={`bill-${row.bill.id}`}
                              title={row.bill.serviceInvoiceNumber ?? 'Trip fee bill'}
                              amount={formatRupee(Number(row.bill.netAmount ?? 0))}
                              when={billPaymentHistoryLabel(row.bill)}
                              detail={[
                                formatBillPeriod(row.bill.periodStart, row.bill.periodEnd),
                                (row.bill.lines?.length ?? 0) > 0
                                  ? `${row.bill.lines!.length} trip${row.bill.lines!.length === 1 ? '' : 's'}`
                                  : null,
                                row.bill.vendorPaymentReference ?? null,
                                row.bill.vendorPaymentMethod ?? null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                              status={row.bill.status === 'PAID' ? 'PAID' : 'Reported'}
                              paid={row.bill.status === 'PAID'}
                            />
                          ),
                        )}
                      </div>
                    </div>
                    <ListFooter
                      total={paymentLedger.length}
                      shown={paidShown}
                      pageSize={LIST_PAGE}
                      onMore={() => setPaidShown((n) => n + LIST_PAGE)}
                    />
                  </>
                )}
              </div>
            ) : null}
            </section>
          ) : null}

          {tab === 'plan' ? (
            <section id="dh-history-panel-plan" role="tabpanel" aria-labelledby="dh-history-tab-plan" style={styles.panelBody}>
            {subPayments.length === 0 ? (
              <p style={styles.empty}>
                No plan payments on record yet. Trip fee bills you paid to Koyakart are under{' '}
                <button type="button" style={styles.inlineTabLink} onClick={() => pickTab('bills')}>
                  Bills
                </button>
                .
              </p>
            ) : (
              <>
                <div style={styles.listScroll}>
                  <div style={styles.listStack}>
                    {subPayments.slice(0, planShown).map((p) => (
                      <div key={p.purchaseId} style={styles.payRow}>
                        <div style={styles.feeRowHead}>
                          <span style={styles.feeOrder}>{p.plan === 'YEARLY' ? 'Yearly' : 'Monthly'} plan</span>
                          <span style={styles.paidAmtSm}>{formatRupee(p.amount)}</span>
                        </div>
                        <p style={styles.payRowSub}>
                          {p.paidAt ? formatDriverTripWhen(p.paidAt) : formatDriverTripWhen(p.createdAt)} · {p.status}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
                <ListFooter
                  total={subPayments.length}
                  shown={planShown}
                  pageSize={LIST_PAGE}
                  onMore={() => setPlanShown((n) => n + LIST_PAGE)}
                />
              </>
            )}
            </section>
          ) : null}

          {tab === 'trips' ? (
            <section id="dh-history-panel-trips" role="tabpanel" aria-labelledby="dh-history-tab-trips" style={styles.panelBody}>
            <div style={styles.earningsBlock}>
              <p style={styles.earningsLead}>
                Pick a range (India calendar). Totals use completed trips — customer fare is an estimate; you collect
                from the customer on the ride.
              </p>
              <DateRangePresetBar
                preset={datePreset}
                from={fromYmd}
                to={toYmd}
                onPresetChange={(next) => applyReportDatePreset(next, setDatePreset, setFromYmd, setToYmd)}
                onFromChange={setFromYmd}
                onToChange={setToYmd}
                ariaLabel="Trip earnings date range"
                dense
                twoRows
              />
              {earningsLoadError ? <p style={styles.warn}>{earningsLoadError}</p> : null}
              {tripsLoadError ? <p style={styles.err}>{tripsLoadError}</p> : null}
              {earnings && !earningsLoadError ? (
                <div style={styles.earningsGrid} aria-label="Earnings summary">
                  <div style={styles.earnCell}>
                    <span style={styles.earnLabel}>Completed trips</span>
                    <span style={styles.earnValue}>{earnings.tripCount}</span>
                  </div>
                  <div style={styles.earnCellOn}>
                    <span style={styles.earnLabel}>Est. customer fare</span>
                    <span style={styles.earnValue}>{formatRupee(earnings.totalEstimatedFare)}</span>
                  </div>
                  <div style={styles.earnCell}>
                    <span style={styles.earnLabel}>Koyakart trip fees</span>
                    <span style={styles.earnValue}>{formatRupee(earnings.totalKoyakartTripFees)}</span>
                  </div>
                  <div style={styles.earnCellOn}>
                    <span style={styles.earnLabel}>Est. net (fare − fees)</span>
                    <span style={styles.earnValue}>{formatRupee(earnings.netEstimatedEarnings)}</span>
                  </div>
                </div>
              ) : null}
            </div>
            {history.some((t) => t.driverPerRidePlatformFeeBilled) ? (
              <p style={styles.tripPayHint}>
                Koyakart trip fees and bills →{' '}
                <button type="button" style={styles.inlineTabLink} onClick={() => pickTab('bills')}>
                  Bills
                </button>
              </p>
            ) : null}
            {history.length === 0 && !tripsLoadError ? (
              <p style={styles.empty}>
                {earnings && earnings.tripCount === 0
                  ? 'No completed trips in this date range. Try a wider range or finish a ride first.'
                  : 'No completed trips yet. Finish a ride to see it here.'}
              </p>
            ) : null}
            {history.length > 0 ? (
              <>
                <div style={styles.listScroll}>
                  <div style={styles.listStack}>
                    {history.slice(0, tripsShown).map((row) => (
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
                </div>
                <ListFooter
                  total={history.length}
                  shown={tripsShown}
                  pageSize={LIST_PAGE}
                  onMore={() => setTripsShown((n) => n + LIST_PAGE)}
                />
              </>
            ) : null}
            </section>
          ) : null}
        </div>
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

function StatusPill({ tone, children }: { tone: 'ok' | 'pending' | 'due' | 'neutral'; children: ReactNode }) {
  const toneStyle =
    tone === 'ok'
      ? styles.pillOk
      : tone === 'pending'
        ? styles.pillPending
        : tone === 'due'
          ? styles.pillDue
          : styles.pillNeutral;
  return <span style={{ ...styles.statusPill, ...toneStyle }}>{children}</span>;
}

function HistoryNotice({ title, body }: { title: string; body: string }) {
  return (
    <div style={styles.notice} role="status">
      <div style={styles.noticeCopy}>
        <p style={styles.noticeTitle}>{title}</p>
        <p style={styles.noticeBody}>{body}</p>
      </div>
    </div>
  );
}

function LedgerRow({
  title,
  amount,
  when,
  detail,
  status,
  paid,
}: {
  title: string;
  amount: string;
  when: string;
  detail?: string;
  status: string;
  paid: boolean;
}) {
  return (
    <article className="hlm-dh-ledger-row" style={styles.ledgerRow}>
      <div style={styles.ledgerHead}>
        <div style={styles.ledgerTitleBlock}>
          <span style={styles.ledgerTitle}>{title}</span>
          <span style={styles.ledgerWhen}>{when}</span>
        </div>
        <span style={paid ? styles.ledgerAmtPaid : styles.ledgerAmt}>{amount}</span>
      </div>
      {detail ? <p style={styles.ledgerDetail}>{detail}</p> : null}
      <div style={styles.ledgerFoot}>
        <StatusPill tone={paid ? 'ok' : 'pending'}>{status}</StatusPill>
      </div>
    </article>
  );
}

function BillsSubTabButton({
  id,
  selected,
  count,
  emphasis,
  onClick,
  children,
}: {
  id: BillsSubTab;
  selected: boolean;
  count: number;
  emphasis?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      id={`dh-bills-tab-${id}`}
      aria-selected={selected}
      aria-controls={`dh-bills-panel-${id}`}
      style={{
        ...styles.billsSubBtn,
        ...(selected ? styles.billsSubBtnOn : null),
        ...(emphasis && !selected ? styles.billsSubBtnWarn : null),
      }}
      onClick={onClick}
    >
      <span style={styles.billsSubLabel}>{children}</span>
      {count > 0 ? (
        <span style={{ ...styles.billsSubCount, ...(selected ? styles.billsSubCountOn : null) }} aria-hidden>
          {count}
        </span>
      ) : null}
    </button>
  );
}

function ListFooter({
  total,
  shown,
  pageSize,
  onMore,
}: {
  total: number;
  shown: number;
  pageSize: number;
  onMore: () => void;
}) {
  if (total <= pageSize) return null;
  const remaining = total - Math.min(shown, total);
  if (remaining > 0) {
    return (
      <button type="button" style={styles.loadMoreBtn} onClick={onMore}>
        Show {Math.min(pageSize, remaining)} more · {remaining} left
      </button>
    );
  }
  return <p style={styles.listMeta}>Showing all {total}</p>;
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
      {badge != null && badge > 0 ? (
        <span style={styles.tabBadge} aria-label={`${badge} open`}>
          {badge}
        </span>
      ) : null}
    </button>
  );
}

function subscriptionPaymentRecorded(p: DriverSubscriptionPaymentRow): boolean {
  const status = (p.status ?? '').toUpperCase();
  return Boolean(p.paidAt) || status === 'PAID' || status === 'COMPLETED' || status === 'SUCCESS';
}

function billPaymentHistoryLabel(bill: DriverTripFeeBill): string {
  const when = bill.paidAt
    ? formatDriverTripWhen(bill.paidAt)
    : bill.vendorPaidAt
      ? formatDriverTripWhen(bill.vendorPaidAt)
      : bill.billSentAt
        ? formatDriverTripWhen(bill.billSentAt)
        : '—';
  if (bill.status === 'PAID') {
    return `Confirmed ${when}`;
  }
  if (bill.vendorPaymentRejectedAt) {
    return `Payment not received · reported ${when}`;
  }
  if (bill.vendorPaidAt) {
    return `You reported payment ${when} · awaiting Koyakart`;
  }
  return when;
}

type PaymentLedgerRow =
  | { kind: 'plan'; id: string; at: string; amount: number; planLabel: string; status: string }
  | { kind: 'bill'; bill: DriverTripFeeBill; at: string };

function buildPaymentLedger(
  subs: DriverSubscriptionPaymentRow[],
  bills: DriverTripFeeBill[],
): PaymentLedgerRow[] {
  const rows: PaymentLedgerRow[] = [];
  for (const p of subs) {
    if (!subscriptionPaymentRecorded(p)) continue;
    rows.push({
      kind: 'plan',
      id: p.purchaseId,
      at: p.paidAt ?? p.createdAt,
      amount: p.amount,
      planLabel: p.plan === 'YEARLY' ? 'Yearly' : 'Monthly',
      status: p.status,
    });
  }
  for (const bill of bills) {
    const at = bill.paidAt ?? bill.vendorPaidAt ?? bill.billSentAt ?? '';
    if (!at) continue;
    rows.push({ kind: 'bill', bill, at });
  }
  rows.sort((a, b) => b.at.localeCompare(a.at));
  return rows;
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
  page: { display: 'grid', gap: '0.35rem' },
  shellCard: {
    padding: '0.55rem 0.65rem 0.65rem',
    borderRadius: 14,
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    boxShadow: '0 4px 18px color-mix(in srgb, #0f172a 5%, transparent)',
    display: 'grid',
    gap: '0.35rem',
  },
  panelBody: { display: 'grid', gap: '0.4rem', minWidth: 0 },
  earningsBlock: {
    display: 'grid',
    gap: '0.45rem',
    padding: '0.45rem 0.5rem',
    borderRadius: 12,
    border: '1px solid color-mix(in srgb, var(--accent) 22%, var(--border))',
    background: 'color-mix(in srgb, var(--accent) 5%, var(--bg-muted))',
  },
  earningsLead: {
    margin: 0,
    fontSize: '0.68rem',
    fontWeight: 600,
    color: 'var(--text-muted)',
    lineHeight: 1.4,
  },
  earningsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '0.35rem',
  },
  earnCell: {
    display: 'grid',
    gap: '0.08rem',
    padding: '0.38rem 0.42rem',
    borderRadius: 9,
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    minWidth: 0,
  },
  earnCellOn: {
    display: 'grid',
    gap: '0.08rem',
    padding: '0.38rem 0.42rem',
    borderRadius: 9,
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg-elevated))',
    border: '1px solid color-mix(in srgb, var(--accent) 28%, var(--border))',
    minWidth: 0,
  },
  earnLabel: {
    fontSize: '0.58rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  },
  earnValue: { fontSize: '0.92rem', fontWeight: 900, color: 'var(--text)', lineHeight: 1.15 },
  tabBar: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr 1fr',
    gap: '0.22rem',
    padding: '0.24rem',
    borderRadius: 12,
    background: 'var(--bg-muted)',
    border: '1px solid var(--border)',
  },
  tabBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.3rem',
    padding: '0.44rem 0.35rem',
    borderRadius: 9,
    border: 'none',
    background: 'transparent',
    fontSize: '0.74rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
    cursor: 'pointer',
  },
  tabBtnOn: {
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontWeight: 900,
    boxShadow: '0 1px 3px color-mix(in srgb, #0f172a 12%, transparent)',
  },
  tabBadge: {
    minWidth: '1rem',
    padding: '0.02rem 0.3rem',
    borderRadius: 999,
    background: '#c2410c',
    color: '#fff',
    fontSize: '0.58rem',
    fontWeight: 800,
    lineHeight: 1.3,
  },
  err: { margin: 0, fontSize: '0.78rem', color: '#b91c1c', fontWeight: 700 },
  warn: { margin: 0, fontSize: '0.74rem', color: '#b45309', fontWeight: 700, lineHeight: 1.35 },
  notice: {
    padding: '0.45rem 0.5rem',
    borderRadius: 10,
    background: 'var(--bg-muted)',
    border: '1px solid var(--border)',
  },
  noticeCopy: { display: 'grid', gap: '0.1rem', minWidth: 0 },
  noticeTitle: { margin: 0, fontSize: '0.72rem', fontWeight: 800, color: 'var(--text)' },
  noticeBody: { margin: 0, fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.4 },
  sectionHint: { margin: 0, fontSize: '0.68rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  tripPayHint: {
    margin: '0 0 0.35rem',
    fontSize: '0.72rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
  },
  feeRow: {
    padding: '0.5rem 0',
    borderBottom: '1px solid color-mix(in srgb, var(--border) 80%, transparent)',
  },
  tripFeeId: {
    fontSize: '0.74rem',
    fontWeight: 900,
    letterSpacing: '0.02em',
    color: 'var(--text)',
  },
  feeRowFoot: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.35rem',
    marginTop: '0.22rem',
  },
  feeWhen: { fontSize: '0.65rem', fontWeight: 600, color: 'var(--text-muted)' },
  feeRowMain: { margin: 0, fontSize: '0.78rem', fontWeight: 800 },
  feeRowSub: { margin: '0.1rem 0 0', fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)' },
  card: {
    display: 'grid',
    gap: '0.4rem',
  },
  empty: {
    margin: 0,
    fontSize: '0.78rem',
    color: 'var(--text-muted)',
    lineHeight: 1.4,
  },
  list: { display: 'grid', gap: 0 },
  listStack: { display: 'grid', gap: '0.4rem' },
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
    padding: '0.38rem 0.45rem',
    borderRadius: 10,
    background: 'var(--bg-muted)',
    border: '1px solid var(--border)',
  },
  payRowMain: { margin: 0, fontSize: '0.78rem', fontWeight: 800 },
  payRowSub: { margin: '0.12rem 0 0', fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 },
  billsFilterBlock: {
    display: 'grid',
    gap: '0.3rem',
    paddingTop: '0.05rem',
    borderTop: '1px solid color-mix(in srgb, var(--border) 75%, transparent)',
  },
  billsFilterLabel: {
    margin: 0,
    fontSize: '0.62rem',
    fontWeight: 800,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  },
  billsSubBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.35rem',
  },
  billsSubBtn: {
    flex: '0 0 auto',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.28rem',
    padding: '0.34rem 0.72rem',
    borderRadius: 999,
    border: '1px solid var(--border)',
    background: 'var(--bg-muted)',
    fontSize: '0.7rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
    cursor: 'pointer',
  },
  billsSubBtnOn: {
    background: 'var(--accent)',
    color: 'var(--accent-fg, #fff)',
    borderColor: 'var(--accent)',
    fontWeight: 800,
  },
  billsSubBtnWarn: {
    borderColor: 'color-mix(in srgb, #c2410c 40%, var(--border))',
    color: '#c2410c',
  },
  billsSubLabel: { whiteSpace: 'nowrap' },
  billsSubCount: {
    fontSize: '0.62rem',
    fontWeight: 800,
    opacity: 0.75,
  },
  billsSubCountOn: {
    color: 'inherit',
    opacity: 0.92,
  },
  billsPanel: { display: 'grid', gap: '0.35rem' },
  panelMeta: {
    margin: '0.1rem 0 0',
    fontSize: '0.65rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
  },
  emptyCard: {
    padding: '1rem 0.55rem',
    borderRadius: 10,
    background: 'var(--bg-muted)',
    textAlign: 'center',
  },
  emptyTitle: { margin: 0, fontSize: '0.78rem', fontWeight: 900, color: 'var(--text)' },
  listScroll: {
    maxHeight: 'min(62vh, 28rem)',
    overflowY: 'auto',
    paddingRight: '0.12rem',
  },
  loadMoreBtn: {
    width: '100%',
    marginTop: '0.25rem',
    padding: '0.45rem 0.5rem',
    borderRadius: 10,
    border: '1px dashed var(--border)',
    background: 'transparent',
    fontSize: '0.72rem',
    fontWeight: 800,
    color: 'var(--accent-hover)',
    cursor: 'pointer',
  },
  listMeta: {
    margin: 0,
    textAlign: 'center',
    fontSize: '0.65rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
  },
  feeRowHead: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: '0.5rem',
  },
  feeOrder: { fontSize: '0.76rem', fontWeight: 800, color: 'var(--text)' },
  feeAmt: { fontSize: '0.82rem', fontWeight: 900, color: 'var(--text)', flexShrink: 0 },
  statusPill: {
    fontSize: '0.58rem',
    fontWeight: 800,
    padding: '0.1rem 0.32rem',
    borderRadius: 6,
    letterSpacing: '0.02em',
    textTransform: 'uppercase',
    flexShrink: 0,
  },
  pillOk: {
    background: 'color-mix(in srgb, var(--accent) 10%, var(--bg-muted))',
    color: 'var(--accent-hover)',
  },
  pillPending: {
    background: 'var(--bg-muted)',
    color: 'var(--text-muted)',
  },
  pillDue: {
    background: 'color-mix(in srgb, #ef4444 12%, var(--bg-elevated))',
    color: '#b91c1c',
    border: '1px solid color-mix(in srgb, #ef4444 28%, transparent)',
  },
  pillNeutral: {
    background: 'var(--bg-muted)',
    color: 'var(--text-muted)',
    border: '1px solid var(--border)',
  },
  ledgerRow: {
    display: 'grid',
    gap: '0.22rem',
    padding: '0.55rem 0',
    borderBottom: '1px solid color-mix(in srgb, var(--border) 80%, transparent)',
  },
  ledgerHead: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.55rem' },
  ledgerTitleBlock: { display: 'grid', gap: '0.08rem', minWidth: 0 },
  ledgerTitle: { fontSize: '0.78rem', fontWeight: 800, color: 'var(--text)', lineHeight: 1.25 },
  ledgerAmtPaid: { fontSize: '0.85rem', fontWeight: 900, color: 'var(--text)', flexShrink: 0 },
  ledgerAmt: { fontSize: '0.85rem', fontWeight: 900, color: 'var(--text)', flexShrink: 0 },
  ledgerDetail: { margin: 0, fontSize: '0.65rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.35 },
  ledgerFoot: { display: 'flex', alignItems: 'center', gap: '0.35rem' },
  ledgerWhen: { fontSize: '0.65rem', fontWeight: 600, color: 'var(--text-muted)' },
  paidAmtSm: { fontSize: '0.76rem', fontWeight: 900, color: 'var(--accent-hover)', flexShrink: 0 },
  inlineTabLink: {
    padding: 0,
    border: 'none',
    background: 'none',
    font: 'inherit',
    fontSize: '0.78rem',
    fontWeight: 800,
    color: 'var(--accent-hover)',
    textDecoration: 'underline',
    cursor: 'pointer',
  },
  billRow: {
    padding: '0.55rem 0',
    borderBottom: '1px solid color-mix(in srgb, var(--border) 80%, transparent)',
    display: 'grid',
    gap: '0.28rem',
  },
  billTop: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0.35rem' },
  billAmt: { fontSize: '0.95rem', fontWeight: 900, color: 'var(--text)' },
  billInv: { fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' },
  billPeriod: { margin: 0, fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)' },
  awaiting: { margin: 0, fontSize: '0.68rem', fontWeight: 700, color: 'var(--accent-hover)' },
  billReject: { margin: 0, fontSize: '0.68rem', fontWeight: 700, color: '#b91c1c' },
  paidMeta: { margin: 0, fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)' },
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