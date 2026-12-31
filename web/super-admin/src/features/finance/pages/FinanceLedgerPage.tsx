import { PickerDateField } from '@hlm-dates';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError } from '@/shared/api/http';
import { Banner, Button, Card } from '@/shared/ui';
import { listTowns, type TownVm } from '@/features/towns/api/townsApi';
import {
  fetchCompliancePack,
  fetchDeliveryPartnerReconciliation,
  orderCountLabel,
  recordGatewaySettlement,
  type CompliancePack,
  type DeliveryPartnerReconciliation,
  type FinanceLedgerEntry,
  type FinanceLedgerReport,
} from '../api/financeLedgerApi';
import { printFinanceCompliancePdf } from '../financeLedgerPrint';
import { resolveManagementSummary } from '../financeManagementSummary';
import {
  partyEntries,
  resolveHubRows,
  resolveVendorRows,
  sumPartyRows,
  type FinancePartyRow,
} from '../financePartyTotals';
import {
  displayCounterparty,
  displayEntityLabel,
  displayPayeeLabel,
  looksLikeUuid,
} from '@/shared/display/displayNames';
import { ledgerServiceName } from '../ledgerServiceName';
import { PNL_SUMMARY_TIPS } from '../pnlSummaryTips';
import { WalletMetricDetailDialog } from '../components/WalletMetricDetailDialog';
import type { WalletMetricKey } from '../walletMetricDetail';
import { GMV_TIPS } from '@/shared/glossary/gmv';
import { MEMBERSHIP_DELIVERY_TIPS } from '@/shared/glossary/membershipDeliveryTips';
import {
  DEFAULT_REPORT_DATE_PRESET,
  isoIstDate,
  rangeForReportPreset,
  type ReportDatePreset,
} from '@/shared/dates/istReportPresets';
import { DateRangePresetBar } from '@hlm-dates/DateRangePresetBar';
import { PillSegmentBar } from '@hlm-dates/PillSegmentBar';
import './financeLedgerExperience.css';

