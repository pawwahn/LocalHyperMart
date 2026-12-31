import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ApiError } from '@/shared/api/http';
import { APP_NAME } from '@hlm-brand';
import { Banner, Button, Toast, LoadingBlock } from '@/shared/ui';
import { AdminHistoryPanel, LastChangeStrip } from '@/shared/audit/AdminHistoryPanel';
import {
  getTownPayoutConfig,
  saveTownPayoutConfig,
  type PayoutPartyConfig,
  type PerOrderIncentive,
  type TownPayoutConfig,
  type FranchiseTerms,
  istMonthStartIso,
} from '../api/payoutApi';
import type { TownVm } from '../api/townsApi';

export type HubPaySettingsHandle = {
  save: () => void;
  startEdit: () => void;
  cancel: () => void;
};

export type HubPayEmbeddedState = {
  busy: boolean;
  loading: boolean;
  panel: 'edit' | 'log';
  editing: boolean;
};

type Props = {
  town: TownVm;
  token: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  /** Render inside Town Settings (no modal shell). */
  embedded?: boolean;
  onEmbeddedState?: (state: HubPayEmbeddedState) => void;
  onOpenChangeLog?: () => void;
};

function money(n: number): string {
  return `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function cadenceWord(c: string): string {
  switch (c) {
    case 'QUARTERLY':
      return 'every 3 months';
    case 'YEARLY':
      return 'once a year';
    case 'LIFETIME':
      return 'once forever';
    default:
      return 'every month';
  }
}

function syncHubEnabled(party: PayoutPartyConfig): PayoutPartyConfig {
  const franchiseOn = Boolean(party.franchise?.enabled);
  const allowanceOn = Boolean(party.hubAllowance?.enabled);
  const perOrderOn = Boolean(party.perOrder?.enabled);
  return { ...party, enabled: franchiseOn || allowanceOn || perOrderOn };
}

function offRetainers(party: PayoutPartyConfig): PayoutPartyConfig {
  return {
    ...party,
    perDay: { ...party.perDay, enabled: false },
    perMonth: { ...party.perMonth, enabled: false },
    slabs: { ...party.slabs, enabled: false },
  };
}

function perOrderUnit(p: PerOrderIncentive): number {
  if (!p.enabled) return 0;
  return Math.max(0, p.completedOrderAmount) + Math.max(0, p.pickupAmount) + Math.max(0, p.lastMileAmount);
}

function clonePayoutConfig(cfg: TownPayoutConfig): TownPayoutConfig {
  return structuredClone(cfg);
}

/** Month input showed a default while state stayed null — persist billing start on load/save. */
function ensureHubFranchiseBillingStart(party: PayoutPartyConfig): PayoutPartyConfig {
  const fr = party.franchise;
  if (!fr?.enabled) return party;
  if (fr.effectiveFrom?.trim()) return party;
  return { ...party, franchise: { ...fr, effectiveFrom: istMonthStartIso() } };
}

function ensureHubAllowanceBillingStart(party: PayoutPartyConfig): PayoutPartyConfig {
  const ha = party.hubAllowance;
  if (!ha?.enabled) return party;
  if (ha.effectiveFrom?.trim()) return party;
  return { ...party, hubAllowance: { ...ha, effectiveFrom: istMonthStartIso() } };
}

function withHubBillingDefaults(cfg: TownPayoutConfig): TownPayoutConfig {
  let hub = ensureHubFranchiseBillingStart(cfg.hub);
  hub = ensureHubAllowanceBillingStart(hub);
  return { ...cfg, hub };
}

function cadenceShort(c: string): string {
  switch (c) {
    case 'QUARTERLY':
      return 'Every 3 months';
    case 'YEARLY':
      return 'Once a year';
    case 'LIFETIME':
      return 'Once forever';
    default:
      return 'Every month';
  }
}

function HubPayReadOnlyView({ cfg }: { cfg: TownPayoutConfig }) {
  const fee = cfg.hub.franchise;
  const allowance = cfg.hub.hubAllowance;
  const agentOn = cfg.agent.enabled && cfg.agent.perOrder.enabled;
  const anyHubPay =
    Boolean(fee?.enabled) || Boolean(allowance?.enabled) || (cfg.hub.perOrder.enabled);

  return (
    <div className="hub-pay-readonly" style={styles.readonlyGrid}>
      <section style={styles.card} className="hub-pay-card">
        <h3 style={styles.sectionTitle}>Hub</h3>
        <dl style={styles.viewList}>
          {!anyHubPay ? (
            <div style={styles.viewRow}>
              <dt style={styles.viewLabel}>Model</dt>
              <dd style={styles.viewValue}>Off</dd>
            </div>
          ) : null}
          {fee?.enabled ? (
            <>
              <div style={styles.viewRow}>
                <dt style={styles.viewLabel}>How often hub pays us</dt>
                <dd style={styles.viewValue}>{cadenceShort(fee.cadence ?? 'MONTHLY')}</dd>
              </div>
              <div style={styles.viewRow}>
                <dt style={styles.viewLabel}>Hub pays ₹</dt>
                <dd style={styles.viewValue}>{money(fee.amount)}</dd>
              </div>
            </>
          ) : null}
          {allowance?.enabled ? (
            <>
              <div style={styles.viewRow}>
                <dt style={styles.viewLabel}>How often we pay hub</dt>
                <dd style={styles.viewValue}>{cadenceShort(allowance.cadence ?? 'MONTHLY')}</dd>
              </div>
              <div style={styles.viewRow}>
                <dt style={styles.viewLabel}>We pay hub ₹</dt>
                <dd style={styles.viewValue}>{money(allowance.amount)}</dd>
              </div>
            </>
          ) : null}
          {cfg.hub.perOrder.enabled ? (
            <>
              <div style={styles.viewRow}>
                <dt style={styles.viewLabel}>To customer</dt>
                <dd style={styles.viewValue}>{money(cfg.hub.perOrder.completedOrderAmount)}</dd>
              </div>
              <div style={styles.viewRow}>
                <dt style={styles.viewLabel}>Vendor → hub</dt>
                <dd style={styles.viewValue}>{money(cfg.hub.perOrder.pickupAmount)}</dd>
              </div>
              <div style={styles.viewRow}>
                <dt style={styles.viewLabel}>Return → shop</dt>
                <dd style={styles.viewValue}>{money(cfg.hub.perOrder.lastMileAmount)}</dd>
              </div>
            </>
          ) : null}
        </dl>
      </section>
      <section style={styles.card} className="hub-pay-card">
        <h3 style={styles.sectionTitle}>Agent</h3>
        <dl style={styles.viewList}>
          <div style={styles.viewRow}>
            <dt style={styles.viewLabel}>Payouts from KoyaKart</dt>
            <dd style={styles.viewValue}>{agentOn ? 'On' : 'Off'}</dd>
          </div>
          {agentOn ? (
            <>
              <div style={styles.viewRow}>
                <dt style={styles.viewLabel}>To customer</dt>
                <dd style={styles.viewValue}>{money(cfg.agent.perOrder.completedOrderAmount)}</dd>
              </div>
              <div style={styles.viewRow}>
                <dt style={styles.viewLabel}>Vendor → hub</dt>
                <dd style={styles.viewValue}>{money(cfg.agent.perOrder.pickupAmount)}</dd>
              </div>
              <div style={styles.viewRow}>
                <dt style={styles.viewLabel}>Return → shop</dt>
                <dd style={styles.viewValue}>{money(cfg.agent.perOrder.lastMileAmount)}</dd>
              </div>
            </>
          ) : (
            <p style={styles.hint}>Off — agents get ₹0 from Payouts.</p>
          )}
          <div style={styles.viewRow}>
            <dt style={styles.viewLabel}>Hub can edit agent ₹</dt>
            <dd style={styles.viewValue}>{cfg.townAdminCanEditAgentRates ? 'On' : 'Off'}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

export const TownIncentiveDialog = forwardRef<HubPaySettingsHandle, Props>(function TownIncentiveDialog(
  { town, token, onClose, onSaved, embedded, onEmbeddedState, onOpenChangeLog: _onOpenChangeLog },
  ref,
) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cfg, setCfg] = useState<TownPayoutConfig | null>(null);
  const [previewOrders, setPreviewOrders] = useState('40');
  const [historyTick, setHistoryTick] = useState(0);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'info'; brandName?: string } | null>(
    null,
  );
  const [panel, setPanel] = useState<'edit' | 'log'>('edit');
  const [editing, setEditing] = useState(false);
  const baselineRef = useRef<TownPayoutConfig | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setEditing(false);
    void getTownPayoutConfig(token, town.id)
      .then((data) => {
        if (!cancelled) {
          const normalized = withHubBillingDefaults(data);
          setCfg(normalized);
          baselineRef.current = clonePayoutConfig(normalized);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to load pay rules');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, town.id]);

  useEffect(() => {
    if (embedded) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onClose();
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [busy, onClose, embedded]);

  useEffect(() => {
    if (!embedded || !onEmbeddedState) return;
    onEmbeddedState({ busy, loading, panel, editing });
  }, [embedded, onEmbeddedState, busy, loading, panel, editing]);

  const cancelEdit = useCallback(() => {
    if (baselineRef.current) {
      setCfg(clonePayoutConfig(baselineRef.current));
    }
    setEditing(false);
    setError(null);
  }, []);

  const startEdit = useCallback(() => {
    if (cfg) {
      baselineRef.current = clonePayoutConfig(cfg);
    }
    setPanel('edit');
    setEditing(true);
    setError(null);
  }, [cfg]);

  const n = Math.max(0, Number(previewOrders) || 0);
  const math = useMemo(() => {
    if (!cfg) return null;
    const hubUnit = cfg.hub.enabled && cfg.hub.perOrder.enabled ? perOrderUnit(cfg.hub.perOrder) : 0;
    const agentUnit = cfg.agent.enabled && cfg.agent.perOrder.enabled ? perOrderUnit(cfg.agent.perOrder) : 0;
    const rent = cfg.hub.franchise?.enabled ? Math.max(0, cfg.hub.franchise.amount) : 0;
    const allowance = cfg.hub.hubAllowance?.enabled ? Math.max(0, cfg.hub.hubAllowance.amount) : 0;
    return {
      rent,
      allowance,
      allowanceCadence: cfg.hub.hubAllowance?.cadence ?? 'MONTHLY',
      cadence: cfg.hub.franchise?.cadence ?? 'MONTHLY',
      hubUnit,
      agentUnit,
      hubPay: n * hubUnit + allowance,
      hubOrderPay: n * hubUnit,
      agentPay: n * agentUnit,
    };
  }, [cfg, n]);

  function patch(side: 'agent' | 'hub', next: PayoutPartyConfig) {
    setCfg((prev) => (prev ? { ...prev, [side]: offRetainers(next) } : prev));
  }

  const onSave = useCallback(async () => {
    if (!cfg || !editing) return;
    setBusy(true);
    setError(null);
    try {
      const payload = withHubBillingDefaults({
        ...cfg,
        hub: syncHubEnabled(offRetainers(cfg.hub)),
        agent: offRetainers(cfg.agent),
      });
      await saveTownPayoutConfig(token, town.id, payload);
      setSavedNotice(null);
      setToast({ message: 'Saved successfully', tone: 'success', brandName: APP_NAME });
      setHistoryTick((n) => n + 1);
      baselineRef.current = clonePayoutConfig(payload);
      setEditing(false);
      if (!embedded) {
        setPanel('log');
      }
      onSaved(`Pay rules saved for ${town.displayName}`);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }, [cfg, editing, embedded, onSaved, token, town.id]);

  useImperativeHandle(
    ref,
    () => ({
      save: () => void onSave(),
      startEdit,
      cancel: cancelEdit,
    }),
    [cancelEdit, onSave, startEdit],
  );

  function openChangeLog() {
    if (editing) {
      cancelEdit();
    }
    setPanel('log');
  }

  function openPayRules() {
    if (editing) {
      cancelEdit();
    }
    setPanel('edit');
  }

  const inner = (
      <div
        role={embedded ? undefined : 'dialog'}
        aria-modal={embedded ? undefined : true}
        aria-labelledby="town-pay-title"
        style={embedded ? styles.embedded : styles.dialog}
        onMouseDown={embedded ? undefined : (e) => e.stopPropagation()}
      >
        <style>{`
          @media (max-width: 640px) {
            .pay-row3, .pay-math-grid { grid-template-columns: 1fr 1fr !important; }
            .hub-cadence-amount-row {
              grid-template-columns: 1fr 1fr !important;
            }
          }
          .hub-cadence-pill-row {
            display: grid !important;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 3px;
            flex-wrap: nowrap;
          }
          .hub-cadence-pill-row button {
            padding: 0.2rem 0.15rem !important;
            font-size: 0.64rem !important;
            min-width: 0;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .hub-pay-embedded-body .hub-pay-card {
            padding: 0.45rem 0.55rem;
          }
          .hub-pay-embedded-body .hub-pay-math {
            padding: 0.45rem 0.55rem;
          }
          .hub-pay-rules-grid {
            display: grid;
            gap: 0.4rem;
            grid-template-columns: 1fr;
          }
          @media (min-width: 640px) {
            .hub-pay-rules-grid {
              grid-template-columns: repeat(2, minmax(0, 1fr));
            }
            .hub-pay-rule--wide {
              grid-column: 1 / -1;
            }
          }
          @media (min-width: 720px) {
            .hub-pay-embedded-grid {
              display: grid;
              grid-template-columns: minmax(0, 1.15fr) minmax(12rem, 0.85fr);
              gap: 0.45rem;
              align-items: start;
            }
            .hub-pay-embedded-grid .hub-pay-math {
              grid-column: 1 / -1;
            }
            .hub-pay-embedded-grid .hub-pay-readonly {
              grid-column: 1 / -1;
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 0.4rem;
            }
            .hub-pay-card--agent {
              position: sticky;
              top: 0;
            }
          }
        `}</style>
        {!embedded ? (
          <div style={styles.head}>
            <div>
              <h2 id="town-pay-title" style={styles.title}>
                Hub & agent pay · {town.displayName}
              </h2>
              <p style={styles.sub}>Rules only. Cash is marked on Payouts → Hub / Agent.</p>
            </div>
            <div style={styles.headRight}>
              <div style={styles.viewTabs}>
                <button
                  type="button"
                  style={panel === 'edit' ? styles.viewTabActive : styles.viewTab}
                  onClick={() => openPayRules()}
                >
                  Pay rules
                </button>
                <button
                  type="button"
                  style={panel === 'log' ? styles.viewTabActive : styles.viewTab}
                  onClick={() => openChangeLog()}
                >
                  Change log
                </button>
              </div>
              <button type="button" style={styles.close} onClick={onClose} aria-label="Close">
                ✕
              </button>
            </div>
          </div>
        ) : (
          <div style={styles.embedHead}>
            <p style={styles.subEmbed}>Rules only. Cash is marked on Payouts → Hub / Agent.</p>
            <div style={styles.viewTabs}>
              <button
                type="button"
                style={panel === 'edit' ? styles.viewTabActive : styles.viewTab}
                onClick={() => openPayRules()}
              >
                Pay rules
              </button>
              <button
                type="button"
                style={panel === 'log' ? styles.viewTabActive : styles.viewTab}
                onClick={() => openChangeLog()}
              >
                Change log
              </button>
            </div>
          </div>
        )}

        {error ? <Banner tone="danger">{error}</Banner> : null}
        {savedNotice ? <Banner tone="success">{savedNotice}</Banner> : null}
        {panel === 'edit' && token && !editing ? (
          <div style={{ padding: embedded ? 0 : '0 0.85rem' }}>
            <LastChangeStrip
              token={token}
              screen="town-incentives"
              townId={town.id}
              refreshTick={historyTick}
              onSeeAll={() => openChangeLog()}
            />
          </div>
        ) : null}

        {panel === 'edit' ? (
        <>
        <div style={embedded ? styles.bodyEmbedded : styles.body} className={embedded ? 'hub-pay-embedded-body' : undefined}>
          {loading || !cfg ? (
            <LoadingBlock variant="panel" />
          ) : (
            <div className={embedded ? 'hub-pay-embedded-grid' : undefined}>
              {editing ? (
                <>
                  <HubCard party={cfg.hub} onChange={(next) => patch('hub', next)} />
                  <AgentCard
                    party={cfg.agent}
                    townAdminCanEdit={cfg.townAdminCanEditAgentRates}
                    onChange={(next) => patch('agent', next)}
                    onToggleTownAdmin={() =>
                      setCfg((prev) =>
                        prev ? { ...prev, townAdminCanEditAgentRates: !prev.townAdminCanEditAgentRates } : prev,
                      )
                    }
                  />
                </>
              ) : (
                <HubPayReadOnlyView cfg={cfg} />
              )}

              <section style={styles.math} className="hub-pay-math">
                <div style={styles.mathHead}>
                  <strong style={styles.blockTitle}>If {n} orders are delivered</strong>
                  <label style={styles.ordersLabel}>
                    Orders
                    <input
                      style={styles.ordersInput}
                      inputMode="numeric"
                      value={previewOrders}
                      disabled={!editing}
                      onChange={(e) => setPreviewOrders(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                    />
                  </label>
                </div>
                {math ? (
                  <div className="pay-math-grid" style={styles.mathGrid}>
                    <div>
                      <span style={styles.mathLabel}>Hub pays us</span>
                      <strong style={styles.mathValue}>
                        {math.rent > 0 ? `${money(math.rent)} ${cadenceWord(math.cadence)}` : '—'}
                      </strong>
                    </div>
                    <div>
                      <span style={styles.mathLabel}>We pay hub (fixed)</span>
                      <strong style={styles.mathValue}>
                        {math.allowance > 0
                          ? `${money(math.allowance)} ${cadenceWord(math.allowanceCadence)}`
                          : '—'}
                      </strong>
                    </div>
                    <div>
                      <span style={styles.mathLabel}>We pay hub (per order)</span>
                      <strong style={styles.mathValue}>
                        {math.hubUnit > 0
                          ? `${n} × ${money(math.hubUnit)} = ${money(math.hubOrderPay)}`
                          : math.hubPay > 0
                            ? money(math.hubPay)
                            : '—'}
                      </strong>
                    </div>
                    <div>
                      <span style={styles.mathLabel}>We pay agents</span>
                      <strong style={styles.mathValue}>
                        {math.agentUnit > 0 ? `${n} × ${money(math.agentUnit)} = ${money(math.agentPay)}` : '—'}
                      </strong>
                    </div>
                  </div>
                ) : null}
                <p style={styles.hint}>
                  Cancelled / not delivered = ₹0. Same order is never paid twice to the same hub or agent.
                </p>
              </section>
            </div>
          )}
        </div>

        {!embedded ? (
          <div style={styles.footer}>
            {editing ? (
              <>
                <Button variant="ghost" disabled={busy} onClick={cancelEdit}>
                  Cancel
                </Button>
                <Button disabled={busy || !cfg} onClick={() => void onSave()}>
                  {busy ? 'Saving…' : 'Save'}
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" disabled={busy} onClick={onClose}>
                  Close
                </Button>
                <Button disabled={loading || !cfg} onClick={startEdit}>
                  Edit
                </Button>
              </>
            )}
          </div>
        ) : null}
        </>
        ) : token ? (
          <div style={{ padding: embedded ? 0 : '0 0.85rem 0.75rem', display: 'grid' }}>
            <AdminHistoryPanel
              token={token}
              screen="town-incentives"
              townId={town.id}
              title="Change log"
              embedded
              compact
              inlineScroll={!embedded}
              tall={!embedded}
              refreshTick={historyTick}
            />
          </div>
        ) : null}
      </div>
  );

  const toastUi = (
    <Toast
      open={Boolean(toast)}
      message={toast?.message ?? ''}
      brandName={toast?.brandName}
      tone={toast?.tone ?? 'success'}
      placement="center"
      onClose={() => setToast(null)}
    />
  );

  if (embedded) {
    return (
      <>
        {inner}
        {toastUi}
      </>
    );
  }

  return createPortal(
    <>
      <div
        style={styles.overlay}
        role="presentation"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !busy) onClose();
        }}
      >
        {inner}
      </div>
      {toastUi}
    </>,
    document.body,
  );
});

function CadenceFields({
  terms,
  amountLabel,
  onChange,
}: {
  terms: FranchiseTerms;
  amountLabel: string;
  onChange: (next: FranchiseTerms) => void;
}) {
  return (
    <div style={styles.cadenceRowStack}>
      <div className="hub-cadence-pills" style={styles.cadencePills}>
        <span style={styles.miniLabel}>Cadence</span>
        <PillRow
          className="hub-cadence-pill-row"
          value={terms.cadence}
          options={[
            { id: 'MONTHLY', label: 'Month' },
            { id: 'QUARTERLY', label: '3 mo' },
            { id: 'YEARLY', label: 'Year' },
            { id: 'LIFETIME', label: 'Once' },
          ]}
          onChange={(cadence) =>
            onChange({ ...terms, enabled: true, cadence: cadence as FranchiseTerms['cadence'] })
          }
        />
      </div>
      <div className="hub-cadence-amount-row" style={styles.cadenceAmountRow}>
        <Money label={amountLabel} value={terms.amount} onChange={(n) => onChange({ ...terms, enabled: true, amount: n })} />
        <label style={styles.monthFieldCompact}>
          <span style={styles.miniLabel}>Billing from</span>
          <input
            type="month"
            value={(terms.effectiveFrom ?? istMonthStartIso()).slice(0, 7)}
            onChange={(e) => {
              const ym = e.target.value;
              onChange({ ...terms, enabled: true, effectiveFrom: ym ? `${ym}-01` : null });
            }}
            style={styles.monthInputCompact}
          />
        </label>
      </div>
    </div>
  );
}

function HubRuleBlock({
  title,
  hint,
  accent,
  enabled,
  onToggle,
  wide,
  children,
}: {
  title: string;
  hint?: string;
  accent: string;
  enabled: boolean;
  onToggle: () => void;
  wide?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={wide ? 'hub-pay-rule--wide' : undefined}
      style={{
        ...styles.hubRule,
        borderLeftColor: accent,
        background: enabled
          ? `color-mix(in srgb, ${accent} 6%, var(--bg-elevated))`
          : 'var(--bg-elevated)',
      }}
    >
      <div style={styles.hubRuleHead}>
        <div style={styles.hubRuleTitles}>
          <span style={styles.hubRuleTitle}>{title}</span>
          {hint ? <span style={styles.hubRuleHint}>{hint}</span> : null}
        </div>
        <OnOff on={enabled} onClick={onToggle} />
      </div>
      {enabled ? <div style={styles.hubRuleBody}>{children}</div> : null}
    </div>
  );
}

function HubCard({
  party,
  onChange,
}: {
  party: PayoutPartyConfig;
  onChange: (next: PayoutPartyConfig) => void;
}) {
  const fee = party.franchise ?? { enabled: false, cadence: 'MONTHLY' as const, amount: 0 };
  const allowance = party.hubAllowance ?? { enabled: false, cadence: 'MONTHLY' as const, amount: 0 };
  const perOrderOn = party.perOrder.enabled;

  const patch = (next: PayoutPartyConfig) => onChange(syncHubEnabled(next));

  return (
    <section style={styles.card} className="hub-pay-card hub-pay-card--hub">
      <div style={styles.hubCardHead}>
        <h3 style={styles.sectionTitle}>Hub</h3>
        <span style={styles.hubCardLegend}>
          <span style={styles.legendIn}>In</span>
          <span style={styles.legendOut}>Out</span>
          <span style={styles.legendTrip}>Per trip</span>
        </span>
      </div>

      <div className="hub-pay-rules-grid">
        <HubRuleBlock
          title="Hub pays us"
          hint="Franchise fee we collect"
          accent="#d97706"
          enabled={fee.enabled}
          onToggle={() => {
            const on = !fee.enabled;
            const effectiveFrom =
              on && !fee.enabled ? istMonthStartIso() : on ? (fee.effectiveFrom ?? null) : null;
            patch({
              ...party,
              franchise: { ...fee, enabled: on, effectiveFrom: on ? effectiveFrom : null },
            });
          }}
        >
          <CadenceFields
            terms={fee}
            amountLabel="Hub pays"
            onChange={(franchise) => patch({ ...party, franchise })}
          />
        </HubRuleBlock>

        <HubRuleBlock
          title="We pay hub"
          hint="Fixed allowance"
          accent="#059669"
          enabled={allowance.enabled}
          onToggle={() => {
            const on = !allowance.enabled;
            const effectiveFrom =
              on && !allowance.enabled ? istMonthStartIso() : on ? (allowance.effectiveFrom ?? null) : null;
            patch({
              ...party,
              hubAllowance: { ...allowance, enabled: on, effectiveFrom: on ? effectiveFrom : null },
            });
          }}
        >
          <CadenceFields
            terms={allowance}
            amountLabel="We pay"
            onChange={(hubAllowance) => patch({ ...party, hubAllowance })}
          />
        </HubRuleBlock>

        <HubRuleBlock
          title="Per completed order"
          hint="Trip / delivery commission"
          accent="#2563eb"
          enabled={perOrderOn}
          wide
          onToggle={() => patch({ ...party, perOrder: { ...party.perOrder, enabled: !perOrderOn } })}
        >
          <PerOrderRow
            value={party.perOrder}
            onChange={(perOrder) => patch({ ...party, perOrder: { ...perOrder, enabled: true } })}
          />
        </HubRuleBlock>
      </div>
    </section>
  );
}

function AgentCard({
  party,
  townAdminCanEdit,
  onChange,
  onToggleTownAdmin,
}: {
  party: PayoutPartyConfig;
  townAdminCanEdit: boolean;
  onChange: (next: PayoutPartyConfig) => void;
  onToggleTownAdmin: () => void;
}) {
  const on = party.enabled && party.perOrder.enabled;
  return (
    <section style={styles.card} className="hub-pay-card hub-pay-card--agent">
      <div style={styles.switchRow}>
        <h3 style={styles.sectionTitle}>Agent</h3>
        <OnOff
          on={on}
          onClick={() =>
            onChange({
              ...party,
              enabled: !on,
              perOrder: { ...party.perOrder, enabled: !on },
            })
          }
        />
      </div>
      {on ? (
        <PerOrderRow
          value={party.perOrder}
          onChange={(perOrder) => onChange({ ...party, enabled: true, perOrder: { ...perOrder, enabled: true } })}
        />
      ) : (
        <p style={styles.hint}>Off — agents get ₹0 from Payouts.</p>
      )}
      <div style={styles.switchRow}>
        <span style={styles.hint}>Hub can edit agent ₹ only</span>
        <OnOff on={townAdminCanEdit} onClick={onToggleTownAdmin} />
      </div>
    </section>
  );
}

function PerOrderRow({
  value,
  onChange,
}: {
  value: PerOrderIncentive;
  onChange: (v: PerOrderIncentive) => void;
}) {
  return (
    <div className="pay-row3" style={styles.row3}>
      <Money
        label="To customer"
        value={value.completedOrderAmount}
        onChange={(n) => onChange({ ...value, completedOrderAmount: n })}
      />
      <Money
        label="Vendor → hub"
        value={value.pickupAmount}
        onChange={(n) => onChange({ ...value, pickupAmount: n })}
      />
      <Money
        label="Return → shop"
        value={value.lastMileAmount}
        onChange={(n) => onChange({ ...value, lastMileAmount: n })}
      />
    </div>
  );
}

function OnOff({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} style={on ? styles.switchOn : styles.switchOff} onClick={onClick}>
      <span style={on ? styles.knobOn : styles.knobOff} />
    </button>
  );
}

function Money({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <label style={styles.moneyLabel}>
      <span style={styles.miniLabel}>{label}</span>
      <span style={styles.dealField}>
        <span style={styles.dealPrefix}>₹</span>
        <input
          style={styles.dealInput}
          inputMode="decimal"
          value={Number.isFinite(value) ? String(value) : '0'}
          onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        />
      </span>
    </label>
  );
}

function PillRow({
  value,
  options,
  onChange,
  className,
}: {
  value: string;
  options: Array<{ id: string; label: string }>;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={className} style={styles.modeRow}>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          style={value === opt.id ? styles.modeActive : styles.modeBtn}
          onClick={() => onChange(opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 1100,
    display: 'grid',
    placeItems: 'center',
    padding: '0.75rem',
    background: 'rgba(15, 23, 20, 0.5)',
  },
  dialog: {
    width: 'min(36rem, 100%)',
    maxHeight: 'min(90dvh, 44rem)',
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 16,
    boxShadow: 'var(--shadow-elevated, 0 18px 50px rgba(0,0,0,0.18))',
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    overflow: 'hidden',
  },
  embedded: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.4rem',
    flex: '0 0 auto',
  },
  embedHead: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.45rem',
  },
  subEmbed: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.35, flex: '1 1 12rem' },
  bodyEmbedded: {
    padding: 0,
    display: 'grid',
    gap: '0.4rem',
    flex: '0 0 auto',
  },
  headRight: { display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 },
  viewTabs: {
    display: 'flex',
    gap: 3,
    padding: 3,
    border: '1px solid var(--border)',
    borderRadius: 8,
    background: 'var(--bg)',
  },
  viewTab: {
    appearance: 'none',
    border: 'none',
    background: 'transparent',
    color: 'var(--text-muted)',
    fontWeight: 700,
    fontSize: '0.75rem',
    padding: '0.26rem 0.55rem',
    borderRadius: 6,
    cursor: 'pointer',
  },
  viewTabActive: {
    appearance: 'none',
    border: 'none',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontWeight: 800,
    fontSize: '0.75rem',
    padding: '0.26rem 0.55rem',
    borderRadius: 6,
    cursor: 'pointer',
    boxShadow: 'var(--shadow-card)',
  },
  head: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '0.6rem',
    alignItems: 'flex-start',
    padding: '0.75rem 0.85rem 0.45rem',
    flexShrink: 0,
  },
  title: { margin: 0, fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: '1.05rem' },
  sub: { margin: '0.12rem 0 0', color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 600 },
  close: {
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    borderRadius: 8,
    width: 36,
    height: 36,
    cursor: 'pointer',
    fontWeight: 800,
    flexShrink: 0,
  },
  body: {
    padding: '0 0.85rem 0.65rem',
    display: 'grid',
    gap: '0.5rem',
    overflow: 'auto',
    minHeight: 0,
    flex: 1,
  },
  footer: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '0.45rem',
    padding: '0.55rem 0.85rem 0.75rem',
    borderTop: '1px solid var(--border)',
    flexShrink: 0,
  },
  muted: { margin: 0, color: 'var(--text-muted)', fontSize: '0.8rem' },
  card: {
    border: '1px solid var(--border)',
    borderRadius: 12,
    padding: '0.5rem 0.6rem',
    display: 'grid',
    gap: '0.35rem',
    background: 'var(--bg)',
  },
  sectionTitle: { margin: 0, fontSize: '0.9rem', fontWeight: 800 },
  blockTitle: { fontSize: '0.8rem', fontWeight: 800 },
  hubCardHead: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.35rem 0.65rem',
  },
  hubCardLegend: { display: 'flex', flexWrap: 'wrap', gap: '0.35rem', fontSize: '0.62rem', fontWeight: 800 },
  legendIn: {
    padding: '0.12rem 0.38rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, #d97706 14%, transparent)',
    color: '#9a3412',
  },
  legendOut: {
    padding: '0.12rem 0.38rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, #059669 14%, transparent)',
    color: '#14532d',
  },
  legendTrip: {
    padding: '0.12rem 0.38rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, #2563eb 12%, transparent)',
    color: '#1e40af',
  },
  hubRule: {
    border: '1px solid var(--border)',
    borderLeftWidth: 3,
    borderRadius: 10,
    padding: '0.38rem 0.45rem 0.42rem',
    display: 'grid',
    gap: '0.3rem',
    minWidth: 0,
  },
  hubRuleHead: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.45rem' },
  hubRuleTitles: { display: 'grid', gap: '0.1rem', minWidth: 0 },
  hubRuleTitle: { fontSize: '0.78rem', fontWeight: 800, lineHeight: 1.25 },
  hubRuleHint: { fontSize: '0.65rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.25 },
  hubRuleBody: { minWidth: 0 },
  cadenceRowStack: { display: 'grid', gap: '0.3rem', minWidth: 0 },
  cadenceAmountRow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(5rem, 6.5rem) minmax(0, 1fr)',
    gap: '0.35rem',
    alignItems: 'end',
  },
  cadencePills: { display: 'grid', gap: '0.15rem', minWidth: 0, width: '100%' },
  switchRow: { display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' },
  hint: { margin: 0, color: 'var(--text-muted)', fontSize: '0.72rem', fontWeight: 600, lineHeight: 1.35 },
  row3: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: '0.35rem',
  },
  moneyLabel: { display: 'grid', gap: 2, minWidth: 0 },
  miniLabel: { fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)' },
  monthFieldCompact: {
    display: 'grid',
    gap: '0.15rem',
    minWidth: 0,
  },
  monthInputCompact: {
    font: 'inherit',
    fontSize: '0.76rem',
    padding: '0.34rem 0.4rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    width: '100%',
    minWidth: 0,
    background: 'var(--bg)',
  },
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
    padding: '0.38rem 0.4rem 0.38rem 0',
    fontWeight: 700,
  },
  modeRow: { display: 'flex', flexWrap: 'wrap', gap: 4 },
  modeBtn: {
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    borderRadius: 999,
    padding: '0.2rem 0.5rem',
    fontSize: '0.72rem',
    fontWeight: 700,
    cursor: 'pointer',
    color: 'var(--text)',
  },
  modeActive: {
    border: '1px solid var(--accent)',
    background: 'color-mix(in srgb, var(--accent) 16%, transparent)',
    borderRadius: 999,
    padding: '0.2rem 0.5rem',
    fontSize: '0.72rem',
    fontWeight: 800,
    cursor: 'pointer',
    color: 'var(--accent)',
  },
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
  math: {
    border: '1px solid color-mix(in srgb, var(--accent) 28%, transparent)',
    background: 'var(--accent-soft)',
    borderRadius: 12,
    padding: '0.5rem 0.6rem',
    display: 'grid',
    gap: '0.35rem',
  },
  mathHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' },
  mathGrid: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.4rem' },
  mathLabel: { display: 'block', fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)' },
  mathValue: { display: 'block', fontSize: '0.82rem', fontWeight: 800, lineHeight: 1.3 },
  ordersLabel: { display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' },
  ordersInput: {
    width: '4.2rem',
    border: '1px solid var(--border)',
    borderRadius: 8,
    padding: '0.28rem 0.4rem',
    fontWeight: 700,
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
  },
  readonlyGrid: {
    display: 'grid',
    gap: '0.4rem',
    gridColumn: '1 / -1',
  },
  viewList: { margin: 0, display: 'grid', gap: '0.4rem' },
  viewRow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    gap: '0.65rem',
    alignItems: 'baseline',
  },
  viewLabel: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 },
  viewValue: { margin: 0, fontSize: '0.85rem', fontWeight: 800, textAlign: 'right' },
};
