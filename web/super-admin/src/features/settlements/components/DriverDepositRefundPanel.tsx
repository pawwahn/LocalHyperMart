import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ApiError } from '@/shared/api/http';
import { Banner, Button, Card, ConfirmDialog, LoadingBlock } from '@/shared/ui';
import { listTowns, type TownVm } from '@/features/towns/api/townsApi';
import {
  fetchDriverDepositRefunds,
  fetchTechnicianDepositRefunds,
  formatMoney,
  listSettlements,
  payDriverDepositRefund,
  payTechnicianDepositRefund,
  type DriverDepositRefundRequest,
  type SettlementVm,
} from '../api/settlementsApi';
import { PayoutTxnFields, payoutTxnFieldsCss } from './PayoutTxnFields';
import { settlementPayStripCss } from './SettlementPayStrip';
import { SettlementAuditSection, type SettlementChangeLogProps } from './SettlementAuditSection';
import { ListPager } from './ListPager';

type PendingRefund = DriverDepositRefundRequest & { workerKind: 'DRIVER' | 'TECHNICIAN' };

function settlementPaymentLabel(s: SettlementVm): string {
  const mode = (s.payoutMethod ?? '').trim() || '—';
  const ref = (s.transactionReference ?? '').trim();
  return ref ? `${mode} · ${ref}` : mode;
}

type Props = {
  token: string;
  refreshTick: number;
  changeLog: SettlementChangeLogProps;
};

function shortWhen(iso?: string | null): string {
  return iso
    ? new Date(iso).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—';
}

function isDepositRefundSettlement(s: SettlementVm): boolean {
  return (s.lines ?? []).some((l) => (l.lineType ?? '').toUpperCase() === 'SECURITY_DEPOSIT_REFUND');
}

