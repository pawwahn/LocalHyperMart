import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { usePlatformAdminAccess } from '@/shared/auth/usePlatformAdminAccess';
import { ApiError } from '@/shared/api/http';
import { Banner, Card, ConfirmDialog, LoadingBlock } from '@/shared/ui';
import {
  confirmVendorBillPayment,
  createDeliverySettlement,
  createSettlement,
  fetchDeliverySettlementCandidates,
  fetchSettlementCandidates,
  markSettlementPaid,
  rejectVendorBillPayment,
  sendDriverHireTripFeeBill,
  payDriverDepositRefund,
  payTechnicianDepositRefund,
  sendSubscriptionBill,
  sendVendorCollectionBill,
  type SettlementVm,
} from '@/features/settlements/api/settlementsApi';
import {
  createHubCodPaymentRequest,
  createHubFranchisePaymentRequest,
  waiveHubFranchiseMonth,
} from '@/features/settlements/api/hubPaymentRequestApi';
import { rejectHubPaymentSubmission, verifyHubPaymentSubmission } from '@/features/settlements/api/hubPaymentApi';
import { listTowns, type TownVm } from '@/features/towns/api/townsApi';
import { listHubs } from '@/features/hubs/api/hubsApi';
import { listAllAgents } from '@/features/agents/api/agentsApi';
import { listVendors } from '@/features/vendors/api/vendorsApi';
import { rangeForReportPreset, type ReportDatePreset } from '@/shared/dates/istReportPresets';
import { PillSegmentBar } from '@hlm-dates/PillSegmentBar';
import {
  fetchTownDues,
  fetchTownDuesLineBreakdown,
  type DueAction,
  type DueParty,
  type TownDueLine,
  type TownDuesLineBreakdown,
  type TownDuesReport,
} from '../api/townDuesApi';
import { mergeTownDuesReports } from '../api/mergeTownDues';
import {
  settlementCandidateInPeriod,
  vendorHoldsBuyerCash,
} from '@/features/settlements/codCashLabels';
import { TownDuesCalendar, type DuesCalendarItem } from '../components/TownDuesCalendar';
import { BankPaidOnField } from '@/features/settlements/BankPaidOnField';
import {
  TxnRefReuseNotice,
  txnRefHardBlockMessage,
  useTxnReferenceWarning,
} from '@/features/settlements/useTxnReferenceWarning';
import { defaultBankPaidOn, todayIstDate, validateBankPaidOn } from '@/features/settlements/bankPaidOnUtils';
import { settlementsVendorCollectUrl } from '../accountsDeepLinks';

type Preset = 'open' | ReportDatePreset;
type LedgerTab = 'dues' | 'pay';

const RECEIVE_ACTIONS: DueAction[] = ['SEND_BILL', 'COLLECT', 'CONFIRM'];

const PRESETS: { id: Preset; label: string }[] = [
  { id: 'open', label: 'All open' },
  { id: 'week', label: '7 days' },
  { id: 'month', label: 'This month' },
  { id: 'previousMonth', label: 'Prev month' },
  { id: 'financialYear', label: 'FY' },
];