/** ISO day from the ledger, shown as one line (08 Oct 2026). */
function ledgerDay(iso?: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

type ViewTab = 'transactions' | 'daily';
function cashViewTabs(txnCount: number): { id: ViewTab; label: string }[] {
  return [
    { id: 'transactions', label: `Transactions (${txnCount})` },
    { id: 'daily', label: 'Daily totals' },
  ];
}
type MainTab =
  | 'cash'
  | 'pnl'
  | 'revenue'
  | 'categories'
  | 'payouts'
  | 'refunds'
  | 'towns'
  | 'hubs'
  | 'vendors'
  | 'gst'
  | 'tds'
  | 'gateway'
  | 'delivery';

function money(n?: number | null): string {
  return `₹${Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const GENERIC_PARTY = new Set([
  'delivery hub',
  'vendor',
  'delivery agent',
  'buyer',
  'buyer wallet',
  'payee',
  'counterparty',
]);

function isSpecificPartyName(name?: string | null): boolean {
  const n = name?.trim();
  if (!n || looksLikeUuid(n)) return false;
  return !GENERIC_PARTY.has(n.toLowerCase());
}

function entrySortKey(e: FinanceLedgerEntry): string {
  return `${e.bookDate ?? ''}|${e.occurredAt ?? ''}|${e.entryId}`;
}

function chronological(entries: FinanceLedgerEntry[]): FinanceLedgerEntry[] {
  return [...entries].sort((a, b) => entrySortKey(a).localeCompare(entrySortKey(b)));
}

function affectsBankBalance(e: FinanceLedgerEntry): boolean {
  return e.cashNature !== 'SHOP_DISBURSE' && e.paymentRail !== 'WALLET';
}

function runningBalances(entries: FinanceLedgerEntry[]): Map<string, number> {
  const map = new Map<string, number>();
  let balance = 0;
  for (const e of entries) {
    const amount = Number(e.amount ?? 0);
    if (affectsBankBalance(e)) {
      balance += e.direction === 'IN' ? amount : -amount;
    }
    map.set(`${e.sourceType}-${e.entryId}`, Math.round(balance * 100) / 100);
  }
  return map;
}

function partyNameIndex(entries: FinanceLedgerEntry[], parties: FinancePartyRow[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of parties) {
    if (row.partyId && isSpecificPartyName(row.partyName)) map.set(row.partyId, row.partyName!.trim());
  }
  for (const e of entries) {
    if (!e.counterpartyId || map.has(e.counterpartyId)) continue;
    if (isSpecificPartyName(e.counterpartyName)) map.set(e.counterpartyId, e.counterpartyName!.trim());
  }
  return map;
}

function partyWho(e: FinanceLedgerEntry, names: Map<string, string>): string {
  const named = e.counterpartyId ? names.get(e.counterpartyId) : undefined;
  if (named) return named;
  return displayCounterparty(e.counterpartyName, e.counterpartyRole, e.counterpartyId);
}

function csvEscape(value: string | number | null | undefined): string {
  const raw = value == null ? '' : String(value);
  return /[",\n]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
}

function filterPartyRows(rows: FinancePartyRow[], query: string): FinancePartyRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) => (r.partyName ?? '').toLowerCase().includes(q));
}

export function FinanceLedgerPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const initial = rangeForReportPreset(DEFAULT_REPORT_DATE_PRESET);
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [townId, setTownId] = useState('');
  const [preset, setPreset] = useState<ReportDatePreset>(DEFAULT_REPORT_DATE_PRESET);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [mainTab, setMainTab] = useState<MainTab>('cash');
  const [tab, setTab] = useState<ViewTab>('transactions');
  const [directionFilter, setDirectionFilter] = useState<'all' | 'IN' | 'OUT'>('all');
  const [natureFilter, setNatureFilter] = useState<
    'all' | 'OPERATING' | 'PASS_THROUGH' | 'WALLET' | 'SHOP_DISBURSE'
  >('all');
  const [compliance, setCompliance] = useState<CompliancePack | null>(null);
  const [deliveryRecon, setDeliveryRecon] = useState<DeliveryPartnerReconciliation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rzpDate, setRzpDate] = useState(isoIstDate());
  const [rzpUtr, setRzpUtr] = useState('');
  const [rzpGross, setRzpGross] = useState('');
  const [rzpFee, setRzpFee] = useState('');
  const [rzpNet, setRzpNet] = useState('');
  const [rzpSaving, setRzpSaving] = useState(false);
  const [partyQuery, setPartyQuery] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [txnSearch, setTxnSearch] = useState('');
  const [walletMetricOpen, setWalletMetricOpen] = useState<WalletMetricKey | null>(null);

  const report: FinanceLedgerReport | null = compliance?.cashLedger ?? null;

  const townNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of towns) {
      if (t.id && t.displayName) map.set(t.id, t.displayName);
    }
    return map;
  }, [towns]);

  const managementSummary = useMemo(
    () => (compliance ? resolveManagementSummary(compliance) : null),
    [compliance],
  );

  const applyPreset = (next: ReportDatePreset) => {
    setPreset(next);
    if (next === 'custom') return;
    const r = rangeForReportPreset(next);
    setFrom(r.from);
    setTo(r.to);
  };

  const reload = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [townList, data, delivery] = await Promise.all([
        listTowns(token),
        fetchCompliancePack(token, { from, to, townId: townId || undefined }),
        fetchDeliveryPartnerReconciliation(token, { from, to, townId: townId || undefined }).catch(
          () => null,
        ),
      ]);
      setTowns(townList);
      setCompliance(data);
      setDeliveryRecon(delivery);
    } catch (err) {
      setCompliance(null);
      setDeliveryRecon(null);
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load ledger');
    } finally {
      setLoading(false);
    }
  }, [token, from, to, townId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const townName = useMemo(() => {
    if (!townId) return 'All towns';
    const name = towns.find((t) => t.id === townId)?.displayName;
    if (name) return name;
    return looksLikeUuid(townId) ? 'Town' : townId;
  }, [townId, towns]);

  const mainTabOptions = useMemo((): { id: MainTab; label: string }[] => {
    const tabs: { id: MainTab; label: string }[] = [
      { id: 'cash', label: 'Cash book' },
      { id: 'pnl', label: 'P&L' },
      { id: 'revenue', label: 'Revenue' },
      { id: 'categories', label: 'Categories' },
      { id: 'payouts', label: 'Payouts' },
      { id: 'delivery', label: 'Delivery' },
      { id: 'refunds', label: 'Refunds' },
    ];
    if (!townId) tabs.push({ id: 'towns', label: 'Towns' });
    tabs.push(
      { id: 'hubs', label: 'Hubs' },
      { id: 'vendors', label: 'Vendors' },
      { id: 'gst', label: 'GST' },
      { id: 'tds', label: 'TDS' },
      { id: 'gateway', label: 'Razorpay' },
    );
    return tabs;
  }, [townId]);

  const filteredEntriesChronological = useMemo(() => {
    if (!report) return [];
    const q = txnSearch.trim().toLowerCase();
    const rows = report.entries.filter((e) => {
      if (directionFilter !== 'all' && e.direction !== directionFilter) return false;
      if (natureFilter === 'WALLET' && e.paymentRail !== 'WALLET') return false;
      if (natureFilter === 'OPERATING' && (e.cashNature !== 'OPERATING' || e.paymentRail === 'WALLET')) return false;
      if (natureFilter === 'PASS_THROUGH' && e.cashNature !== 'PASS_THROUGH') return false;
      if (natureFilter === 'SHOP_DISBURSE' && e.cashNature !== 'SHOP_DISBURSE') return false;
      if (q) {
        const hay = [
          e.transactionReference,
          e.categoryLabel,
          e.category,
          e.narrative,
          e.counterpartyName,
          e.sourceType,
          ledgerServiceName(e),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return chronological(rows);
  }, [report, directionFilter, natureFilter, txnSearch]);

  /** Newest at top; running balance still reflects chronological order within the filter. */
  const displayEntries = useMemo(
    () => [...filteredEntriesChronological].reverse(),
    [filteredEntriesChronological],
  );

  const entryBalances = useMemo(() => runningBalances(filteredEntriesChronological), [filteredEntriesChronological]);

  const hubRows = useMemo(() => resolveHubRows(report), [report]);
  const vendorRows = useMemo(() => resolveVendorRows(report, compliance?.tds.lines), [report, compliance]);
  const partyNames = useMemo(
    () => partyNameIndex(report?.entries ?? [], [...hubRows, ...vendorRows]),
    [report, hubRows, vendorRows],
  );
  const visibleHubRows = useMemo(() => filterPartyRows(hubRows, partyQuery), [hubRows, partyQuery]);
  const visibleVendorRows = useMemo(() => filterPartyRows(vendorRows, partyQuery), [vendorRows, partyQuery]);

  const exportCsv = () => {
    if (!report) return;
    const rows: Array<Array<string | number | null | undefined>> = [
      [
        'Book date',
        'Service',
        'Received from / Paid to',
        'Party',
        'Cash in INR',
        'Cash out INR',
        'Balance INR',
        'Nature',
        'Category',
        'Payment rail',
        'Txn reference',
        'Order count',
        'Period',
        'Narrative',
        'Source id',
      ],
      ...filteredEntriesChronological.map((e) => {
        const inflow = e.direction === 'IN';
        const who = partyWho(e, partyNames);
        return [
          e.bookDate,
          ledgerServiceName(e),
          inflow ? 'Received from' : 'Paid to',
          who,
          inflow ? e.amount : '',
          inflow ? '' : e.amount,
          entryBalances.get(`${e.sourceType}-${e.entryId}`) ?? '',
          e.cashNature,
          e.categoryLabel,
          e.paymentRail ?? '',
          e.transactionReference ?? '',
          e.orderCount && e.orderCount > 0 ? e.orderCount : '',
          e.periodLabel ?? '',
          e.narrative ?? '',
          e.entryId,
        ];
      }),
      [],
      ['HUBS'],
      ['Hub', 'Received', 'Paid out', 'COD remitted', 'Franchise', 'Other IN', 'Delivery payouts', 'Txns'],
      ...hubRows.map((h) => [
        displayEntityLabel(h.partyName, 'Delivery hub', h.partyId),
        h.inflows,
        h.outflows,
        h.codRemittances,
        h.franchiseFees,
        h.otherInflows,
        h.payouts,
        h.txnCount,
      ]),
      [],
      ['VENDORS'],
      ['Vendor', 'Paid out', 'Gross', 'Commission', 'Est. TDS', 'Received', 'Txns'],
      ...vendorRows.map((v) => [
        displayEntityLabel(v.partyName, 'Vendor', v.partyId),
        v.outflows,
        v.grossSales,
        v.commission,
        v.tdsEstimated,
        v.inflows,
        v.txnCount,
      ]),
    ];
    const body = rows.map((r) => r.map(csvEscape).join(',')).join('\n');
    const blob = new Blob([body], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KoyaKart-finance-ledger-${report.from}-${report.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PortalShell title="Finance ledger" subtitle="Day-wise cash book for IT / bank reconciliation (IST)" onRefresh={() => void reload()}>
      <div className="fl-page">
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {report?.truncated ? (
        <Banner tone="warning">Showing first 5,000 transactions only — narrow the date range or town for a full export.</Banner>
      ) : null}

      <Card className="fl-toolbar" style={styles.filters}>
        <div style={styles.filterRow}>
          <label style={styles.label}>
            Town
            <select value={townId} onChange={(e) => setTownId(e.target.value)} style={styles.select}>
              <option value="">All towns</option>
              {towns.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.displayName}
                </option>
              ))}
            </select>
          </label>
          <div className="fl-actions">
            <Button type="button" onClick={() => void reload()} disabled={loading}>
              {loading ? 'Loading…' : 'Refresh'}
            </Button>
            <Button type="button" variant="secondary" onClick={exportCsv} disabled={!report}>
              Export CSV
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={!compliance}
              onClick={() => {
                if (!compliance) return;
                printFinanceCompliancePdf(compliance, townName, filteredEntriesChronological);
              }}
            >
              Export PDF
            </Button>
          </div>
        </div>
        <div className="fl-period-bar">
        <DateRangePresetBar
          dense
          twoRows
          preset={preset}
          from={from}
          to={to}
          maxDate={isoIstDate()}
          ariaLabel="Report period"
          alwaysShowDateInputs
          onPresetChange={applyPreset}
          onFromChange={(next) => {
            setPreset('custom');
            setFrom(next);
          }}
          onToChange={(next) => {
            setPreset('custom');
            setTo(next);
          }}
        />
        </div>
        <p className="fl-scope-pill">{townName} · {from} → {to}</p>
      </Card>

      {compliance ? (
        <>
          {report ? (
            <div className="fl-kpi-strip" aria-label="Period summary">
              <div className="fl-kpi fl-kpi--in">
                <span className="fl-kpi-label">Received</span>
                <p className="fl-kpi-value hlm-price">{money(report.totalInflows)}</p>
              </div>
              <div className="fl-kpi fl-kpi--out">
                <span className="fl-kpi-label">Paid out</span>
                <p className="fl-kpi-value hlm-price">{money(report.totalOutflows)}</p>
              </div>
              <div className="fl-kpi fl-kpi--net">
                <span className="fl-kpi-label">Net cash</span>
                <p className="fl-kpi-value hlm-price">{money(report.netCashMovement)}</p>
              </div>
            </div>
          ) : null}

          <PillSegmentBar
            className="fl-main-tabs"
            value={mainTab}
            options={mainTabOptions}
            onChange={(id) => {
              setMainTab(id);
              setSelectedPartyId(null);
              setPartyQuery('');
            }}
            ariaLabel="Ledger views"
            segmentRole="tablist"
            buttonRole="tab"
            dense
          />

          {mainTab === 'cash' ? (
            <>
          <div style={styles.metricBoard}>
            <MetricBand title="Bank" note="In and out of the account">
              <SummaryCard compact label="Received" value={money(report?.totalInflows)} help="All inflows" tone="in" />
              <SummaryCard compact label="Paid out" value={money(report?.totalOutflows)} help="Settlements and refunds" tone="out" />
              <SummaryCard compact label="Net" value={money(report?.netCashMovement)} help="Received minus paid out" />
            </MetricBand>
            <MetricBand title="Of that cash" note="What you keep, and what you pass on">
              <SummaryCard compact label="Platform revenue" value={money(report?.platformReceipts)} help="Membership and franchise" tone="in" />
              <SummaryCard compact label="Pass-through in" value={money(report?.passThroughInflows)} help="Buyer online and hub COD" />
              <SummaryCard compact label="Pass-through out" value={money(report?.passThroughOutflows)} help="Vendor and delivery payouts" tone="out" />
            </MetricBand>
            <MetricBand title="Buyer wallet" note="Not bank money until the buyer spends it — tap a card for details">
              <SummaryCard
                compact
                label="Scratch"
                value={`${money(report?.walletScratchUsed)} / ${money(report?.walletScratch)}`}
                help="Used / given · tap for list"
                tone="out"
                onClick={() => setWalletMetricOpen('scratch')}
              />
              <SummaryCard
                compact
                label="Referral"
                value={money(report?.walletReferral)}
                help="Both sides, still in wallets · tap for list"
                tone="out"
                onClick={() => setWalletMetricOpen('referral')}
              />
              <SummaryCard
                compact
                label="Store credit"
                value={money(report?.walletStoreCredit)}
                help="Item cancelled, still in wallets · tap for list"
                tone="out"
                onClick={() => setWalletMetricOpen('storeCredit')}
              />
              <SummaryCard
                compact
                label="Hire refunds"
                value={money(report?.walletDriverHireRefund)}
                help="Booking fee to wallet when hire not accepted · tap for list"
                tone="out"
                onClick={() => setWalletMetricOpen('hireRefund')}
              />
              <SummaryCard
                compact
                label="Top-up (bank)"
                value={money(report?.walletTopUpCash)}
                help="Buyer paid online to load wallet · cash book"
                tone="in"
              />
              <SummaryCard
                compact
                label="Top-up (wallet)"
                value={money(report?.walletBuyerTopUp)}
                help="Same amount credited to buyer store credit · tap for list"
                tone="out"
                onClick={() => setWalletMetricOpen('topUp')}
              />
              <SummaryCard
                compact
                label="Gifted"
                value={money(report?.walletGranted)}
                help="Promotional wallet credits (not buyer top-up) · tap for list"
                tone="out"
                onClick={() => setWalletMetricOpen('gifted')}
              />
              <SummaryCard
                compact
                label="Spent"
                value={money(report?.walletRedeemed)}
                help="Used at checkout · tap for list"
                onClick={() => setWalletMetricOpen('spent')}
              />
            </MetricBand>
            <WalletMetricDetailDialog
              open={walletMetricOpen !== null}
              metric={walletMetricOpen}
              report={report}
              townLabel={townName}
              townNameById={townNameById}
              onClose={() => setWalletMetricOpen(null)}
            />
          </div>
          <p style={styles.compliance}>{report?.complianceNote}</p>
          {townId ? (
            <p style={styles.compliance}>
              Town filter keeps wallet lines that have an order town (checkout / store credit). Scratch and referral
              gifts are company-wide — switch to All towns to see every rupee.
            </p>
          ) : null}

          <PillSegmentBar
            className="fl-sub-tabs"
            value={tab}
            options={cashViewTabs(displayEntries.length)}
            onChange={setTab}
            ariaLabel="Cash book view"
            dense
          />

          {tab === 'transactions' ? (
            <>
              <div style={styles.filterRow}>
                <label style={styles.label}>
                  Direction
                  <select value={directionFilter} onChange={(e) => setDirectionFilter(e.target.value as typeof directionFilter)} style={styles.select}>
                    <option value="all">All</option>
                    <option value="IN">Received (IN)</option>
                    <option value="OUT">Paid (OUT)</option>
                  </select>
                </label>
                <label style={styles.label}>
                  Nature
                  <select value={natureFilter} onChange={(e) => setNatureFilter(e.target.value as typeof natureFilter)} style={styles.select}>
                    <option value="all">All</option>
                    <option value="OPERATING">Operating / revenue</option>
                    <option value="PASS_THROUGH">Pass-through</option>
                    <option value="WALLET">Wallet gifts</option>
                    <option value="SHOP_DISBURSE">Shop → delivery partner</option>
                  </select>
                </label>
                <label style={{ ...styles.label, flex: '1 1 12rem', minWidth: 160 }}>
                  Find
                  <input
                    type="search"
                    value={txnSearch}
                    onChange={(e) => setTxnSearch(e.target.value)}
                    placeholder="Order ref, HD…, buyer…"
                    style={{ ...styles.input, width: '100%' }}
                  />
                </label>
              </div>
              <p style={styles.hint}>
                Newest payments first. Balance is the outstanding after that line in date order (not display order).
                Gateway collections (orders, driver hire, membership) show as RAZORPAY — not wallet checkout lines.
              </p>
              <div className="fl-table-shell" style={styles.tableWrap}>
                <table style={{ ...styles.table, minWidth: 1160 }}>
                  <thead>
                    <tr>
                      <th style={styles.thDate}>Date</th>
                      <th style={styles.thDate} title="Day you confirmed this payment">Verified</th>
                      <th style={styles.thService}>Service</th>
                      <th style={styles.th}>Received from / Paid to</th>
                      <th style={styles.thNum}>Cash in</th>
                      <th style={styles.thNum}>Cash out</th>
                      <th style={styles.thNum}>Balance</th>
                      <th style={styles.th}>Reference</th>
                      <th style={styles.th}>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayEntries.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={styles.empty}>No transactions in this filter.</td>
                      </tr>
                    ) : (
                      <>
                        {displayEntries.map((e) => (
                          <LedgerRow
                            key={`${e.sourceType}-${e.entryId}`}
                            entry={e}
                            who={partyWho(e, partyNames)}
                            balance={entryBalances.get(`${e.sourceType}-${e.entryId}`) ?? 0}
                          />
                        ))}
                        <CashBookTotal entries={filteredEntriesChronological} />
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="fl-table-shell" style={styles.tableWrap}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Date</th>
                    <th style={styles.thNum}>Received</th>
                    <th style={styles.thNum}>Paid out</th>
                    <th style={styles.thNum}>Net</th>
                    <th style={styles.thNum}># Txns</th>
                  </tr>
                </thead>
                <tbody>
                  {report?.daily.map((d) => (
                    <tr key={d.date}>
                      <td style={styles.tdDate}>{ledgerDay(d.date)}</td>
                      <td style={styles.tdNum}>{money(d.inflows)}</td>
                      <td style={styles.tdNum}>{money(d.outflows)}</td>
                      <td style={styles.tdNum}>{money(d.net)}</td>
                      <td style={styles.tdNum}>{d.entries}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
            </>
          ) : null}

          {mainTab === 'pnl' && managementSummary ? (
            <>
              <p style={styles.pnlIntro}>
                Hover or focus the <strong>?</strong> on each tile for a plain-language explanation. Amounts use
                your selected date range (IST).
              </p>
              <div style={styles.summaryGrid}>
                <SummaryCard
                  label="Platform result (pre-opex)"
                  value={
                    managementSummary.platformResultIndicator === 'SURPLUS'
                      ? `Surplus ${money(managementSummary.netSurplusBeforeOperatingExpenses)}`
                      : managementSummary.platformResultIndicator === 'SHORTFALL'
                        ? `Shortfall ${money(managementSummary.netSurplusBeforeOperatingExpenses)}`
                        : 'Break even'
                  }
                  help="Accrual revenue − refunds − gateway fees − wallet gifts"
                  tip={PNL_SUMMARY_TIPS.platformResult}
                  tone={managementSummary.netSurplusBeforeOperatingExpenses >= 0 ? 'in' : 'out'}
                />
                <SummaryCard
                  label="Est. platform revenue"
                  value={money(managementSummary.estimatedPlatformRevenue)}
                  help="Accrual (fees + commission + membership)"
                  tip={PNL_SUMMARY_TIPS.estimatedRevenue}
                  tone="in"
                />
                <SummaryCard
                  label="Buyer refunds"
                  value={money(managementSummary.buyerRefunds)}
                  help="Cash out to buyers"
                  tip={PNL_SUMMARY_TIPS.buyerRefunds}
                  tone="out"
                />
                <SummaryCard
                  label="Gateway fees (imported)"
                  value={money(managementSummary.paymentGatewayFees)}
                  help="From Razorpay batches"
                  tip={PNL_SUMMARY_TIPS.gatewayFees}
                  tone="out"
                />
                <SummaryCard
                  label="Platform cash IN"
                  value={money(managementSummary.platformCashReceipts)}
                  help="Membership, franchise (cash book)"
                  tip={PNL_SUMMARY_TIPS.platformCashIn}
                  tone="in"
                />
                <SummaryCard
                  label="Pass-through float"
                  value={money(managementSummary.passThroughFloat)}
                  help="IN − OUT (not profit)"
                  tip={PNL_SUMMARY_TIPS.passThroughFloat}
                />
                <SummaryCard
                  label="Net cash movement"
                  value={money(managementSummary.netCashMovement)}
                  help="Bank IN − bank OUT"
                  tip={PNL_SUMMARY_TIPS.netCashMovement}
                />
                <SummaryCard
                  label="Wallet gifts"
                  value={money(managementSummary.walletGranted)}
                  help="Scratch + referral + store credit"
                  tip={PNL_SUMMARY_TIPS.walletGifts}
                  tone="out"
                />
                <SummaryCard
                  label="Scratch gifts"
                  value={`${money(report?.walletScratchUsed)} / ${money(managementSummary.walletScratch)}`}
                  help="Used / given"
                  tip={PNL_SUMMARY_TIPS.scratchGifts}
                  tone="out"
                />
                <SummaryCard
                  label="Referral gifts"
                  value={money(managementSummary.walletReferral)}
                  help="Both sides"
                  tip={PNL_SUMMARY_TIPS.referralGifts}
                  tone="out"
                />
                <SummaryCard
                  label="Store credit"
                  value={money(managementSummary.walletStoreCredit)}
                  help="Item cancel"
                  tip={PNL_SUMMARY_TIPS.storeCredit}
                  tone="out"
                />
              </div>
              <p style={styles.compliance}>{managementSummary.note}</p>
            </>
          ) : null}

          {mainTab === 'categories' ? (
            <>
              <p style={styles.compliance}>Totals by ledger category (full period, not limited by transaction list cap).</p>
              <div className="fl-table-shell" style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Category</th>
                      <th style={styles.th}>In / Out</th>
                      <th style={styles.th}>Nature</th>
                      <th style={styles.thNum}>#</th>
                      <th style={styles.thNum}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(report?.categoryTotals ?? []).length === 0 ? (
                      <tr><td colSpan={5} style={styles.empty}>No movements in range.</td></tr>
                    ) : (
                      (report?.categoryTotals ?? []).map((c) => (
                        <tr key={`${c.category}-${c.direction}`}>
                          <td style={styles.td}>{c.categoryLabel}</td>
                          <td style={styles.td}>{c.direction}</td>
                          <td style={styles.td}>
                            {c.category.startsWith('WALLET_')
                              ? 'Wallet'
                              : c.cashNature === 'SHOP_DISBURSE'
                                ? 'Shop disbursement'
                                : c.cashNature === 'OPERATING'
                                  ? 'Operating'
                                  : 'Pass-through'}
                          </td>
                          <td style={styles.tdNum}>{c.entryCount}</td>
                          <td style={styles.tdNum}>{money(c.amount)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {mainTab === 'delivery' ? (
            deliveryRecon ? (
              <>
                <p style={styles.compliance}>
                  Reconcile KoyaKart rider pass-through paid to shops vs shops marking delivery partners paid.
                  Shop margin on UPI trips = buyer delivery − rider pay (shop keeps the difference).
                </p>
                <div style={styles.summaryGrid}>
                  <SummaryCard
                    label="KoyaKart → shop (pass-through)"
                    value={money(deliveryRecon.platformPassThroughPaid)}
                    help="Paid settlements with VENDOR_AGENT_RIDER lines"
                    tone="out"
                  />
                  <SummaryCard
                    label="Shop → agent (marked paid)"
                    value={money(deliveryRecon.shopsPaidToAgents)}
                    help="Vendor portal rider payments"
                    tone="out"
                  />
                  <SummaryCard
                    label="Shop delivery margin (UPI)"
                    value={money(deliveryRecon.deliveryMarginOnPassThrough)}
                    help="Buyer delivery − rider on pass-through trips"
                    tone="in"
                  />
                </div>
                {deliveryRecon.issues.length > 0 ? (
                  <>
                    <h3 style={styles.compliance}>
                      Follow-ups
                      {deliveryRecon.issuesTruncated ? ' (first 200)' : ''}
                    </h3>
                    <div className="fl-table-shell" style={styles.tableWrap}>
                      <table style={styles.table}>
                        <thead>
                          <tr>
                            <th style={styles.th}>Order</th>
                            <th style={styles.th}>Shop</th>
                            <th style={styles.th}>Issue</th>
                            <th style={styles.th}>Pay</th>
                            <th style={styles.thNum}>KK pass-through</th>
                            <th style={styles.thNum}>Shop paid agent</th>
                            <th style={styles.thNum}>Buyer del.</th>
                            <th style={styles.thNum}>Rider pay</th>
                          </tr>
                        </thead>
                        <tbody>
                          {deliveryRecon.issues.map((row) => (
                            <tr key={`${row.kind}-${row.orderId}`}>
                              <td style={styles.tdMono}>{row.orderNumber ?? row.orderId}</td>
                              <td style={styles.td}>{row.vendorName ?? '—'}</td>
                              <td style={styles.td}>{row.kindLabel}</td>
                              <td style={styles.tdMuted}>{row.paymentMethod ?? '—'}</td>
                              <td style={styles.tdNum}>{row.passThroughAmount != null ? money(row.passThroughAmount) : '—'}</td>
                              <td style={styles.tdNum}>{row.shopPaidAmount != null ? money(row.shopPaidAmount) : '—'}</td>
                              <td style={styles.tdNum}>{row.buyerDeliveryFee != null ? money(row.buyerDeliveryFee) : '—'}</td>
                              <td style={styles.tdNum}>{row.riderPayAmount != null ? money(row.riderPayAmount) : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <p style={styles.muted}>No reconciliation exceptions in this period.</p>
                )}
                {deliveryRecon.vendors.length > 0 ? (
                  <>
                    <h3 style={styles.compliance}>By shop</h3>
                    <div className="fl-table-shell" style={styles.tableWrap}>
                      <table style={styles.table}>
                        <thead>
                          <tr>
                            <th style={styles.th}>Shop</th>
                            <th style={styles.thNum}>KK pass-through</th>
                            <th style={styles.thNum}>Trips</th>
                            <th style={styles.thNum}>Shop → agent</th>
                            <th style={styles.thNum}>Trips</th>
                            <th style={styles.thNum}>Margin</th>
                          </tr>
                        </thead>
                        <tbody>
                          {deliveryRecon.vendors.map((v) => (
                            <tr key={v.vendorId}>
                              <td style={styles.td}>{v.vendorName ?? v.vendorId}</td>
                              <td style={styles.tdNum}>{money(v.passThroughPaid)}</td>
                              <td style={styles.tdNum}>{v.passThroughTrips}</td>
                              <td style={styles.tdNum}>{money(v.shopPaidToAgents)}</td>
                              <td style={styles.tdNum}>{v.shopPayTrips}</td>
                              <td style={styles.tdNum}>{money(v.deliveryMargin)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : null}
              </>
            ) : (
              <p style={styles.muted}>No delivery partner data for this range.</p>
            )
          ) : null}

          {mainTab === 'payouts' && compliance.payoutRegister ? (
            <>
              <div style={styles.summaryGrid}>
                <SummaryCard label="Vendor payouts" value={money(compliance.payoutRegister.vendorPayouts)} help="Goods pass-through" tone="out" />
                <SummaryCard label="Agent payouts" value={money(compliance.payoutRegister.agentPayouts)} help="Delivery commission" tone="out" />
                <SummaryCard label="Hub delivery payouts" value={money(compliance.payoutRegister.hubDeliveryPayouts)} help="Hub commission" tone="out" />
                <SummaryCard label="Franchise collected" value={money(compliance.payoutRegister.franchiseFeesCollected)} help="Operating IN" tone="in" />
                <SummaryCard label="Vendor fees collected" value={money(compliance.payoutRegister.vendorFeesCollected)} help="Commission / monthly IN" tone="in" />
                <SummaryCard label="Other hub collections" value={money(compliance.payoutRegister.otherCollectionsFromHubs)} help="Non-franchise IN" tone="in" />
              </div>
              <div className="fl-table-shell" style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Paid</th>
                      <th style={styles.th}>Type</th>
                      <th style={styles.th}>Payee</th>
                      <th style={styles.thNum}>Net</th>
                      <th style={styles.thNum}>Commission</th>
                      <th style={styles.th}>Period</th>
                      <th style={styles.th}>Ref</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compliance.payoutRegister.lines.length === 0 ? (
                      <tr><td colSpan={7} style={styles.empty}>No paid settlements in range.</td></tr>
                    ) : (
                      compliance.payoutRegister.lines.map((l) => (
                        <tr key={l.settlementId}>
                          <td style={styles.td}>{l.paidDate ?? '—'}</td>
                          <td style={styles.td}>
                            {l.direction === 'COLLECTION'
                              ? l.franchiseFee
                                ? 'Franchise IN'
                                : l.payeeType === 'VENDOR'
                                  ? 'Vendor fees IN'
                                  : 'Collection IN'
                              : l.payeeType}
                          </td>
                          <td style={styles.td}>
                            {displayPayeeLabel(l.payeeName, l.payeeId, l.payeeType)}
                          </td>
                          <td style={styles.tdNum}>{money(l.netAmount)}</td>
                          <td style={styles.tdNum}>{money(l.commissionAmount)}</td>
                          <td style={styles.td}>{l.periodLabel ?? '—'}</td>
                          <td style={styles.tdMono}>{l.transactionReference ?? '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {mainTab === 'refunds' && compliance.refundRegister ? (
            <>
              <div style={styles.summaryGrid}>
                <SummaryCard label="Refunds" value={String(compliance.refundRegister.refundCount)} help="Count in period" />
                <SummaryCard label="Total refunded" value={money(compliance.refundRegister.totalRefunded)} help="Buyer OUT" tone="out" />
              </div>
              <div className="fl-table-shell" style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Date</th>
                      <th style={styles.thNum}>Amount</th>
                      <th style={styles.th}>Reason</th>
                      <th style={styles.th}>Order</th>
                      <th style={styles.th}>Gateway ref</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compliance.refundRegister.lines.length === 0 ? (
                      <tr><td colSpan={5} style={styles.empty}>No refunds in range.</td></tr>
                    ) : (
                      compliance.refundRegister.lines.map((l) => (
                        <tr key={l.refundId}>
                          <td style={styles.td}>{l.refundDate}</td>
                          <td style={styles.tdNum}>{money(l.amount)}</td>
                          <td style={styles.td}>{l.reason ?? '—'}</td>
                          <td style={styles.tdMono}>{l.orderId}</td>
                          <td style={styles.tdMono}>{l.gatewayReference ?? '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {mainTab === 'towns' && !townId ? (
            <>
              <p style={styles.compliance}>Cash movement by town (pass-through + operating). Accrual by town is on the main Reports page.</p>
              <div className="fl-table-shell" style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Town</th>
                      <th style={styles.thNum}>Received</th>
                      <th style={styles.thNum}>Paid out</th>
                      <th style={styles.thNum}>Platform IN</th>
                      <th style={styles.thNum}>Pass IN</th>
                      <th style={styles.thNum}>Pass OUT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(report?.townCashTotals ?? []).length === 0 ? (
                      <tr><td colSpan={6} style={styles.empty}>No town-tagged movements.</td></tr>
                    ) : (
                      (report?.townCashTotals ?? []).map((t) => (
                        <tr key={t.townId}>
                          <td style={styles.td}>
                            {towns.find((x) => x.id === t.townId)?.displayName ??
                              (looksLikeUuid(t.townId) ? 'Town' : t.townId)}
                          </td>
                          <td style={styles.tdNum}>{money(t.inflows)}</td>
                          <td style={styles.tdNum}>{money(t.outflows)}</td>
                          <td style={styles.tdNum}>{money(t.platformReceipts)}</td>
                          <td style={styles.tdNum}>{money(t.passThroughInflows)}</td>
                          <td style={styles.tdNum}>{money(t.passThroughOutflows)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {mainTab === 'hubs' ? (
            <PartyCashPanel
              kind="hub"
              rows={visibleHubRows}
              allCount={hubRows.length}
              query={partyQuery}
              onQuery={setPartyQuery}
              selectedId={selectedPartyId}
              onSelect={setSelectedPartyId}
              entries={report?.entries ?? []}
            />
          ) : null}

          {mainTab === 'vendors' ? (
            <PartyCashPanel
              kind="vendor"
              rows={visibleVendorRows}
              allCount={vendorRows.length}
              query={partyQuery}
              onQuery={setPartyQuery}
              selectedId={selectedPartyId}
              onSelect={setSelectedPartyId}
              entries={report?.entries ?? []}
            />
          ) : null}

          {mainTab === 'revenue' ? (
            <>
              <div style={styles.summaryGrid}>
                <SummaryCard label="Delivered orders" value={String(compliance.accrual.ordersDelivered)} help="Delivery date in range" />
                <SummaryCard
                  label="Delivered order value"
                  value={money(compliance.accrual.deliveredOrderValue)}
                  help="GMV — goods total, not platform profit"
                  tip={GMV_TIPS.delivered}
                />
                <SummaryCard label="Platform fees (orders)" value={money(compliance.accrual.platformFeesOnDelivered)} help="On delivered orders" tone="in" />
                <SummaryCard
                  label="Delivery fees (buyer)"
                  value={money(compliance.accrual.deliveryFeesOnDelivered)}
                  help="Paid on delivered orders"
                  tip={MEMBERSHIP_DELIVERY_TIPS.deliveryFeesCollected}
                />
                <SummaryCard label="COD fees" value={money(compliance.accrual.codFeesOnDelivered)} help="On delivered orders" />
                <SummaryCard label="Vendor commission" value={money(compliance.accrual.vendorCommissionEarned)} help="Billing fees on paid vendor settlements" tone="in" />
                <SummaryCard label="Membership" value={money(compliance.accrual.membershipRevenue)} help="Paid memberships" tone="in" />
                <SummaryCard label="Est. platform revenue" value={money(compliance.accrual.totalEstimatedPlatformRevenue)} help="Fees + commission + membership" tone="in" />
              </div>
              <div className="fl-table-shell" style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Date</th>
                      <th style={styles.thNum}>Delivered</th>
                      <th style={styles.thNum}>Platform fees</th>
                      <th style={styles.thNum}>GMV</th>
                      <th style={styles.thNum}>GST</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compliance.accrual.daily.map((d) => (
                      <tr key={d.date}>
                        <td style={styles.tdDate}>{ledgerDay(d.date)}</td>
                        <td style={styles.tdNum}>{d.ordersDelivered}</td>
                        <td style={styles.tdNum}>{money(d.platformFees)}</td>
                        <td style={styles.tdNum}>{money(d.deliveredGmv)}</td>
                        <td style={styles.tdNum}>{money(d.gstTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {mainTab === 'gst' ? (
            <>
              <div style={styles.summaryGrid}>
                <SummaryCard label="CGST (items)" value={money(compliance.gst.cgstOnDeliveredItems)} help="Delivered orders" />
                <SummaryCard label="SGST (items)" value={money(compliance.gst.sgstOnDeliveredItems)} help="Delivered orders" />
                <SummaryCard label="IGST (items)" value={money(compliance.gst.igstOnDeliveredItems)} help="Delivered orders" />
                <SummaryCard label="Total GST" value={money(compliance.gst.totalGstOnDeliveredItems)} help="Line-item tax snapshots" />
                <SummaryCard label="Order tax field" value={money(compliance.gst.orderLevelTaxAmount)} help="orders.tax_amount sum" />
              </div>
              <p style={styles.compliance}>{compliance.gst.note}</p>
            </>
          ) : null}

          {mainTab === 'tds' ? (
            <>
              <div style={styles.summaryGrid}>
                <SummaryCard label="TDS rate" value={`${compliance.tds.ratePercent}%`} help="Platform settings" />
                <SummaryCard label="Exempt up to" value={money(compliance.tds.exemptUpto)} help="Per vendor, financial year" />
                <SummaryCard label="Gross sales facilitated" value={money(compliance.tds.totalGrossSalesFacilitated)} help="Paid vendor settlements" />
                <SummaryCard label="Est. TDS" value={money(compliance.tds.totalTdsEstimated)} help="Gross above the exempt amount" tone="out" />
                <SummaryCard label="Net paid to vendors" value={money(compliance.tds.totalNetPaidToVendors)} help="After commission" />
                <SummaryCard label="Platform commission" value={money(compliance.tds.totalPlatformCommission)} help="Retained fees" tone="in" />
              </div>
              <p style={styles.compliance}>{compliance.tds.legalNote}</p>
              <div className="fl-table-shell" style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Paid date</th>
                      <th style={styles.th}>Vendor</th>
                      <th style={styles.thNum}>Gross</th>
                      <th style={styles.thNum}>Commission</th>
                      <th style={styles.thNum}>Net paid</th>
                      <th style={styles.thNum}>Est. TDS</th>
                      <th style={styles.th}>Txn ref</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compliance.tds.lines.length === 0 ? (
                      <tr><td colSpan={7} style={styles.empty}>No paid vendor settlements in range.</td></tr>
                    ) : (
                      compliance.tds.lines.map((l) => (
                        <tr key={l.settlementId}>
                          <td style={styles.td}>{l.paidDate ?? '—'}</td>
                          <td style={styles.td}>
                            {displayEntityLabel(l.vendorName, 'Vendor', l.vendorId)}
                          </td>
                          <td style={styles.tdNum}>{money(l.grossSales)}</td>
                          <td style={styles.tdNum}>{money(l.platformCommission)}</td>
                          <td style={styles.tdNum}>{money(l.netPaid)}</td>
                          <td style={styles.tdNum}>{money(l.tdsEstimated)}</td>
                          <td style={styles.tdMono}>{l.transactionReference ?? '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {mainTab === 'gateway' ? (
            <>
              <div style={styles.summaryGrid}>
                <SummaryCard label="App online collected" value={money(compliance.gateway.appOnlineCollections)} help="Payment SUCCESS" tone="in" />
                <SummaryCard label="Refunds" value={money(compliance.gateway.appOnlineRefunds)} help="REFUNDED" tone="out" />
                <SummaryCard label="App net online" value={money(compliance.gateway.appNetOnline)} help="Collected − refunds" />
                <SummaryCard label="Bank settled (imported)" value={money(compliance.gateway.importedSettlementNet)} help="Razorpay batches" tone="in" />
                <SummaryCard label="Variance" value={money(compliance.gateway.varianceAppNetVsBankNet)} help="App net vs bank net" />
              </div>
              <p style={styles.compliance}>{compliance.gateway.note}</p>
              <Card style={{ display: 'grid', gap: '0.5rem', marginBottom: '0.65rem' }}>
                <strong style={{ fontSize: '0.9rem' }}>Record Razorpay settlement (from dashboard)</strong>
                <div style={styles.filterRow}>
                  <label style={styles.label}>Settlement date<PickerDateField value={rzpDate} onChange={setRzpDate} style={styles.input} /></label>
                  <label style={styles.label}>UTR / settlement id<input value={rzpUtr} onChange={(e) => setRzpUtr(e.target.value)} style={styles.input} placeholder="UTR" /></label>
                  <label style={styles.label}>Gross ₹<input value={rzpGross} onChange={(e) => setRzpGross(e.target.value)} style={styles.input} /></label>
                  <label style={styles.label}>Fees ₹<input value={rzpFee} onChange={(e) => setRzpFee(e.target.value)} style={styles.input} /></label>
                  <label style={styles.label}>Net ₹<input value={rzpNet} onChange={(e) => setRzpNet(e.target.value)} style={styles.input} /></label>
                  <Button
                    type="button"
                    disabled={rzpSaving || !rzpUtr.trim()}
                    onClick={() => {
                      void (async () => {
                        setRzpSaving(true);
                        try {
                          await recordGatewaySettlement(token, {
                            settlementDate: rzpDate,
                            utrReference: rzpUtr.trim(),
                            grossAmount: Number(rzpGross || 0),
                            feeAmount: Number(rzpFee || 0),
                            netAmount: Number(rzpNet || 0),
                          });
                          setRzpUtr('');
                          await reload();
                        } catch (err) {
                          setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not save settlement');
                        } finally {
                          setRzpSaving(false);
                        }
                      })();
                    }}
                  >
                    {rzpSaving ? 'Saving…' : 'Save batch'}
                  </Button>
                </div>
              </Card>
              <div className="fl-table-shell" style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Date</th>
                      <th style={styles.th}>UTR</th>
                      <th style={styles.thNum}>Gross</th>
                      <th style={styles.thNum}>Fees</th>
                      <th style={styles.thNum}>Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compliance.gateway.batches.map((b) => (
                      <tr key={b.id}>
                        <td style={styles.td}>{b.settlementDate}</td>
                        <td style={styles.tdMono}>{b.utrReference}</td>
                        <td style={styles.tdNum}>{money(b.grossAmount)}</td>
                        <td style={styles.tdNum}>{money(b.feeAmount)}</td>
                        <td style={styles.tdNum}>{money(b.netAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </>
      ) : loading ? (
        <div className="fl-loading" aria-busy="true" aria-label="Loading ledger">
          <div className="hlm-skeleton fl-sk-bar" />
          <div className="hlm-skeleton fl-sk-tabs" />
          <div className="hlm-skeleton fl-sk-table" />
        </div>
      ) : null}
      </div>
    </PortalShell>
  );
}

function CashBookTotal({ entries }: { entries: FinanceLedgerEntry[] }) {
  let cashIn = 0;
  let cashOut = 0;
  for (const e of entries) {
    if (!affectsBankBalance(e)) continue;
    const amount = Number(e.amount ?? 0);
    if (e.direction === 'IN') cashIn += amount;
    else cashOut += amount;
  }
  return (
    <tr>
      <td colSpan={4} style={styles.totalLabel}>Outstanding</td>
      <td style={styles.tdIn}>{money(cashIn)}</td>
      <td style={styles.tdOut}>{money(cashOut)}</td>
      <td style={styles.tdBal}>{money(Math.round((cashIn - cashOut) * 100) / 100)}</td>
      <td colSpan={2} style={styles.td} />
    </tr>
  );
}

function LedgerRow({
  entry: e,
  who,
  balance,
}: {
  entry: FinanceLedgerEntry;
  who: string;
  balance: number;
}) {
  const inflow = e.direction === 'IN';
  const orders = orderCountLabel(e.orderCount);
  const nature =
    e.paymentRail === 'WALLET'
      ? 'Wallet'
      : e.cashNature === 'SHOP_DISBURSE'
        ? 'Shop disbursement'
        : e.cashNature === 'OPERATING'
          ? 'Operating'
          : 'Pass-through';
  return (
    <tr className="fl-row">
      <td style={styles.tdDate}>{ledgerDay(e.bookDate)}</td>
      <td style={styles.tdDateMuted}>{ledgerDay(e.verifiedDate)}</td>
      <td style={styles.tdService}>
        <strong style={styles.serviceName}>{ledgerServiceName(e)}</strong>
      </td>
      <td style={styles.td}>
        <div style={inflow ? styles.partyIn : styles.partyOut}>{inflow ? 'Received from' : 'Paid to'}</div>
        <strong style={styles.partyName}>{who}</strong>
        <div style={styles.meta}>
          {e.categoryLabel}
          {' · '}
          {nature}
          {e.paymentRail && e.paymentRail !== 'WALLET' ? ` · ${e.paymentRail}` : ''}
        </div>
      </td>
      <td style={inflow ? styles.tdIn : styles.tdDash}>{inflow ? money(e.amount) : '—'}</td>
      <td style={inflow ? styles.tdDash : styles.tdOut}>{inflow ? '—' : money(e.amount)}</td>
      <td style={styles.tdBal}>{money(balance)}</td>
      <td style={styles.tdMono}>{e.transactionReference ?? '—'}</td>
      <td style={styles.td}>
        <div style={styles.narrative}>{e.narrative}</div>
        {orders ? <div style={styles.meta}>{orders}</div> : null}
        {e.periodLabel ? <div style={styles.meta}>Period: {e.periodLabel}</div> : null}
      </td>
    </tr>
  );
}

function PartyCashPanel({
  kind,
  rows,
  allCount,
  query,
  onQuery,
  selectedId,
  onSelect,
  entries,
}: {
  kind: 'hub' | 'vendor';
  rows: FinancePartyRow[];
  allCount: number;
  query: string;
  onQuery: (v: string) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  entries: FinanceLedgerEntry[];
}) {
  const role = kind === 'hub' ? 'HUB' : 'VENDOR';
  const totals = sumPartyRows(rows);
  const selected = selectedId ? rows.find((r) => r.partyId === selectedId) : null;
  const lines = useMemo(() => {
    const matched = selectedId ? partyEntries(entries, selectedId, role) : [];
    return chronological(matched);
  }, [entries, selectedId, role]);
  const lineBalances = useMemo(() => runningBalances(lines), [lines]);
  const isHub = kind === 'hub';

  return (
    <>
      <div style={styles.filterRow}>
        <label style={styles.label}>
          Find {isHub ? 'hub' : 'vendor'}
          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={isHub ? 'Hub name' : 'Vendor name'}
            style={styles.input}
          />
        </label>
      </div>
      <p style={styles.compliance}>
        {isHub
          ? 'Cash received from and paid to each delivery hub in this period. Click a row for transactions.'
          : 'Cash paid to each vendor in this period, with settlement gross / commission / estimated TDS. Click a row for transactions.'}
      </p>
      <div style={styles.summaryGrid}>
        <SummaryCard
          label={isHub ? 'Hubs' : 'Vendors'}
          value={String(allCount)}
          help={query.trim() ? `${rows.length} matching` : 'With cash in this range'}
        />
        {isHub ? (
          <>
            <SummaryCard label="Received from hubs" value={money(totals.inflows)} help="COD remittance + franchise + other" tone="in" />
            <SummaryCard label="Paid to hubs" value={money(totals.outflows)} help="Delivery commission payouts" tone="out" />
            <SummaryCard label="COD remitted" value={money(totals.codRemittances)} help="Buyer COD cash to company" />
            <SummaryCard label="Franchise" value={money(totals.franchiseFees)} help="Operating IN" tone="in" />
          </>
        ) : (
          <>
            <SummaryCard label="Paid to vendors" value={money(totals.outflows)} help="Goods payouts (net)" tone="out" />
            <SummaryCard label="Gross facilitated" value={money(totals.grossSales)} help="From paid vendor settlements" />
            <SummaryCard label="Commission" value={money(totals.commission)} help="Retained fees" tone="in" />
            <SummaryCard label="Est. TDS" value={money(totals.tdsEstimated)} help="Gross above the exempt amount" tone="out" />
          </>
        )}
      </div>
      <div className="fl-table-shell" style={styles.tableWrap}>
        <table style={{ ...styles.table, minWidth: isHub ? 920 : 880 }}>
          <thead>
            <tr>
              <th style={styles.th}>{isHub ? 'Hub' : 'Vendor'}</th>
              {isHub ? (
                <>
                  <th style={styles.thNum}>Received</th>
                  <th style={styles.thNum}>Paid out</th>
                  <th style={styles.thNum}>COD remitted</th>
                  <th style={styles.thNum}>Franchise</th>
                  <th style={styles.thNum}>Other IN</th>
                  <th style={styles.thNum}>Delivery payout</th>
                </>
              ) : (
                <>
                  <th style={styles.thNum}>Paid out</th>
                  <th style={styles.thNum}>Gross</th>
                  <th style={styles.thNum}>Commission</th>
                  <th style={styles.thNum}>Est. TDS</th>
                </>
              )}
              <th style={styles.thNum}>Txns</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={isHub ? 8 : 6} style={styles.empty}>
                  {query.trim()
                    ? 'No matching names in this period.'
                    : isHub
                      ? 'No hub cash movements in range.'
                      : 'No vendor payouts in range.'}
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const on = r.partyId === selectedId;
                return (
                  <tr
                    key={r.partyId}
                    style={on ? styles.trOn : styles.trClick}
                    onClick={() => onSelect(on ? null : r.partyId)}
                  >
                    <td style={styles.td}>
                      {displayEntityLabel(r.partyName, isHub ? 'Delivery hub' : 'Vendor', r.partyId)}
                    </td>
                    {isHub ? (
                      <>
                        <td style={styles.tdNum}>{money(r.inflows)}</td>
                        <td style={styles.tdNum}>{money(r.outflows)}</td>
                        <td style={styles.tdNum}>{money(r.codRemittances)}</td>
                        <td style={styles.tdNum}>{money(r.franchiseFees)}</td>
                        <td style={styles.tdNum}>{money(r.otherInflows)}</td>
                        <td style={styles.tdNum}>{money(r.payouts)}</td>
                      </>
                    ) : (
                      <>
                        <td style={styles.tdNum}>{money(r.outflows)}</td>
                        <td style={styles.tdNum}>{money(r.grossSales)}</td>
                        <td style={styles.tdNum}>{money(r.commission)}</td>
                        <td style={styles.tdNum}>{money(r.tdsEstimated)}</td>
                      </>
                    )}
                    <td style={styles.tdNum}>{r.txnCount}</td>
                  </tr>
                );
              })
            )}
            {rows.length > 0 ? (
              <tr>
                <td style={{ ...styles.td, fontWeight: 800 }}>Total</td>
                {isHub ? (
                  <>
                    <td style={styles.tdNum}>{money(totals.inflows)}</td>
                    <td style={styles.tdNum}>{money(totals.outflows)}</td>
                    <td style={styles.tdNum}>{money(totals.codRemittances)}</td>
                    <td style={styles.tdNum}>{money(totals.franchiseFees)}</td>
                    <td style={styles.tdNum}>{money(totals.otherInflows)}</td>
                    <td style={styles.tdNum}>{money(totals.payouts)}</td>
                  </>
                ) : (
                  <>
                    <td style={styles.tdNum}>{money(totals.outflows)}</td>
                    <td style={styles.tdNum}>{money(totals.grossSales)}</td>
                    <td style={styles.tdNum}>{money(totals.commission)}</td>
                    <td style={styles.tdNum}>{money(totals.tdsEstimated)}</td>
                  </>
                )}
                <td style={styles.tdNum}>{totals.txnCount}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {selected ? (
        <div style={styles.partyDetail}>
          <p style={styles.hint}>
            {displayEntityLabel(selected.partyName, isHub ? 'Delivery hub' : 'Vendor', selected.partyId)}
            {' · '}
            {lines.length} transaction{lines.length === 1 ? '' : 's'}
          </p>
          <div className="fl-table-shell" style={styles.tableWrap}>
            <table style={{ ...styles.table, minWidth: 720 }}>
              <thead>
                <tr>
                  <th style={styles.thDate}>Date</th>
                  <th style={styles.thDate} title="Day you confirmed this payment">Verified</th>
                  <th style={styles.th}>Received from / Paid to</th>
                  <th style={styles.thNum}>Cash in</th>
                  <th style={styles.thNum}>Cash out</th>
                  <th style={styles.thNum}>Balance</th>
                  <th style={styles.th}>Ref</th>
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={styles.empty}>
                      No cash-book lines for this {isHub ? 'hub' : 'vendor'} in the loaded transactions.
                    </td>
                  </tr>
                ) : (
                  lines.map((e) => {
                    const inflow = e.direction === 'IN';
                    return (
                      <tr key={e.entryId}>
                        <td style={styles.tdDate}>{ledgerDay(e.bookDate)}</td>
                        <td style={styles.tdDateMuted}>{ledgerDay(e.verifiedDate)}</td>
                        <td style={styles.td}>
                          <div style={inflow ? styles.partyIn : styles.partyOut}>
                            {inflow ? 'Received from' : 'Paid to'}
                          </div>
                          <strong style={styles.partyName}>
                            {displayEntityLabel(selected.partyName, isHub ? 'Delivery hub' : 'Vendor', selected.partyId)}
                          </strong>
                          <div style={styles.meta}>{e.categoryLabel}</div>
                        </td>
                        <td style={inflow ? styles.tdIn : styles.tdDash}>{inflow ? money(e.amount) : '—'}</td>
                        <td style={inflow ? styles.tdDash : styles.tdOut}>{inflow ? '—' : money(e.amount)}</td>
                        <td style={styles.tdBal}>{money(lineBalances.get(`${e.sourceType}-${e.entryId}`) ?? 0)}</td>
                        <td style={styles.tdMono}>{e.transactionReference ?? '—'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </>
  );
}

function MetricBand({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section style={styles.band}>
      <div style={styles.bandHead}>
        <p style={styles.bandTitle}>{title}</p>
        <p style={styles.bandNote}>{note}</p>
      </div>
      <div style={styles.bandCards}>{children}</div>
    </section>
  );
}

function SummaryCard({
  label,
  value,
  help,
  tip,
  tone,
  compact,
  onClick,
}: {
  label: string;
  value: string;
  help: string;
  tip?: string;
  tone?: 'in' | 'out';
  compact?: boolean;
  onClick?: () => void;
}) {
  const shell = tone === 'in' ? styles.sumIn : tone === 'out' ? styles.sumOut : styles.sum;
  const interactive = onClick
    ? { ...shell, ...styles.sumClickable, ...(compact ? styles.sumCompact : {}) }
    : compact
      ? { ...shell, ...styles.sumCompact }
      : shell;
  const inner = (
    <>
      <p className="hlm-price" style={compact ? { ...styles.sumValue, ...styles.sumValueCompact } : styles.sumValue}>{value}</p>
      <div style={styles.sumLabelRow}>
        <p style={styles.sumLabel}>{label}</p>
        {tip ? (
          <button
            type="button"
            style={styles.sumTipBtn}
            title={tip}
            aria-label={`About ${label}`}
          >
            ?
          </button>
        ) : null}
      </div>
      <p style={styles.sumHelp}>{help}</p>
    </>
  );
  if (onClick) {
    return (
      <button type="button" style={interactive} onClick={onClick} aria-label={`${label} — show details`}>
        {inner}
      </button>
    );
  }
  return <div style={interactive}>{inner}</div>;
}

const styles: Record<string, CSSProperties> = {
  filters: { display: 'grid', gap: '0.55rem', marginBottom: 0 },
  filterRow: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'end' },
  label: { display: 'grid', gap: '0.22rem', fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-muted)' },
  select: {
    border: '1px solid color-mix(in srgb, var(--border) 80%, #1c1917 20%)',
    borderRadius: 10,
    padding: '0.4rem 0.55rem',
    minWidth: 148,
    background: 'color-mix(in srgb, var(--bg-elevated) 96%, #fff)',
    fontWeight: 600,
  },
  input: {
    border: '1px solid color-mix(in srgb, var(--border) 80%, #1c1917 20%)',
    borderRadius: 10,
    padding: '0.4rem 0.55rem',
    background: 'color-mix(in srgb, var(--bg-elevated) 96%, #fff)',
  },
  presets: { display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'end' },
  chip: { border: '1px solid var(--border)', borderRadius: 999, padding: '0.35rem 0.65rem', background: 'transparent', cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem' },
  chipOn: { border: '1px solid var(--accent)', borderRadius: 999, padding: '0.35rem 0.65rem', background: 'var(--accent-soft)', cursor: 'pointer', fontWeight: 800, fontSize: '0.8rem' },
  hint: { margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 },
  pnlIntro: {
    margin: '0 0 0.45rem',
    fontSize: '0.78rem',
    color: 'var(--text-muted)',
    fontWeight: 600,
    lineHeight: 1.4,
  },
  summaryGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.55rem', marginBottom: '0.5rem' },
  metricBoard: { display: 'grid', gap: '0.4rem', marginBottom: '0.45rem' },
  band: {
    display: 'grid',
    gridTemplateColumns: 'minmax(7.2rem, 9.2rem) minmax(0, 1fr)',
    gap: '0.4rem',
    alignItems: 'stretch',
    padding: '0.45rem',
    border: '1px solid color-mix(in srgb, var(--border) 75%, #d4a853 25%)',
    borderRadius: 14,
    background: 'linear-gradient(135deg, color-mix(in srgb, var(--bg-elevated) 94%, #faf6ef), color-mix(in srgb, var(--bg-muted) 80%, #f5efe3))',
    boxShadow: '0 10px 28px -24px color-mix(in srgb, #1c1917 30%, transparent)',
  },
  bandHead: { display: 'grid', alignContent: 'center', gap: '0.12rem', padding: '0.15rem 0.35rem' },
  bandTitle: { margin: 0, fontSize: '0.82rem', fontWeight: 800 },
  bandNote: { margin: 0, fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.3 },
  bandCards: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(7.6rem, 1fr))', gap: '0.35rem' },
  sumCompact: { padding: '0.4rem 0.5rem', borderRadius: 8 },
  sumClickable: {
    cursor: 'pointer',
    textAlign: 'left',
    width: '100%',
    font: 'inherit',
    color: 'inherit',
    transition: 'box-shadow 0.15s ease, transform 0.1s ease',
  },
  sumValueCompact: { fontSize: '0.98rem', fontVariantNumeric: 'tabular-nums' },
  sum: {
    border: '1px solid color-mix(in srgb, var(--border) 82%, #1c1917 18%)',
    borderRadius: 14,
    padding: '0.65rem',
    background: 'color-mix(in srgb, var(--bg-elevated) 98%, #fff)',
    boxShadow: '0 8px 22px -18px color-mix(in srgb, #0f172a 35%, transparent)',
  },
  sumIn: {
    border: '1px solid color-mix(in srgb, #15803d 42%, var(--border))',
    borderRadius: 14,
    padding: '0.65rem',
    background: 'linear-gradient(160deg, color-mix(in srgb, #ecfdf5 70%, var(--bg-elevated)), color-mix(in srgb, #dcfce7 35%, var(--bg-elevated)))',
    boxShadow: '0 8px 22px -18px color-mix(in srgb, #15803d 25%, transparent)',
  },
  sumOut: {
    border: '1px solid color-mix(in srgb, #b91c1c 38%, var(--border))',
    borderRadius: 14,
    padding: '0.65rem',
    background: 'linear-gradient(160deg, color-mix(in srgb, #fef2f2 65%, var(--bg-elevated)), color-mix(in srgb, #fee2e2 30%, var(--bg-elevated)))',
    boxShadow: '0 8px 22px -18px color-mix(in srgb, #b91c1c 22%, transparent)',
  },
  sumValue: { margin: 0, fontWeight: 800, fontSize: '1.15rem', fontVariantNumeric: 'tabular-nums' },
  sumLabelRow: {
    margin: '0.15rem 0 0',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '0.35rem',
  },
  sumLabel: { margin: 0, fontWeight: 800, fontSize: '0.82rem', flex: 1, lineHeight: 1.25 },
  sumTipBtn: {
    flexShrink: 0,
    width: 22,
    height: 22,
    padding: 0,
    border: '1px solid var(--border)',
    borderRadius: 999,
    background: 'var(--bg-elevated)',
    color: 'var(--text-muted)',
    fontSize: '0.72rem',
    fontWeight: 800,
    cursor: 'help',
    lineHeight: 1,
  },
  sumHelp: { margin: '0.1rem 0 0', fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 },
  compliance: { margin: '0 0 0.65rem', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.45 },
  mainTabs: { display: 'flex', gap: '0.4rem', marginBottom: '0.65rem', flexWrap: 'wrap' },
  tabs: { display: 'flex', gap: '0.4rem', marginBottom: '0.5rem' },
  tab: { border: '1px solid var(--border)', borderRadius: 8, padding: '0.45rem 0.75rem', background: 'transparent', cursor: 'pointer', fontWeight: 700 },
  tabOn: { border: '1px solid var(--accent)', borderRadius: 8, padding: '0.45rem 0.75rem', background: 'var(--accent-soft)', cursor: 'pointer', fontWeight: 800 },
  tableWrap: { overflowX: 'auto', border: 'none', borderRadius: 14, boxShadow: 'none', background: 'transparent' },
  table: { width: '100%', borderCollapse: 'collapse', minWidth: 880, fontSize: '0.8rem' },
  th: { textAlign: 'left', padding: '0.5rem 0.6rem', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontWeight: 800 },
  thDate: {
    textAlign: 'left',
    padding: '0.5rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    fontWeight: 800,
    whiteSpace: 'nowrap',
  },
  thService: {
    textAlign: 'left',
    padding: '0.5rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    fontWeight: 800,
    minWidth: '7.5rem',
    maxWidth: '10.5rem',
  },
  tdService: {
    padding: '0.5rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'top',
    minWidth: '7.5rem',
    maxWidth: '10.5rem',
    lineHeight: 1.35,
  },
  serviceName: { fontWeight: 800, fontSize: '0.8rem' },
  tdDate: {
    padding: '0.5rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'top',
    whiteSpace: 'nowrap',
    fontVariantNumeric: 'tabular-nums',
  },
  tdDateMuted: {
    padding: '0.5rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'top',
    whiteSpace: 'nowrap',
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--text-muted)',
  },
  thNum: { textAlign: 'right', padding: '0.5rem 0.6rem', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontWeight: 800 },
  td: { padding: '0.5rem 0.6rem', borderBottom: '1px solid var(--border)', verticalAlign: 'top' },
  tdNum: { padding: '0.5rem 0.6rem', borderBottom: '1px solid var(--border)', textAlign: 'right', fontWeight: 700, verticalAlign: 'top' },
  tdIn: {
    padding: '0.5rem 0.6rem',
    borderBottom: '1px solid var(--border)',
    textAlign: 'right',
    fontWeight: 800,
    verticalAlign: 'top',
    color: '#15803d',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  tdOut: {
    padding: '0.5rem 0.6rem',
    borderBottom: '1px solid var(--border)',
    textAlign: 'right',
    fontWeight: 800,
    verticalAlign: 'top',
    color: '#b91c1c',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  tdDash: {
    padding: '0.5rem 0.6rem',
    borderBottom: '1px solid var(--border)',
    textAlign: 'right',
    verticalAlign: 'top',
    color: 'var(--text-muted)',
    fontWeight: 600,
  },
  tdBal: {
    padding: '0.5rem 0.6rem',
    borderBottom: '1px solid var(--border)',
    textAlign: 'right',
    fontWeight: 800,
    verticalAlign: 'top',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  totalLabel: {
    padding: '0.5rem 0.6rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'top',
    fontWeight: 800,
  },
  partyIn: { fontSize: '0.68rem', fontWeight: 800, letterSpacing: '0.03em', textTransform: 'uppercase', color: '#15803d' },
  partyOut: { fontSize: '0.68rem', fontWeight: 800, letterSpacing: '0.03em', textTransform: 'uppercase', color: '#b91c1c' },
  partyName: { display: 'block', fontSize: '0.86rem', lineHeight: 1.25 },
  tdMono: { padding: '0.5rem 0.6rem', borderBottom: '1px solid var(--border)', fontFamily: 'ui-monospace, monospace', fontSize: '0.75rem', wordBreak: 'break-all' },
  badgeIn: { display: 'inline-block', padding: '0.1rem 0.45rem', borderRadius: 6, background: 'rgba(129,199,132,0.25)', fontWeight: 800, fontSize: '0.75rem' },
  badgeOut: { display: 'inline-block', padding: '0.1rem 0.45rem', borderRadius: 6, background: 'rgba(239,83,80,0.2)', fontWeight: 800, fontSize: '0.75rem' },
  meta: { color: 'var(--text-muted)', fontSize: '0.72rem', fontWeight: 600, marginTop: '0.15rem' },
  narrative: { fontSize: '0.78rem', lineHeight: 1.35 },
  empty: { padding: '1rem', textAlign: 'center', color: 'var(--text-muted)' },
  muted: { color: 'var(--text-muted)' },
  trClick: { cursor: 'pointer' },
  trOn: { cursor: 'pointer', background: 'var(--accent-soft)' },
  partyDetail: { marginTop: '0.55rem', display: 'grid', gap: '0.35rem' },
};