export function DriverDepositRefundPanel({ token, refreshTick, changeLog }: Props) {
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [townId, setTownId] = useState('');
  const [pending, setPending] = useState<PendingRefund[]>([]);
  const [history, setHistory] = useState<SettlementVm[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [payoutMethod, setPayoutMethod] = useState('UPI');
  const [transactionReference, setTransactionReference] = useState('');
  const [transactionNotes, setTransactionNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmPay, setConfirmPay] = useState(false);
  const [recordPage, setRecordPage] = useState(0);
  const [recordPageSize, setRecordPageSize] = useState(25);

  const selected = useMemo(
    () => pending.find((p) => p.id === selectedId) ?? null,
    [pending, selectedId],
  );

  const payAmount = useMemo(() => {
    if (!selected) return 0;
    const bal = selected.currentDepositBalance ?? 0;
    const req = selected.requestedAmount ?? 0;
    return Math.max(0, Math.min(bal, req));
  }, [selected]);

  const refundHistory = useMemo(
    () =>
      history.filter(
        (s) => {
          const payee = (s.payeeType ?? '').toUpperCase();
          return (
            (payee === 'HIRE_DRIVER' || payee === 'SERVICE_TECHNICIAN')
            && (s.direction ?? '').toUpperCase() === 'PAYOUT'
            && isDepositRefundSettlement(s)
          );
        },
      ),
    [history],
  );

  const pagedHistory = useMemo(() => {
    const start = recordPage * recordPageSize;
    return refundHistory.slice(start, start + recordPageSize);
  }, [refundHistory, recordPage, recordPageSize]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [townList, driverRequests, techRequests, driverSettlements, techSettlements] = await Promise.all([
        listTowns(token),
        fetchDriverDepositRefunds(token, townId || undefined),
        fetchTechnicianDepositRefunds(token, townId || undefined),
        listSettlements(token, {
          payeeType: 'HIRE_DRIVER',
          townId: townId || undefined,
        }),
        listSettlements(token, {
          payeeType: 'SERVICE_TECHNICIAN',
          townId: townId || undefined,
        }),
      ]);
      const requests: PendingRefund[] = [
        ...driverRequests.map((r) => ({ ...r, workerKind: 'DRIVER' as const })),
        ...techRequests.map((r) => ({ ...r, workerKind: 'TECHNICIAN' as const })),
      ].sort((a, b) => String(a.requestedAt ?? '').localeCompare(String(b.requestedAt ?? '')));
      setTowns(townList);
      setPending(requests);
      setHistory([...driverSettlements, ...techSettlements]);
      if (selectedId && !requests.some((r) => r.id === selectedId)) {
        setSelectedId('');
      }
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load driver refunds');
    } finally {
      setLoading(false);
    }
  }, [token, townId, selectedId]);

  useEffect(() => {
    void reload();
  }, [reload, refreshTick]);

  async function submitPay() {
    if (!selected || payAmount <= 0) return;
    if (!transactionReference.trim()) {
      setError('Txn ref is required (UTR / UPI / cheque number)');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payInput = {
        refundRequestId: selected.id,
        payoutMethod,
        transactionReference: transactionReference.trim(),
        transactionNotes: transactionNotes.trim() || undefined,
      };
      const saved =
        selected.workerKind === 'TECHNICIAN'
          ? await payTechnicianDepositRefund(token, payInput)
          : await payDriverDepositRefund(token, payInput);
      const who = selected.displayName ?? (selected.workerKind === 'TECHNICIAN' ? 'technician' : 'driver');
      setSuccess(
        `Paid ${formatMoney(saved.netAmount)} security deposit refund to ${who} · ref ${saved.transactionReference ?? transactionReference}`,
      );
      setSelectedId('');
      setTransactionReference('');
      setTransactionNotes('');
      setConfirmPay(false);
      await reload();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not pay refund');
    } finally {
      setSaving(false);
    }
  }

  const historyTable = (
    <div style={styles.tableWrap}>
      <table style={styles.table}>
        <thead>
          <tr>
            <th>When</th>
            <th>Driver</th>
            <th>Mode</th>
            <th>Amount</th>
            <th>Type</th>
          </tr>
        </thead>
        <tbody>
          {pagedHistory.length === 0 ? (
            <tr>
              <td colSpan={5} style={styles.empty}>
                No paid deposit refunds in this town filter.
              </td>
            </tr>
          ) : (
            pagedHistory.map((s) => (
              <tr key={s.id}>
                <td>{shortWhen(s.paidAt ?? s.createdAt)}</td>
                <td>{s.payeeName ?? 'Driver'}</td>
                <td>{settlementPaymentLabel(s)}</td>
                <td>{formatMoney(s.netAmount)}</td>
                <td>
                  <span style={styles.paidTag}>PAID</span>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      <ListPager
        page={recordPage}
        pageCount={Math.max(1, Math.ceil(refundHistory.length / recordPageSize))}
        pageSize={recordPageSize}
        total={refundHistory.length}
        onPage={setRecordPage}
        onPageSize={(n: number) => {
          setRecordPageSize(n);
          setRecordPage(0);
        }}
      />
    </div>
  );

  return (
    <>
      <style>{`${payoutTxnFieldsCss}${settlementPayStripCss}
.dp-layout { display: grid; gap: 0.55rem; align-items: start; width: 100%; max-width: 100%; }
.dp-main { display: grid; gap: 0.55rem; min-width: 0; }
.dp-side { min-width: 0; max-width: 100%; }
.dp-filters { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.35rem 0.45rem; }
@media (min-width: 1040px) {
  .dp-layout { grid-template-columns: minmax(0, 1fr) minmax(240px, 270px); }
  .dp-side { position: sticky; top: 0.5rem; }
}`}</style>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {success ? <Banner tone="success">{success}</Banner> : null}
      <div className="dp-layout" style={styles.layout}>
        <div className="dp-main">
          <Card padding="sm" style={styles.cardPad}>
            <p style={styles.hint}>
              Hire drivers and home-service technicians can request a refund of held security deposit when leaving duty.
              Penalties are deducted automatically before the request reaches you. Pay after they are offline with no
              active trip or job — books to finance ledger and clears their deposit balance.
            </p>
            <div className="dp-filters">
              <label style={styles.label}>
                Town
                <select
                  style={styles.input}
                  value={townId}
                  onChange={(e) => {
                    setTownId(e.target.value);
                    setSelectedId('');
                  }}
                >
                  <option value="">All towns</option>
                  {towns.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.displayName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <h3 style={styles.sectionTitle}>
              Pending requests {pending.length > 0 ? <span style={styles.count}>({pending.length})</span> : null}
            </h3>
            {loading ? <LoadingBlock variant="panel" /> : null}
            {!loading && pending.length === 0 ? <p style={styles.hint}>No open refund requests.</p> : null}
            {!loading && pending.length > 0 ? (
              <div style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th />
                      <th>Requested</th>
                      <th>Role</th>
                      <th>Name</th>
                      <th>Net refund</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pending.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <input
                            type="radio"
                            name="driver-refund"
                            checked={selectedId === row.id}
                            onChange={() => setSelectedId(row.id)}
                          />
                        </td>
                        <td>{shortWhen(row.requestedAt)}</td>
                        <td>{row.workerKind === 'TECHNICIAN' ? 'Technician' : 'Driver'}</td>
                        <td>{row.displayName ?? (row.workerKind === 'TECHNICIAN' ? 'Technician' : 'Driver')}</td>
                        <td>
                          {formatMoney(row.requestedAmount)}
                          {(row.penaltiesDeductedAmount ?? 0) > 0
                            ? ` (−${formatMoney(row.penaltiesDeductedAmount)} penalties)`
                            : ''}
                        </td>
                        <td>{row.driverNote?.trim() || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </Card>
          <SettlementAuditSection
            historyCount={refundHistory.length}
            historyTabLabel="Records"
            historyHint="Payout history & audit log"
            historyEmpty="No deposit refunds paid yet."
            changeLog={changeLog}
            historyContent={historyTable}
          />
        </div>
        <aside className="dp-side">
          <Card padding="sm" style={styles.summaryCard}>
            <div style={styles.netHero}>
              <span style={styles.netLabel}>Refund payout</span>
              <strong style={styles.netValue}>{formatMoney(payAmount)}</strong>
              <span style={styles.collectSub}>
                {selected ? selected.displayName ?? 'Driver' : 'Select a pending request'}
              </span>
              {selected && (selected.penaltiesDeductedAmount ?? 0) > 0 ? (
                <span style={styles.collectSub}>
                  Accepted-but-not-attended: −{formatMoney(selected.penaltiesDeductedAmount)}
                  {selected.penaltyTripCount
                    ? ` (${selected.penaltyTripCount} trip${selected.penaltyTripCount === 1 ? '' : 's'})`
                    : ''}
                </span>
              ) : null}
            </div>
            <PayoutTxnFields
              payoutMethod={payoutMethod}
              onPayoutMethodChange={setPayoutMethod}
              transactionReference={transactionReference}
              onTransactionReferenceChange={setTransactionReference}
              transactionNotes={transactionNotes}
              onTransactionNotesChange={setTransactionNotes}
            />
            <div style={styles.sideActions}>
              <Button size="sm" disabled={!selected || payAmount <= 0 || saving} onClick={() => setConfirmPay(true)}>
                {saving ? 'Paying…' : `Mark paid · ${formatMoney(payAmount)}`}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void reload()} disabled={loading}>
                Refresh
              </Button>
            </div>
          </Card>
        </aside>
      </div>
      <ConfirmDialog
        open={confirmPay}
        title="Pay security deposit refund?"
        description={
          selected
            ? `Pay ${formatMoney(payAmount)} to ${selected.displayName ?? 'driver'} and clear their held deposit balance. This posts to finance ledger as driver security deposit refund.`
            : ''
        }
        confirmLabel="Mark paid"
        cancelLabel="Cancel"
        danger={false}
        busy={saving}
        onClose={() => setConfirmPay(false)}
        onConfirm={() => void submitPay()}
      />
    </>
  );
}

const styles: Record<string, CSSProperties> = {
  layout: { marginTop: '0.35rem' },
  cardPad: { display: 'grid', gap: '0.45rem' },
  hint: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  sectionTitle: {
    margin: '0.25rem 0 0',
    fontFamily: 'var(--font-display)',
    fontSize: '0.92rem',
    fontWeight: 800,
  },
  count: { color: 'var(--text-muted)', fontWeight: 650, fontSize: '0.8rem' },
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
  tableWrap: { overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' },
  empty: { padding: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' },
  paidTag: {
    display: 'inline-block',
    padding: '0.1rem 0.35rem',
    borderRadius: 6,
    background: '#ecfdf5',
    color: '#047857',
    fontWeight: 800,
    fontSize: '0.65rem',
  },
  summaryCard: { display: 'grid', gap: '0.5rem', minWidth: 0, maxWidth: '100%' },
  sideActions: { display: 'grid', gap: '0.35rem', width: '100%' },
  netHero: {
    display: 'grid',
    gap: '0.05rem',
    padding: '0.5rem 0.65rem',
    borderRadius: 'var(--radius-md)',
    background: 'var(--accent-soft)',
    border: '1px solid color-mix(in srgb, var(--accent) 35%, transparent)',
  },
  netLabel: { fontSize: '0.68rem', fontWeight: 700, color: 'var(--accent-hover)' },
  netValue: {
    fontFamily: 'var(--font-display)',
    fontSize: '1.25rem',
    fontWeight: 800,
    color: 'var(--text)',
    letterSpacing: '-0.02em',
  },
  collectSub: { fontSize: '0.68rem', fontWeight: 650, color: 'var(--text-muted)' },
};