const LAYOUTS: { id: 'list' | 'week' | 'month'; label: string }[] = [
  { id: 'list', label: 'List' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
];

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const RECEIVE_CHIPS: { id: DueAction; label: string }[] = [
  { id: 'SEND_BILL', label: 'Send bill' },
  { id: 'COLLECT', label: 'Collect' },
  { id: 'CONFIRM', label: 'Confirm' },
];

function money(value?: number | null): string {
  return `₹${Number(value ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function feeCell(value?: number | null): string {
  if (value == null) return '—';
  return money(value);
}

function orderCountCell(line: TownDueLine): string {
  if (!line.itemCount) return '—';
  if (line.upiOrderCount != null && line.upiOrderCount > 0 && line.upiOrderCount !== line.itemCount) {
    return `${line.itemCount} (${line.upiOrderCount} UPI)`;
  }
  return String(line.itemCount);
}

function shopCodCell(line: TownDueLine): string {
  return feeCell(line.shopCodCash);
}

type LedgerAmtKind = 'upi' | 'cod' | 'count' | 'fee' | 'total';

function ledgerNumTd(display: string, kind: LedgerAmtKind, moneyStart?: boolean) {
  const empty = display === '—' || display === '…';
  const classes = [
    'dues-td-num',
    `dues-amt-${kind}`,
    empty ? 'is-empty' : '',
    moneyStart ? 'dues-money-start' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return <td className={classes}>{display}</td>;
}

function orderCountTd(
  line: TownDueLine,
  townId: string,
  onOpen: (line: TownDueLine, townId: string) => void,
) {
  const display = orderCountCell(line);
  const empty = !line.itemCount || display === '—';
  const classes = ['dues-td-num', 'dues-amt-count', empty ? 'is-empty' : ''].filter(Boolean).join(' ');
  if (empty) {
    return <td className={classes}>{display}</td>;
  }
  return (
    <td className={classes}>
      <button
        type="button"
        className="dues-order-count-btn"
        title="View orders on this row"
        onClick={() => onOpen(line, townId)}
      >
        {display}
      </button>
    </td>
  );
}

function formatDeliveredAt(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function ledgerMoneyTd(value?: number | null, kind: LedgerAmtKind = 'fee') {
  const empty = value == null;
  return ledgerNumTd(empty ? '—' : money(value), kind, kind === 'upi');
}

/** A blank total is not ₹0. Show the figure only after the report has arrived. */
function figure(ready: boolean, value?: number | null): string {
  return ready ? money(value) : '…';
}

function day(iso?: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function period(line: TownDueLine): string {
  if (!line.periodStart && !line.periodEnd) return '—';
  const start = line.periodStart || line.periodEnd;
  const end = line.periodEnd || line.periodStart;
  if (!start || !end) return day(start || end);
  if (start.slice(0, 10) === end.slice(0, 10)) return dayCompact(start);
  return `${dayCompact(start)}–${dayCompact(end)}`;
}

function dayCompact(iso?: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** Detail for context only — fee amounts live in columns. */
function compactDetail(line: TownDueLine): string | null {
  const raw = line.detail?.trim();
  if (!raw) return null;
  const stripped = raw
    .replace(/\s*·\s*commission\s*₹[\d,.]+/gi, '')
    .replace(/\s*·\s*platform fee\s*₹[\d,.]+/gi, '')
    .replace(/\s*·\s*COD fee\s*₹[\d,.]+/gi, '')
    .replace(/\s*·\s*delivery plan\s*₹[\d,.]+/gi, '')
    .replace(/\s*·\s*fees\s*₹[\d,.]+/gi, '')
    .replace(/\s*·\s*membership\s*₹[\d,.]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return stripped || null;
}

function partyLabel(party: DueParty): string {
  if (party === 'HUB') return 'Hub';
  if (party === 'VENDOR') return 'Vendor';
  return 'Delivery agent';
}

function partyTagLabel(party: DueParty): string {
  if (party === 'AGENT') return 'Agent';
  if (party === 'VENDOR') return 'Shop';
  if (party === 'HUB') return 'Hub';
  if (party === 'DRIVER') return 'Driver';
  if (party === 'TECHNICIAN') return 'Technician';
  return party;
}

function expectedSettlementPayeeType(party: DueParty): string | null {
  if (party === 'VENDOR') return 'VENDOR';
  if (party === 'HUB') return 'HUB';
  if (party === 'AGENT') return 'AGENT';
  if (party === 'DRIVER') return 'HIRE_DRIVER';
  if (party === 'TECHNICIAN') return 'SERVICE_TECHNICIAN';
  return null;
}

function assertSettlementMatchesAccountsRow(line: TownDueLine, saved: SettlementVm): void {
  const expected = expectedSettlementPayeeType(line.party);
  const actual = (saved.payeeType ?? '').toUpperCase();
  if (expected && actual && actual !== expected) {
    throw new Error(
      `Books mismatch: this row is ${partyLabel(line.party)} but the settlement saved as ${actual}. Refresh Accounts. If you paid an agent, do not reuse the same UTR on a shop row.`,
    );
  }
  if (line.partyId && saved.payeeId && line.partyId !== saved.payeeId) {
    throw new Error('Payee id mismatch after payout. Refresh Accounts and try again.');
  }
}

function payPartyExplain(line: TownDueLine): string {
  if (line.party === 'AGENT') {
    return 'Books: KoyaKart → delivery agent only. This will not appear on any shop Payouts screen.';
  }
  if (line.party === 'VENDOR' && line.action === 'PAY') {
    if (line.reference === 'VENDOR_DELIVERY_PARTNER') {
      return 'Books: KoyaKart → shop (rider pass-through). The shop must pay their delivery partner separately.';
    }
    return 'Books: KoyaKart → shop. The shop will see this on Payouts and can tap Received.';
  }
  if (line.party === 'HUB') {
    return 'Books: KoyaKart → hub.';
  }
  return 'This records the payout in accounts, the audit log, and money transactions.';
}

function isSubscription(line: TownDueLine): boolean {
  return (line.what || '').toLowerCase().includes('subscription');
}

type TownBillTab = 'business' | 'subscription';

function partitionTownLines(lines: TownDueLine[]): { business: TownDueLine[]; subscription: TownDueLine[] } {
  const subscription: TownDueLine[] = [];
  const business: TownDueLine[] = [];
  for (const line of lines) {
    if (isSubscription(line)) subscription.push(line);
    else business.push(line);
  }
  return { business, subscription };
}

function linesForTownTab(lines: TownDueLine[], tab: TownBillTab): TownDueLine[] {
  const { business, subscription } = partitionTownLines(lines);
  return tab === 'subscription' ? subscription : business;
}

function actionLabel(line: TownDueLine): string {
  if (line.action === 'PAY') return 'Pay';
  if (line.action === 'INFO') return 'Shop pays';
  if (line.action === 'COLLECT') return 'Collect';
  if (line.action === 'CONFIRM') return 'Confirm';
  if (line.party === 'VENDOR' && (line.commission != null || isSubscription(line))) return 'Collect';
  return 'Bill';
}

function sendBillButtonLabel(line: TownDueLine): string {
  if (line.action !== 'SEND_BILL') return actionLabel(line);
  if (line.party === 'DRIVER') return 'Send bill';
  if (isSubscription(line)) return 'Send bill';
  if (line.party === 'VENDOR' && line.commission != null) return 'Send bill';
  if (line.party === 'HUB') return 'Send bill';
  return 'Send bill';
}

function isDriverTripFeeLine(line: TownDueLine): boolean {
  return line.party === 'DRIVER';
}

function isDriverDepositRefundLine(line: TownDueLine): boolean {
  return (
    line.party === 'DRIVER'
    && line.action === 'PAY'
    && (line.what ?? '').toLowerCase().includes('security deposit refund')
    && Boolean(line.reference)
  );
}

function isTechnicianDepositRefundLine(line: TownDueLine): boolean {
  return (
    line.party === 'TECHNICIAN'
    && line.action === 'PAY'
    && (line.what ?? '').toLowerCase().includes('security deposit refund')
    && Boolean(line.reference)
  );
}

function isWorkerDepositRefundLine(line: TownDueLine): boolean {
  return isDriverDepositRefundLine(line) || isTechnicianDepositRefundLine(line);
}

function canRecordDriverTripFee(line: TownDueLine): boolean {
  return isDriverTripFeeLine(line) && line.action === 'COLLECT' && Boolean(line.settlementId);
}

/** Vendor portal bills + driver trip fees: one primary control (Send → Sent/Record → Confirm). */
function usesSingleSettlementBillButton(line: TownDueLine, canSend: boolean): boolean {
  if (line.party === 'DRIVER') {
    return line.action === 'SEND_BILL' || line.action === 'COLLECT' || line.action === 'CONFIRM';
  }
  if (line.party !== 'VENDOR' || line.action === 'PAY') return false;
  if (isSubscription(line)) {
    return line.action === 'SEND_BILL' || line.action === 'COLLECT' || line.action === 'CONFIRM';
  }
  if (line.settlementId && (line.action === 'SEND_BILL' || line.action === 'COLLECT' || line.action === 'CONFIRM')) {
    return true;
  }
  return line.action === 'SEND_BILL' && canSend;
}

function isHubFranchiseSend(line: TownDueLine): boolean {
  return line.party === 'HUB' && (line.what || '').toLowerCase().includes('franchise');
}

function hubCodPeriodParams(line: TownDueLine): {
  periodKind: string;
  periodStart: string;
  periodEnd?: string;
} {
  const start = line.periodStart!.slice(0, 10);
  const end = (line.periodEnd || line.periodStart)!.slice(0, 10);
  if (start === end) {
    return { periodKind: 'DAILY', periodStart: start, periodEnd: start };
  }
  return { periodKind: 'CUSTOM', periodStart: start, periodEnd: end };
}

const PAY_METHODS: { value: string; label: string }[] = [
  { value: 'UPI', label: 'UPI / GPay' },
  { value: 'NEFT', label: 'Bank — NEFT' },
  { value: 'IMPS', label: 'Bank — IMPS' },
  { value: 'RTGS', label: 'Bank — RTGS' },
  { value: 'CASH', label: 'Cash' },
  { value: 'CHEQUE', label: 'Cheque' },
];

function whatHeadline(line: TownDueLine): string {
  if (isSubscription(line)) return 'Monthly subscription';
  if (line.party === 'VENDOR' && line.commission != null && line.action !== 'PAY') {
    return 'Shop-held COD — collect fees (right)';
  }
  if (line.party === 'AGENT' && line.action === 'PAY') {
    const w = line.what?.trim();
    return w || 'Delivery agent fees — KoyaKart pays agent (not shop Payouts).';
  }
  if (line.reference === 'VENDOR_DELIVERY_PARTNER' && line.action === 'PAY') {
    return 'Rider pass-through to shop — shop pays delivery partner.';
  }
  if (line.party === 'VENDOR' && line.action === 'PAY') {
    return Number(line.commission ?? 0) > 0
      ? 'KoyaKart payout to shop (commission already withheld).'
      : 'KoyaKart pays the shop. No commission on these bags.';
  }
  if (line.action === 'INFO') {
    return 'Shop pays rider from COD — not a KoyaKart bank payout.';
  }
  return line.what;
}

export function TownDuesPage() {
  const { session } = useAuth();
  const { canMoveMoney, canIssueBills } = usePlatformAdminAccess();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkApplied = useRef(false);
  const token = session?.accessToken ?? '';
  const [preset, setPreset] = useState<Preset>('open');
  const [layout, setLayout] = useState<'list' | 'week' | 'month'>('list');
  const [cursor, setCursor] = useState(todayIso);
  const [tab, setTab] = useState<LedgerTab>('dues');
  const [townBillTab, setTownBillTab] = useState<Record<string, TownBillTab>>({});
  const [townId, setTownId] = useState('');
  const [party, setParty] = useState<DueParty | ''>('');
  const [partyId, setPartyId] = useState('');
  const [action, setAction] = useState<DueAction | ''>('');
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [hubNames, setHubNames] = useState<Map<string, string>>(new Map());
  const [loginPhones, setLoginPhones] = useState<Map<string, string>>(new Map());
  const [report, setReport] = useState<TownDuesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [ask, setAsk] = useState<{ line: TownDueLine; who: string } | null>(null);
  const [comment, setComment] = useState('');
  const [confirmBankPaidOn, setConfirmBankPaidOn] = useState('');
  const [pay, setPay] = useState<{ line: TownDueLine; who: string; townId: string } | null>(null);
  const [payMethod, setPayMethod] = useState('UPI');
  const [payRef, setPayRef] = useState('');
  const [payTxnRefLinked, setPayTxnRefLinked] = useState(false);
  const payTxnWarning = useTxnReferenceWarning(token, payRef, pay?.line.settlementId ?? undefined);
  const payTxnHardBlock = useMemo(
    () =>
      pay
        ? txnRefHardBlockMessage(payTxnWarning.uses, {
            payeeType: pay.line.party,
            payeeId: pay.line.partyId ?? undefined,
          })
        : null,
    [pay, payTxnWarning.uses],
  );
  const [payNotes, setPayNotes] = useState('');
  const [billSend, setBillSend] = useState<{ line: TownDueLine; who: string; townId: string } | null>(null);
  const [franchiseRemove, setFranchiseRemove] = useState<{
    line: TownDueLine;
    who: string;
    townId: string;
  } | null>(null);
  const [orderDlg, setOrderDlg] = useState<{ line: TownDueLine; townId: string; who: string } | null>(null);
  const [orderDlgLoading, setOrderDlgLoading] = useState(false);
  const [orderDlgError, setOrderDlgError] = useState<string | null>(null);
  const [orderDlgData, setOrderDlgData] = useState<TownDuesLineBreakdown | null>(null);

  const range =
    preset === 'open' || preset === 'custom'
      ? undefined
      : rangeForReportPreset(preset);
  const loadDirectory = useCallback(async () => {
    if (!token) return;
    try {
      const [townList, hubs, agents] = await Promise.all([
        listTowns(token),
        listHubs(token).catch(() => []),
        listAllAgents(token).catch(() => []),
      ]);
      setTowns(townList);
      const phones = new Map<string, string>();
      for (const hub of hubs) {
        const login = (hub.adminPhone || hub.phone || '').trim();
        if (hub.hubId && login) phones.set(hub.hubId, login);
      }
      for (const agent of agents) {
        const login = agent.phone?.trim();
        if (agent.agentId && login) phones.set(agent.agentId, login);
      }
      setHubNames(new Map(hubs.map((hub) => [hub.hubId, hub.name])));
      setLoginPhones(phones);
    } catch {
      // Shop names come from the dues report; phones are optional.
    }
  }, [token]);

  useEffect(() => {
    if (!orderDlg || !token) {
      setOrderDlgData(null);
      setOrderDlgError(null);
      setOrderDlgLoading(false);
      return;
    }
    const { line, townId: tid } = orderDlg;
    let cancelled = false;
    setOrderDlgLoading(true);
    setOrderDlgError(null);
    setOrderDlgData(null);
    void fetchTownDuesLineBreakdown(token, {
      townId: tid,
      party: line.party,
      partyId: line.partyId ?? undefined,
      action: line.action,
      reference: line.reference ?? undefined,
      periodStart: line.periodStart ?? undefined,
      periodEnd: line.periodEnd ?? undefined,
      settlementId: line.settlementId ?? undefined,
    })
      .then((data) => {
        if (!cancelled) setOrderDlgData(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setOrderDlgError(err instanceof Error ? err.message : 'Could not load order detail');
        }
      })
      .finally(() => {
        if (!cancelled) setOrderDlgLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [orderDlg, token]);

  const loadDues = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const town = townId || undefined;
      const [ledger, openWork] = await Promise.all([
        fetchTownDues(token, range, town, false),
        fetchTownDues(token, range, town, true, true),
      ]);
      setReport(mergeTownDuesReports(ledger, openWork));
    } catch (err) {
      setReport(null);
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load accounts');
    } finally {
      setLoading(false);
    }
  }, [token, range?.from, range?.to, townId]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (deepLinkApplied.current) return;
    const qTown = searchParams.get('townId') ?? '';
    const qParty = (searchParams.get('party') ?? '') as DueParty | '';
    const qPartyId = searchParams.get('partyId') ?? '';
    const qAction = (searchParams.get('action') ?? '') as DueAction | '';
    if (!qTown && !qParty && !qPartyId && !qAction) return;
    deepLinkApplied.current = true;
    if (qTown) setTownId(qTown);
    if (qParty === 'HUB' || qParty === 'VENDOR' || qParty === 'AGENT') setParty(qParty);
    if (qPartyId) setPartyId(qPartyId);
    if (qAction === 'SEND_BILL' || qAction === 'COLLECT' || qAction === 'CONFIRM') {
      setTab('dues');
      setAction(qAction);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('townId');
    next.delete('party');
    next.delete('partyId');
    next.delete('action');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    void loadDues();
  }, [loadDues]);

  useEffect(() => {
    if (!token || !report?.towns?.length) return;
    const townIds = [...new Set(report.towns.map((t) => t.townId))];
    void (async () => {
      try {
        const lists = await Promise.all(townIds.map((id) => listVendors(token, id).catch(() => [])));
        setLoginPhones((prev) => {
          const next = new Map(prev);
          for (const vendors of lists) {
            for (const vendor of vendors) {
              const login = vendor.phone?.trim();
              if (vendor.id && login) next.set(vendor.id, login);
            }
          }
          return next;
        });
      } catch {
        // Phones are optional for hover hints.
      }
    })();
  }, [token, report]);

  const townName = useCallback(
    (id: string) => towns.find((town) => town.id === id)?.displayName || 'Town',
    [towns],
  );

  const partyName = useCallback(
    (line: TownDueLine) =>
      line.party === 'HUB'
        ? hubNames.get(line.partyId || '') || line.partyName || 'Hub'
        : line.partyName || partyLabel(line.party),
    [hubNames],
  );

  const partyPhone = useCallback(
    (line: TownDueLine) => {
      const fromApi = line.partyPhone?.trim();
      if (fromApi) return fromApi;
      return line.partyId ? loginPhones.get(line.partyId) : undefined;
    },
    [loginPhones],
  );

  const scoped = useMemo(() => {
    const source = report?.towns ?? [];
    return source
      .filter((town) => !townId || town.townId === townId)
      .map((town) => ({
        ...town,
        lines: town.lines.filter((line) => {
          if (party && line.party !== party) return false;
          if (partyId && (line.partyId ?? '') !== partyId) return false;
          return true;
        }),
      }))
      .filter((town) => town.lines.length > 0);
  }, [report, townId, party, partyId]);

  const ready = report != null && !loading;

  const headline = useMemo(() => {
    const sum = (actions: DueAction[]) =>
      scoped.reduce(
        (total, town) =>
          total + town.lines.filter((line) => actions.includes(line.action)).reduce((inner, line) => inner + Number(line.amount || 0), 0),
        0,
      );
    const chip = (id: DueAction) =>
      scoped.reduce(
        (total, town) => total + town.lines.filter((line) => line.action === id).reduce((inner, line) => inner + Number(line.amount || 0), 0),
        0,
      );
    return {
      receive: sum(RECEIVE_ACTIONS),
      // INFO rows (e.g. shop pays rider from COD — no KK bank pay) are shop obligations on this tab.
      pay: sum(['PAY', 'INFO']),
      sendBill: chip('SEND_BILL'),
      collect: chip('COLLECT'),
      confirm: chip('CONFIRM'),
    };
  }, [scoped]);

  const view = useMemo(() => {
    const allowed = tab === 'pay' ? (['PAY', 'INFO'] as DueAction[]) : RECEIVE_ACTIONS;
    return scoped
      .map((town) => ({
        ...town,
        lines: town.lines.filter((line) => allowed.includes(line.action) && (!action || line.action === action)),
      }))
      .filter((town) => town.lines.length > 0);
  }, [scoped, tab, action]);

  function canConfirm(line: TownDueLine): boolean {
    return line.action === 'CONFIRM' && Boolean(line.settlementId || line.submissionId);
  }

  function canPay(line: TownDueLine): boolean {
    if (line.action === 'INFO') return false;
  return line.action === 'PAY' && Boolean(line.partyId && line.periodStart && line.periodEnd);
  }

  function canSendBill(line: TownDueLine): boolean {
    if (line.action !== 'SEND_BILL') return false;
    if (!line.partyId || !line.periodStart || !line.periodEnd) return false;
    return line.party === 'VENDOR' || line.party === 'HUB' || line.party === 'DRIVER';
  }

  function canCollect(line: TownDueLine): boolean {
    if (line.action !== 'COLLECT') return false;
    if (!line.partyId) return false;
    return line.party === 'VENDOR' || line.party === 'HUB';
  }

  function openCollectWorkspace(line: TownDueLine, townIdForLine: string) {
    if (line.party === 'VENDOR') {
      navigate(
        settlementsVendorCollectUrl({
          townId: townIdForLine,
          vendorId: line.partyId!,
          paysSubTab: line.settlementId ? 'records' : 'collect',
        }),
      );
      return;
    }
    if (line.party === 'HUB') {
      navigate(`/settlements?townId=${encodeURIComponent(townIdForLine)}&tab=HUB`);
    }
  }

  function canRemoveHubFranchise(line: TownDueLine): boolean {
    if (line.party !== 'HUB' || !isHubFranchiseSend(line) || !line.partyId || !line.periodStart) return false;
    return line.action === 'SEND_BILL' || line.action === 'COLLECT';
  }

  function openPay(line: TownDueLine, who: string, townIdForLine: string) {
    setPayMethod('UPI');
    setPayRef('');
    setPayNotes('');
    setError(null);
    setPay({ line, who, townId: townIdForLine });
  }

  function openRecordDriverTripFee(line: TownDueLine, who: string, townIdForLine: string) {
    openPay(line, who, townIdForLine);
  }

  function payerWord(party: DueParty): string {
    if (party === 'HUB') return 'hub';
    if (party === 'AGENT') return 'agent';
    if (party === 'DRIVER') return 'driver';
    return 'vendor';
  }

  async function submitFranchiseRemove() {
    if (!franchiseRemove || !token) return;
    const { line, who, townId: tid } = franchiseRemove;
    const start = line.periodStart!.slice(0, 10);
    const [y, m] = start.split('-').map(Number);
    setSaving(true);
    setError(null);
    try {
      await waiveHubFranchiseMonth(token, {
        townId: tid,
        hubId: line.partyId!,
        billingYear: y,
        billingMonth: m,
        reason: 'Removed from Accounts by admin',
      });
      setNotice(`Franchise ${period(line)} removed for ${who}. This month will not show on Accounts.`);
      setFranchiseRemove(null);
      await loadDues();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove franchise bill');
    } finally {
      setSaving(false);
    }
  }

  async function submitSendBill() {
    if (!billSend || !token) return;
    const { line, who, townId: tid } = billSend;
    setSaving(true);
    setError(null);
    try {
      if (line.party === 'HUB') {
        if (isHubFranchiseSend(line)) {
          const start = line.periodStart!.slice(0, 10);
          const [y, m] = start.split('-').map(Number);
          const created = await createHubFranchisePaymentRequest(token, {
            townId: tid,
            hubId: line.partyId!,
            billingYear: y,
            billingMonth: m,
          });
          setNotice(`Franchise bill ${created.documentRef ?? ''} sent to ${who} · ${money(line.amount)}`);
        } else {
          const created = await createHubCodPaymentRequest(token, {
            townId: tid,
            hubId: line.partyId!,
            ...hubCodPeriodParams(line),
          });
          setNotice(`COD bill ${created.documentRef ?? ''} sent to ${who} · ${money(line.amount)}`);
        }
      } else if (line.party === 'DRIVER') {
        const sent = await sendDriverHireTripFeeBill(token, {
          townId: tid,
          driverUserId: line.partyId!,
          driverName: who,
          periodStart: line.periodStart!.slice(0, 10),
          periodEnd: line.periodEnd!.slice(0, 10),
        });
        setNotice(
          `Driver trip fee bill ${sent.serviceInvoiceNumber ?? ''} sent to ${who} · ${money(sent.netAmount)}.`,
        );
      } else if (isSubscription(line)) {
        const month = line.periodStart!.slice(0, 7);
        const sent = await sendSubscriptionBill(token, {
          townId: tid,
          vendorId: line.partyId!,
          vendorName: who,
          month,
        });
        setNotice(
          `Subscription bill ${sent.invoiceNumber ?? ''} sent to ${who} · ${money(sent.amount)}. They pay in their portal — confirm here when it arrives.`,
        );
      } else if (line.settlementId) {
        const created = await sendVendorCollectionBill(token, line.settlementId);
        setNotice(
          `Bill ${created.serviceInvoiceNumber ?? ''} for ${money(created.netAmount)} sent to ${who}. They pay in their portal — confirm in Accounts when it arrives.`,
        );
      } else {
        const from = line.periodStart!.slice(0, 10);
        const to = line.periodEnd!.slice(0, 10);
        const candidates = await fetchSettlementCandidates(token, {
          townId: tid,
          vendorId: line.partyId!,
          from,
          to,
        });
        const subOrderIds = candidates.items
          .filter(
            (item) =>
              !item.alreadySettled &&
              settlementCandidateInPeriod(item, from, to) &&
              vendorHoldsBuyerCash(item),
          )
          .map((item) => item.subOrderId);
        if (subOrderIds.length === 0) {
          throw new Error(
            'No matching shop-held bags in this period. Try Refresh, or send the bill from Payouts for this shop.',
          );
        }
        const created = await createSettlement(token, {
          townId: tid,
          vendorId: line.partyId!,
          vendorName: who,
          periodStart: from,
          periodEnd: to,
          periodType: 'CUSTOM',
          direction: 'COLLECTION',
          subOrderIds,
          markPaid: false,
          sendBill: true,
        });
        setNotice(
          `Bill ${created.serviceInvoiceNumber ?? ''} for ${money(created.netAmount)} sent to ${who}. They pay in their portal — confirm in Accounts when it arrives.`,
        );
      }
      setBillSend(null);
      await loadDues();
    } catch (err) {
      const message = err instanceof ApiError || err instanceof Error ? err.message : 'Could not send the bill';
      setError(message);
      setBillSend(null);
    } finally {
      setSaving(false);
    }
  }

  async function submitPay() {
    if (!pay || !token) return;
    const reference = payRef.trim();
    if (!reference) {
      setError('Enter the UTR, UPI, or bank reference');
      return;
    }
    const line = pay.line;
    const notes = payNotes.trim() || undefined;
    setSaving(true);
    setError(null);
    try {
      let saved: SettlementVm;
      if (line.settlementId) {
        saved = await markSettlementPaid(token, line.settlementId, {
          payoutMethod: payMethod,
          transactionReference: reference,
          transactionNotes: notes,
        });
        assertSettlementMatchesAccountsRow(line, saved);
        if (isDriverTripFeeLine(line) && line.action === 'COLLECT') {
          setNotice(
            `Recorded ${money(saved.netAmount)} trip fee from ${pay.who} · ${saved.payoutMethod || payMethod} · ref ${
              saved.transactionReference || reference
            }`,
          );
          setPay(null);
          await loadDues();
          return;
        }
      } else if (isWorkerDepositRefundLine(line)) {
        const payRefund = line.party === 'TECHNICIAN' ? payTechnicianDepositRefund : payDriverDepositRefund;
        saved = await payRefund(token, {
          refundRequestId: line.reference!.trim(),
          payoutMethod: payMethod,
          transactionReference: reference,
          transactionNotes: notes,
        });
      } else if (line.party === 'VENDOR') {
        const candidates = await fetchSettlementCandidates(token, {
          townId: pay.townId,
          vendorId: line.partyId!,
          from: line.periodStart!,
          to: line.periodEnd!,
        });
        const deliveryPartnerRow = line.reference === 'VENDOR_DELIVERY_PARTNER';
        const subOrderIds = candidates.items
          .filter((item) => {
            if (deliveryPartnerRow) {
              return (
                !item.riderPassThroughSettled
                && item.vendorAgentDelivery
                && !vendorHoldsBuyerCash(item)
                && Number(item.shopRiderPayAmount ?? 0) > 0
              );
            }
            return !item.alreadySettled && !vendorHoldsBuyerCash(item);
          })
          .map((item) => item.subOrderId);
        if (subOrderIds.length === 0) {
          throw new Error('Nothing left to pay on this row. Refresh accounts.');
        }
        saved = await createSettlement(token, {
          townId: pay.townId,
          vendorId: line.partyId!,
          vendorName: pay.who,
          periodStart: line.periodStart!,
          periodEnd: line.periodEnd!,
          periodType: 'CUSTOM',
          direction: 'PAYOUT',
          vendorPayoutScope: deliveryPartnerRow ? 'DELIVERY_PARTNER' : 'GOODS',
          subOrderIds,
          markPaid: true,
          payoutMethod: payMethod,
          transactionReference: reference,
          transactionNotes: notes,
        });
      } else if (isWorkerDepositRefundLine(line)) {
        const payRefund = line.party === 'TECHNICIAN' ? payTechnicianDepositRefund : payDriverDepositRefund;
        saved = await payRefund(token, {
          refundRequestId: line.reference!.trim(),
          payoutMethod: payMethod,
          transactionReference: reference,
          transactionNotes: notes,
        });
      } else {
        const candidates = await fetchDeliverySettlementCandidates(token, {
          townId: pay.townId,
          payeeType: line.party === 'HUB' ? 'HUB' : 'AGENT',
          payeeId: line.partyId!,
          from: line.periodStart!,
          to: line.periodEnd!,
        });
        const orderIds = [...new Set(
          candidates.items
            .filter((item) => !item.alreadySettled && !(item.skipReason || '').trim() && Number(item.amount) > 0)
            .map((item) => item.orderId),
        )];
        if (orderIds.length === 0) {
          throw new Error('Nothing left to pay on this row. Refresh accounts.');
        }
        saved = await createDeliverySettlement(token, {
          townId: pay.townId,
          payeeType: line.party === 'HUB' ? 'HUB' : 'AGENT',
          payeeId: line.partyId!,
          payeeName: pay.who,
          periodStart: line.periodStart!,
          periodEnd: line.periodEnd!,
          periodType: 'CUSTOM',
          kind: 'PER_ORDER',
          orderIds,
          markPaid: true,
          payoutMethod: payMethod,
          transactionReference: reference,
          transactionNotes: notes,
        });
      }
      assertSettlementMatchesAccountsRow(line, saved);
      setNotice(
        `Paid ${money(saved.netAmount)} to ${pay.who} (${partyTagLabel(line.party)}) · ${saved.payoutMethod || payMethod} · ref ${saved.transactionReference || reference}`,
      );
      setPay(null);
      await loadDues();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not record the payout');
    } finally {
      setSaving(false);
    }
  }

  async function markNotReceived() {
    if (!ask || !token) return;
    const reason = comment.trim();
    if (!reason) {
      setError('Write a comment so they know the payment was not received');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (ask.line.submissionId) {
        await rejectHubPaymentSubmission(token, ask.line.submissionId, reason);
      } else if (ask.line.settlementId) {
        await rejectVendorBillPayment(token, ask.line.settlementId, reason);
      }
      setNotice(`Told ${ask.who} the payment was not received`);
      setAsk(null);
      setComment('');
      await loadDues();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not send Not received');
      setAsk(null);
    } finally {
      setSaving(false);
    }
  }

  async function confirmAsked() {
    if (!ask || !token) return;
    if (ask.line.settlementId) {
      const bankErr = validateBankPaidOn(confirmBankPaidOn);
      if (bankErr) {
        setError(bankErr);
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      if (ask.line.settlementId) {
        await confirmVendorBillPayment(token, ask.line.settlementId, {
          bankPaidOn: confirmBankPaidOn.trim(),
          ...(comment.trim() ? { transactionNotes: comment.trim() } : {}),
        });
      } else if (ask.line.submissionId) {
        await verifyHubPaymentSubmission(token, ask.line.submissionId);
      }
      const ref = ask.line.paymentReference || ask.line.reference;
      setNotice(`Payment ${money(ask.line.amount)} from ${ask.who} confirmed${ref ? ` · ${ref}` : ''}`);
      setAsk(null);
      await loadDues();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not confirm payment');
      setAsk(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalShell
      title="Accounts"
      subtitle="What KoyaKart should receive, and what KoyaKart should pay"
      onRefresh={() => void loadDues()}
    >
      <style>{DUES_CSS}</style>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}
      <Card padding="sm" className="dues-console" style={styles.card}>
        <div className="dues-tabs" role="tablist" aria-label="Accounts">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'dues'}
            className={tab === 'dues' ? 'dues-tab on dues' : 'dues-tab dues'}
            onClick={() => {
              setTab('dues');
              setAction('');
            }}
          >
            <span className="dues-tab-kicker">Dues</span>
            <strong>{figure(ready, headline.receive)}</strong>
            <em>To receive</em>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'pay'}
            className={tab === 'pay' ? 'dues-tab on pay' : 'dues-tab pay'}
            onClick={() => {
              setTab('pay');
              setAction('');
            }}
          >
            <span className="dues-tab-kicker">What I have to pay</span>
            <strong>{figure(ready, headline.pay)}</strong>
            <em>To shops, hubs, agents, and InstaAssist helpers</em>
          </button>
        </div>
        {tab === 'dues' ? (
          <div className="dues-step-bar" role="group" aria-label="Dues steps">
            {RECEIVE_CHIPS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={action === item.id ? `dues-step-chip on ${item.id}` : `dues-step-chip ${item.id}`}
                onClick={() => setAction((current) => (current === item.id ? '' : item.id))}
              >
                <span className="dues-step-chip-label">{item.label}</span>
                <span className="dues-step-chip-amt">{figure(ready, headline[item.id === 'SEND_BILL' ? 'sendBill' : item.id === 'COLLECT' ? 'collect' : 'confirm'])}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div className="dues-toolbar">
          <div className="dues-toolbar-cluster">
            <span className="dues-toolbar-label">Scope</span>
            <div className="dues-toolbar-fields">
              <label className="dues-field town">
                Town
                <select value={townId} onChange={(e) => setTownId(e.target.value)}>
                  <option value="">All towns</option>
                  {towns.map((town) => (
                    <option key={town.id} value={town.id}>
                      {town.displayName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="dues-field party">
                Party
                <select value={party} onChange={(e) => setParty(e.target.value as DueParty | '')}>
                  <option value="">All</option>
                  <option value="HUB">Hub</option>
                  <option value="VENDOR">Vendor</option>
                  <option value="AGENT">Delivery agent</option>
                </select>
              </label>
            </div>
          </div>
          <div className="dues-toolbar-cluster">
            <span className="dues-toolbar-label">View</span>
            <PillSegmentBar
              value={layout}
              options={LAYOUTS}
              ariaLabel="View"
              dense
              onChange={(id) => {
                setLayout(id);
                if (id !== 'list' && preset === 'previousMonth') {
                  setCursor(rangeForReportPreset('previousMonth').from);
                }
              }}
            />
          </div>
          <div className="dues-toolbar-cluster dues-toolbar-cluster-grow">
            <span className="dues-toolbar-label">Period</span>
            <PillSegmentBar
              value={preset}
              options={PRESETS}
              ariaLabel="Period"
              dense
              onChange={(id) => setPreset(id)}
            />
          </div>
          <button
            type="button"
            className="dues-refresh"
            disabled={loading}
            onClick={() => void loadDues()}
          >
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
        <p className="dues-console-hint">
          Open items include billed settlements plus unbilled shop bags and hub or agent delivery fees (last 120 days on All open). Pick a town or date chip to narrow the scan.
        </p>
      </Card>

      {loading && !report ? <LoadingBlock variant="panel" /> : null}
      {!loading && view.length === 0 ? (
        <p style={styles.hint}>{tab === 'pay' ? 'Nothing to pay for this filter.' : 'Nothing to receive for this filter.'}</p>
      ) : null}

      {layout !== 'list' && !loading && view.length > 0 ? (
        <TownDuesCalendar
          mode={layout}
          cursor={cursor}
          onCursor={setCursor}
          items={view.flatMap((town) =>
            town.lines.map(
              (line, index): DuesCalendarItem => ({
                id: `${town.townId}-${line.party}-${line.partyId}-${line.action}-${line.periodStart}-${index}`,
                action: line.action,
                who: [partyName(line), partyPhone(line)].filter(Boolean).join(' · '),
                town: townName(town.townId),
                what: line.detail ? `${line.what} — ${line.detail}` : line.what,
                amount: Number(line.amount || 0),
                periodStart: line.periodStart,
                periodEnd: line.periodEnd,
              }),
            ),
          )}
        />
      ) : null}

      {layout === 'list' && !loading
        ? view.map((town) => {
        const { business, subscription } = partitionTownLines(town.lines);
        const activeTab = townBillTab[town.townId] ?? 'business';
        const visibleLines = linesForTownTab(town.lines, activeTab);
        return (
        <section key={town.townId} className="dues-town-block">
          <header className="dues-town-head">
            <h2 className="dues-town-title">
              {townName(town.townId)} ({town.lines.length})
            </h2>
            <div className="dues-town-tabs" role="tablist" aria-label={`Bill type · ${townName(town.townId)}`}>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'business'}
                className={activeTab === 'business' ? 'dues-town-tab on' : 'dues-town-tab'}
                onClick={() => setTownBillTab((prev) => ({ ...prev, [town.townId]: 'business' }))}
              >
                Shop &amp; trips ({business.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'subscription'}
                className={activeTab === 'subscription' ? 'dues-town-tab on' : 'dues-town-tab'}
                onClick={() => setTownBillTab((prev) => ({ ...prev, [town.townId]: 'subscription' }))}
              >
                Subscription ({subscription.length})
              </button>
            </div>
          </header>
          <div className="dues-ledger-wrap">
            <table className="dues-ledger" style={styles.table}>
              <thead>
                <tr>
                  <th className="dues-th dues-col-who">Who</th>
                  <th className="dues-th dues-col-do">Do</th>
                  <th className="dues-th dues-col-what">What</th>
                  <th className="dues-th dues-col-period">Period</th>
                  <th
                    className="dues-th-num dues-col-fee dues-money-start"
                    title="Buyer UPI collected by KoyaKart on this row"
                  >
                    App UPI
                  </th>
                  <th className="dues-th-num dues-col-fee" title="Goods COD cash with the shop or vendor">
                    Vendor COD
                  </th>
                  <th className="dues-th-num dues-col-count" title="Bags or orders on this row">
                    Orders
                  </th>
                  <th className="dues-th-num dues-col-fee" title="Commission">
                    Comm
                  </th>
                  <th className="dues-th-num dues-col-fee" title="Platform fee">
                    Plat
                  </th>
                  <th className="dues-th-num dues-col-fee" title="Penalty">
                    Pen
                  </th>
                  <th className="dues-th-num dues-col-total">Total</th>
                </tr>
              </thead>
              <tbody>
                {visibleLines.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="dues-td dues-tab-empty">
                      {activeTab === 'subscription'
                        ? 'No subscription bills in this town for the current filter.'
                        : 'No shop-held or trip bills in this town for the current filter.'}
                    </td>
                  </tr>
                ) : null}
                {visibleLines.map((line, index) => (
                  <tr key={`${line.party}-${line.partyId}-${line.action}-${line.periodStart}-${index}`}>
                    <td className="dues-td dues-col-who">
                      {(() => {
                        const phone = partyPhone(line);
                        return (
                          <div className="dues-who-stack">
                            <span className={`dues-party-tag dues-party-${line.party}`}>
                              {partyTagLabel(line.party)}
                            </span>
                            <div
                              className={phone ? 'dues-who-name has-phone' : 'dues-who-name'}
                              title={phone ? `Login mobile · ${phone}` : undefined}
                            >
                              {partyName(line)}
                            </div>
                            {phone ? <div className="dues-who-phone">{phone}</div> : null}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="dues-td dues-col-do">
                      <div className="dues-do-stack">
                        {usesSingleSettlementBillButton(line, canSendBill(line)) ? (
                          line.action === 'CONFIRM' && canConfirm(line) ? (
                            <button
                              type="button"
                              className="dues-action CONFIRM"
                              disabled={saving || !canMoveMoney}
                              title={canMoveMoney ? 'They reported payment — confirm or reject' : 'Super admin only'}
                              onClick={() => {
                                setComment('');
                                setConfirmBankPaidOn(defaultBankPaidOn({}));
                                setAsk({ line, who: partyName(line) });
                              }}
                            >
                              Paid — confirm?
                            </button>
                          ) : line.action === 'SEND_BILL' && canSendBill(line) ? (
                            <button
                              type="button"
                              className="dues-action SEND_BILL"
                              disabled={saving || !canIssueBills}
                              onClick={() => {
                                setError(null);
                                setBillSend({ line, who: partyName(line), townId: town.townId });
                              }}
                            >
                              Send bill
                            </button>
                          ) : line.action === 'COLLECT' && canRecordDriverTripFee(line) ? (
                            <button
                              type="button"
                              className="dues-action COLLECT"
                              disabled={saving || !canMoveMoney}
                              title={
                                canMoveMoney
                                  ? 'Driver has not reported payment in the app — use this if they paid you offline (cash/UPI to you)'
                                  : 'Super admin only'
                              }
                              onClick={() => openRecordDriverTripFee(line, partyName(line), town.townId)}
                            >
                              Record paid
                            </button>
                          ) : line.action === 'COLLECT' ? (
                            <>
                              <span
                                className="dues-action-static dues-status-bill-sent"
                                title="Bill already sent — waiting for them to pay in their portal"
                              >
                                Sent
                              </span>
                              {canCollect(line) ? (
                                <button
                                  type="button"
                                  className="dues-action-link"
                                  disabled={saving || !canMoveMoney}
                                  onClick={() => openCollectWorkspace(line, town.townId)}
                                >
                                  Open payouts
                                </button>
                              ) : null}
                            </>
                          ) : (
                            <span className={`dues-action ${line.action}`}>{actionLabel(line)}</span>
                          )
                        ) : canConfirm(line) ? (
                          <button
                            type="button"
                            className="dues-action CONFIRM"
                            disabled={saving || !canMoveMoney}
                            title={canMoveMoney ? undefined : 'Super admin only'}
                            onClick={() => {
                              setComment('');
                              setConfirmBankPaidOn(defaultBankPaidOn({}));
                              setAsk({ line, who: partyName(line) });
                            }}
                          >
                            Confirm payment
                          </button>
                        ) : line.action === 'INFO' ? (
                          <span
                            className="dues-action-static dues-action-info"
                            title="No KoyaKart bank payout — shop pays delivery partner from COD cash; mark paid in vendor portal"
                          >
                            No KK pay
                          </span>
                        ) : canPay(line) ? (
                          <button
                            type="button"
                            className="dues-action PAY"
                            disabled={saving || !canMoveMoney}
                            title={canMoveMoney ? undefined : 'Super admin only'}
                            onClick={() => openPay(line, partyName(line), town.townId)}
                          >
                            KoyaKart pays
                          </button>
                        ) : canSendBill(line) ? (
                          <button
                            type="button"
                            className="dues-action SEND_BILL"
                            disabled={saving || !canIssueBills}
                            onClick={() => {
                              setError(null);
                              setBillSend({ line, who: partyName(line), townId: town.townId });
                            }}
                          >
                            {sendBillButtonLabel(line)}
                          </button>
                        ) : canCollect(line) ? (
                          <button
                            type="button"
                            className="dues-action COLLECT"
                            disabled={saving || !canMoveMoney}
                            title={canMoveMoney ? 'Open Payouts to collect or confirm this bill' : 'Super admin only'}
                            onClick={() => openCollectWorkspace(line, town.townId)}
                          >
                            Collect
                          </button>
                        ) : (
                          <span className={`dues-action ${line.action}`}>{actionLabel(line)}</span>
                        )}
                        {canRemoveHubFranchise(line) ? (
                          <button
                            type="button"
                            className="dues-action REMOVE"
                            disabled={saving || !canMoveMoney}
                            title={
                              canMoveMoney
                                ? 'Skip this franchise month — cancels an open bill if one was already sent'
                                : 'Super admin only'
                            }
                            onClick={() => {
                              setError(null);
                              setFranchiseRemove({ line, who: partyName(line), townId: town.townId });
                            }}
                          >
                            Remove
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td className="dues-td dues-col-what">
                      <div className="dues-what-head">{whatHeadline(line)}</div>
                      {compactDetail(line) ? <div className="dues-what-detail">{compactDetail(line)}</div> : null}
                      {line.paymentNotes?.trim() ? (
                        <div className="dues-what-detail">Vendor note: {line.paymentNotes.trim()}</div>
                      ) : null}
                    </td>
                    <td className="dues-td dues-col-period">
                      <span className="dues-period-pill">{period(line)}</span>
                    </td>
                    {ledgerMoneyTd(line.upiAppReceived, 'upi')}
                    {ledgerNumTd(shopCodCell(line), 'cod')}
                    {orderCountTd(line, town.townId, (row, tid) => {
                      setOrderDlgError(null);
                      setOrderDlg({
                        line: row,
                        townId: tid,
                        who: partyName(row),
                      });
                    })}
                    {ledgerMoneyTd(line.commission, 'fee')}
                    {ledgerMoneyTd(line.platformFee, 'fee')}
                    {ledgerMoneyTd(line.penalty, 'fee')}
                    {ledgerNumTd(money(line.amount), 'total')}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        );
      })
        : null}
      <ConfirmDialog
        open={ask != null}
        title="Confirm payment received?"
        description={
          ask ? (
            <div style={styles.dlgBody}>
              <div style={styles.dlgHero}>
                <span style={styles.dlgHeroLabel}>{ask.line.reference || 'Bill'}</span>
                <strong style={styles.dlgHeroValue}>{money(ask.line.amount)}</strong>
                <span>{ask.who}</span>
              </div>
              <div style={styles.dlgRow}>
                <span>Paid by</span>
                <strong>
                  {[ask.line.paymentMethod, ask.line.paymentReference].filter(Boolean).join(' · ') || '—'}
                </strong>
              </div>
              {ask.line.paymentNotes?.trim() ? (
                <div style={styles.dlgRow}>
                  <span>Vendor note</span>
                  <strong>{ask.line.paymentNotes.trim()}</strong>
                </div>
              ) : null}
              <div style={styles.dlgRow}>
                <span>Period</span>
                <strong>{period(ask.line)}</strong>
              </div>
              {ask.line.settlementId ? (
                <BankPaidOnField
                  value={confirmBankPaidOn}
                  max={todayIstDate()}
                  onChange={setConfirmBankPaidOn}
                />
              ) : null}
              <label style={styles.dlgField}>
                Comment for the {ask ? payerWord(ask.line.party) : 'payer'}
                <textarea
                  style={styles.dlgInput}
                  maxLength={500}
                  rows={2}
                  placeholder="What should they check on the statement?"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                />
              </label>
              <p style={styles.dlgNote}>
                Not received sends this comment to the {ask ? payerWord(ask.line.party) : 'payer'}. Yes, received marks the money in
                {ask.line.settlementId ? ' with the bank statement date you enter above' : ''}.
              </p>
            </div>
          ) : (
            ''
          )
        }
        confirmLabel="Yes, received"
        cancelLabel="Cancel"
        danger={false}
        busy={saving}
        extraLabel="Not received"
        extraDisabled={!comment.trim()}
        onExtra={() => void markNotReceived()}
        confirmDisabled={Boolean(ask?.line.settlementId) && !confirmBankPaidOn.trim()}
        onClose={() => {
          if (!saving) {
            setAsk(null);
            setComment('');
            setConfirmBankPaidOn('');
          }
        }}
        onConfirm={() => void confirmAsked()}
      />
      <ConfirmDialog
        open={billSend != null}
        title={billSend?.line.party === 'DRIVER' ? 'Send trip fee bill to driver?' : 'Send bill to shop?'}
        description={
          billSend ? (
            <div style={styles.dlgBody}>
              <div style={styles.dlgHero}>
                <span style={styles.dlgHeroLabel}>{whatHeadline(billSend.line)}</span>
                <strong style={styles.dlgHeroValue}>{money(billSend.line.amount)}</strong>
                <span>{billSend.who}</span>
              </div>
              <div style={styles.dlgRow}>
                <span>Period</span>
                <strong>{period(billSend.line)}</strong>
              </div>
              {billSend.line.party === 'DRIVER' ? (
                <div style={styles.dlgRow}>
                  <span>Trips</span>
                  <strong>
                    {billSend.line.itemCount} trip{billSend.line.itemCount === 1 ? '' : 's'}
                  </strong>
                </div>
              ) : billSend.line.itemCount > 0 ? (
                <div style={styles.dlgRow}>
                  <span>Items</span>
                  <strong>
                    {billSend.line.itemCount} bag{billSend.line.itemCount === 1 ? '' : 's'}
                  </strong>
                </div>
              ) : null}
              <p style={styles.dlgNote}>
                {billSend.line.party === 'DRIVER'
                  ? 'Creates the driver trip fee bill. After you send it, this row shows Bill sent and Record payment when the driver pays you.'
                  : 'Same as Payouts: the shop gets the bill in their portal, pays KoyaKart, and you confirm payment under Confirm when they submit the UTR.'}
              </p>
            </div>
          ) : (
            ''
          )
        }
        confirmLabel={billSend ? `Send bill · ${money(billSend.line.amount)}` : 'Send bill'}
        cancelLabel="Cancel"
        danger={false}
        busy={saving}
        onClose={() => {
          if (!saving) setBillSend(null);
        }}
        onConfirm={() => void submitSendBill()}
      />
      <ConfirmDialog
        open={franchiseRemove != null}
        title="Remove franchise from Accounts?"
        description={
          franchiseRemove ? (
            <div style={styles.dlgBody}>
              <div style={styles.dlgHero}>
                <span style={styles.dlgHeroLabel}>{whatHeadline(franchiseRemove.line)}</span>
                <strong style={styles.dlgHeroValue}>{money(franchiseRemove.line.amount)}</strong>
                <span>{franchiseRemove.who}</span>
              </div>
              <div style={styles.dlgRow}>
                <span>Period</span>
                <strong>{period(franchiseRemove.line)}</strong>
              </div>
              <p style={styles.dlgNote}>
                Skips franchise rent for this month. If a bill was already issued to the hub, it is cancelled. Use Town
                Incentives to turn franchise billing off for future months.
              </p>
            </div>
          ) : (
            ''
          )
        }
        confirmLabel="Remove"
        cancelLabel="Keep"
        danger
        busy={saving}
        onClose={() => {
          if (!saving) setFranchiseRemove(null);
        }}
        onConfirm={() => void submitFranchiseRemove()}
      />
      <ConfirmDialog
        open={pay != null}
        title={
          pay?.line.party === 'DRIVER' && pay.line.action === 'COLLECT'
            ? 'Record trip fee from driver?'
            : 'Pay from KoyaKart?'
        }
        description={
          pay ? (
            <div style={styles.dlgBody}>
              <div style={styles.dlgHero}>
                <span style={styles.dlgHeroLabel}>{pay.who}</span>
                <strong style={styles.dlgHeroValue}>{money(pay.line.amount)}</strong>
                <span>{period(pay.line)}</span>
              </div>
              <div style={styles.payGrid}>
                <label style={styles.dlgField}>
                  Mode
                  <select
                    style={styles.dlgControl}
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                  >
                    {PAY_METHODS.map((method) => (
                      <option key={method.value} value={method.value}>
                        {method.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={styles.dlgField}>
                  UTR / reference *
                  <input
                    style={styles.dlgControl}
                    value={payRef}
                    onChange={(e) => {
                      setPayTxnRefLinked(false);
                      setPayRef(e.target.value);
                    }}
                    placeholder="UPI / bank / cheque"
                    autoFocus
                  />
                </label>
              </div>
              <TxnRefReuseNotice
                uses={payTxnWarning.uses}
                checking={payTxnWarning.checking}
                linked={payTxnRefLinked}
                onLinkedChange={setPayTxnRefLinked}
                hardBlockMessage={payTxnHardBlock}
              />
              <label style={styles.dlgField}>
                Notes
                <textarea
                  style={styles.dlgInput}
                  rows={2}
                  maxLength={500}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional"
                />
              </label>
              <p style={styles.dlgNote}>{payPartyExplain(pay.line)}</p>
              {pay.line.party === 'DRIVER' && pay.line.action === 'COLLECT' ? (
                <p style={styles.dlgNote}>
                  Use this when the driver paid you offline — UTR / reference is for your books.
                </p>
              ) : null}
            </div>
          ) : (
            ''
          )
        }
        confirmLabel={
          pay?.line.party === 'DRIVER' && pay.line.action === 'COLLECT'
            ? `Record · ${pay ? money(pay.line.amount) : ''}`
            : `Pay ${pay ? money(pay.line.amount) : ''}`
        }
        cancelLabel="Cancel"
        danger={false}
        busy={saving}
        confirmDisabled={
          !payRef.trim() || Boolean(payTxnHardBlock) || (payTxnWarning.active && !payTxnRefLinked)
        }
        onClose={() => {
          if (!saving) {
            setPay(null);
            setPayTxnRefLinked(false);
          }
        }}
        onConfirm={() => {
          if (payTxnHardBlock) {
            setError(payTxnHardBlock);
            return;
          }
          if (payTxnWarning.active && !payTxnRefLinked) {
            setError('Confirm that this UTR covers multiple settlements, or use a unique UTR per payout.');
            return;
          }
          void submitPay();
        }}
      />
      {orderDlg ? (
        <div
          className="dues-order-dlg-backdrop"
          role="presentation"
          onClick={() => setOrderDlg(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOrderDlg(null);
          }}
        >
          <div
            role="dialog"
            aria-labelledby="dues-order-dlg-title"
            className="dues-order-dlg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dues-order-dlg-head">
              <div>
                <h2 id="dues-order-dlg-title">Orders on this row</h2>
                <p className="dues-order-dlg-sub">
                  {orderDlg.who} · {actionLabel(orderDlg.line)} · {period(orderDlg.line)}
                </p>
              </div>
              <button type="button" className="dues-order-dlg-close" onClick={() => setOrderDlg(null)}>
                Close
              </button>
            </div>
            {orderDlgLoading ? <LoadingBlock label="Loading orders…" /> : null}
            {orderDlgError ? <Banner tone="danger">{orderDlgError}</Banner> : null}
            {!orderDlgLoading && !orderDlgError && orderDlgData ? (
              <>
                {orderDlgData.summary ? <p className="dues-order-dlg-summary">{orderDlgData.summary}</p> : null}
                {orderDlgData.items.length === 0 ? (
                  <p className="dues-order-dlg-empty">No order lines returned for this row.</p>
                ) : (
                  <div className="dues-order-dlg-table-wrap">
                    <table className="dues-order-dlg-table">
                      <thead>
                        <tr>
                          <th>Order</th>
                          <th>Pay</th>
                          <th>Goods / remit</th>
                          <th>Plat</th>
                          <th>COD</th>
                          <th>Plan</th>
                          <th>UPI remit</th>
                          <th>Comm</th>
                          <th>Rider</th>
                          <th>Delivery</th>
                          <th>Delivered</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orderDlgData.items.map((item, index) => {
                          const key = `${item.orderNumber ?? 'row'}-${item.subOrderNumber ?? index}`;
                          return (
                            <tr key={key}>
                              <td>
                                <div className="dues-order-dlg-order">{item.orderNumber ?? '—'}</div>
                                {item.subOrderNumber ? (
                                  <div className="dues-order-dlg-subno">{item.subOrderNumber}</div>
                                ) : null}
                                {item.lineType ? (
                                  <div className="dues-order-dlg-subno">{item.lineType}</div>
                                ) : null}
                                {item.description ? (
                                  <div className="dues-order-dlg-subno">{item.description}</div>
                                ) : null}
                              </td>
                              <td>{item.paymentMethod ?? '—'}</td>
                              <td className="num">{feeCell(item.goodsAmount)}</td>
                              <td className="num">{feeCell(item.platformFee)}</td>
                              <td className="num">{feeCell(item.codFee)}</td>
                              <td className="num">{feeCell(item.membershipFee)}</td>
                              <td className="num">{feeCell(item.onlineRemittanceAmount)}</td>
                              <td className="num">{feeCell(item.labourCommissionAmount)}</td>
                              <td className="num">{feeCell(item.shopRiderPayAmount)}</td>
                              <td className="num">{feeCell(item.deliveryPayoutAmount)}</td>
                              <td>{formatDeliveredAt(item.deliveredAt)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </PortalShell>
  );
}

const DUES_CSS = `
.dues-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 0.45rem; }
.dues-tab {
  position: relative;
  display: grid;
  gap: 0.06rem;
  text-align: left;
  min-height: 52px;
  border: 1px solid color-mix(in srgb, var(--border) 88%, transparent);
  border-radius: 14px;
  background: var(--bg);
  padding: 0.48rem 0.72rem 0.48rem 0.85rem;
  cursor: pointer;
  font-family: inherit;
  color: var(--text);
  overflow: hidden;
  transition: border-color 0.15s, box-shadow 0.15s, transform 0.1s;
  box-shadow: inset 3px 0 0 color-mix(in srgb, var(--text-muted) 35%, transparent);
}
.dues-tab::before {
  content: '';
  position: absolute;
  inset: auto -20% -40% auto;
  width: 55%;
  height: 70%;
  border-radius: 999px;
  opacity: 0.45;
  pointer-events: none;
}
.dues-tab.dues::before { background: radial-gradient(circle, color-mix(in srgb, #15803d 18%, transparent), transparent 70%); }
.dues-tab.pay::before { background: radial-gradient(circle, color-mix(in srgb, #b91c1c 16%, transparent), transparent 70%); }
.dues-tab:hover:not(.on) {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  transform: translateY(-1px);
}
.dues-tab-kicker { font-size: 0.72rem; font-weight: 800; letter-spacing: 0.03em; text-transform: uppercase; color: var(--text-muted); }
.dues-tab strong { font-size: 1.22rem; font-variant-numeric: tabular-nums; letter-spacing: -0.03em; line-height: 1.1; }
.dues-tab em { font-style: normal; font-size: 0.68rem; font-weight: 650; color: var(--text-muted); }
.dues-tab.dues strong { color: #15803d; }
.dues-tab.pay strong { color: #b91c1c; }
.dues-tab.on.dues {
  border-color: color-mix(in srgb, #15803d 55%, var(--border));
  background: linear-gradient(135deg, color-mix(in srgb, #15803d 10%, var(--bg)), var(--bg));
  box-shadow: inset 4px 0 0 #15803d, 0 6px 16px color-mix(in srgb, #15803d 12%, transparent);
}
.dues-tab.on.pay {
  border-color: color-mix(in srgb, #b91c1c 50%, var(--border));
  background: linear-gradient(135deg, color-mix(in srgb, #b91c1c 9%, var(--bg)), var(--bg));
  box-shadow: inset 4px 0 0 #b91c1c, 0 6px 16px color-mix(in srgb, #b91c1c 10%, transparent);
}
.dues-tab.on .dues-tab-kicker { color: color-mix(in srgb, var(--text) 65%, var(--text-muted)); }

.dues-step-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  align-items: stretch;
  margin-top: 0.15rem;
  padding: 0.4rem 0.45rem;
  border-radius: 12px;
  border: 1px dashed color-mix(in srgb, var(--border) 85%, var(--accent));
  background: color-mix(in srgb, var(--bg) 72%, transparent);
}
.dues-step-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2rem;
  padding: 0.12rem 0.55rem 0.12rem 0.45rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--bg);
  font-family: inherit;
  cursor: pointer;
  transition: border-color 0.12s, box-shadow 0.12s, transform 0.1s;
}
.dues-step-chip:hover { transform: translateY(-1px); }
.dues-step-chip-label { font-size: 0.72rem; font-weight: 800; color: var(--text); }
.dues-step-chip-amt { font-size: 0.72rem; font-weight: 850; font-variant-numeric: tabular-nums; padding-left: 0.4rem; border-left: 1px solid var(--border); }
.dues-step-chip.SEND_BILL .dues-step-chip-amt { color: #c2410c; }
.dues-step-chip.COLLECT .dues-step-chip-amt { color: #15803d; }
.dues-step-chip.CONFIRM .dues-step-chip-amt { color: #1d4ed8; }
.dues-step-chip.on.SEND_BILL {
  border-color: #fdba74;
  background: linear-gradient(180deg, #fff, #fff7ed);
  box-shadow: 0 2px 8px color-mix(in srgb, #c2410c 12%, transparent);
}
.dues-step-chip.on.COLLECT {
  border-color: #86efac;
  background: linear-gradient(180deg, #fff, #f0fdf4);
  box-shadow: 0 2px 8px color-mix(in srgb, #15803d 12%, transparent);
}
.dues-step-chip.on.CONFIRM {
  border-color: #bfdbfe;
  background: linear-gradient(180deg, #fff, #eff6ff);
  box-shadow: 0 2px 8px color-mix(in srgb, #1d4ed8 12%, transparent);
}

.dues-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.55rem 0.75rem;
  margin-top: 0.35rem;
  padding-top: 0.45rem;
  border-top: 1px solid color-mix(in srgb, var(--border) 90%, transparent);
}
.dues-toolbar-cluster { display: grid; gap: 0.18rem; min-width: 0; }
.dues-toolbar-cluster-grow { flex: 1 1 12rem; }
.dues-toolbar-label {
  font-size: 0.62rem;
  font-weight: 850;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-muted);
}
.dues-toolbar-fields { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: end; }

.dues-refresh {
  margin-left: auto;
  align-self: end;
  min-height: 2.25rem;
  padding: 0 0.85rem;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--accent, #009111) 55%, var(--border));
  background: linear-gradient(180deg, color-mix(in srgb, var(--accent, #009111) 92%, #fff), var(--accent, #009111));
  color: #fff;
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 850;
  cursor: pointer;
  box-shadow: 0 2px 6px color-mix(in srgb, var(--accent, #009111) 25%, transparent);
  transition: transform 0.1s, box-shadow 0.12s, opacity 0.12s;
}
.dues-refresh:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 12px color-mix(in srgb, var(--accent, #009111) 28%, transparent); }
.dues-refresh:disabled { opacity: 0.65; cursor: wait; transform: none; }

.dues-console-hint {
  margin: 0.35rem 0 0;
  font-size: 0.72rem;
  line-height: 1.35;
  color: var(--text-muted);
  font-weight: 600;
}

.dues-chip.SEND_BILL { color: #c2410c; }
.dues-chip.COLLECT { color: #15803d; }
.dues-chip.CONFIRM { color: #1d4ed8; }

.dues-town-block {
  margin-bottom: 0.85rem;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--border) 88%, var(--text-muted));
  background: var(--bg-elevated);
  box-shadow: 0 2px 10px color-mix(in srgb, #0f172a 5%, transparent);
  overflow: hidden;
}
.dues-town-head {
  display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;
  padding: 0.5rem 0.75rem;
  background: linear-gradient(
    92deg,
    color-mix(in srgb, var(--accent, #009111) 10%, var(--bg-elevated)) 0%,
    var(--bg-elevated) 55%
  );
  border-bottom: 1px solid var(--border);
}
.dues-town-title {
  margin: 0; font-size: 0.92rem; font-weight: 850; letter-spacing: -0.02em; color: var(--text);
  font-variant-numeric: tabular-nums;
}
.dues-town-tabs {
  display: flex; flex-wrap: wrap; gap: 0.28rem; align-items: center;
}
.dues-town-tab {
  font-size: 0.66rem; font-weight: 750; color: var(--text-muted);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 0.18rem 0.55rem;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.dues-town-tab.on {
  color: var(--accent, #009111);
  border-color: color-mix(in srgb, var(--accent, #009111) 45%, var(--border));
  background: color-mix(in srgb, var(--accent, #009111) 10%, var(--bg));
}
.dues-tab-empty {
  text-align: center;
  color: var(--text-muted);
  font-size: 0.72rem;
  padding: 0.65rem 0.5rem !important;
}

.dues-ledger-wrap { overflow-x: auto; overflow-y: visible; }
.dues-ledger {
  table-layout: fixed;
  width: 100%;
  font-size: 0.71rem;
  line-height: 1.25;
  border-collapse: separate;
  border-spacing: 0;
}
.dues-ledger thead { position: sticky; top: 0; z-index: 2; }
.dues-th, .dues-th-num {
  padding: 0.32rem 0.28rem;
  border-bottom: 1px solid var(--border);
  color: color-mix(in srgb, var(--text-muted) 92%, var(--text));
  font-weight: 800;
  background: color-mix(in srgb, var(--text-muted) 7%, var(--bg-elevated));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dues-th { text-align: left; }
.dues-th-num {
  text-align: right;
  font-size: 0.6rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  font-weight: 850;
}
.dues-td, .dues-td-num {
  padding: 0.3rem 0.28rem;
  border-bottom: 1px solid color-mix(in srgb, var(--border) 92%, transparent);
  vertical-align: top;
  transition: background 0.12s;
}
.dues-ledger tbody tr:nth-child(even) .dues-td,
.dues-ledger tbody tr:nth-child(even) .dues-td-num {
  background: color-mix(in srgb, var(--text) 2.2%, var(--bg-elevated));
}
.dues-ledger tbody tr:hover .dues-td,
.dues-ledger tbody tr:hover .dues-td-num {
  background: color-mix(in srgb, var(--accent, #009111) 7%, var(--bg-elevated)) !important;
}
.dues-td-num {
  text-align: right;
  font-weight: 760;
  font-variant-numeric: tabular-nums;
  font-size: 0.68rem;
  white-space: nowrap;
}
.dues-money-start { border-left: 2px solid color-mix(in srgb, var(--accent) 35%, var(--border)); }
.dues-th-num.dues-money-start { background: color-mix(in srgb, var(--text-muted) 9%, var(--bg-elevated)); }
.dues-amt-upi:not(.is-empty) { color: #0369a1; font-weight: 800; }
.dues-amt-cod:not(.is-empty) { color: #b45309; font-weight: 800; }
.dues-amt-total { font-weight: 900; font-size: 0.74rem; color: var(--text); }
.dues-amt-count:not(.is-empty) { font-weight: 800; color: color-mix(in srgb, var(--text) 88%, var(--text-muted)); }
.dues-td-num.is-empty { color: color-mix(in srgb, var(--text-muted) 45%, transparent); font-weight: 550; }

.dues-col-who { width: 10%; }
.dues-col-do { width: 7%; }
.dues-col-what { width: 20%; }
.dues-col-period { width: 8%; }
.dues-col-count { width: 4.8%; }
.dues-col-fee { width: 5.4%; }
.dues-col-total { width: 6.8%; }

.dues-period-pill {
  display: inline-block;
  max-width: 100%;
  padding: 0.12rem 0.35rem;
  border-radius: 6px;
  font-size: 0.64rem;
  font-weight: 700;
  color: var(--text-muted);
  background: color-mix(in srgb, var(--text-muted) 6%, transparent);
  border: 1px solid color-mix(in srgb, var(--border) 90%, transparent);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dues-who-stack {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  max-width: 11rem;
}
.dues-party-tag {
  display: inline-block;
  width: fit-content;
  padding: 0.06rem 0.32rem;
  border-radius: 4px;
  font-size: 0.58rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.dues-party-AGENT {
  color: #1d4ed8;
  background: color-mix(in srgb, #1d4ed8 12%, transparent);
  border: 1px solid color-mix(in srgb, #1d4ed8 35%, transparent);
}
.dues-party-VENDOR {
  color: #047857;
  background: color-mix(in srgb, #047857 12%, transparent);
  border: 1px solid color-mix(in srgb, #047857 35%, transparent);
}
.dues-party-HUB {
  color: #7c3aed;
  background: color-mix(in srgb, #7c3aed 12%, transparent);
  border: 1px solid color-mix(in srgb, #7c3aed 35%, transparent);
}
.dues-party-DRIVER {
  color: #b45309;
  background: color-mix(in srgb, #b45309 12%, transparent);
  border: 1px solid color-mix(in srgb, #b45309 35%, transparent);
}
.dues-who-name.has-phone {
  cursor: help;
  text-decoration: underline dotted;
  text-underline-offset: 0.12em;
  text-decoration-color: color-mix(in srgb, var(--text-muted) 65%, transparent);
}
.dues-who-name {
  font-weight: 850;
  font-size: 0.72rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  letter-spacing: -0.01em;
}
.dues-who-phone {
  font-size: 0.61rem;
  font-weight: 650;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.dues-what-head { font-weight: 780; font-size: 0.68rem; line-height: 1.22; color: var(--text); }
.dues-what-detail {
  margin-top: 0.12rem;
  font-size: 0.62rem;
  line-height: 1.3;
  color: var(--text-muted);
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  word-break: break-word;
}

.dues-field { display: grid; gap: 0.1rem; font-size: 0.65rem; font-weight: 800; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.04em; }
.dues-field select {
  height: 2.1rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 0 0.45rem;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  width: 100%;
  box-sizing: border-box;
  box-shadow: inset 0 1px 2px color-mix(in srgb, #0f172a 4%, transparent);
}
.dues-field select:focus {
  outline: none;
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
}
.dues-field.town { width: 14.5rem; max-width: 100%; }
.dues-field.party { width: 8.5rem; max-width: 100%; }
.dues-presets { display: flex; flex-wrap: wrap; gap: 0.28rem; align-items: center; }
.dues-chip, .dues-action {
  border: 1px solid var(--border); background: var(--bg); color: var(--text-muted);
  border-radius: 999px; min-height: 1.75rem; padding: 0.16rem 0.58rem;
  font-size: 0.72rem; font-weight: 750; font-family: inherit; cursor: pointer;
  transition: transform 0.1s, box-shadow 0.12s, border-color 0.12s, background 0.12s;
}
.dues-chip:hover:not(.on) { border-color: color-mix(in srgb, var(--accent) 35%, var(--border)); background: color-mix(in srgb, var(--accent-soft) 40%, var(--bg)); }
.dues-chip.on {
  border-color: var(--accent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--accent-soft) 80%, #fff), var(--accent-soft));
  color: var(--accent);
  font-weight: 850;
  box-shadow: 0 2px 6px color-mix(in srgb, var(--accent) 16%, transparent);
}
.dues-action { cursor: default; font-size: 0.6rem; padding: 0.18rem 0.38rem; max-width: 100%; border-radius: 8px; }
.dues-td .dues-action { display: inline-block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%; text-align: center; }
.dues-do-stack { display: flex; flex-direction: column; gap: 0.14rem; align-items: stretch; }
button.dues-action.CONFIRM, button.dues-action.PAY, button.dues-action.SEND_BILL, button.dues-action.REMOVE { cursor: pointer; }
button.dues-action:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 2px 6px color-mix(in srgb, #0f172a 8%, transparent); }
button.dues-action.CONFIRM:disabled, button.dues-action.PAY:disabled, button.dues-action.SEND_BILL:disabled, button.dues-action.REMOVE:disabled { opacity: 0.55; cursor: wait; transform: none; box-shadow: none; }
.dues-action.REMOVE { color: #991b1b; border-color: #fecaca; background: linear-gradient(180deg, #fff, #fef2f2); }
.dues-action.SEND_BILL { color: #c2410c; border-color: #fdba74; background: linear-gradient(180deg, #fff, #fff7ed); }
.dues-action.COLLECT { color: #15803d; border-color: #86efac; background: linear-gradient(180deg, #fff, #f0fdf4); }
.dues-action-static {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 30px;
  padding: 0.22rem 0.45rem;
  border-radius: 8px;
  font-size: 0.68rem;
  font-weight: 800;
  cursor: default;
  user-select: none;
  white-space: nowrap;
}
.dues-status-bill-sent {
  color: #475569;
  border: 1px solid #cbd5e1;
  background: linear-gradient(180deg, #fff, #f1f5f9);
}
.dues-action-link {
  border: none;
  background: none;
  padding: 0.12rem 0;
  font-size: 0.62rem;
  font-weight: 800;
  color: var(--accent-hover);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
  text-align: left;
}
.dues-action-link:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.dues-action.PAY { color: #b91c1c; border-color: #fecaca; background: linear-gradient(180deg, #fff, #fef2f2); }
.dues-action.CONFIRM { color: #1d4ed8; border-color: #bfdbfe; background: linear-gradient(180deg, #fff, #eff6ff); }
.dues-action-info {
  color: #854d0e;
  border: 1px solid #fde68a;
  background: linear-gradient(180deg, #fff, #fffbeb);
  border-radius: 8px;
  padding: 0.18rem 0.38rem;
  font-size: 0.6rem;
  font-weight: 700;
  display: inline-block;
  text-align: center;
  width: 100%;
}

.dues-order-count-btn {
  border: none;
  background: none;
  padding: 0;
  margin: 0;
  font: inherit;
  font-weight: 800;
  color: var(--accent-hover);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.dues-order-count-btn:hover { color: var(--accent); }

.dues-order-dlg-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: grid;
  place-items: center;
  padding: 0.75rem;
  border: none;
  background: color-mix(in srgb, #0f172a 42%, transparent);
  cursor: default;
}
.dues-order-dlg {
  width: min(960px, 100%);
  max-height: min(82vh, 720px);
  overflow: auto;
  border-radius: 14px;
  border: 1px solid var(--border);
  background: var(--bg);
  box-shadow: 0 18px 48px color-mix(in srgb, #0f172a 22%, transparent);
  padding: 0.65rem 0.75rem 0.75rem;
  cursor: auto;
}
.dues-order-dlg-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.45rem;
}
.dues-order-dlg-head h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
}
.dues-order-dlg-sub {
  margin: 0.15rem 0 0;
  font-size: 0.72rem;
  color: var(--text-muted);
  font-weight: 650;
}
.dues-order-dlg-close {
  flex-shrink: 0;
  min-height: 32px;
  padding: 0.2rem 0.55rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
}
.dues-order-dlg-summary,
.dues-order-dlg-empty {
  margin: 0.35rem 0;
  font-size: 0.78rem;
  color: var(--text-muted);
}
.dues-order-dlg-table-wrap {
  overflow: auto;
  margin-top: 0.35rem;
  border: 1px solid color-mix(in srgb, var(--border) 85%, transparent);
  border-radius: 10px;
}
.dues-order-dlg-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.7rem;
}
.dues-order-dlg-table th,
.dues-order-dlg-table td {
  padding: 0.32rem 0.4rem;
  border-bottom: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
  vertical-align: top;
  text-align: left;
}
.dues-order-dlg-table th {
  font-size: 0.62rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--text-muted);
  background: color-mix(in srgb, var(--border) 35%, var(--bg));
  position: sticky;
  top: 0;
}
.dues-order-dlg-table td.num {
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dues-order-dlg-order { font-weight: 800; }
.dues-order-dlg-subno {
  font-size: 0.64rem;
  color: var(--text-muted);
  margin-top: 0.08rem;
}

@media (max-width: 640px) {
  .dues-tabs { grid-template-columns: 1fr; }
  .dues-ledger { font-size: 0.66rem; }
}
`;

const styles: Record<string, CSSProperties> = {
  card: {
    display: 'grid',
    gap: '0.4rem',
    marginBottom: '0.55rem',
    border: '1px solid color-mix(in srgb, var(--border) 78%, var(--accent, #009111) 22%)',
    background:
      'radial-gradient(120% 80% at 100% 0%, color-mix(in srgb, var(--accent, #009111) 7%, transparent), transparent 55%), color-mix(in srgb, var(--bg-elevated, #fff) 94%, var(--accent-soft, #e8f5e9))',
    boxShadow: '0 4px 18px color-mix(in srgb, #0f172a 6%, transparent)',
  },
  hint: { margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 },
  dlgBody: { display: 'grid', gap: '0.3rem' },
  dlgHero: {
    display: 'grid',
    gap: '0.05rem',
    padding: '0.5rem 0.65rem',
    borderRadius: 'var(--radius-md, 10px)',
    background: 'color-mix(in srgb, var(--brand, #009111) 8%, transparent)',
    border: '1px solid color-mix(in srgb, var(--brand, #009111) 25%, transparent)',
    color: 'var(--text)',
    marginBottom: '0.2rem',
  },
  dlgHeroLabel: { fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)' },
  dlgHeroValue: { fontSize: '1.4rem', fontWeight: 800, color: 'var(--brand, #009111)', lineHeight: 1.15 },
  dlgRow: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '0.6rem',
    padding: '0.2rem 0',
    borderBottom: '1px dashed var(--border)',
  },
  dlgNote: { margin: '0.25rem 0 0', fontSize: '0.8rem' },
  payGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' },
  dlgField: { display: 'grid', gap: '0.15rem', fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' },
  dlgControl: {
    width: '100%',
    height: 34,
    padding: '0 0.45rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    font: 'inherit',
    fontSize: '0.82rem',
    fontWeight: 650,
  },
  dlgInput: {
    width: '100%',
    minHeight: 52,
    resize: 'vertical',
    padding: '0.35rem 0.45rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    font: 'inherit',
    fontSize: '0.82rem',
    fontWeight: 650,
  },
  town: { display: 'grid', gap: '0.28rem', marginBottom: '0.65rem' },
  townHead: { display: 'flex', alignItems: 'baseline', gap: '0.45rem' },
  townTitle: { margin: 0, fontSize: '0.95rem', fontWeight: 800 },
  townMeta: { fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 },
  tableWrap: { border: '1px solid var(--border)', borderRadius: 10, background: 'var(--bg-elevated)' },
  table: {},
  th: {
    textAlign: 'left',
    padding: '0.32rem 0.45rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    fontWeight: 800,
    whiteSpace: 'nowrap',
    background: 'var(--bg)',
  },
  thNum: {
    textAlign: 'right',
    padding: '0.32rem 0.45rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    fontWeight: 800,
    background: 'var(--bg)',
  },
  td: { padding: '0.32rem 0.45rem', borderBottom: '1px solid var(--border)', verticalAlign: 'top', whiteSpace: 'nowrap' },
  tdWhat: {
    padding: '0.32rem 0.45rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'top',
    overflowWrap: 'anywhere',
  },
  tdStrong: { padding: '0.32rem 0.45rem', borderBottom: '1px solid var(--border)', fontWeight: 800, verticalAlign: 'top' },
  whoLine: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: '0.4rem', rowGap: '0.05rem' },
  whoPhone: { fontWeight: 700, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' },
  tdMuted: { padding: '0.32rem 0.45rem', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', whiteSpace: 'nowrap', verticalAlign: 'top' },
  tdNum: {
    padding: '0.32rem 0.45rem',
    borderBottom: '1px solid var(--border)',
    textAlign: 'right',
    fontWeight: 800,
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    verticalAlign: 'top',
  },
  ref: { color: 'var(--text-muted)', fontWeight: 650 },
};
