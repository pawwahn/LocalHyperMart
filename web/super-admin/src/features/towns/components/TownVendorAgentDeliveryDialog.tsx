import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Banner, Button, LoadingBlock } from '@/shared/ui';
import { LastChangeStrip } from '@/shared/audit/AdminHistoryPanel';
import {
  getVendorAgentDeliveryConfig,
  saveVendorAgentDeliveryConfig,
  type VendorAgentDeliveryConfig,
} from '../api/vendorAgentDeliveryApi';
import type { TownVm } from '../api/townsApi';

export type VendorAgentDeliveryHandle = {
  save: () => void;
  cancel: () => void;
  startEdit: () => void;
};

export type VendorAgentEmbeddedState = {
  busy: boolean;
  loading: boolean;
  editing: boolean;
};

type Props = {
  town: TownVm;
  token: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  embedded?: boolean;
  readOnly?: boolean;
  onEmbeddedState?: (state: VendorAgentEmbeddedState) => void;
  onOpenChangeLog?: () => void;
};

function money(n: number): string {
  return `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function OnOff({ on, onClick, disabled }: { on: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      style={on ? styles.switchOn : styles.switchOff}
      onClick={onClick}
    >
      <span style={on ? styles.knobOn : styles.knobOff} />
    </button>
  );
}

export const TownVendorAgentDeliveryDialog = forwardRef<VendorAgentDeliveryHandle, Props>(
  function TownVendorAgentDeliveryDialog(
    { town, token, onClose, onSaved, embedded, readOnly = false, onEmbeddedState, onOpenChangeLog },
    ref,
  ) {
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [savedNotice, setSavedNotice] = useState<string | null>(null);
    const [historyTick, setHistoryTick] = useState(0);
    const [editing, setEditing] = useState(false);
    const [cfg, setCfg] = useState<VendorAgentDeliveryConfig>({
      enabled: false,
      vendorAgentPayoutAmount: 0,
      hubPayoutAmount: 0,
    });
    const baselineRef = useRef<VendorAgentDeliveryConfig>(cfg);

    useEffect(() => {
      let cancelled = false;
      (async () => {
        setLoading(true);
        setError(null);
        setEditing(false);
        try {
          const data = await getVendorAgentDeliveryConfig(token, town.id);
          if (!cancelled) {
            setCfg(data);
            baselineRef.current = data;
          }
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load settings');
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [token, town.id]);

    useEffect(() => {
      if (!embedded || !onEmbeddedState) return;
      onEmbeddedState({ busy, loading, editing });
    }, [embedded, onEmbeddedState, busy, loading, editing]);

    function startEdit() {
      if (readOnly) return;
      baselineRef.current = { ...cfg };
      setEditing(true);
      setError(null);
      setSavedNotice(null);
    }

    function cancelEdit() {
      setCfg({ ...baselineRef.current });
      setEditing(false);
      setError(null);
    }

    async function onSave() {
      if (!editing) return;
      setBusy(true);
      setError(null);
      try {
        await saveVendorAgentDeliveryConfig(token, town.id, cfg);
        baselineRef.current = { ...cfg };
        setEditing(false);
        setSavedNotice('Saved.');
        setHistoryTick((n) => n + 1);
        onSaved(`Vendor-agent delivery updated for ${town.displayName}`);
        if (!embedded) onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save');
      } finally {
        setBusy(false);
      }
    }

    useImperativeHandle(
      ref,
      () => ({
        save: () => void onSave(),
        cancel: cancelEdit,
        startEdit,
      }),
      [cfg, editing, token, town.id, readOnly],
    );

    const content = loading ? (
      <LoadingBlock variant="panel" />
    ) : editing ? (
      <section style={styles.card} className="vendor-agent-delivery-card">
        <div style={styles.ruleHead}>
          <div>
            <span style={styles.ruleTitle}>Delivery by my agent</span>
            <p style={styles.ruleHint}>Vendor&apos;s rider delivers; payouts are per completed order.</p>
          </div>
          <OnOff
            on={cfg.enabled}
            disabled={readOnly}
            onClick={() => setCfg((c) => ({ ...c, enabled: !c.enabled }))}
          />
        </div>
        {cfg.enabled ? (
          <div className="vendor-agent-amount-grid" style={styles.amountGrid}>
            <label style={styles.moneyField}>
              <span style={styles.miniLabel}>Pay vendor&apos;s agent</span>
              <span style={styles.dealField}>
                <span style={styles.dealPrefix}>₹</span>
                <input
                  style={styles.dealInput}
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={cfg.vendorAgentPayoutAmount}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      vendorAgentPayoutAmount: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                />
              </span>
            </label>
            <label style={styles.moneyField}>
              <span style={styles.miniLabel}>Pay hub</span>
              <span style={styles.dealField}>
                <span style={styles.dealPrefix}>₹</span>
                <input
                  style={styles.dealInput}
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={cfg.hubPayoutAmount}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      hubPayoutAmount: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                />
              </span>
            </label>
          </div>
        ) : (
          <p style={styles.offHint}>Off — vendors cannot use shop riders for delivery in this town.</p>
        )}
      </section>
    ) : (
      <section style={styles.card} className="vendor-agent-delivery-card">
        <div style={styles.statusHero}>
          <div>
            <span style={styles.miniLabel}>Delivery by my agent</span>
            <strong style={styles.statusValue}>{cfg.enabled ? 'Enabled' : 'Disabled'}</strong>
          </div>
          <span style={cfg.enabled ? styles.pillOn : styles.pillOff}>{cfg.enabled ? 'On' : 'Off'}</span>
        </div>
        {cfg.enabled ? (
          <div className="vendor-agent-amount-grid" style={styles.readGrid}>
            <div style={styles.readCell}>
              <span style={styles.miniLabel}>Pay vendor&apos;s agent</span>
              <strong style={styles.readAmount}>{money(cfg.vendorAgentPayoutAmount)}</strong>
              <span style={styles.readPer}>per completed order</span>
            </div>
            <div style={styles.readCell}>
              <span style={styles.miniLabel}>Pay hub</span>
              <strong style={styles.readAmount}>{money(cfg.hubPayoutAmount)}</strong>
              <span style={styles.readPer}>per completed order</span>
            </div>
          </div>
        ) : (
          <p style={styles.offHint}>Vendors use hub delivery only until you enable this and set ₹ amounts.</p>
        )}
      </section>
    );

    const body = (
      <div
        style={embedded ? styles.embedded : styles.panel}
        className={embedded ? 'vendor-agent-delivery-embed' : undefined}
        role={embedded ? undefined : 'dialog'}
      >
        <style>{`
          .vendor-agent-delivery-embed {
            max-width: 42rem;
          }
          @media (min-width: 560px) {
            .vendor-agent-amount-grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 0.4rem;
            }
          }
        `}</style>
        {!embedded ? (
          <h2 style={styles.title}>Delivery by vendor agent — {town.displayName}</h2>
        ) : null}

        {error ? <Banner tone="danger">{error}</Banner> : null}
        {savedNotice ? <Banner tone="success">{savedNotice}</Banner> : null}

        {embedded && !editing && token ? (
          <LastChangeStrip
            token={token}
            screen="town-vendor-agent-delivery"
            townId={town.id}
            refreshTick={historyTick}
            onSeeAll={() => onOpenChangeLog?.()}
          />
        ) : null}

        {content}

        {!embedded ? (
          <div style={styles.actions}>
            {editing ? (
              <>
                <Button variant="ghost" onClick={cancelEdit} disabled={busy}>
                  Cancel
                </Button>
                <Button onClick={() => void onSave()} disabled={busy || loading || readOnly}>
                  {busy ? 'Saving…' : 'Save'}
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" onClick={onClose} disabled={busy}>
                  Close
                </Button>
                <Button onClick={startEdit} disabled={loading || readOnly}>
                  Edit
                </Button>
              </>
            )}
          </div>
        ) : null}
      </div>
    );

    if (embedded) return body;

    return createPortal(
      <div style={styles.backdrop} role="presentation" onClick={onClose}>
        <div onClick={(e) => e.stopPropagation()}>{body}</div>
      </div>,
      document.body,
    );
  },
);

const styles: Record<string, CSSProperties> = {
  backdrop: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.45)',
    display: 'grid',
    placeItems: 'center',
    zIndex: 9999,
    padding: '1rem',
  },
  panel: {
    background: 'var(--bg-elevated)',
    borderRadius: 'var(--radius-lg)',
    padding: '1.25rem',
    maxWidth: 420,
    width: '100%',
    display: 'grid',
    gap: '0.65rem',
  },
  title: { margin: 0, fontSize: '1.05rem', fontWeight: 800 },
  muted: { margin: 0, color: 'var(--text-muted)' },
  actions: { display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' },
  embedded: { display: 'grid', gap: '0.4rem' },
  card: {
    display: 'grid',
    gap: '0.4rem',
    padding: '0.55rem 0.6rem',
    border: '1px solid var(--border)',
    borderRadius: 10,
    background: 'var(--bg)',
    borderLeft: '3px solid color-mix(in srgb, var(--accent) 55%, var(--border))',
  },
  ruleHead: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '0.5rem',
  },
  ruleTitle: { fontSize: '0.82rem', fontWeight: 800 },
  ruleHint: { margin: '0.12rem 0 0', fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.3 },
  amountGrid: { display: 'grid', gap: '0.4rem' },
  moneyField: { display: 'grid', gap: '0.15rem', minWidth: 0 },
  miniLabel: { fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)' },
  dealField: {
    display: 'flex',
    alignItems: 'center',
    border: '1px solid var(--border)',
    borderRadius: 8,
    background: 'var(--bg-elevated)',
    overflow: 'hidden',
  },
  dealPrefix: { padding: '0 0.35rem', fontWeight: 800, color: 'var(--text-muted)', fontSize: '0.78rem' },
  dealInput: {
    border: 'none',
    background: 'transparent',
    width: '100%',
    minWidth: 0,
    padding: '0.36rem 0.4rem 0.36rem 0',
    fontWeight: 700,
    font: 'inherit',
  },
  offHint: { margin: 0, fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.35 },
  statusHero: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
  },
  statusValue: { display: 'block', fontSize: '0.95rem', fontWeight: 800, marginTop: '0.08rem' },
  pillOn: {
    fontSize: '0.65rem',
    fontWeight: 800,
    padding: '0.18rem 0.45rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
    color: 'var(--accent)',
  },
  pillOff: {
    fontSize: '0.65rem',
    fontWeight: 800,
    padding: '0.18rem 0.45rem',
    borderRadius: 999,
    background: 'var(--bg-elevated)',
    color: 'var(--text-muted)',
    border: '1px solid var(--border)',
  },
  readGrid: { display: 'grid', gap: '0.4rem' },
  readCell: {
    display: 'grid',
    gap: '0.1rem',
    padding: '0.35rem 0.45rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
  },
  readAmount: { fontSize: '0.95rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums' },
  readPer: { fontSize: '0.64rem', fontWeight: 600, color: 'var(--text-muted)' },
  switchOn: {
    width: 42,
    height: 24,
    borderRadius: 999,
    border: 'none',
    background: 'var(--accent)',
    position: 'relative',
    cursor: 'pointer',
    flexShrink: 0,
  },
  switchOff: {
    width: 42,
    height: 24,
    borderRadius: 999,
    border: 'none',
    background: 'var(--border)',
    position: 'relative',
    cursor: 'pointer',
    flexShrink: 0,
  },
  knobOn: { position: 'absolute', top: 3, right: 3, width: 18, height: 18, borderRadius: '50%', background: '#fff' },
  knobOff: { position: 'absolute', top: 3, left: 3, width: 18, height: 18, borderRadius: '50%', background: '#fff' },
};