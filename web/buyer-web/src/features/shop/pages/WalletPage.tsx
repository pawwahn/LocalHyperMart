import { useEffect, useState, type CSSProperties } from 'react';
import { PortalShell } from '@/shared/layout/PortalShell';
import { Banner, EmptyState, LoadingBlock } from '@/shared/ui';
import { useAuth } from '@/shared/auth/AuthContext';
import { useTown } from '@/shared/town/TownContext';
import { useShop } from '../hooks/useShop';
import { useWallet } from '../hooks/useWallet';
import { confirmOnlinePaymentResilient, initiateWalletLoad, type WalletTransactionDto } from '../api/shopApi';
import { getPublicPlatformSettings } from '@/features/auth/api/platformSettingsApi';
import { CheckoutDismissedError, openRazorpayCheckout } from '../lib/razorpayCheckout';

function money(n: number): string {
  return `₹${n.toFixed(2)}`;
}

function formatDay(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  } catch {
    return iso;
  }
}

function shortTitle(tx: WalletTransactionDto): string {
  const ref = (tx.referenceType ?? '').toUpperCase();
  if (ref === 'ORDER_CHECKOUT') return 'Checkout';
  if (ref === 'ORDER_ITEM_CANCEL') return 'Cancelled';
  if (ref === 'ORDER_ITEM_RESTORE') return 'Restored';
  if (ref === 'SCRATCH_CARD') return 'Scratch card';
  if (ref === 'WALLET_LOAD') return 'Top-up';
  if (ref === 'ORDER_CHECKOUT_REFUND') return 'Refund';

  const raw = (tx.title ?? tx.note ?? '').trim().toLowerCase();
  if (raw.includes('checkout')) return 'Checkout';
  if (raw.includes('cancelled') || raw.includes('canceled')) return 'Cancelled';
  if (raw.includes('restored') || raw.includes('backfill')) return 'Restored';
  if (raw.includes('scratch')) return 'Scratch card';
  if (raw === 'test') return 'Test';
  return tx.type === 'CREDIT' ? 'Credit' : 'Used';
}

function rowLabel(tx: WalletTransactionDto): string {
  const parts = [shortTitle(tx)];
  if (tx.orderNumber) parts.push(tx.orderNumber);
  const day = formatDay(tx.createdAt);
  if (day) parts.push(day);
  return parts.join(' · ');
}

const TOP_UP_AMOUNTS = [100, 250, 500, 1000];

