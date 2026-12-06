import { useEffect, useMemo, useState } from 'react';
import { fetchTxnReferenceUses, type TxnReferenceUse } from './api/settlementsApi';

export type TxnRefPayContext = {
  /** Accounts DueParty or settlement payeeType */
  payeeType?: string | null;
  payeeId?: string | null;
};

/** Blocks reusing a UTR across agent vs shop (or across different payees). */
export function txnRefHardBlockMessage(
  uses: TxnReferenceUse[],
  ctx?: TxnRefPayContext | null,
): string | null {
  if (!ctx?.payeeType || uses.length === 0) return null;
  const expected = ctx.payeeType.toUpperCase();
  for (const u of uses) {
    const existing = (u.payeeType ?? '').toUpperCase();
    const existingId = u.payeeId ?? '';
    if (
      (expected === 'AGENT' && existing === 'VENDOR')
      || (expected === 'VENDOR' && existing === 'AGENT')
    ) {
      return `This UTR is already on a ${existing === 'AGENT' ? 'delivery agent' : 'shop'} payout${
        u.payeeName ? ` (${u.payeeName})` : ''
      }. Agent and shop must use separate UTRs or the shop will show “Received” incorrectly.`;
    }
    if (existing === expected && ctx.payeeId && existingId && ctx.payeeId !== existingId) {
      return `This UTR is already used for a different ${expected === 'AGENT' ? 'agent' : 'payee'} (${
        u.payeeName ?? 'other'
      }). Use one UTR per recipient.`;
    }
  }
  return null;
}

export function useTxnReferenceWarning(
  token: string | undefined,
  reference: string,
  excludeSettlementId?: string,
) {
  const [uses, setUses] = useState<TxnReferenceUse[]>([]);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const ref = reference.trim();
    if (!token || ref.length < 4) {
      setUses([]);
      setChecking(false);
      return;
    }
    let cancelled = false;
    setChecking(true);
    const timer = window.setTimeout(() => {
      void fetchTxnReferenceUses(token, ref, excludeSettlementId)
        .then((res) => {
          if (!cancelled) setUses(res.uses ?? []);
        })
        .catch(() => {
          if (!cancelled) setUses([]);
        })
        .finally(() => {
          if (!cancelled) setChecking(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [token, reference, excludeSettlementId]);

  return { uses, checking, active: uses.length > 0 };
}

export function TxnRefReuseNotice({
  uses,
  checking,
  linked,
  onLinkedChange,
  hardBlockMessage,
}: {
  uses: TxnReferenceUse[];
  checking: boolean;
  linked: boolean;
  onLinkedChange: (v: boolean) => void;
  hardBlockMessage?: string | null;
}) {
  if (checking) {
    return <p style={{ margin: '0.35rem 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>Checking UTR…</p>;
  }
  if (hardBlockMessage) {
    return (
      <div
        style={{
          marginTop: '0.45rem',
          padding: '0.45rem 0.55rem',
          borderRadius: 8,
          border: '1px solid #fca5a5',
          background: '#fef2f2',
          fontSize: '0.78rem',
          lineHeight: 1.35,
          color: '#991b1b',
        }}
      >
        <strong>Cannot use this UTR.</strong>
        <p style={{ margin: '0.35rem 0 0' }}>{hardBlockMessage}</p>
      </div>
    );
  }
  if (uses.length === 0) return null;
  return (
    <div
      style={{
        marginTop: '0.45rem',
        padding: '0.45rem 0.55rem',
        borderRadius: 8,
        border: '1px solid #fcd34d',
        background: '#fffbeb',
        fontSize: '0.78rem',
        lineHeight: 1.35,
      }}
    >
      <strong>This UTR is already on {uses.length} paid settlement{uses.length === 1 ? '' : 's'}.</strong>
      <ul style={{ margin: '0.35rem 0 0.35rem 1rem', padding: 0 }}>
        {uses.slice(0, 5).map((u) => (
          <li key={u.settlementId}>
            {u.payeeName ?? 'Payee'} · {u.payoutScopeHint ?? 'settlement'} · ₹
            {Number(u.netAmount ?? 0).toLocaleString('en-IN')}
          </li>
        ))}
      </ul>
      <p style={{ margin: 0 }}>
        Use one UTR only when a single bank transfer covers multiple settlements — link both in your books.
      </p>
      <label style={{ display: 'flex', gap: '0.35rem', marginTop: '0.4rem', alignItems: 'flex-start', cursor: 'pointer' }}>
        <input type="checkbox" checked={linked} onChange={(e) => onLinkedChange(e.target.checked)} />
        <span>I confirm this UTR intentionally covers more than one settlement</span>
      </label>
    </div>
  );
}