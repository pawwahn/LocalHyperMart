import { PickerDateField } from '@hlm-dates';
import { Fragment, useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ApiError } from '@/shared/api/http';
import { displayPayeeLabel } from '@/shared/display/displayNames';
import { Banner, Button, Card, ConfirmDialog, LoadingBlock } from '@/shared/ui';
import { listTowns, type TownVm } from '@/features/towns/api/townsApi';
import { listHubs, type AdminHubVm } from '@/features/hubs/api/hubsApi';
import { listAllAgents, type AdminAgentVm } from '@/features/agents/api/agentsApi';
import {
  correctVendorPayout,
  createDeliverySettlement,
  fetchDeliverySettlementCandidates,
  formatMoney,
  listSettlements,
  type DeliveryFranchiseDue,
  type DeliveryPayeeType,
  type DeliverySettlementCandidate,
  type SettlementVm,
} from '../api/settlementsApi';
import {
  SettlementAuditSection,
  type SettlementChangeLogProps,
} from './SettlementAuditSection';
import { downloadHubPayoutStatement } from '../hubPayoutStatement';
import { ListPager } from './ListPager';
import { HubPayoutWorkspace, type HubPayoutTab, type HubPaysSubTab } from './HubPayoutWorkspace';
import { PAYOUT_METHODS, PayoutTxnFields, payoutTxnFieldsCss } from './PayoutTxnFields';
import { settlementPayStripCss } from './SettlementPayStrip';
import {
  DEFAULT_REPORT_DATE_PRESET,
  rangeForReportPreset,
  REPORT_DATE_PRESET_OPTIONS,
  settlementPeriodKind,
  type ReportDatePreset,
  type SettlementPeriodKind,
} from '@/shared/dates/istReportPresets';

const DEFAULT_ORDER_PAGE_SIZE = 50;

function cadenceLabel(cadence?: string): string {
  switch ((cadence ?? '').toUpperCase()) {
    case 'QUARTERLY':
      return 'quarter';
    case 'YEARLY':
      return 'year';
    case 'LIFETIME':
      return 'lifetime';
    default:
      return 'month';
  }
}

function isFranchiseSettlement(s: SettlementVm): boolean {
  return (s.lines ?? []).some((l) => {
    if ((l.lineType ?? '').toUpperCase() === 'FRANCHISE') return true;
    return (l.description ?? '').trim().toLowerCase().startsWith('franchise');
  });
}

function isHubAllowanceSettlement(s: SettlementVm): boolean {
  return (s.lines ?? []).some((l) => (l.lineType ?? '').toUpperCase() === 'HUB_ALLOWANCE');
}

function hubPerOrderEnabled(model: string): boolean {
  return model === 'PER_ORDER' || model === 'BOTH' || model.includes('PER_ORDER');
}

function periodOverlaps(s: SettlementVm, from: string, to: string): boolean {
  const start = s.periodStart ?? '';
  const end = s.periodEnd ?? '';
  if (!start || !end) return true;
  return start <= to && end >= from;
}

type Props = {
  token: string;
  payeeType: DeliveryPayeeType;
  refreshTick: number;
  onSettled?: () => void;
  changeLog: Omit<SettlementChangeLogProps, 'townId'> & { townId?: string };
  codRefreshTick?: number;
};

