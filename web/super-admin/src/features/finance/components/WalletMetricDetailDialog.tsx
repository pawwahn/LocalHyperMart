import { useEffect, useId, useMemo, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/shared/ui';
import { displayCounterparty } from '@/shared/display/displayNames';
import type { FinanceLedgerEntry, FinanceLedgerReport } from '../api/financeLedgerApi';
import { shortOrderNo } from '@/features/orders/api/ordersApi';
import {
  filterWalletMetricRows,
  sumAmount,
  WALLET_METRIC_META,
  walletLedgerRows,
  walletTownLabel,
  walletWhatHappened,
  type WalletMetricKey,
} from '../walletMetricDetail';

function money(n: number): string {
  return `₹${Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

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

type Props = {
  open: boolean;
  metric: WalletMetricKey | null;
  report: FinanceLedgerReport | null;
  townLabel: string;
  townNameById: Map<string, string>;
  onClose: () => void;
};

export function WalletMetricDetailDialog({
  open,
  metric,
  report,
  townLabel,
  townNameById,
  onClose,
}: Props) {
  const titleId = useId();
  const meta = metric ? WALLET_METRIC_META[metric] : null;

  const allWallet = useMemo(() => walletLedgerRows(report), [report]);

  const primaryRows = useMemo(
    () => (metric ? filterWalletMetricRows(metric, allWallet) : []),
    [metric, allWallet],
  );

  const scratchGiven = useMemo(
    () => (metric === 'scratch' ? filterWalletMetricRows('scratch', allWallet) : []),
    [metric, allWallet],
  );

  const checkoutSpendRows = useMemo(
    () => allWallet.filter((e) => e.direction === 'IN' && e.category === 'WALLET_REDEEMED'),
    [allWallet],
  );

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !metric || !meta || !report) return null;

  const primaryTotal = sumAmount(primaryRows);
  const scratchUsed = Number(report.walletScratchUsed ?? 0);
  const showScratchUsedBand = metric === 'scratch';

  return createPortal(
    <div
      style={styles.overlay}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={styles.dialog}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header style={styles.head}>
          <div>
            <h2 id={titleId} style={styles.title}>
              {meta.title}
            </h2>
            <p style={styles.sub}>
              {ledgerDay(report.from)} – {ledgerDay(report.to)} · {townLabel}
            </p>
          </div>
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </header>

        <p style={styles.lead}>{meta.lead}</p>

        {showScratchUsedBand ? (
          <div style={styles.callout}>
            <p style={styles.calloutTitle}>Scratch used this period</p>
            <p style={styles.calloutValue}>
              {money(scratchUsed)}{' '}
              <span style={styles.calloutMuted}>
                of {money(Number(report.walletScratch ?? 0))} given
              </span>
            </p>
            <p style={styles.calloutNote}>
              At checkout, older wallet balance is spent first (usually store credit and referral before scratch). The
              list below is every order that used wallet — not only scratch.
            </p>
          </div>
        ) : null}

        {metric === 'scratch' ? (
          <>
            <Section
              title="Given — scratch cards"
              count={scratchGiven.length}
              total={sumAmount(scratchGiven)}
              rows={scratchGiven}
              townNameById={townNameById}
              emptyHint="No scratch gifts in this period."
            />
            <Section
              title="Checkout wallet spend (all types)"
              count={checkoutSpendRows.length}
              total={sumAmount(checkoutSpendRows)}
              rows={checkoutSpendRows}
              townNameById={townNameById}
              emptyHint="No wallet spend at checkout in this period."
            />
          </>
        ) : (
          <Section
            title="Transactions"
            count={primaryRows.length}
            total={primaryTotal}
            rows={primaryRows}
            townNameById={townNameById}
            emptyHint="No matching wallet movements in this period."
          />
        )}
      </div>
    </div>,
    document.body,
  );
}

function Section({
  title,
  count,
  total,
  rows,
  townNameById,
  emptyHint,
}: {
  title: string;
  count: number;
  total: number;
  rows: FinanceLedgerEntry[];
  townNameById: Map<string, string>;
  emptyHint: string;
}) {
  return (
    <section style={styles.section}>
      <div style={styles.sectionHead}>
        <h3 style={styles.sectionTitle}>{title}</h3>
        <p style={styles.sectionMeta}>
          {count} {count === 1 ? 'row' : 'rows'} · {money(total)}
        </p>
      </div>
      {rows.length === 0 ? (
        <p style={styles.empty}>{emptyHint}</p>
      ) : (
        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>When</th>
                <th style={styles.th}>Town</th>
                <th style={styles.th}>Customer</th>
                <th style={styles.thAmt}>Amount</th>
                <th style={styles.th}>What happened</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e, index) => (
                <tr key={e.entryId ?? `${e.bookDate}-${index}`}>
                  <td style={styles.td}>{ledgerDay(e.bookDate)}</td>
                  <td style={styles.td}>{walletTownLabel(e.townId, townNameById)}</td>
                  <td style={styles.tdStrong}>
                    {displayCounterparty(e.counterpartyName, e.counterpartyRole, null)}
                  </td>
                  <td style={styles.tdAmt}>{money(Number(e.amount ?? 0))}</td>
                  <td style={styles.tdWhat}>
                    {walletWhatHappened(e, shortOrderNo)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 1300,
    display: 'flex',
    alignItems: 'stretch',
    justifyContent: 'center',
    padding: '0.65rem',
    background: 'rgba(15, 23, 20, 0.45)',
    backdropFilter: 'blur(2px)',
  },
  dialog: {
    width: 'min(96vw, 88rem)',
    height: 'min(94vh, 100%)',
    maxHeight: '94vh',
    overflow: 'auto',
    display: 'flex',
    flexDirection: 'column',
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-elevated)',
    padding: '1.15rem 1.35rem 1.25rem',
  },
  head: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '0.75rem',
    marginBottom: '0.5rem',
  },
  title: { margin: 0, fontSize: '1.35rem', fontWeight: 800 },
  sub: { margin: '0.25rem 0 0', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' },
  lead: {
    margin: '0 0 0.85rem',
    fontSize: '0.9rem',
    lineHeight: 1.45,
    color: 'var(--text-muted)',
    fontWeight: 600,
  },
  callout: {
    marginBottom: '0.85rem',
    padding: '0.65rem 0.75rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-muted, rgba(15, 23, 42, 0.04))',
  },
  calloutTitle: { margin: 0, fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' },
  calloutValue: { margin: '0.25rem 0 0', fontSize: '1.05rem', fontWeight: 800 },
  calloutMuted: { fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' },
  calloutNote: { margin: '0.35rem 0 0', fontSize: '0.75rem', lineHeight: 1.4, color: 'var(--text-muted)', fontWeight: 600 },
  section: { marginTop: '0.65rem' },
  sectionHead: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: '0.35rem',
    marginBottom: '0.35rem',
  },
  sectionTitle: { margin: 0, fontSize: '0.92rem', fontWeight: 800 },
  sectionMeta: { margin: 0, fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' },
  empty: { margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 },
  tableWrap: { overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 8 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' },
  th: {
    textAlign: 'left',
    padding: '0.55rem 0.65rem',
    fontWeight: 800,
    borderBottom: '1px solid var(--border)',
    background: 'var(--bg-muted, rgba(15, 23, 42, 0.03))',
    whiteSpace: 'nowrap',
  },
  thAmt: {
    textAlign: 'right',
    padding: '0.55rem 0.65rem',
    fontWeight: 800,
    borderBottom: '1px solid var(--border)',
    background: 'var(--bg-muted, rgba(15, 23, 42, 0.03))',
    whiteSpace: 'nowrap',
  },
  td: { padding: '0.55rem 0.65rem', borderBottom: '1px solid var(--border)', verticalAlign: 'top' },
  tdStrong: { padding: '0.55rem 0.65rem', borderBottom: '1px solid var(--border)', verticalAlign: 'top', fontWeight: 700 },
  tdAmt: {
    padding: '0.55rem 0.65rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'top',
    textAlign: 'right',
    fontWeight: 800,
    whiteSpace: 'nowrap',
  },
  tdWhat: {
    padding: '0.55rem 0.65rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'top',
    lineHeight: 1.45,
    minWidth: '18rem',
  },
};