export function WalletPage() {
  const { session } = useAuth();
  const { townId } = useTown();
  const { cart } = useShop();
  const { balance, transactions, hasMore, loading, loadingMore, error, reload, loadMore } =
    useWallet();
  const [topUpBusy, setTopUpBusy] = useState(false);
  const [topUpError, setTopUpError] = useState<string | null>(null);
  const [walletTopUpEnabled, setWalletTopUpEnabled] = useState(true);

  // Always refresh when opening Wallet so balance matches recent cancel credits.
  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    let cancelled = false;
    void getPublicPlatformSettings()
      .then((s) => {
        if (!cancelled) setWalletTopUpEnabled(s.buyerWalletTopUpEnabled);
      })
      .catch(() => {
        if (!cancelled) setWalletTopUpEnabled(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <PortalShell
      title="Wallet"
      onRefresh={() => void reload()}
      cartCount={cart?.itemCount ?? 0}
      cartTotalLabel={cart?.payableLabel}
      showDeliveryBanner={false}
    >
      {error && balance <= 0 && loading ? <Banner tone="danger">{error}</Banner> : null}
      {error && !loading ? (
        <Banner tone="warning">Couldn’t refresh fully. Showing last balance.</Banner>
      ) : null}

      <div style={styles.balance}>
        <p style={styles.balanceLabel}>Store credit</p>
        {loading && transactions.length === 0 ? (
          <LoadingBlock variant="wallet" label="Loading wallet…" />
        ) : (
          <p style={styles.balanceAmount}>{money(balance)}</p>
        )}
      </div>

      {session?.accessToken && townId && walletTopUpEnabled ? (
        <div style={styles.topUp}>
          <p style={styles.topUpTitle}>Add money</p>
          <p style={styles.topUpHint}>Use wallet credit at checkout on grocery, InstaAssist, driver hire, and more.</p>
          {topUpError ? <p style={styles.topUpErr}>{topUpError}</p> : null}
          <div style={styles.chips}>
            {TOP_UP_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                disabled={topUpBusy}
                style={styles.chip}
                onClick={() => {
                  const token = session.accessToken;
                  if (!token || !townId) return;
                  setTopUpBusy(true);
                  setTopUpError(null);
                  void initiateWalletLoad(token, { townId, amount: amt, gateway: 'RAZORPAY' })
                    .then(async (payInfo) => {
                      const checkout = payInfo.checkout;
                      if (!checkout?.gatewayOrderId || !checkout.keyId) {
                        throw new Error('Online payment is not available right now.');
                      }
                      const paid = await openRazorpayCheckout(
                        {
                          keyId: checkout.keyId,
                          gatewayOrderId: checkout.gatewayOrderId,
                          amountPaise: checkout.amountPaise ?? amt * 100,
                          currency: checkout.currency ?? 'INR',
                          name: checkout.name ?? 'KoyaKart',
                          description: checkout.description ?? `Wallet top-up ₹${amt}`,
                        },
                        { contact: session.phone },
                      );
                      await confirmOnlinePaymentResilient(token, {
                        gateway: 'RAZORPAY',
                        gatewayOrderId: checkout.gatewayOrderId,
                        razorpayOrderId: paid.razorpayOrderId,
                        razorpayPaymentId: paid.razorpayPaymentId,
                        razorpaySignature: paid.razorpaySignature,
                      });
                      await reload();
                    })
                    .catch((e) => {
                      if (!(e instanceof CheckoutDismissedError)) {
                        setTopUpError(e instanceof Error ? e.message : 'Top-up failed');
                      }
                    })
                    .finally(() => setTopUpBusy(false));
                }}
              >
                +₹{amt}
              </button>
            ))}
          </div>
        </div>
      ) : session?.accessToken && walletTopUpEnabled && !townId ? (
        <Banner tone="warning">Choose your town to add money to the wallet.</Banner>
      ) : null}

      {loading && transactions.length === 0 ? (
        <LoadingBlock variant="wallet" label="Loading wallet…" />
      ) : transactions.length === 0 ? (
        <EmptyState title="No activity yet" description="Credits and checkout usage show up here." />
      ) : (
        <>
          <div style={styles.list}>
            {transactions.map((tx, index) => {
              const credit = (tx.type ?? '').toUpperCase() === 'CREDIT';
              return (
                <div
                  key={tx.id}
                  style={{
                    ...styles.row,
                    borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                  }}
                >
                  <p style={styles.label} title={tx.orderNumber ?? undefined}>
                    {rowLabel(tx)}
                  </p>
                  <p style={credit ? styles.credit : styles.debit}>
                    {credit ? '+' : '−'}
                    {money(Number(tx.amount ?? 0))}
                  </p>
                </div>
              );
            })}
          </div>
          {hasMore ? (
            <button
              type="button"
              style={styles.moreBtn}
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore ? 'Loading…' : 'More'}
            </button>
          ) : null}
        </>
      )}
    </PortalShell>
  );
}

const styles: Record<string, CSSProperties> = {
  balance: {
    padding: '0.35rem 0 0.85rem',
  },
  balanceLabel: {
    margin: 0,
    fontSize: '0.72rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  balanceAmount: {
    margin: '0.1rem 0 0',
    fontFamily: 'var(--font-display)',
    fontSize: '1.6rem',
    fontWeight: 800,
    color: 'var(--text)',
    letterSpacing: '-0.02em',
    lineHeight: 1.1,
  },
  list: {
    borderTop: '1px solid var(--border)',
  },
  row: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: '0.75rem',
    padding: '0.55rem 0',
  },
  label: {
    margin: 0,
    minWidth: 0,
    color: 'var(--text)',
    fontSize: '0.86rem',
    fontWeight: 600,
    lineHeight: 1.35,
  },
  credit: { margin: 0, fontWeight: 800, color: 'var(--accent)', fontSize: '0.9rem', flexShrink: 0 },
  debit: { margin: 0, fontWeight: 800, color: 'var(--text)', fontSize: '0.9rem', flexShrink: 0 },
  moreBtn: {
    marginTop: '0.35rem',
    border: 'none',
    background: 'transparent',
    color: 'var(--accent-hover)',
    padding: '0.4rem 0',
    fontWeight: 700,
    fontSize: '0.82rem',
    cursor: 'pointer',
  },
  topUp: {
    marginBottom: '0.85rem',
    padding: '0.55rem',
    borderRadius: 14,
    border: '1px solid var(--border)',
    display: 'grid',
    gap: '0.4rem',
  },
  topUpTitle: { margin: 0, fontSize: '0.86rem', fontWeight: 800 },
  topUpHint: { margin: 0, fontSize: '0.72rem', lineHeight: 1.4, color: 'var(--text-muted)' },
  topUpErr: { margin: 0, fontSize: '0.72rem', color: '#b91c1c', fontWeight: 600 },
  chips: { display: 'flex', flexWrap: 'wrap', gap: '0.4rem' },
  chip: {
    padding: '0.45rem 0.7rem',
    borderRadius: 999,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    fontWeight: 800,
    fontSize: '0.8rem',
    cursor: 'pointer',
  },
};