export function DeliveryPayoutPanel({
  token,
  payeeType,
  refreshTick,
  onSettled,
  changeLog,
  codRefreshTick = 0,
}: Props) {
  const isHub = payeeType === 'HUB';
  const initial = rangeForReportPreset(DEFAULT_REPORT_DATE_PRESET);
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [hubs, setHubs] = useState<AdminHubVm[]>([]);
  const [agents, setAgents] = useState<AdminAgentVm[]>([]);
  const [townId, setTownId] = useState('');
  const [payeeId, setPayeeId] = useState('');
  const [preset, setPreset] = useState<ReportDatePreset>(DEFAULT_REPORT_DATE_PRESET);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [periodType, setPeriodType] = useState<SettlementPeriodKind>(settlementPeriodKind('week'));
  const [items, setItems] = useState<DeliverySettlementCandidate[]>([]);
  const [franchise, setFranchise] = useState<DeliveryFranchiseDue | null>(null);
  const [hubAllowance, setHubAllowance] = useState<DeliveryFranchiseDue | null>(null);
  const [model, setModel] = useState('PER_ORDER');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<SettlementVm[]>([]);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [payoutMethod, setPayoutMethod] = useState('UPI');
  const [transactionReference, setTransactionReference] = useState('');
  const [transactionNotes, setTransactionNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmKind, setConfirmKind] = useState<'PER_ORDER' | 'FRANCHISE' | 'HUB_ALLOWANCE' | null>(null);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderPage, setOrderPage] = useState(0);
  const [orderPageSize, setOrderPageSize] = useState(DEFAULT_ORDER_PAGE_SIZE);
  const [hubPaymentRefreshTick, setHubPaymentRefreshTick] = useState(0);
  const [hubTab, setHubTab] = useState<HubPayoutTab>('app-to-hub');
  const [hubPaysTab, setHubPaysTab] = useState<HubPaysSubTab>('cod-statement');
  const [recordPage, setRecordPage] = useState(0);
  const [recordPageSize, setRecordPageSize] = useState(25);
  const [franchiseRecordPage, setFranchiseRecordPage] = useState(0);
  const [franchiseRecordPageSize, setFranchiseRecordPageSize] = useState(25);
  const [allowanceRecordPage, setAllowanceRecordPage] = useState(0);
  const [allowanceRecordPageSize, setAllowanceRecordPageSize] = useState(25);
  const [correctId, setCorrectId] = useState<string | null>(null);
  const [correctMethod, setCorrectMethod] = useState('UPI');
  const [correctRef, setCorrectRef] = useState('');
  const [correctNotes, setCorrectNotes] = useState('');
  const [correcting, setCorrecting] = useState(false);

  function openCorrect(s: SettlementVm) {
    setCorrectId(s.id);
    setCorrectMethod(s.payoutMethod || 'UPI');
    setCorrectRef(s.transactionReference ?? '');
    setCorrectNotes(s.transactionNotes ?? '');
    setError(null);
  }

  async function sendCorrect(s: SettlementVm) {
    if (!correctRef.trim()) {
      setError('Txn ref is required (UTR / UPI / cheque number)');
      return;
    }
    setCorrecting(true);
    setError(null);
    try {
      const updated = await correctVendorPayout(token, s.id, {
        payoutMethod: correctMethod,
        transactionReference: correctRef.trim(),
        transactionNotes: correctNotes.trim() || undefined,
      });
      setHistory((prev) => prev.map((row) => (row.id === s.id ? { ...row, ...updated } : row)));
      setCorrectId(null);
      setSuccess(
        `Sent the updated payout to ${settlementPayeeLabel(s)} · ${updated.payoutMethod} · ref ${updated.transactionReference}. They can confirm it again.`,
      );
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not update payout');
    } finally {
      setCorrecting(false);
    }
  }

  const townHubs = useMemo(() => hubs.filter((h) => h.townId === townId), [hubs, townId]);
  const selectedHubName = useMemo(
    () => townHubs.find((h) => h.hubId === payeeId)?.name ?? '',
    [townHubs, payeeId],
  );
  const townAgents = useMemo(() => {
    if (!townId) return [];
    const hubIds = new Set(townHubs.map((h) => h.hubId));
    const hubAgents = agents.filter(
      (a) => a.agentType !== 'VENDOR' && a.townId === townId && a.hubId && hubIds.has(a.hubId),
    );
    const shopAgents = agents.filter(
      (a) => a.agentType === 'VENDOR' && (a.townId === townId || (!a.townId && !a.hubId)),
    );
    return [...shopAgents, ...hubAgents].sort((a, b) => a.name.localeCompare(b.name));
  }, [agents, townHubs, townId]);

  const hubNameById = useMemo(() => new Map(townHubs.map((h) => [h.hubId, h.name])), [townHubs]);
  const agentNameById = useMemo(() => new Map(townAgents.map((a) => [a.agentId, a.name])), [townAgents]);
  const settlementPayeeLabel = useCallback(
    (s: SettlementVm) => {
      const type = (s.payeeType ?? payeeType).toUpperCase();
      const mapped =
        type === 'HUB'
          ? hubNameById.get(s.payeeId) ?? (s.payeeId === payeeId ? selectedHubName : undefined)
          : agentNameById.get(s.payeeId);
      return displayPayeeLabel(mapped ?? s.payeeName, s.payeeId, type);
    },
    [hubNameById, agentNameById, payeeType, payeeId, selectedHubName],
  );

  const selectedPayee = useMemo(() => {
    if (isHub) return townHubs.find((h) => h.hubId === payeeId) ?? null;
    return townAgents.find((a) => a.agentId === payeeId) ?? null;
  }, [isHub, townHubs, townAgents, payeeId]);

  const payeeName = isHub
    ? (selectedPayee as AdminHubVm | null)?.name
    : (selectedPayee as AdminAgentVm | null)?.name;

  const openItems = useMemo(
    () => items.filter((i) => !i.alreadySettled && !i.skipReason && Number(i.amount) > 0),
    [items],
  );

  const filteredItems = useMemo(() => {
    const needle = orderSearch.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((i) => (i.orderNumber ?? '').toLowerCase().includes(needle));
  }, [items, orderSearch]);

  const orderPageCount = Math.max(1, Math.ceil(filteredItems.length / orderPageSize));
  const safeOrderPage = Math.min(orderPage, orderPageCount - 1);

  const pagedItems = useMemo(() => {
    const start = safeOrderPage * orderPageSize;
    return filteredItems.slice(start, start + orderPageSize);
  }, [filteredItems, safeOrderPage, orderPageSize]);

  useEffect(() => {
    setOrderPage(0);
  }, [items.length, orderSearch, orderPageSize, townId, payeeId, from, to]);

  const selectedTotal = useMemo(() => {
    let sum = 0;
    for (const row of items) {
      if (selected.has(row.orderId)) sum += Number(row.amount ?? 0);
    }
    return sum;
  }, [items, selected]);

  const applyPreset = (next: ReportDatePreset) => {
    setPreset(next);
    setPeriodType(settlementPeriodKind(next));
    if (next === 'custom') return;
    const range = rangeForReportPreset(next);
    setFrom(range.from);
    setTo(range.to);
  };

  const reloadCandidates = useCallback(async () => {
    if (!token || !townId || !payeeId) {
      setItems([]);
      setFranchise(null);
      setHubAllowance(null);
      setSelected(new Set());
      setModel('PER_ORDER');
      return;
    }
    const data = await fetchDeliverySettlementCandidates(token, {
      townId,
      payeeType,
      payeeId,
      from,
      to,
    });
    const rows = data.items ?? [];
    setItems(rows);
    setFranchise(data.franchise ?? null);
    setHubAllowance(data.hubAllowance ?? null);
    setModel(data.hubPayoutModel ?? 'PER_ORDER');
    setSelected(new Set(rows.filter((i) => !i.alreadySettled && !i.skipReason && Number(i.amount) > 0).map((i) => i.orderId)));
  }, [token, townId, payeeId, payeeType, from, to]);

  const reloadHistory = useCallback(async () => {
    if (!token) return;
    const rows = await listSettlements(token, {
      townId: townId || undefined,
      payeeId: payeeId || undefined,
      payeeType,
    });
    setHistory(rows);
  }, [token, townId, payeeId, payeeType]);

  const reload = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [townList, hubList, agentList] = await Promise.all([
        listTowns(token),
        listHubs(token),
        isHub ? Promise.resolve([] as AdminAgentVm[]) : listAllAgents(token),
      ]);
      setTowns(townList);
      setHubs(hubList);
      setAgents(agentList);
      const loadCandidates = !isHub || hubTab === 'app-to-hub';
      const loadHistory = !isHub || hubTab === 'app-to-hub';
      await Promise.all([
        loadCandidates ? reloadCandidates() : Promise.resolve(),
        loadHistory ? reloadHistory() : Promise.resolve(),
      ]);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to load payouts');
    } finally {
      setLoading(false);
    }
  }, [token, isHub, hubTab, reloadCandidates, reloadHistory]);

  useEffect(() => {
    if (!isHub || hubTab !== 'hub-to-app' || !token) return;
    if (hubPaysTab !== 'records' && hubPaysTab !== 'franchise-history') return;
    void reloadHistory().catch((err) => {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to load records');
    });
  }, [isHub, hubTab, hubPaysTab, token, reloadHistory, hubPaymentRefreshTick]);

  useEffect(() => {
    void reload();
  }, [reload, refreshTick]);

  useEffect(() => {
    if (!townId) {
      setPayeeId('');
      return;
    }
    const ids = isHub ? townHubs.map((h) => h.hubId) : townAgents.map((a) => a.agentId);
    if (payeeId && ids.includes(payeeId)) return;
    setPayeeId(ids.length === 1 ? ids[0] : '');
  }, [townId, isHub, townHubs, townAgents, payeeId]);

  function toggleAllOpen(checked: boolean) {
    setSelected(checked ? new Set(openItems.map((i) => i.orderId)) : new Set());
  }

  function toggleOne(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function requireTxn(): boolean {
    if (!transactionReference.trim()) {
      setError('Txn ref is required (UTR / UPI / cheque number)');
      setConfirmKind(null);
      return false;
    }
    return true;
  }

  function requestConfirm(kind: 'PER_ORDER' | 'FRANCHISE' | 'HUB_ALLOWANCE') {
    if (!transactionReference.trim()) {
      setError('Txn ref is required (UTR / UPI / cheque number)');
      return;
    }
    setError(null);
    setConfirmKind(kind);
  }

  async function submit(kind: 'PER_ORDER' | 'FRANCHISE' | 'HUB_ALLOWANCE') {
    if (!token || !townId || !payeeId || !requireTxn()) return;
    if (kind === 'PER_ORDER' && selected.size === 0) return;
    if (kind === 'FRANCHISE' && (!franchise?.enabled || franchise.alreadyCollected)) return;
    if (kind === 'HUB_ALLOWANCE' && (!hubAllowance?.enabled || hubAllowance.alreadyCollected)) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await createDeliverySettlement(token, {
        townId,
        payeeType,
        payeeId,
        payeeName: payeeName || undefined,
        periodStart:
          kind === 'FRANCHISE'
            ? franchise!.periodStart
            : kind === 'HUB_ALLOWANCE'
              ? hubAllowance!.periodStart
              : from,
        periodEnd:
          kind === 'FRANCHISE'
            ? franchise!.periodEnd
            : kind === 'HUB_ALLOWANCE'
              ? hubAllowance!.periodEnd
              : to,
        periodType: kind === 'PER_ORDER' ? periodType : 'CUSTOM',
        kind,
        orderIds: kind === 'PER_ORDER' ? Array.from(selected) : [],
        markPaid: true,
        payoutMethod,
        transactionReference: transactionReference.trim(),
        transactionNotes: transactionNotes.trim() || undefined,
      });
      const who = payeeName || (isHub ? 'hub' : 'agent');
      if (kind === 'FRANCHISE') {
        setSuccess(`Received ${formatMoney(created.netAmount)} franchise from ${who} · ${created.payoutMethod} · ref ${transactionReference.trim()}`);
      } else if (kind === 'HUB_ALLOWANCE') {
        setSuccess(`Paid ${formatMoney(created.netAmount)} fixed allowance to ${who} · ${created.payoutMethod} · ref ${transactionReference.trim()}`);
      } else {
        setSuccess(`Paid ${formatMoney(created.netAmount)} to ${who} · ${selected.size} order${selected.size === 1 ? '' : 's'} · ref ${transactionReference.trim()}`);
      }
      setTransactionReference('');
      setTransactionNotes('');
      setConfirmKind(null);
      await Promise.all([reloadCandidates(), reloadHistory()]);
      onSettled?.();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to record payout');
    } finally {
      setSaving(false);
    }
  }

  const canPayOrders =
    !saving && selected.size > 0 && !!townId && !!payeeId && transactionReference.trim().length > 0;
  const canCollectFranchise =
    !saving &&
    !!townId &&
    !!payeeId &&
    !!franchise?.enabled &&
    !franchise.alreadyCollected &&
    Number(franchise.amount) > 0 &&
    transactionReference.trim().length > 0;
  const canPayAllowance =
    !saving &&
    !!townId &&
    !!payeeId &&
    !!hubAllowance?.enabled &&
    !hubAllowance.alreadyCollected &&
    Number(hubAllowance.amount) > 0 &&
    transactionReference.trim().length > 0;

  const showOrders = !isHub || hubPerOrderEnabled(model);
  const showFranchise = isHub && !!franchise?.enabled;
  const hubRefreshCombined = codRefreshTick + refreshTick + hubPaymentRefreshTick;

  const auditHistory = useMemo(() => {
    const dated = history.filter((s) => periodOverlaps(s, from, to));
    if (!isHub) return dated;
    const isCollection = (s: SettlementVm) => (s.direction ?? '').toUpperCase() === 'COLLECTION';
    if (hubTab === 'hub-to-app') {
      return dated.filter((s) => isCollection(s) && !isFranchiseSettlement(s));
    }
    return dated.filter((s) => !isCollection(s) && !isHubAllowanceSettlement(s));
  }, [history, isHub, hubTab, from, to]);

  const allowancePayouts = useMemo(
    () =>
      history.filter(
        (s) => (s.direction ?? '').toUpperCase() === 'PAYOUT' && isHubAllowanceSettlement(s),
      ),
    [history],
  );

  const franchiseCollections = useMemo(
    () =>
      history.filter(
        (s) => (s.direction ?? '').toUpperCase() === 'COLLECTION' && isFranchiseSettlement(s),
      ),
    [history],
  );

  useEffect(() => {
    setRecordPage(0);
  }, [auditHistory.length, recordPageSize, hubTab, townId, payeeId]);

  useEffect(() => {
    setFranchiseRecordPage(0);
  }, [franchiseCollections.length, franchiseRecordPageSize, townId, payeeId]);

  useEffect(() => {
    setAllowanceRecordPage(0);
  }, [allowancePayouts.length, allowanceRecordPageSize, townId, payeeId]);

  function settlementRowsTable(
    rows: SettlementVm[],
    page: number,
    pageSize: number,
    onPage: (page: number) => void,
    onPageSize: (size: number) => void,
  ) {
    const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
    const safePage = Math.min(page, pageCount - 1);
    const pageRows = rows.slice(safePage * pageSize, safePage * pageSize + pageSize);
    const columnCount = isHub ? 7 : 6;
    return (
    <div>
      <ListPager
        page={safePage}
        pageCount={pageCount}
        total={rows.length}
        pageSize={pageSize}
        pageSizes={[25, 50, 100, 200]}
        onPage={onPage}
        onPageSize={onPageSize}
      />
      <div style={styles.tableInAudit}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>When</th>
              <th style={styles.th}>{isHub ? 'Hub' : 'Agent'}</th>
              <th style={styles.th}>Period</th>
              <th style={styles.th}>Mode</th>
              <th style={styles.thRight}>Amount</th>
              {isHub ? <th style={styles.th}>Bill</th> : null}
              <th style={styles.th}>Type</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((s) => {
              const collection = (s.direction ?? '').toUpperCase() === 'COLLECTION';
              const lines = s.lines ?? [];
              const open = expandedHistoryId === s.id;
              return (
                <Fragment key={s.id}>
                  <tr>
                    <td style={styles.tdMuted}>
                      {s.paidAt
                        ? new Date(s.paidAt).toLocaleString(undefined, {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </td>
                    <td style={styles.td}>{settlementPayeeLabel(s)}</td>
                    <td style={styles.tdMuted}>
                      {s.periodStart} → {s.periodEnd}
                      <div style={styles.sub}>
                        {s.periodType} · {lines.length} line{lines.length === 1 ? '' : 's'}
                      </div>
                      {lines.length > 0 ? (
                        <button
                          type="button"
                          style={styles.linkBtn}
                          onClick={() => setExpandedHistoryId(open ? null : s.id)}
                        >
                          {open ? 'Hide lines' : 'Lines'}
                        </button>
                      ) : null}
                    </td>
                    <td style={styles.tdMuted}>
                      {s.payoutMethod ?? '—'}
                      <div style={styles.sub}>{s.transactionReference || 'No txn ref'}</div>
                    </td>
                    <td style={styles.tdRight}>{formatMoney(s.netAmount)}</td>
                    {isHub ? (
                      <td style={styles.tdNowrap}>
                        {!collection && s.status === 'PAID' && s.serviceInvoiceNumber ? (
                          <button
                            type="button"
                            style={styles.billLink}
                            onClick={() => downloadHubPayoutStatement(s)}
                          >
                            {s.serviceInvoiceNumber}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                    ) : null}
                    <td style={styles.td}>
                      <span style={collection ? styles.collectBadge : styles.settled}>
                        {collection ? 'Received' : s.status}
                      </span>
                      {!collection && s.vendorNotReceivedAt && !s.vendorAcknowledgedAt ? (
                        <div style={styles.hubFlag}>
                          {isHub ? 'Hub' : 'Agent'} not received
                          {s.vendorNotReceivedNote ? (
                            <div style={styles.sub}>{s.vendorNotReceivedNote}</div>
                          ) : null}
                          {correctId !== s.id ? (
                            <button type="button" style={styles.linkBtn} onClick={() => openCorrect(s)}>
                              Correct and send
                            </button>
                          ) : null}
                        </div>
                      ) : !collection && s.vendorAcknowledgedAt ? (
                        <div style={styles.hubOk}>{isHub ? 'Hub' : 'Agent'} confirmed</div>
                      ) : !collection && s.status === 'PAID' ? (
                        <div style={styles.hubWait}>{isHub ? 'Hub' : 'Agent'} yet to confirm</div>
                      ) : null}
                    </td>
                  </tr>
                  {correctId === s.id && !collection ? (
                    <tr>
                      <td colSpan={columnCount} style={styles.detailCell}>
                        <div style={styles.correctRow}>
                          <label style={styles.label}>
                            Mode
                            <select
                              style={styles.input}
                              value={correctMethod}
                              onChange={(e) => setCorrectMethod(e.target.value)}
                            >
                              {PAYOUT_METHODS.map((method) => (
                                <option key={method} value={method}>
                                  {method}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label style={styles.label}>
                            New ref
                            <input
                              style={styles.input}
                              value={correctRef}
                              placeholder="UTR / UPI"
                              onChange={(e) => setCorrectRef(e.target.value)}
                            />
                          </label>
                          <label style={{ ...styles.label, flex: 1 }}>
                            Note
                            <input
                              style={styles.input}
                              value={correctNotes}
                              placeholder="What you changed"
                              onChange={(e) => setCorrectNotes(e.target.value)}
                            />
                          </label>
                          <Button type="button" size="sm" disabled={correcting} onClick={() => void sendCorrect(s)}>
                            {correcting ? 'Sending…' : 'Send'}
                          </Button>
                          <Button type="button" size="sm" variant="ghost" onClick={() => setCorrectId(null)}>
                            Cancel
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                  {open ? (
                    <tr>
                      <td colSpan={columnCount} style={styles.detailCell}>
                        <ul style={styles.lineList}>
                          {lines.map((l) => (
                            <li key={l.id}>
                              {formatMoney(l.amount)} · {l.orderNumber || l.description || l.lineType}
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
    );
  }

  const hubRecordsTable = settlementRowsTable(auditHistory, recordPage, recordPageSize, setRecordPage, (size) => {
    setRecordPageSize(size);
    setRecordPage(0);
  });
  const franchiseRecordsTable = settlementRowsTable(
    franchiseCollections,
    franchiseRecordPage,
    franchiseRecordPageSize,
    setFranchiseRecordPage,
    (size) => {
      setFranchiseRecordPageSize(size);
      setFranchiseRecordPage(0);
    },
  );
  const allowanceRecordsTable = settlementRowsTable(
    allowancePayouts,
    allowanceRecordPage,
    allowanceRecordPageSize,
    setAllowanceRecordPage,
    (size) => {
      setAllowanceRecordPageSize(size);
      setAllowanceRecordPage(0);
    },
  );

  const ordersTableCard = showOrders ? (
    <Card padding="sm" style={styles.cardPad}>
      <div style={styles.tableHead}>
        <h2 style={styles.sectionTitle}>
          Completed orders{' '}
          <span style={styles.count}>
            {items.length} · {selected.size} selected
          </span>
        </h2>
        <label style={styles.checkInline}>
          <input
            type="checkbox"
            checked={openItems.length > 0 && selected.size === openItems.length}
            onChange={(e) => toggleAllOpen(e.target.checked)}
            disabled={openItems.length === 0}
          />
          All payable
        </label>
      </div>
      {!townId || !payeeId ? (
        <p style={styles.muted}>Select a town and {isHub ? 'hub' : 'agent'} to load delivered orders.</p>
      ) : loading ? (
        <LoadingBlock variant="panel" />
      ) : items.length === 0 ? (
        <p style={styles.muted}>No delivered orders in this range. Cancelled orders are excluded.</p>
      ) : filteredItems.length === 0 ? (
        <p style={styles.muted}>No orders match your search.</p>
      ) : (
        <>
          <div style={styles.ordersToolbar}>
            <input
              style={styles.searchInput}
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search order #…"
              aria-label="Search orders"
            />
            <ListPager
              page={safeOrderPage}
              pageCount={orderPageCount}
              total={filteredItems.length}
              pageSize={orderPageSize}
              onPage={setOrderPage}
              onPageSize={(size) => {
                setOrderPageSize(size);
                setOrderPage(0);
              }}
            />
          </div>
          <div style={styles.tableWrapPaged}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th} />
                  <th style={styles.th}>Delivered</th>
                  <th style={styles.th}>Order</th>
                  <th style={styles.th}>Legs</th>
                  <th style={styles.thRight}>Pay</th>
                  <th style={styles.th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {pagedItems.map((row) => {
                  const payable = !row.alreadySettled && !row.skipReason && Number(row.amount) > 0;
                  return (
                    <tr key={row.orderId} style={selected.has(row.orderId) && payable ? styles.rowSelected : undefined}>
                      <td style={styles.td}>
                        <input
                          type="checkbox"
                          disabled={!payable}
                          checked={selected.has(row.orderId)}
                          onChange={(e) => toggleOne(row.orderId, e.target.checked)}
                        />
                      </td>
                      <td style={styles.tdMuted}>
                        {row.deliveredAt
                          ? new Date(row.deliveredAt).toLocaleString(undefined, {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                      <td style={styles.td}>
                        <strong>{row.orderNumber}</strong>
                        <div style={styles.sub}>{row.paymentStatus ?? '—'}</div>
                      </td>
                      <td style={styles.tdMuted}>
                        {row.vendorAgentDelivery
                          ? row.lastMileCompleted
                            ? 'Shop → customer'
                            : 'Shop trip open'
                          : `${row.pickupCompleted ? 'Pickup' : 'No pickup'} · ${row.lastMileCompleted ? 'Home' : 'No home'}`}
                      </td>
                      <td style={styles.tdRight}>{formatMoney(row.amount)}</td>
                      <td style={styles.td}>
                        {row.alreadySettled ? (
                          <span style={styles.settled}>Settled</span>
                        ) : row.skipReason ? (
                          <span style={styles.skipBadge}>{row.skipReason}</span>
                        ) : (
                          <span style={styles.openBadge}>Open</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  ) : (
    <Card padding="sm" style={styles.cardPad}>
      <p style={styles.muted}>
        Per-order pay is off for this town. Turn it on in Towns → Pay rules, or pay the fixed hub allowance only.
      </p>
    </Card>
  );

  const hubPayoutTxnFields = (
    <PayoutTxnFields
      payoutMethod={payoutMethod}
      onPayoutMethodChange={setPayoutMethod}
      transactionReference={transactionReference}
      onTransactionReferenceChange={setTransactionReference}
      transactionNotes={transactionNotes}
      onTransactionNotesChange={setTransactionNotes}
    />
  );
  const hubPayOrdersHint =
    canPayOrders || saving || selected.size === 0
      ? null
      : transactionReference.trim().length === 0
        ? 'Enter Txn ref (UTR / UPI / cheque) to enable Mark paid'
        : null;

  return (
    <>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {success ? <Banner tone="success">{success}</Banner> : null}

      <div className={isHub ? 'dp-layout dp-layout-hub' : 'dp-layout'}>
        <div className="dp-main">
          <Card padding="sm" style={styles.cardPad}>
            {isHub ? (
            <div style={styles.presetGrid}>
              {REPORT_DATE_PRESET_OPTIONS.filter((o) => o.id !== 'financialYear' && o.id !== 'custom').map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  style={preset === id ? styles.presetActive : styles.preset}
                  onClick={() => applyPreset(id)}
                >
                  {label}
                </button>
              ))}
              {REPORT_DATE_PRESET_OPTIONS.filter((o) => o.id === 'financialYear' || o.id === 'custom').map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  style={preset === id ? styles.presetActive : styles.preset}
                  onClick={() => applyPreset(id)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                style={styles.refreshBtn}
                onClick={() => {
                  void reload();
                  setHubPaymentRefreshTick((t) => t + 1);
                }}
                disabled={loading}
              >
                {loading ? 'Loading…' : 'Refresh'}
              </button>
            </div>
            ) : (
            <div style={styles.presetWrap}>
              {REPORT_DATE_PRESET_OPTIONS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  style={preset === id ? styles.presetActive : styles.preset}
                  onClick={() => applyPreset(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            )}
            <div className="dp-filters">
              <label style={styles.label}>
                Town
                <select
                  style={styles.input}
                  value={townId}
                  onChange={(e) => {
                    setTownId(e.target.value);
                    setPayeeId('');
                  }}
                >
                  <option value="">Select town</option>
                  {towns.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.displayName}
                    </option>
                  ))}
                </select>
              </label>
              <label style={styles.label}>
                {isHub ? 'Hub' : 'Agent'}
                <select
                  style={styles.input}
                  value={payeeId}
                  disabled={!townId}
                  onChange={(e) => setPayeeId(e.target.value)}
                >
                  <option value="">{isHub ? 'Select hub' : 'Select agent'}</option>
                  {isHub
                    ? townHubs.map((h) => (
                        <option key={h.hubId} value={h.hubId}>
                          {h.name} ({h.phone})
                        </option>
                      ))
                    : townAgents.map((a) => (
                        <option key={a.agentId} value={a.agentId}>
                          {a.name} ({a.phone})
                          {a.agentType === 'VENDOR' ? ' · shop delivery agent' : a.hubName ? ` · ${a.hubName}` : ''}
                        </option>
                      ))}
                </select>
              </label>
              <label style={styles.label}>
                From
                <PickerDateField
                  style={styles.input}
                  value={from}
                  onChange={(next) => {
                    setPreset('custom');
                    setPeriodType('CUSTOM');
                    setFrom(next);
                  }}
                />
              </label>
              <label style={styles.label}>
                To
                <PickerDateField
                  style={styles.input}
                  value={to}
                  onChange={(next) => {
                    setPreset('custom');
                    setPeriodType('CUSTOM');
                    setTo(next);
                  }}
                />
              </label>
              {!isHub ? (
                <>
                  <label style={styles.label}>
                    Mode
                    <select style={styles.input} value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value)}>
                      {PAYOUT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label style={styles.label}>
                    Txn ref <span style={styles.req}>*</span>
                    <input
                      style={styles.input}
                      value={transactionReference}
                      onChange={(e) => setTransactionReference(e.target.value)}
                      placeholder="UTR / UPI / cheque (required)"
                    />
                  </label>
                  <label style={styles.label} className="dp-notes">
                    Notes
                    <input
                      style={styles.input}
                      value={transactionNotes}
                      onChange={(e) => setTransactionNotes(e.target.value)}
                      placeholder="Optional remark"
                    />
                  </label>
                </>
              ) : null}
            </div>
            <p style={styles.hint}>
              {isHub
                ? hubTab === 'app-to-hub'
                  ? 'Commission payouts only — use “KoyaKart pays hub”. Switch tab for hub franchise/COD.'
                  : 'Dates above apply to COD statements and records. Franchise uses its own month.'
                : 'Hub agents: Towns → Hub & agent pay — use Mark paid here. Shop delivery (vendor agent): rider ₹/order is set under Towns → Vendor delivery; the shop pays that rider from vendor Payouts (deducted on the bag), not a second KoyaKart agent payout.'}
            </p>
          </Card>

          {isHub ? (
            townId && payeeId ? (
              <HubPayoutWorkspace
                tab={hubTab}
                onTab={setHubTab}
                token={token}
                townId={townId}
                hubId={payeeId}
                hubName={selectedHubName}
                from={from}
                to={to}
                periodPreset={preset}
                refreshTick={hubRefreshCombined}
                onPaymentReviewed={() => setHubPaymentRefreshTick((t) => t + 1)}
                franchise={franchise}
                hubAllowance={hubAllowance}
                selectedTotal={selectedTotal}
                selectedCount={selected.size}
                openCount={openItems.length}
                loading={loading}
                onMarkPaid={() => requestConfirm('PER_ORDER')}
                onMarkFranchise={() => requestConfirm('FRANCHISE')}
                onMarkAllowance={() => requestConfirm('HUB_ALLOWANCE')}
                canPayOrders={canPayOrders}
                canCollectFranchise={canCollectFranchise}
                canPayAllowance={canPayAllowance}
                saving={saving}
                payOrdersHint={hubPayOrdersHint}
                payoutTxnFields={hubPayoutTxnFields}
                commissionSection={ordersTableCard}
                payoutRecords={
                  <>
                    <SettlementAuditSection
                      historyCount={auditHistory.length}
                      historyTabLabel="KK → Hub payouts"
                      historyHint="Per-order commission (not fixed allowance / franchise / COD)."
                      historyEmpty="No commission payouts to hub in this range."
                      changeLog={{ ...changeLog, townId: townId || changeLog.townId }}
                      historyContent={hubRecordsTable}
                    />
                    {allowancePayouts.length > 0 ? (
                      <SettlementAuditSection
                        collapsible={false}
                        historyCount={allowancePayouts.length}
                        historyTabLabel="Fixed allowances"
                        historyHint="Periodic allowance paid to hub."
                        historyEmpty="No fixed allowance payouts yet."
                        changeLog={{ ...changeLog, townId: townId || changeLog.townId }}
                        historyContent={allowanceRecordsTable}
                      />
                    ) : null}
                  </>
                }
                payoutRecordCount={auditHistory.length + allowancePayouts.length}
                completedOrderCount={items.length}
                onSubTabChange={setHubPaysTab}
                recordsSection={
                  <SettlementAuditSection
                    collapsible={false}
                    historyCount={auditHistory.length}
                    historyTabLabel="COD collections"
                    historyHint="COD cash received from the hub."
                    historyEmpty="No COD collections in this range."
                    changeLog={{ ...changeLog, townId: townId || changeLog.townId }}
                    historyContent={hubRecordsTable}
                  />
                }
                franchisePaidSection={
                  franchiseCollections.length > 0 ? (
                    <SettlementAuditSection
                      collapsible={false}
                      historyCount={franchiseCollections.length}
                      historyTabLabel="Franchise fees"
                      historyHint="Franchise fees received from the hub."
                      historyEmpty="No franchise fees recorded yet."
                      changeLog={{ ...changeLog, townId: townId || changeLog.townId }}
                      historyContent={franchiseRecordsTable}
                    />
                  ) : null
                }
              />
            ) : (
              <Card padding="sm" style={styles.cardPad}>
                <p style={styles.muted}>Select a town and hub to open the hub workspace.</p>
              </Card>
            )
          ) : (
            <>
              {showFranchise && franchise ? (
                <Card padding="sm" style={styles.cardPad}>
                  <div style={styles.tableHead}>
                    <h2 style={styles.sectionTitle}>Franchise · hub pays us</h2>
                    <span style={franchise.alreadyCollected ? styles.settled : styles.openBadge}>
                      {franchise.alreadyCollected ? 'Collected' : 'Due'}
                    </span>
                  </div>
                  <p style={styles.muted}>
                    {franchise.label} · window uses the {cadenceLabel(franchise.cadence)} of the To date
                    {franchise.cadence === 'LIFETIME' ? ' · once ever' : ''}.
                  </p>
                </Card>
              ) : null}
              {ordersTableCard}
            </>
          )}
        </div>

        {!isHub ? (
        <aside className="dp-side">
          <Card padding="sm" elevated style={{ ...styles.cardPad, ...styles.summaryCard }}>
            <h2 style={styles.sectionTitle}>Summary</h2>
            {!townId || !payeeId ? (
              <p style={styles.muted}>Select a {isHub ? 'hub' : 'agent'} to see net.</p>
            ) : (
              <>
                {showOrders ? (
                  <div style={styles.netHero}>
                    <span style={styles.netLabel}>{isHub ? 'Net to hub' : 'Net to agent'}</span>
                    <strong style={styles.netValue}>{formatMoney(selectedTotal)}</strong>
                  </div>
                ) : null}
                {showFranchise && franchise ? (
                  <div
                    style={
                      franchise.alreadyCollected ? styles.collectHeroSettled : styles.collectHero
                    }
                  >
                    <span style={styles.netLabel}>
                      {franchise.alreadyCollected ? 'Franchise from hub' : 'Franchise due from hub'}
                    </span>
                    <strong style={styles.netValue}>
                      {franchise.alreadyCollected ? 'Collected' : formatMoney(franchise.amount)}
                    </strong>
                    {franchise.alreadyCollected ? (
                      <span style={styles.collectSub}>{formatMoney(franchise.amount)} · {franchise.periodStart} → {franchise.periodEnd}</span>
                    ) : null}
                  </div>
                ) : null}
                <p style={styles.muted}>
                  {isHub
                    ? model === 'BOTH'
                      ? 'This town uses franchise + per completed order.'
                      : model === 'FRANCHISE'
                        ? 'This town is franchise-only.'
                        : 'This town pays per completed order.'
                    : 'One completed home delivery = one payable order for that agent.'}
                </p>
              </>
            )}
            <div style={styles.sideActions}>
              {showOrders ? (
                <Button size="sm" disabled={!canPayOrders} onClick={() => requestConfirm('PER_ORDER')}>
                  {saving ? 'Saving…' : `Mark paid · ${formatMoney(selectedTotal)}`}
                </Button>
              ) : null}
              {showFranchise && franchise ? (
                <Button
                  size="sm"
                  variant={showOrders ? 'secondary' : undefined}
                  disabled={!canCollectFranchise}
                  onClick={() => requestConfirm('FRANCHISE')}
                >
                  {saving ? 'Saving…' : `Mark received · ${formatMoney(franchise.amount)}`}
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" onClick={() => void reload()} disabled={loading}>
                {loading ? 'Loading…' : 'Refresh'}
              </Button>
            </div>
          </Card>
        </aside>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmKind === 'PER_ORDER'}
        title={isHub ? 'Confirm hub payout?' : 'Confirm agent payout?'}
        description={`Pay ${formatMoney(selectedTotal)} to ${payeeName || (isHub ? 'hub' : 'agent')} for ${selected.size} completed order${selected.size === 1 ? '' : 's'}.\n\n${payoutMethod} · ref ${transactionReference.trim()}\n\nThis cannot be undone from here. Check UTR and amount before confirming.`}
        confirmLabel="Yes, mark paid"
        cancelLabel="Cancel"
        danger={false}
        busy={saving}
        onClose={() => {
          if (!saving) setConfirmKind(null);
        }}
        onConfirm={() => void submit('PER_ORDER')}
      />
      <ConfirmDialog
        open={confirmKind === 'FRANCHISE'}
        title="Confirm franchise received?"
        description={`Record ${formatMoney(franchise?.amount)} received from ${payeeName || 'hub'} (${franchise?.label ?? 'franchise period'}).\n\n${payoutMethod} · ref ${transactionReference.trim()}\n\nThis cannot be undone from here. Check amount and reference first.`}
        confirmLabel="Yes, mark received"
        cancelLabel="Cancel"
        danger={false}
        busy={saving}
        onClose={() => {
          if (!saving) setConfirmKind(null);
        }}
        onConfirm={() => void submit('FRANCHISE')}
      />
      <ConfirmDialog
        open={confirmKind === 'HUB_ALLOWANCE'}
        title="Confirm hub allowance payout?"
        description={`Pay ${formatMoney(hubAllowance?.amount)} to ${payeeName || 'hub'} (${hubAllowance?.label ?? 'allowance period'}).\n\n${payoutMethod} · ref ${transactionReference.trim()}\n\nThis cannot be undone from here. Check amount and reference first.`}
        confirmLabel="Yes, mark paid"
        cancelLabel="Cancel"
        danger={false}
        busy={saving}
        onClose={() => {
          if (!saving) setConfirmKind(null);
        }}
        onConfirm={() => void submit('HUB_ALLOWANCE')}
      />

      {isHub ? null : (
      <SettlementAuditSection
        historyCount={auditHistory.length}
        historyTabLabel={
          isHub
            ? 'KK → Hub payouts'
            : 'Payout history'
        }
        historyHint={
          isHub
            ? 'Commission paid to hub (not franchise/COD).'
            : 'Payout history & audit log'
        }
        historyEmpty={
          isHub
            ? 'No commission payouts to hub in this range.'
            : 'No hub/agent settlements in this range.'
        }
        changeLog={{ ...changeLog, townId: townId || changeLog.townId }}
        historyContent={hubRecordsTable}
      />
      )}

      <style>{`${payoutTxnFieldsCss}${settlementPayStripCss}
.dp-layout { display: grid; gap: 0.55rem; align-items: start; width: 100%; max-width: 100%; }
.dp-main { display: grid; gap: 0.55rem; min-width: 0; }
.dp-side { min-width: 0; max-width: 100%; }
.dp-filters { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.35rem 0.45rem; }
.dp-notes { grid-column: span 2; }
@media (max-width: 900px) {
  .dp-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dp-notes { grid-column: 1 / -1; }
}
@media (min-width: 1040px) {
  .dp-layout:not(.dp-layout-hub) { grid-template-columns: minmax(0, 1fr) minmax(240px, 270px); }
  .dp-side { position: sticky; top: 0.5rem; }
}
@media (max-width: 640px) {
  .hub-payout-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
}
`}</style>
    </>
  );
}

const styles: Record<string, CSSProperties> = {
  cardPad: { display: 'grid', gap: '0.45rem' },
  sectionTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '0.92rem',
    fontWeight: 800,
    letterSpacing: '-0.01em',
  },
  count: { color: 'var(--text-muted)', fontWeight: 650, fontSize: '0.8rem' },
  presetGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(12, max-content)',
    gap: '0.3rem',
    justifyContent: 'start',
    alignItems: 'center',
    maxWidth: '100%',
  },
  presetWrap: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.3rem',
    alignItems: 'center',
    minWidth: 0,
    maxWidth: '100%',
  },
  refreshBtn: {
    gridColumn: 12,
    justifySelf: 'center',
    border: 'none',
    background: '#009111',
    color: '#fff',
    borderRadius: 999,
    padding: '0.22rem 0.7rem',
    fontSize: '0.72rem',
    fontWeight: 800,
    fontFamily: 'inherit',
    cursor: 'pointer',
    lineHeight: 1.2,
  },
  preset: {
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text-muted)',
    borderRadius: 'var(--radius-full)',
    padding: '0.22rem 0.55rem',
    cursor: 'pointer',
    fontSize: '0.72rem',
    fontWeight: 600,
    fontFamily: 'inherit',
  },
  presetActive: {
    border: '1.5px solid var(--accent)',
    background: 'var(--accent-soft)',
    color: 'var(--accent-hover)',
    borderRadius: 'var(--radius-full)',
    padding: '0.22rem 0.55rem',
    cursor: 'pointer',
    fontSize: '0.72rem',
    fontWeight: 800,
    fontFamily: 'inherit',
  },
  label: {
    display: 'grid',
    gap: '0.15rem',
    fontSize: '0.68rem',
    color: 'var(--text-muted)',
    fontWeight: 700,
    minWidth: 0,
  },
  input: {
    padding: '0.32rem 0.45rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    fontSize: '0.82rem',
    width: '100%',
    minWidth: 0,
    boxSizing: 'border-box',
    minHeight: '1.9rem',
    fontFamily: 'inherit',
  },
  hint: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  summaryCard: { gap: '0.5rem' },
  netHero: {
    display: 'grid',
    gap: '0.05rem',
    padding: '0.5rem 0.65rem',
    borderRadius: 'var(--radius-md)',
    background: 'var(--accent-soft)',
    border: '1px solid color-mix(in srgb, var(--accent) 35%, transparent)',
  },
  collectHero: {
    display: 'grid',
    gap: '0.05rem',
    padding: '0.5rem 0.65rem',
    borderRadius: 'var(--radius-md)',
    background: 'var(--warning-soft)',
    border: '1px solid color-mix(in srgb, #d97706 35%, transparent)',
  },
  collectHeroSettled: {
    display: 'grid',
    gap: '0.05rem',
    padding: '0.5rem 0.65rem',
    borderRadius: 'var(--radius-md)',
    background: '#ecfdf5',
    border: '1px solid #a7f3d0',
  },
  collectSub: { fontSize: '0.68rem', fontWeight: 650, color: 'var(--text-muted)' },
  netLabel: { fontSize: '0.68rem', fontWeight: 700, color: 'var(--accent-hover)' },
  netValue: {
    fontFamily: 'var(--font-display)',
    fontSize: '1.25rem',
    fontWeight: 800,
    color: 'var(--text)',
    letterSpacing: '-0.02em',
    lineHeight: 1.15,
  },
  sideActions: { display: 'grid', gap: '0.35rem' },
  req: { color: '#b91c1c', fontWeight: 800 },
  tableHead: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.5rem',
    flexWrap: 'wrap',
  },
  checkInline: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.3rem',
    fontSize: '0.75rem',
    fontWeight: 650,
    color: 'var(--text-muted)',
  },
  ordersToolbar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: '0.35rem 0.75rem',
    marginBottom: '0.4rem',
  },
  searchInput: {
    flex: '1 1 12rem',
    minWidth: 0,
    maxWidth: '20rem',
    padding: '0.35rem 0.5rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    fontSize: '0.78rem',
    fontFamily: 'inherit',
  },
  tableWrap: {
    overflowX: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    maxHeight: 'min(52vh, 520px)',
    overflowY: 'auto',
  },
  tableWrapPaged: {
    overflowX: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
  },
  tableWrapWide: {
    overflowX: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
  },
  tableInAudit: {
    overflowX: 'auto',
    minWidth: 0,
  },
  table: { width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: '0.8rem' },
  th: {
    position: 'sticky',
    top: 0,
    background: 'var(--bg-muted)',
    padding: '0.35rem 0.45rem',
    textAlign: 'left',
    fontWeight: 700,
    color: 'var(--text-muted)',
    zIndex: 1,
    borderBottom: '1px solid var(--border)',
    fontSize: '0.66rem',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  },
  thRight: {
    position: 'sticky',
    top: 0,
    background: 'var(--bg-muted)',
    padding: '0.35rem 0.45rem',
    textAlign: 'right',
    fontWeight: 700,
    color: 'var(--text-muted)',
    zIndex: 1,
    borderBottom: '1px solid var(--border)',
    fontSize: '0.66rem',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  },
  td: { padding: '0.35rem 0.45rem', borderBottom: '1px solid var(--border)', verticalAlign: 'top' },
  tdMuted: {
    padding: '0.35rem 0.45rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    verticalAlign: 'top',
  },
  tdRight: {
    padding: '0.35rem 0.45rem',
    borderBottom: '1px solid var(--border)',
    textAlign: 'right',
    fontWeight: 650,
    verticalAlign: 'top',
    fontVariantNumeric: 'tabular-nums',
  },
  rowSelected: { background: 'color-mix(in srgb, var(--accent-soft) 65%, transparent)' },
  sub: { color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: 500 },
  settled: {
    fontSize: '0.64rem',
    color: '#047857',
    background: 'var(--success-soft)',
    borderRadius: 'var(--radius-full)',
    padding: '0.1rem 0.35rem',
    fontWeight: 700,
  },
  hubFlag: {
    marginTop: '0.2rem',
    color: '#9a3412',
    fontWeight: 800,
    fontSize: '0.68rem',
    lineHeight: 1.3,
  },
  correctRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: '0.4rem',
  },
  hubOk: {
    marginTop: '0.2rem',
    color: '#047857',
    fontWeight: 700,
    fontSize: '0.68rem',
  },
  hubWait: {
    marginTop: '0.2rem',
    color: '#b45309',
    fontWeight: 700,
    fontSize: '0.68rem',
  },
  openBadge: {
    fontSize: '0.64rem',
    color: '#92400e',
    background: 'var(--warning-soft)',
    borderRadius: 'var(--radius-full)',
    padding: '0.1rem 0.35rem',
    fontWeight: 700,
  },
  skipBadge: {
    fontSize: '0.64rem',
    color: '#6b7280',
    background: 'var(--bg-muted)',
    borderRadius: 'var(--radius-full)',
    padding: '0.1rem 0.35rem',
    fontWeight: 700,
  },
  collectBadge: {
    fontSize: '0.64rem',
    color: '#92400e',
    background: 'var(--warning-soft)',
    borderRadius: 'var(--radius-full)',
    padding: '0.1rem 0.35rem',
    fontWeight: 700,
  },
  muted: { margin: 0, color: 'var(--text-muted)', fontSize: '0.8rem' },
  linkBtn: {
    marginTop: '0.15rem',
    padding: 0,
    border: 'none',
    background: 'none',
    color: 'var(--accent)',
    fontSize: '0.7rem',
    fontWeight: 700,
    cursor: 'pointer',
    textDecoration: 'underline',
    textUnderlineOffset: 2,
    fontFamily: 'inherit',
  },
  tdNowrap: {
    padding: '0.35rem 0.45rem',
    borderBottom: '1px solid var(--border)',
    whiteSpace: 'nowrap',
    fontSize: '0.72rem',
    verticalAlign: 'top',
  },
  billLink: {
    padding: 0,
    border: 'none',
    background: 'none',
    color: 'var(--accent)',
    fontSize: '0.72rem',
    fontWeight: 700,
    cursor: 'pointer',
    textDecoration: 'underline',
    textUnderlineOffset: 2,
    fontFamily: 'inherit',
    whiteSpace: 'nowrap',
  },
  detailCell: {
    padding: '0.5rem 0.65rem',
    background: 'var(--bg-muted)',
    borderBottom: '1px solid var(--border)',
  },
  lineList: {
    margin: 0,
    paddingLeft: '1rem',
    fontSize: '0.72rem',
    color: 'var(--text-muted)',
    lineHeight: 1.35,
  },
};
