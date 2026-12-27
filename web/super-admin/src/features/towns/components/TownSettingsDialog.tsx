import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ApiError } from '@/shared/api/http';
import { APP_NAME } from '@hlm-brand';
import { Banner, Button, TextField, Toast } from '@/shared/ui';
import { AdminHistoryPanel, LastChangeStrip, type HistoryTab } from '@/shared/audit/AdminHistoryPanel';
import {
  defaultScratchByService,
  deriveBeautyPrepayFilter,
  getTownConfig,
  patchTownServiceFlags,
  saveTownDriverHireSearchRadius,
  SCRATCH_SERVICE_KEYS,
  townConfigToUpdateInput,
  updateTownConfig,
  updateTownName,
  type DeliverySlabVm,
  type TownConfigVm,
  type ScratchServiceKey,
  type ScratchServiceRuleVm,
  type TownVm,
} from '../api/townsApi';

const SCRATCH_SERVICE_META: Record<ScratchServiceKey, { label: string; hint: string }> = {
  GROCERY: {
    label: 'Grocery',
    hint: 'After delivery when goods (after coupon) are above the threshold',
  },
  LAUNDRY: {
    label: 'Laundry',
    hint: 'After delivery when laundry goods total is above the threshold',
  },
  BEAUTY: {
    label: 'Glam / beauty',
    hint: 'After the buyer rates in the app — full pay uses service total; partial pay uses prepay amount',
  },
};

const SCRATCH_AMOUNT_FIELDS = [
  { field: 'rewardMin' as const, label: 'Min' },
  { field: 'rewardMax' as const, label: 'Max' },
  { field: 'rewardDisplayMax' as const, label: 'UI rep' },
  { field: 'minOrderAmount' as const, label: 'Above' },
] as const;

const SCRATCH_PARTIAL_FIELDS = [
  { field: 'partialRewardMin' as const, label: 'Min' },
  { field: 'partialRewardMax' as const, label: 'Max' },
  { field: 'partialRewardDisplayMax' as const, label: 'UI rep' },
  { field: 'partialMinPrepayAmount' as const, label: 'Above prepay' },
] as const;
import {
  TownIncentiveDialog,
  type HubPayEmbeddedState,
  type HubPaySettingsHandle,
} from './TownIncentiveDialog';
import {
  TownVendorAgentDeliveryDialog,
  type VendorAgentDeliveryHandle,
  type VendorAgentEmbeddedState,
} from './TownVendorAgentDeliveryDialog';

type SettingsSection =
  | 'shop'
  | 'delivery'
  | 'payments'
  | 'buyer-cancel'
  | 'promotions'
  | 'services'
  | 'hub-pay'
  | 'vendor-delivery'
  | 'profile'
  | 'status'
  | 'log';

type Props = {
  town: TownVm;
  token: string;
  platformDeliveryFee: number;
  onClose: () => void;
  onSaved: (message: string) => void;
  onRequestTownStatus: (next: 'ENABLED' | 'DISABLED') => void;
  onTownUpdated?: (town: TownVm) => void;
  townStatusBusy?: boolean;
  readOnly?: boolean;
  /** Full-width layout inside PortalShell (not a centered modal). */
  embedded?: boolean;
};

function townNameFromVm(town: TownVm): string {
  const state = town.state?.trim();
  if (state && town.displayName.endsWith(`, ${state}`)) {
    return town.displayName.slice(0, -(state.length + 2)).trim();
  }
  const comma = town.displayName.indexOf(',');
  return (comma >= 0 ? town.displayName.slice(0, comma) : town.displayName).trim();
}

function townVmFromDetail(detail: {
  id: string;
  displayName: string;
  townCode: string;
  state: string;
  stateCode: string;
  country: string;
  countryCode: string;
  status: string;
  acceptingOrders: boolean;
}): TownVm {
  return {
    id: detail.id,
    displayName: detail.displayName,
    townCode: detail.townCode,
    state: detail.state,
    stateCode: detail.stateCode,
    country: detail.country,
    countryCode: detail.countryCode,
    status: detail.status,
    acceptingOrders: detail.acceptingOrders,
  };
}

const CONFIG_SECTIONS: SettingsSection[] = [
  'shop',
  'delivery',
  'payments',
  'buyer-cancel',
  'promotions',
  'services',
];

const TOWN_AUDIT_TABS: HistoryTab[] = [
  { id: 'checkout', label: 'Checkout', screen: 'town-settings' },
  { id: 'hub', label: 'Hub pay', screen: 'town-incentives' },
  { id: 'vendor', label: 'Vendor delivery', screen: 'town-vendor-agent-delivery' },
];

const NAV_GROUPS: { title: string; items: { id: SettingsSection; label: string }[] }[] = [
  {
    title: 'Buyer checkout',
    items: [
      { id: 'shop', label: 'Theme & deals' },
      { id: 'delivery', label: 'Delivery fees' },
      { id: 'payments', label: 'Payments' },
      { id: 'buyer-cancel', label: 'Order cancellation' },
      { id: 'promotions', label: 'Scratch card' },
      { id: 'services', label: 'Services' },
    ],
  },
  {
    title: 'Delivery ops',
    items: [
      { id: 'hub-pay', label: 'Hub & agent pay' },
      { id: 'vendor-delivery', label: 'Vendor delivery' },
    ],
  },
  {
    title: 'Town',
    items: [
      { id: 'profile', label: 'Name' },
      { id: 'status', label: 'Enable / disable' },
      { id: 'log', label: 'Change log' },
    ],
  },
];

const THEME_PRESETS = ['#009111', '#0D9488', '#2563EB', '#D97706', '#E11D48', '#7C3AED'];

const emptySlab = (): DeliverySlabVm => ({
  minOrderValue: 0,
  maxOrderValue: null,
  deliveryFee: 40,
});

function contrastInk(hex: string): string {
  const n = hex.replace('#', '');
  if (n.length !== 6) return '#fff';
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#111' : '#fff';
}

export function TownSettingsDialog({
  town,
  token,
  platformDeliveryFee,
  onClose,
  onSaved,
  onRequestTownStatus,
  onTownUpdated,
  townStatusBusy,
  readOnly = false,
  embedded = false,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [nameBusy, setNameBusy] = useState(false);
  const [headerDisplayName, setHeaderDisplayName] = useState(town.displayName);
  const [townNameDraft, setTownNameDraft] = useState(() => townNameFromVm(town));
  const [error, setError] = useState<string | null>(null);
  const [minOrderValue, setMinOrderValue] = useState(199);
  const [deliveryMode, setDeliveryMode] = useState<'DEFAULT' | 'SLAB'>('DEFAULT');
  const [slabs, setSlabs] = useState<DeliverySlabVm[]>([emptySlab()]);
  const [themeColor, setThemeColor] = useState('#009111');
  const [bestDealsEnabled, setBestDealsEnabled] = useState(true);
  const [dealPrices, setDealPrices] = useState(['19', '29', '49', '99']);
  const [platformFee, setPlatformFee] = useState('0');
  const [scratchByService, setScratchByService] = useState(() => defaultScratchByService());
  const [buyerMembershipEnabled, setBuyerMembershipEnabled] = useState(true);
  const [codEnabled, setCodEnabled] = useState(true);
  const [upiEnabled, setUpiEnabled] = useState(true);
  const [codCharge, setCodCharge] = useState('0');
  const [windowStart, setWindowStart] = useState('17:00');
  const [windowEnd, setWindowEnd] = useState('19:00');
  const [hubHeavyBagItemWarningThreshold, setHubHeavyBagItemWarningThreshold] = useState(8);
  const [groceryEnabled, setGroceryEnabled] = useState(true);
  const [laundryEnabled, setLaundryEnabled] = useState(false);
  const [beautyEnabled, setBeautyEnabled] = useState(false);
  const [diagnosticsEnabled, setDiagnosticsEnabled] = useState(false);
  const [homeServicesEnabled, setHomeServicesEnabled] = useState(false);
  const [hubTechnicianRosterEnabled, setHubTechnicianRosterEnabled] = useState(false);
  const [foodDeliveryEnabled, setFoodDeliveryEnabled] = useState(false);
  const [driverHireEnabled, setDriverHireEnabled] = useState(false);
  const [driverHireBookingFee, setDriverHireBookingFee] = useState('0');
  const [driverHireDriverBookingFee, setDriverHireDriverBookingFee] = useState('0');
  const [driverHireSearchRingKm, setDriverHireSearchRingKm] = useState('0');
  const [driverHireSearchMaxRadiusKm, setDriverHireSearchMaxRadiusKm] = useState('0');
  const [buyerCancelOrderEnabled, setBuyerCancelOrderEnabled] = useState(true);
  const [buyerCancelItemsEnabled, setBuyerCancelItemsEnabled] = useState(true);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'danger' } | null>(null);
  const [historyTick, setHistoryTick] = useState(0);
  const [section, setSection] = useState<SettingsSection>('shop');
  const bodyRef = useRef<HTMLDivElement>(null);
  const vendorDeliveryRef = useRef<VendorAgentDeliveryHandle>(null);
  const hubPayRef = useRef<HubPaySettingsHandle>(null);
  const [hubPayUi, setHubPayUi] = useState<HubPayEmbeddedState>({
    busy: false,
    loading: true,
    panel: 'edit',
    editing: false,
  });
  const [vendorDeliveryUi, setVendorDeliveryUi] = useState<VendorAgentEmbeddedState>({
    busy: false,
    loading: true,
    editing: false,
  });
  const [logTabId, setLogTabId] = useState(TOWN_AUDIT_TABS[0].id);
  const townDisabled = town.status !== 'ENABLED';

  function openTownChangeLog(screen: string) {
    const tab = TOWN_AUDIT_TABS.find((t) => t.screen === screen) ?? TOWN_AUDIT_TABS[0];
    setLogTabId(tab.id);
    setSection('log');
  }

  function applyServiceFlags(cfg: TownConfigVm) {
    setGroceryEnabled(cfg.groceryEnabled !== false);
    setLaundryEnabled(cfg.laundryEnabled === true);
    setBeautyEnabled(cfg.beautyEnabled === true);
    setDiagnosticsEnabled(cfg.diagnosticsEnabled === true);
    setHomeServicesEnabled(cfg.homeServicesEnabled === true);
    setHubTechnicianRosterEnabled(cfg.hubTechnicianRosterEnabled === true);
    setFoodDeliveryEnabled(cfg.foodDeliveryEnabled === true);
    setDriverHireEnabled(cfg.driverHireEnabled === true);
    setDriverHireBookingFee(String(cfg.driverHireBookingFee ?? 0));
    setDriverHireDriverBookingFee(String(cfg.driverHireDriverBookingFee ?? 0));
    setDriverHireSearchRingKm(String(cfg.driverHireSearchRingKm ?? 0));
    setDriverHireSearchMaxRadiusKm(String(cfg.driverHireSearchMaxRadiusKm ?? 0));
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void getTownConfig(token, town.id)
      .then((cfg) => {
        if (cancelled) return;
        setMinOrderValue(cfg.minOrderValue);
        setDeliveryMode(cfg.deliveryMode);
        setSlabs(cfg.deliverySlabs.length > 0 ? cfg.deliverySlabs : [
          { minOrderValue: 0, maxOrderValue: 499, deliveryFee: platformDeliveryFee },
          { minOrderValue: 500, maxOrderValue: null, deliveryFee: 0 },
        ]);
        setThemeColor(cfg.themeColor);
        setBestDealsEnabled(cfg.bestDealsEnabled);
        setDealPrices(cfg.dealPrices.map((n) => String(n)));
        setPlatformFee(String(cfg.platformFee ?? 0));
        setScratchByService(cfg.scratchByService ?? defaultScratchByService());
        setBuyerMembershipEnabled(cfg.buyerMembershipEnabled !== false);
        setWindowStart(cfg.deliveryWindowStart || '17:00');
        setWindowEnd(cfg.deliveryWindowEnd || '19:00');
        setHubHeavyBagItemWarningThreshold(cfg.hubHeavyBagItemWarningThreshold ?? 8);
        setCodEnabled(cfg.codEnabled !== false);
        setUpiEnabled(cfg.upiEnabled !== false);
        setCodCharge(String(cfg.codCharge ?? 0));
        applyServiceFlags(cfg);
        setBuyerCancelOrderEnabled(cfg.buyerCancelOrderEnabled !== false);
        setBuyerCancelItemsEnabled(cfg.buyerCancelItemsEnabled !== false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to load config');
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
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [section]);

  useEffect(() => {
    setHeaderDisplayName(town.displayName);
    setTownNameDraft(townNameFromVm(town));
  }, [town.displayName, town.id, town.state]);

  const isConfigSection = CONFIG_SECTIONS.includes(section);
  const sectionHeading =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === section)?.label ?? 'Settings';

  function updateSlab(index: number, patch: Partial<DeliverySlabVm>) {
    setSlabs((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  async function onSaveName() {
    const next = townNameDraft.trim();
    if (!next) {
      setError('Enter a town name');
      return;
    }
    if (next.toLowerCase() === townNameFromVm(town).toLowerCase()) {
      setSavedNotice('No changes to save.');
      return;
    }
    setNameBusy(true);
    setError(null);
    setSavedNotice(null);
    try {
      const saved = await updateTownName(token, town.id, next);
      const updated = townVmFromDetail(saved);
      setHeaderDisplayName(updated.displayName);
      setTownNameDraft(townNameFromVm(updated));
      onTownUpdated?.(updated);
      setSavedNotice('Town name saved.');
      setToast({ message: 'Name updated', tone: 'success' });
      setHistoryTick((n) => n + 1);
      onSaved(`Town renamed to ${updated.displayName}`);
    } catch (err) {
      const message = err instanceof ApiError || err instanceof Error ? err.message : 'Save failed';
      setError(message);
      setToast({ message, tone: 'danger' });
    } finally {
      setNameBusy(false);
    }
  }

  async function onSave() {
    if (section === 'services') {
      if (townDisabled) {
        setError('Enable this town under Town → Enable / disable before turning services on.');
        return;
      }
      setBusy(true);
      setError(null);
      setToast(null);
      try {
        const saved = await patchTownServiceFlags(token, town.id, {
          groceryEnabled,
          laundryEnabled,
          beautyEnabled,
          diagnosticsEnabled,
          foodDeliveryEnabled,
          homeServicesEnabled,
          driverHireEnabled,
        });
        await updateTownConfig(token, town.id, {
          ...townConfigToUpdateInput(saved),
          hubTechnicianRosterEnabled,
        });
        if (driverHireEnabled) {
          const fee = Math.round(Number(driverHireBookingFee) * 100) / 100;
          const driverFee = Math.round(Number(driverHireDriverBookingFee) * 100) / 100;
          if (!Number.isFinite(fee) || fee < 0 || !Number.isFinite(driverFee) || driverFee < 0) {
            setError('Driver hire booking fees must be ₹0 or more.');
            setBusy(false);
            return;
          }
          await updateTownConfig(token, town.id, {
            ...townConfigToUpdateInput(saved),
            driverHireBookingFee: fee,
            driverHireDriverBookingFee: driverFee,
          });
          const ringKm = Math.max(0, Math.round(Number(driverHireSearchRingKm) * 100) / 100);
          const maxKm = Math.max(0, Math.round(Number(driverHireSearchMaxRadiusKm) * 100) / 100);
          await saveTownDriverHireSearchRadius(token, town.id, { ringKm, maxRadiusKm: maxKm });
        }
        applyServiceFlags(saved);
        setSavedNotice('Saved and logged.');
        setToast({ message: 'Saved successfully', tone: 'success' });
        setHistoryTick((n) => n + 1);
        if (bodyRef.current) bodyRef.current.scrollTop = 0;
        setSection('log');
        onSaved(`Services saved for ${town.displayName}`);
      } catch (err) {
        const message = err instanceof ApiError || err instanceof Error ? err.message : 'Save failed';
        setError(message);
        setToast({ message, tone: 'danger' });
      } finally {
        setBusy(false);
      }
      return;
    }

    const prices = dealPrices.map((raw) => Math.round(Number(raw)));
    if (prices.some((n) => !Number.isFinite(n) || n < 1)) {
      setError('Enter 4 deal prices as whole numbers of ₹1 or more.');
      return;
    }
    const fee = Math.round(Number(platformFee) * 100) / 100;
    if (!Number.isFinite(fee) || fee < 0) {
      setError('Platform fee must be ₹0 or more.');
      return;
    }
    const scratchPayload: Record<ScratchServiceKey, ScratchServiceRuleVm> = {} as Record<
      ScratchServiceKey,
      ScratchServiceRuleVm
    >;
    for (const key of SCRATCH_SERVICE_KEYS) {
      const row = scratchByService[key];
      const x = Math.round(Number(row.rewardMin));
      const y = Math.round(Number(row.rewardMax));
      const z = Math.round(Number(row.minOrderAmount));
      if (key === 'BEAUTY' && row.enabled) {
        const fullOn = row.fullPayScratchEnabled !== false;
        const partialOn = row.partialPrepayEnabled === true;
        if (!fullOn && !partialOn) {
          setError(`${SCRATCH_SERVICE_META[key].label}: enable full and/or partial payment scratch.`);
          return;
        }
        if (fullOn && (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || x < 1 || y < x || z < 1)) {
          setError(`${SCRATCH_SERVICE_META[key].label} (full pay): needs min, max, and service threshold. Max must be ≥ min.`);
          return;
        }
        const px = Math.round(Number(row.partialRewardMin));
        const py = Math.round(Number(row.partialRewardMax));
        const pz = Math.round(Number(row.partialMinPrepayAmount));
        if (
          partialOn
          && (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) || px < 1 || py < px || pz < 1)
        ) {
          setError(
            `${SCRATCH_SERVICE_META[key].label} (partial pay): needs min, max, and prepay threshold. Max must be ≥ min.`,
          );
          return;
        }
      } else if (
        row.enabled
        && (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || x < 1 || y < x || z < 1)
      ) {
        setError(`${SCRATCH_SERVICE_META[key].label}: needs min, max, and order threshold. Max must be ≥ min.`);
        return;
      }
      const uiShow = Math.max(0, Math.round(Number(row.rewardDisplayMax ?? 0)));
      scratchPayload[key] = {
        enabled: row.enabled,
        rewardMin: Number.isFinite(x) ? x : 10,
        rewardMax: Number.isFinite(y) ? y : 50,
        minOrderAmount: Number.isFinite(z) ? z : 499,
        rewardDisplayMax: uiShow,
        ...(key === 'BEAUTY'
          ? {
              prepayModeFilter: deriveBeautyPrepayFilter(
                row.fullPayScratchEnabled !== false,
                row.partialPrepayEnabled === true,
              ),
              issueAfterRating: true,
              partialPrepayEnabled: Boolean(row.partialPrepayEnabled),
              partialRewardMin: Math.round(Number(row.partialRewardMin ?? 10)),
              partialRewardMax: Math.round(Number(row.partialRewardMax ?? 50)),
              partialMinPrepayAmount: Math.round(Number(row.partialMinPrepayAmount ?? 499)),
              rewardDisplayMax: Math.max(0, Math.round(Number(row.rewardDisplayMax ?? 0))),
              partialRewardDisplayMax: Math.max(0, Math.round(Number(row.partialRewardDisplayMax ?? 0))),
            }
          : {}),
      };
    }
    const groceryScratch = scratchPayload.GROCERY;
    const codAmt = Math.round(Number(codCharge) * 100) / 100;
    if (!Number.isFinite(codAmt) || codAmt < 0) {
      setError('COD charge must be ₹0 or more.');
      return;
    }
    if (windowStart >= windowEnd) {
      setError('Delivery window start must be before the end.');
      return;
    }
    if (!codEnabled && !upiEnabled) {
      setError('Enable at least one payment method (COD or UPI).');
      return;
    }
    setBusy(true);
    setError(null);
    setToast(null);
    try {
      const saved = await updateTownConfig(token, town.id, {
        minOrderValue,
        deliveryMode,
        deliverySlabs: deliveryMode === 'SLAB' ? slabs : [],
        themeColor,
        bestDealsEnabled,
        dealPrices: prices,
        platformFee: fee,
        scratchCardEnabled: groceryScratch.enabled,
        scratchRewardMin: groceryScratch.rewardMin,
        scratchRewardMax: groceryScratch.rewardMax,
        scratchMinGoodsAmount: groceryScratch.minOrderAmount,
        scratchByService: scratchPayload,
        buyerMembershipEnabled,
        codEnabled,
        upiEnabled,
        codCharge: codAmt,
        deliveryWindowStart: windowStart,
        deliveryWindowEnd: windowEnd,
        laundryEnabled,
        beautyEnabled,
        diagnosticsEnabled,
        foodDeliveryEnabled,
        driverHireEnabled,
        driverHireBookingFee: Math.max(0, Math.round(Number(driverHireBookingFee) * 100) / 100),
        driverHireDriverBookingFee: Math.max(0, Math.round(Number(driverHireDriverBookingFee) * 100) / 100),
        groceryEnabled,
        buyerCancelOrderEnabled,
        buyerCancelItemsEnabled,
        hubHeavyBagItemWarningThreshold: Math.min(
          99,
          Math.max(1, Math.round(Number(hubHeavyBagItemWarningThreshold) || 8)),
        ),
      });
      applyServiceFlags(saved);
      setScratchByService(saved.scratchByService ?? defaultScratchByService());
      setSavedNotice('Saved and logged.');
      setToast({ message: 'Saved successfully', tone: 'success' });
      setHistoryTick((n) => n + 1);
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      if (section !== 'promotions') {
        setSection('log');
      }
      onSaved(`Town settings saved for ${town.displayName}`);
    } catch (err) {
      const message = err instanceof ApiError || err instanceof Error ? err.message : 'Save failed';
      setError(message);
      setToast({ message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  const ink = contrastInk(themeColor);
  const cardStyle = embedded ? styles.cardWide : styles.card;
  const panelClass = [
    'town-settings-panel',
    section === 'hub-pay' ? 'town-settings-panel--hub-pay' : '',
    section === 'vendor-delivery' ? 'town-settings-panel--vendor-delivery' : '',
    embedded ? 'town-settings-panel--page' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const embeddedFormSection = section === 'vendor-delivery' || section === 'hub-pay';

  const settingsPanel = (
      <div
        className={panelClass}
        role={embedded ? 'region' : 'dialog'}
        aria-modal={embedded ? undefined : true}
        aria-labelledby="town-settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div style={styles.head}>
          <div>
            <h2 id="town-settings-title" style={styles.title}>
              Town Settings
            </h2>
            <p style={styles.sub}>{headerDisplayName}</p>
          </div>
          {embedded ? null : (
            <button type="button" style={styles.close} onClick={onClose} aria-label="Close">
              ✕
            </button>
          )}
        </div>

        {error ? <Banner tone="danger">{error}</Banner> : null}
        {savedNotice ? <Banner tone="success">{savedNotice}</Banner> : null}

        <div className="town-settings-layout">
          <nav className="town-settings-side" aria-label="Settings sections">
            {NAV_GROUPS.map((group, groupIndex) => (
              <div
                key={group.title}
                className={groupIndex > 0 ? 'town-settings-side-group town-settings-side-group--sep' : 'town-settings-side-group'}
                style={styles.sideGroup}
              >
                <p className="town-settings-side-label" style={styles.sideGroupTitle}>
                  {group.title}
                </p>
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    style={section === item.id ? styles.sideItemActive : styles.sideItem}
                    aria-current={section === item.id ? 'page' : undefined}
                    onClick={() => {
                      if (item.id === 'log') setLogTabId(TOWN_AUDIT_TABS[0].id);
                      setSection(item.id);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ))}
          </nav>

          <div className="town-settings-main">
            {section === 'log' ? (
              <div style={styles.mainHeadCompact}>
                <h3 style={styles.mainTitle}>Change log</h3>
                <p style={styles.mainSub}>Audit trail for this town — checkout, hub pay, and vendor delivery.</p>
              </div>
            ) : section !== 'vendor-delivery' && section !== 'hub-pay' ? (
              <div style={styles.mainHead}>
                <h3 style={styles.mainTitle}>{sectionHeading}</h3>
                {isConfigSection && token ? (
                  <LastChangeStrip
                    token={token}
                    screen="town-settings"
                    townId={town.id}
                    refreshTick={historyTick}
                    onSeeAll={() => openTownChangeLog('town-settings')}
                  />
                ) : null}
              </div>
            ) : embeddedFormSection ? (
              <div style={styles.mainHeadWithActions}>
                <h3 style={styles.mainTitle}>{sectionHeading}</h3>
                <div style={styles.mainHeadActions}>
                  {section === 'vendor-delivery' &&
                  !vendorDeliveryUi.loading &&
                  !vendorDeliveryUi.editing ? (
                    <Button disabled={readOnly} onClick={() => vendorDeliveryRef.current?.startEdit()}>
                      Edit
                    </Button>
                  ) : null}
                  {section === 'vendor-delivery' &&
                  vendorDeliveryUi.editing &&
                  !vendorDeliveryUi.loading ? (
                    <>
                      <Button
                        variant="ghost"
                        disabled={vendorDeliveryUi.busy}
                        onClick={() => vendorDeliveryRef.current?.cancel()}
                      >
                        Cancel
                      </Button>
                      <Button
                        disabled={vendorDeliveryUi.busy || readOnly}
                        onClick={() => vendorDeliveryRef.current?.save()}
                      >
                        {vendorDeliveryUi.busy ? 'Saving…' : 'Save'}
                      </Button>
                    </>
                  ) : null}
                  {section === 'hub-pay' &&
                  !hubPayUi.loading &&
                  hubPayUi.panel === 'edit' &&
                  !hubPayUi.editing ? (
                    <Button disabled={readOnly} onClick={() => hubPayRef.current?.startEdit()}>
                      Edit
                    </Button>
                  ) : null}
                  {section === 'hub-pay' && !hubPayUi.loading && hubPayUi.editing ? (
                    <>
                      <Button
                        variant="ghost"
                        disabled={hubPayUi.busy}
                        onClick={() => hubPayRef.current?.cancel()}
                      >
                        Cancel
                      </Button>
                      <Button disabled={hubPayUi.busy || readOnly} onClick={() => hubPayRef.current?.save()}>
                        {hubPayUi.busy ? 'Saving…' : 'Save'}
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            ) : (
              <div style={styles.mainHeadCompact}>
                <h3 style={styles.mainTitle}>{sectionHeading}</h3>
              </div>
            )}

            {isConfigSection && loading ? <p style={styles.muted}>Loading…</p> : null}

            <div
              ref={bodyRef}
              className={`town-settings-scroll${
                section === 'hub-pay' || section === 'vendor-delivery' ? ' town-settings-scroll--embedded-form' : ''
              }`}
            >
        {isConfigSection && !loading && section === 'shop' ? (
          <section style={cardStyle}>
              <div style={styles.fieldRow}>
                <div style={styles.fieldGrow}>
                  <p style={styles.label}>Theme color</p>
                  <div style={styles.swatchRow}>
                    {THEME_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Theme ${hex}`}
                        style={{
                          ...styles.swatch,
                          background: hex,
                          outline: themeColor.toUpperCase() === hex ? '2px solid var(--text)' : '2px solid transparent',
                        }}
                        onClick={() => setThemeColor(hex)}
                      />
                    ))}
                    <label style={styles.colorPick}>
                      <input
                        type="color"
                        value={themeColor}
                        onChange={(e) => setThemeColor(e.target.value.toUpperCase())}
                        aria-label="Custom theme color"
                      />
                    </label>
                    <input
                      style={styles.hexInput}
                      value={themeColor}
                      onChange={(e) => setThemeColor(e.target.value.toUpperCase())}
                      aria-label="Theme hex"
                    />
                  </div>
                </div>
                <div style={{ ...styles.previewTile, background: themeColor, color: ink }}>
                  <span style={styles.previewEyebrow}>Deals at</span>
                  <span style={{ ...styles.previewPill, color: themeColor }}>
                    ₹{dealPrices[0]?.trim() || '19'}
                  </span>
                </div>
              </div>

              <div style={styles.scratchBlock}>
                <div style={styles.scratchHead}>
                  <span>
                    <strong style={styles.toggleTitle}>Best deals in your town</strong>
                    <span style={styles.toggleHint}>
                      {bestDealsEnabled
                        ? 'Shown on the buyer basket between Pay on delivery and Place order'
                        : 'Hidden on the basket — prices stay saved, edit after you turn this on'}
                    </span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={bestDealsEnabled}
                    style={bestDealsEnabled ? styles.switchOn : styles.switchOff}
                    onClick={() => setBestDealsEnabled((v) => !v)}
                  >
                    <span style={bestDealsEnabled ? styles.knobOn : styles.knobOff} />
                  </button>
                </div>
                <div className="town-settings-deal-row">
                  {dealPrices.map((value, index) => (
                    <label
                      key={index}
                      style={bestDealsEnabled ? styles.dealField : { ...styles.dealField, ...styles.dealFieldOff }}
                    >
                      <span style={styles.dealPrefix}>₹</span>
                      <input
                        style={styles.dealInput}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={5}
                        value={value}
                        disabled={!bestDealsEnabled}
                        aria-label={`Deal price ${index + 1}`}
                        onChange={(e) => {
                          const next = e.target.value.replace(/\D/g, '').slice(0, 5);
                          setDealPrices((prev) => prev.map((p, i) => (i === index ? next : p)));
                        }}
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <p style={styles.label}>Platform fee (₹)</p>
                <div className="town-settings-deal-row">
                  <label style={styles.dealField}>
                    <span style={styles.dealPrefix}>₹</span>
                    <input
                      style={styles.dealInput}
                      inputMode="decimal"
                      maxLength={6}
                      value={platformFee}
                      aria-label="Platform fee"
                      onChange={(e) => {
                        const next = e.target.value.replace(/[^\d.]/g, '');
                        const parts = next.split('.');
                        const clean =
                          parts.length > 1 ? `${parts[0].slice(0, 4)}.${parts.slice(1).join('').slice(0, 2)}` : parts[0].slice(0, 5);
                        setPlatformFee(clean);
                      }}
                    />
                  </label>
                </div>
                <p style={styles.hint}>Shown on the buyer basket below delivery fee</p>
              </div>
          </section>
        ) : null}

        {isConfigSection && !loading && section === 'buyer-cancel' ? (
          <section style={cardStyle}>
            <p style={styles.hint}>
              Controls cancel buttons on the buyer order page for this town. Platform settings must also allow
              cancellation — both must be on.
            </p>
            <div style={styles.toggleRow}>
              <span>
                <strong style={styles.toggleTitle}>Cancel entire order</strong>
                <span style={styles.toggleHint}>
                  “Cancel order” while shops have not marked items ready (and unpaid orders)
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={buyerCancelOrderEnabled}
                style={buyerCancelOrderEnabled ? styles.switchOn : styles.switchOff}
                onClick={() => setBuyerCancelOrderEnabled((v) => !v)}
              >
                <span style={buyerCancelOrderEnabled ? styles.knobOn : styles.knobOff} />
              </button>
            </div>
            <div style={styles.toggleRow}>
              <span>
                <strong style={styles.toggleTitle}>Cancel individual items</strong>
                <span style={styles.toggleHint}>Per-line Cancel while that shop is still at “placed”</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={buyerCancelItemsEnabled}
                style={buyerCancelItemsEnabled ? styles.switchOn : styles.switchOff}
                onClick={() => setBuyerCancelItemsEnabled((v) => !v)}
              >
                <span style={buyerCancelItemsEnabled ? styles.knobOn : styles.knobOff} />
              </button>
            </div>
          </section>
        ) : null}

        {isConfigSection && !loading && section === 'payments' ? (
          <section style={cardStyle}>
              <div style={styles.toggleRow}>
                <span>
                  <strong style={styles.toggleTitle}>Cash on delivery (COD)</strong>
                  <span style={styles.toggleHint}>Buyer can pay at the door</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={codEnabled}
                  style={codEnabled ? styles.switchOn : styles.switchOff}
                  onClick={() => setCodEnabled((v) => !v)}
                >
                  <span style={codEnabled ? styles.knobOn : styles.knobOff} />
                </button>
              </div>
              {codEnabled ? (
                <div>
                  <p style={styles.label}>COD charge (₹)</p>
                  <div className="town-settings-deal-row">
                    <label style={styles.dealField}>
                      <span style={styles.dealPrefix}>₹</span>
                      <input
                        style={styles.dealInput}
                        inputMode="decimal"
                        maxLength={6}
                        value={codCharge}
                        aria-label="COD charge"
                        onChange={(e) => {
                          const next = e.target.value.replace(/[^\d.]/g, '');
                          const parts = next.split('.');
                          const clean =
                            parts.length > 1
                              ? `${parts[0].slice(0, 4)}.${parts.slice(1).join('').slice(0, 2)}`
                              : parts[0].slice(0, 5);
                          setCodCharge(clean);
                        }}
                      />
                    </label>
                  </div>
                  <p style={styles.hint}>Added to buyer total when they choose COD. Changes appear in the change log.</p>
                </div>
              ) : null}
              <div style={styles.toggleRow}>
                <span>
                  <strong style={styles.toggleTitle}>UPI / online pay</strong>
                  <span style={styles.toggleHint}>Razorpay checkout before order is placed</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={upiEnabled}
                  style={upiEnabled ? styles.switchOn : styles.switchOff}
                  onClick={() => setUpiEnabled((v) => !v)}
                >
                  <span style={upiEnabled ? styles.knobOn : styles.knobOff} />
                </button>
              </div>
              <div style={styles.toggleRow}>
                <span>
                  <strong style={styles.toggleTitle}>Sell membership</strong>
                  <span style={styles.toggleHint}>Off = cannot buy here. Existing credits still work</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={buyerMembershipEnabled}
                  style={buyerMembershipEnabled ? styles.switchOn : styles.switchOff}
                  onClick={() => setBuyerMembershipEnabled((v) => !v)}
                >
                  <span style={buyerMembershipEnabled ? styles.knobOn : styles.knobOff} />
                </button>
              </div>
          </section>
        ) : null}

        {isConfigSection && !loading && section === 'services' ? (
          <section style={cardStyle}>
            <p style={styles.sectionLead}>
              Turn each vertical on for buyers in this town. The whole town must be enabled under Town → Enable /
              disable. Checkout rules for grocery live under Theme &amp; deals, Delivery fees, and Payments.
            </p>
            <div style={styles.toggleRow}>
              <span>
                <strong style={styles.toggleTitle}>Groceries in this town</strong>
                <span style={styles.toggleHint}>
                  Local shop catalog and cart — buyers see Koya Grocery in services and can shop essentials
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={groceryEnabled && !townDisabled}
                disabled={townDisabled || readOnly}
                style={groceryEnabled && !townDisabled ? styles.switchOn : styles.switchOff}
                onClick={() => setGroceryEnabled((v) => !v)}
              >
                <span style={groceryEnabled && !townDisabled ? styles.knobOn : styles.knobOff} />
              </button>
            </div>
            <div style={styles.toggleRow}>
              <span>
                <strong style={styles.toggleTitle}>Laundry in this town</strong>
                <span style={styles.toggleHint}>Customers see laundry shops only when this is on</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={laundryEnabled}
                style={laundryEnabled ? styles.switchOn : styles.switchOff}
                onClick={() => setLaundryEnabled((v) => !v)}
              >
                <span style={laundryEnabled ? styles.knobOn : styles.knobOff} />
                </button>
              </div>
            <div style={styles.toggleRow}>
              <span>
                <strong style={styles.toggleTitle}>Makeup & beauty in this town</strong>
                <span style={styles.toggleHint}>Artists and home / studio bookings in Koya Glam</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={beautyEnabled}
                style={beautyEnabled ? styles.switchOn : styles.switchOff}
                onClick={() => setBeautyEnabled((v) => !v)}
              >
                <span style={beautyEnabled ? styles.knobOn : styles.knobOff} />
              </button>
            </div>
            <div style={styles.toggleRow}>
              <span>
                <strong style={styles.toggleTitle}>Diagnostics in this town</strong>
                <span style={styles.toggleHint}>
                  Home sample collection and lab bookings — set platform fee and COD under{' '}
                  <Link to="/diagnostics" style={styles.inlineLink}>
                    Diagnostics
                  </Link>
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={diagnosticsEnabled}
                style={diagnosticsEnabled ? styles.switchOn : styles.switchOff}
                onClick={() => setDiagnosticsEnabled((v) => !v)}
              >
                <span style={diagnosticsEnabled ? styles.knobOn : styles.knobOff} />
              </button>
            </div>
            <div style={styles.toggleRow}>
              <span>
                <strong style={styles.toggleTitle}>Home services in this town</strong>
                <span style={styles.toggleHint}>
                  InstaAssist, AC, fridge, washing machine, and TV —{' '}
                  <Link to={`/home-services?tab=catalog&townId=${encodeURIComponent(town.id)}`} style={styles.inlineLink}>
                    town rates
                  </Link>
                  {' · '}
                  <Link to={`/home-services?tab=roster&townId=${encodeURIComponent(town.id)}`} style={styles.inlineLink}>
                    workforce roster
                  </Link>
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={homeServicesEnabled}
                style={homeServicesEnabled ? styles.switchOn : styles.switchOff}
                onClick={() => setHomeServicesEnabled((v) => !v)}
              >
                <span style={homeServicesEnabled ? styles.knobOn : styles.knobOff} />
              </button>
            </div>
            <div style={styles.toggleRow}>
              <span>
                <strong style={styles.toggleTitle}>Hub can view home workforce roster</strong>
                <span style={styles.toggleHint}>
                  Town hub admin sees technician and InstaAssist helper mobile numbers, desk status, and completed job
                  counts (save under Services)
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={hubTechnicianRosterEnabled}
                style={hubTechnicianRosterEnabled ? styles.switchOn : styles.switchOff}
                onClick={() => setHubTechnicianRosterEnabled((v) => !v)}
                disabled={!homeServicesEnabled}
              >
                <span style={hubTechnicianRosterEnabled ? styles.knobOn : styles.knobOff} />
              </button>
            </div>
            <div style={styles.toggleRow}>
              <span>
                <strong style={styles.toggleTitle}>Food delivery in this town</strong>
                <span style={styles.toggleHint}>
                  Local hotels and restaurants — buyers use Koya Food, not the grocery catalog
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={foodDeliveryEnabled}
                style={foodDeliveryEnabled ? styles.switchOn : styles.switchOff}
                onClick={() => setFoodDeliveryEnabled((v) => !v)}
              >
                <span style={foodDeliveryEnabled ? styles.knobOn : styles.knobOff} />
              </button>
            </div>
            <div style={styles.hireDriverCard}>
              <div style={styles.toggleRow}>
                <span>
                  <strong style={styles.toggleTitle}>Hire a driver</strong>
                  <span style={styles.toggleHint}>
                    Marketplace for chauffeurs — approve drivers under{' '}
                    <Link to="/driver-hire" style={styles.inlineLink}>
                      Driver hire
                    </Link>
                  </span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={driverHireEnabled}
                  style={driverHireEnabled ? styles.switchOn : styles.switchOff}
                  onClick={() => setDriverHireEnabled((v) => !v)}
                >
                  <span style={driverHireEnabled ? styles.knobOn : styles.knobOff} />
                </button>
              </div>
              {driverHireEnabled ? (
                <div style={styles.hireFeeRow}>
                  <label style={styles.hireFeeField}>
                    <strong>Buyer booking fee (₹)</strong>
                    <span style={styles.toggleHint}>Paid before driver alerts</span>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={driverHireBookingFee}
                      onChange={(e) => setDriverHireBookingFee(e.target.value)}
                      style={styles.hireFeeInput}
                    />
                  </label>
                  <label style={styles.hireFeeField}>
                    <strong>Driver booking fee (₹)</strong>
                    <span style={styles.toggleHint}>Billed after OTP trip start</span>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={driverHireDriverBookingFee}
                      onChange={(e) => setDriverHireDriverBookingFee(e.target.value)}
                      style={styles.hireFeeInput}
                    />
                  </label>
                </div>
              ) : null}
              {driverHireEnabled ? (
                <div style={styles.hireFeeRow}>
                  <label style={styles.hireFeeField}>
                    <strong>Search ring (km)</strong>
                    <span style={styles.toggleHint}>0 = platform default</span>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={driverHireSearchRingKm}
                      onChange={(e) => setDriverHireSearchRingKm(e.target.value)}
                      style={styles.hireFeeInput}
                    />
                  </label>
                  <label style={styles.hireFeeField}>
                    <strong>Max search radius (km)</strong>
                    <span style={styles.toggleHint}>0 = platform default</span>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={driverHireSearchMaxRadiusKm}
                      onChange={(e) => setDriverHireSearchMaxRadiusKm(e.target.value)}
                      style={styles.hireFeeInput}
                    />
                  </label>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {isConfigSection && !loading && section === 'promotions' ? (
          <section style={cardStyle}>
            <p style={styles.sectionLead}>
              Turn scratch cards on per service. Min / max set the real payout; UI rep is optional promo text (leave 0 to show max).
            </p>
            <div style={styles.scratchServiceList}>
              {SCRATCH_SERVICE_KEYS.map((key) => {
                const row = scratchByService[key];
                const meta = SCRATCH_SERVICE_META[key];
                return (
                  <div key={key} style={styles.scratchBlock}>
                    <div style={styles.scratchHead}>
                      <span>
                        <strong style={styles.toggleTitle}>{meta.label}</strong>
                        <span style={styles.toggleHint}>
                          {row.enabled ? meta.hint : 'Off — no scratch card for this service'}
                        </span>
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={row.enabled}
                        aria-label={`${meta.label} scratch card`}
                        style={row.enabled ? styles.switchOn : styles.switchOff}
                        onClick={() =>
                          setScratchByService((prev) => ({
                            ...prev,
                            [key]: { ...prev[key], enabled: !prev[key].enabled },
                          }))
                        }
                      >
                        <span style={row.enabled ? styles.knobOn : styles.knobOff} />
                      </button>
                    </div>
                    {row.enabled ? (
                      <div style={{ display: 'grid', gap: '0.55rem' }}>
                        {key === 'BEAUTY' ? (
                          <>
                            <div style={styles.scratchPayLine}>
                              <div style={styles.scratchPayHead}>
                                <span>
                                  <strong style={styles.scratchPayTitle}>Full payment</strong>
                                  <span style={styles.toggleHint}>Service total must be above threshold</span>
                                </span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={row.fullPayScratchEnabled !== false}
                                  aria-label={`${meta.label} full payment scratch`}
                                  style={row.fullPayScratchEnabled !== false ? styles.switchOn : styles.switchOff}
                                  onClick={() =>
                                    setScratchByService((prev) => ({
                                      ...prev,
                                      BEAUTY: {
                                        ...prev.BEAUTY,
                                        fullPayScratchEnabled: prev.BEAUTY.fullPayScratchEnabled === false,
                                      },
                                    }))
                                  }
                                >
                                  <span
                                    style={row.fullPayScratchEnabled !== false ? styles.knobOn : styles.knobOff}
                                  />
                                </button>
                              </div>
                              {row.fullPayScratchEnabled !== false ? (
                                <div className="town-settings-scratch-row">
                                  {SCRATCH_AMOUNT_FIELDS.map(({ field, label }) => (
                                    <label key={field} style={styles.scratchField}>
                                      <span style={styles.dealMiniLabel}>{label}</span>
                                      <span style={styles.dealField}>
                                        <span style={styles.dealPrefix}>₹</span>
                                        <input
                                          style={styles.dealInput}
                                          inputMode="numeric"
                                          maxLength={6}
                                          value={String(row[field])}
                                          aria-label={`${meta.label} full ${label}`}
                                          onChange={(e) => {
                                            const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                                            setScratchByService((prev) => ({
                                              ...prev,
                                              BEAUTY: { ...prev.BEAUTY, [field]: digits },
                                            }));
                                          }}
                                        />
                                      </span>
                                    </label>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                            <div style={styles.scratchPayLine}>
                              <div style={styles.scratchPayHead}>
                                <span>
                                  <strong style={styles.scratchPayTitle}>Partial payment</strong>
                                  <span style={styles.toggleHint}>
                                    Prepay at booking; card issued after rating
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={row.partialPrepayEnabled === true}
                                  aria-label={`${meta.label} partial payment scratch`}
                                  style={row.partialPrepayEnabled === true ? styles.switchOn : styles.switchOff}
                                  onClick={() =>
                                    setScratchByService((prev) => ({
                                      ...prev,
                                      BEAUTY: {
                                        ...prev.BEAUTY,
                                        partialPrepayEnabled: prev.BEAUTY.partialPrepayEnabled !== true,
                                      },
                                    }))
                                  }
                                >
                                  <span
                                    style={row.partialPrepayEnabled === true ? styles.knobOn : styles.knobOff}
                                  />
                                </button>
                              </div>
                              {row.partialPrepayEnabled === true ? (
                                <div className="town-settings-scratch-row">
                                  {SCRATCH_PARTIAL_FIELDS.map(({ field, label }) => (
                                    <label key={field} style={styles.scratchField}>
                                      <span style={styles.dealMiniLabel}>{label}</span>
                                      <span style={styles.dealField}>
                                        <span style={styles.dealPrefix}>₹</span>
                                        <input
                                          style={styles.dealInput}
                                          inputMode="numeric"
                                          maxLength={6}
                                          value={String(row[field] ?? '')}
                                          aria-label={`${meta.label} partial ${label}`}
                                          onChange={(e) => {
                                            const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                                            setScratchByService((prev) => ({
                                              ...prev,
                                              BEAUTY: { ...prev.BEAUTY, [field]: digits },
                                            }));
                                          }}
                                        />
                                      </span>
                                    </label>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          </>
                        ) : (
                          <div className="town-settings-scratch-row">
                            {SCRATCH_AMOUNT_FIELDS.map(({ field, label }) => (
                              <label key={field} style={styles.scratchField}>
                                <span style={styles.dealMiniLabel}>{label}</span>
                                <span style={styles.dealField}>
                                  <span style={styles.dealPrefix}>₹</span>
                                  <input
                                    style={styles.dealInput}
                                    inputMode="numeric"
                                    maxLength={6}
                                    value={String(row[field])}
                                    aria-label={`${meta.label} ${label}`}
                                    onChange={(e) => {
                                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                                      setScratchByService((prev) => ({
                                        ...prev,
                                        [key]: { ...prev[key], [field]: digits },
                                      }));
                                    }}
                                  />
                                </span>
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {isConfigSection && !loading && section === 'delivery' ? (
            <section style={cardStyle}>
              <div className="town-settings-delivery-row">
                <TextField
                  label="Min order value (₹)"
                  type="number"
                  min={0}
                  value={String(minOrderValue)}
                  onChange={(e) => setMinOrderValue(Math.max(0, Number(e.target.value) || 0))}
                />
                <div style={styles.modeBlock}>
                  <p style={styles.label}>Delivery fee mode</p>
                  <div style={styles.modeRow}>
                    <button
                      type="button"
                      style={deliveryMode === 'DEFAULT' ? styles.modeActive : styles.modeBtn}
                      onClick={() => setDeliveryMode('DEFAULT')}
                    >
                      Default (platform)
                    </button>
                    <button
                      type="button"
                      style={deliveryMode === 'SLAB' ? styles.modeActive : styles.modeBtn}
                      onClick={() => setDeliveryMode('SLAB')}
                    >
                      Slab-wise
                    </button>
                  </div>
                </div>
              </div>
              <div className="town-settings-delivery-row">
                <TextField
                  label="Window from"
                  type="time"
                  value={windowStart}
                  onChange={(e) => setWindowStart(e.target.value)}
                />
                <TextField
                  label="Window to"
                  type="time"
                  value={windowEnd}
                  onChange={(e) => setWindowEnd(e.target.value)}
                />
              </div>
              <p style={styles.hint}>Buyers see Today or Tomorrow in this window (IST). Same for every order in the town.</p>
              <div className="town-settings-delivery-row">
                <TextField
                  label="Hub heavy bag warning (items)"
                  type="number"
                  min={1}
                  max={99}
                  value={String(hubHeavyBagItemWarningThreshold)}
                  onChange={(e) =>
                    setHubHeavyBagItemWarningThreshold(
                      Math.min(99, Math.max(1, Math.round(Number(e.target.value) || 8))),
                    )
                  }
                />
              </div>
              <p style={styles.hint}>
                Hub order list highlights a bag when it has more than this many items (may be heavy).
              </p>
              {deliveryMode === 'DEFAULT' ? (
                <p style={styles.hint}>
                  Uses delivery fee from Settings → Checkout: <strong>₹{platformDeliveryFee.toFixed(2)}</strong>
                </p>
              ) : (
                <p style={styles.hint}>Fee depends on cart value (items − coupon). Leave max blank for “and above”.</p>
              )}

              {deliveryMode === 'SLAB' ? (
                <div style={styles.slabs}>
                  <div className="town-settings-slab-head">
                    <span>Min ₹</span>
                    <span>Max ₹</span>
                    <span>Fee ₹</span>
                    <span />
                  </div>
                  {slabs.map((slab, index) => (
                    <div key={index} className="town-settings-slab-row">
                      <input
                        style={styles.slabInput}
                        type="number"
                        min={0}
                        value={slab.minOrderValue}
                        onChange={(e) =>
                          updateSlab(index, { minOrderValue: Math.max(0, Number(e.target.value) || 0) })
                        }
                      />
                      <input
                        style={styles.slabInput}
                        type="number"
                        min={0}
                        placeholder="∞"
                        value={slab.maxOrderValue ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          updateSlab(index, {
                            maxOrderValue: raw === '' ? null : Math.max(0, Number(raw) || 0),
                          });
                        }}
                      />
                      <input
                        style={styles.slabInput}
                        type="number"
                        min={0}
                        value={slab.deliveryFee}
                        onChange={(e) =>
                          updateSlab(index, { deliveryFee: Math.max(0, Number(e.target.value) || 0) })
                        }
                      />
                      <button
                        type="button"
                        style={styles.removeBtn}
                        disabled={slabs.length <= 1}
                        onClick={() => setSlabs((prev) => prev.filter((_, i) => i !== index))}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setSlabs((prev) => {
                        const last = prev[prev.length - 1];
                        const nextMin =
                          last?.maxOrderValue != null
                            ? Number(last.maxOrderValue) + 1
                            : (last?.minOrderValue ?? 0) + 500;
                        return [...prev, { minOrderValue: nextMin, maxOrderValue: null, deliveryFee: 0 }];
                      })
                    }
                  >
                    + Add slab
                  </Button>
                </div>
              ) : null}
            </section>
        ) : null}

        {section === 'hub-pay' ? (
          <TownIncentiveDialog
            ref={hubPayRef}
            embedded
            town={town}
            token={token}
            onClose={onClose}
            onSaved={onSaved}
            onEmbeddedState={setHubPayUi}
            onOpenChangeLog={() => openTownChangeLog('town-incentives')}
          />
        ) : null}

        {section === 'vendor-delivery' ? (
          <TownVendorAgentDeliveryDialog
            ref={vendorDeliveryRef}
            embedded
            readOnly={readOnly}
            town={town}
            token={token}
            onClose={onClose}
            onSaved={onSaved}
            onEmbeddedState={setVendorDeliveryUi}
            onOpenChangeLog={() => openTownChangeLog('town-vendor-agent-delivery')}
          />
        ) : null}

        {section === 'profile' ? (
          <section style={cardStyle}>
            <h3 style={styles.sectionTitle}>Display name</h3>
            <p style={styles.hint}>
              Shown to buyers, vendors, and in this admin. State stays{' '}
              <strong>{town.state ?? town.stateCode}</strong>; the label becomes &quot;{townNameDraft.trim() || '…'},{' '}
              {town.state ?? town.stateCode}&quot;.
            </p>
            <TextField
              label="Town name"
              value={townNameDraft}
              disabled={readOnly || nameBusy}
              onChange={(e) => setTownNameDraft(e.target.value)}
            />
            <p style={styles.muted}>
              Town code <strong>{town.townCode}</strong> does not change when you rename.
            </p>
          </section>
        ) : null}

        {section === 'status' ? (
          <section style={cardStyle}>
            <h3 style={styles.sectionTitle}>Town on platform</h3>
            <p style={styles.hint}>
              {townDisabled
                ? 'This town is disabled. Buyers and vendors cannot operate until you enable it again.'
                : 'This town is live. Disable to pause orders and access without deleting the town.'}
            </p>
            <p style={styles.statusLine}>
              Current status:{' '}
              <span style={townDisabled ? styles.pillDanger : styles.pillOk}>
                {townDisabled ? 'Disabled' : 'Enabled'}
              </span>
            </p>
            {townDisabled ? (
              <Button disabled={townStatusBusy || readOnly} onClick={() => onRequestTownStatus('ENABLED')}>
                {townStatusBusy ? '…' : 'Enable town'}
              </Button>
            ) : (
              <Button variant="ghost" disabled={townStatusBusy || readOnly} onClick={() => onRequestTownStatus('DISABLED')}>
                {townStatusBusy ? '…' : 'Disable town'}
              </Button>
            )}
          </section>
        ) : null}

        {section === 'log' && token ? (
          <AdminHistoryPanel
            key={logTabId}
            token={token}
            townId={town.id}
            tabs={TOWN_AUDIT_TABS}
            defaultTabId={logTabId}
            embedded
            compact
            inlineScroll
            refreshTick={historyTick}
          />
        ) : null}
            </div>

            {!loading || !isConfigSection || section === 'vendor-delivery' || section === 'hub-pay' || section === 'profile' || section === 'status' ? (
              <div style={styles.actions}>
                {section === 'profile' ? (
                  <Button disabled={nameBusy || readOnly || !townNameDraft.trim()} onClick={() => void onSaveName()}>
                    {nameBusy ? 'Saving…' : 'Save name'}
                  </Button>
                ) : null}
                {isConfigSection && !loading ? (
                  <Button disabled={busy || readOnly} onClick={() => void onSave()}>
                    {busy ? 'Saving…' : section === 'services' ? 'Save services' : 'Save checkout settings'}
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  disabled={busy || nameBusy || vendorDeliveryUi.busy || hubPayUi.busy}
                  onClick={onClose}
                >
                  {embedded ? 'Back to towns' : 'Close'}
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
  );

  return (
    <>
      {embedded ? (
        <>
          <style>{PANEL_CSS}</style>
          {settingsPanel}
        </>
      ) : (
        createPortal(
          <div style={styles.backdrop} role="presentation">
            <style>{PANEL_CSS}</style>
            {settingsPanel}
          </div>,
          document.body,
        )
      )}
      <Toast
        open={Boolean(toast)}
        message={toast?.message ?? ''}
        brandName={toast?.tone === 'success' ? APP_NAME : undefined}
        tone={toast?.tone ?? 'success'}
        placement="center"
        durationMs={3500}
        onClose={() => setToast(null)}
      />
    </>
  );
}

const PANEL_CSS = `
  .town-settings-panel {
    width: min(980px, 100%);
    max-height: min(92vh, 880px);
    overflow: hidden;
    background: var(--bg-elevated);
    border-radius: 16px;
    padding: 1rem 1.05rem 1.05rem;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    box-shadow: 0 18px 48px rgba(2, 6, 12, 0.28);
  }
  .town-settings-panel--hub-pay {
    width: min(1080px, 100%);
    max-height: min(96vh, 940px);
  }
  .town-settings-panel--page {
    width: 100%;
    max-width: none;
    max-height: none;
    min-height: calc(100dvh - 8.75rem);
    height: auto;
    border-radius: 12px;
    padding: 0.65rem 0.9rem 0.85rem;
    box-shadow: none;
    border: 1px solid var(--border);
  }
  .town-settings-panel--page.town-settings-panel--hub-pay {
    width: 100%;
    max-height: none;
  }
  .town-settings-panel--page .town-settings-side {
    width: 13.5rem;
  }
  .town-settings-panel--page .town-settings-layout {
    min-height: min(72vh, 720px);
  }
  .town-settings-layout {
    display: flex;
    flex: 1 1 auto;
    min-height: 0;
    gap: 0;
    border: 1px solid var(--border);
    border-radius: 12px;
    overflow: hidden;
    background: var(--bg);
  }
  .town-settings-side {
    width: 11.5rem;
    flex-shrink: 0;
    padding: 0.65rem 0.5rem;
    border-right: 1px solid var(--border);
    background: color-mix(in srgb, var(--bg-elevated) 92%, var(--border));
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0;
  }
  .town-settings-side-group {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .town-settings-side-group--sep {
    margin-top: 0.85rem;
    padding-top: 0.85rem;
    border-top: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
  }
  .town-settings-side-label {
    font-family: var(--font-display);
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.02em;
    text-transform: none;
    color: var(--text);
  }
  .town-settings-side .town-settings-side-group button {
    font-family: var(--font-body);
  }
  .town-settings-main {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg-elevated);
  }
  .town-settings-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    padding: 0 0.65rem 0.65rem;
  }
  .town-settings-scroll--embedded-form {
    flex: 0 0 auto;
    overflow: visible;
    min-height: auto;
  }
  .town-settings-panel--hub-pay .town-settings-main,
  .town-settings-panel--vendor-delivery .town-settings-main {
    overflow: visible;
  }
  .town-settings-panel--page.town-settings-panel--hub-pay .town-settings-layout,
  .town-settings-panel--page.town-settings-panel--vendor-delivery .town-settings-layout {
    min-height: auto;
  }
  .town-settings-panel input[type='color'] {
    width: 28px;
    height: 28px;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
  }
  .town-settings-deal-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.4rem;
  }
  .town-settings-scratch-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.4rem;
  }
  .town-settings-delivery-row {
    display: grid;
    grid-template-columns: minmax(140px, 1fr) minmax(200px, 1.3fr);
    gap: 0.55rem;
    align-items: end;
  }
  .town-settings-slab-head,
  .town-settings-slab-row {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr auto;
    gap: 0.4rem;
    align-items: center;
  }
  .town-settings-slab-head {
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--text-muted);
  }
  @media (max-width: 760px) {
    .town-settings-panel {
      width: 100%;
      max-height: 100vh;
      height: 100%;
      border-radius: 0;
      padding: 0.8rem 0.75rem 1rem;
    }
    .town-settings-layout {
      flex-direction: column;
    }
    .town-settings-side {
      width: 100%;
      flex-direction: row;
      flex-wrap: wrap;
      border-right: none;
      border-bottom: 1px solid var(--border);
      max-height: none;
    }
    .town-settings-delivery-row,
    .town-settings-slab-head,
    .town-settings-slab-row {
      grid-template-columns: 1fr;
    }
    .town-settings-deal-row {
      grid-template-columns: 1fr 1fr;
    }
    .town-settings-scratch-row {
      grid-template-columns: 1fr 1fr;
    }
  }
`;

const styles: Record<string, CSSProperties> = {
  backdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 80,
    background: 'rgba(2, 6, 12, 0.5)',
    display: 'grid',
    placeItems: 'center',
    padding: '0.75rem',
  },
  head: { display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'flex-start' },
  mainSub: { margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  mainHead: {
    padding: '0.65rem 0.65rem 0.35rem',
    display: 'grid',
    gap: '0.35rem',
    borderBottom: '1px solid var(--border)',
    flexShrink: 0,
  },
  mainHeadCompact: {
    padding: '0.55rem 0.65rem 0.25rem',
    borderBottom: '1px solid var(--border)',
    flexShrink: 0,
  },
  mainHeadWithActions: {
    padding: '0.55rem 0.65rem 0.4rem',
    borderBottom: '1px solid var(--border)',
    flexShrink: 0,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.45rem 0.65rem',
  },
  mainHeadActions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.4rem',
    alignItems: 'center',
    marginLeft: 'auto',
  },
  mainTitle: {
    margin: 0,
    fontSize: '1rem',
    fontWeight: 800,
    fontFamily: 'var(--font-display)',
  },
  sideGroup: {},
  sideGroupTitle: {
    margin: '0 0.35rem 0.2rem',
  },
  sideItem: {
    appearance: 'none',
    border: 'none',
    background: 'transparent',
    textAlign: 'left',
    padding: '0.4rem 0.55rem',
    borderRadius: 8,
    fontSize: '0.82rem',
    fontWeight: 650,
    fontFamily: 'var(--font-body)',
    color: 'var(--text-muted)',
    cursor: 'pointer',
  },
  sideItemActive: {
    appearance: 'none',
    border: 'none',
    background: 'var(--bg-elevated)',
    textAlign: 'left',
    padding: '0.4rem 0.55rem',
    borderRadius: 8,
    fontSize: '0.82rem',
    fontWeight: 700,
    fontFamily: 'var(--font-body)',
    color: 'var(--text)',
    cursor: 'pointer',
    boxShadow: 'inset 3px 0 0 var(--accent)',
  },
  title: { margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.2rem', fontWeight: 800 },
  sub: { margin: '0.15rem 0 0', color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 600 },
  close: {
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    borderRadius: 8,
    width: 32,
    height: 32,
    cursor: 'pointer',
    flexShrink: 0,
  },
  card: {
    display: 'grid',
    gap: '0.5rem',
    padding: '0.65rem 0.7rem',
    border: '1px solid var(--border)',
    borderRadius: 10,
    background: 'var(--bg)',
    minWidth: 0,
    maxWidth: 640,
  },
  cardWide: {
    display: 'grid',
    gap: '0.5rem',
    padding: '0.65rem 0.7rem',
    border: '1px solid var(--border)',
    borderRadius: 10,
    background: 'var(--bg)',
    minWidth: 0,
  },
  sectionTitle: {
    margin: 0,
    fontSize: '0.78rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  },
  muted: { margin: 0, color: 'var(--text-muted)' },
  label: { margin: '0 0 0.28rem', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)' },
  fieldRow: { display: 'flex', gap: '0.55rem', alignItems: 'flex-end', flexWrap: 'wrap' },
  fieldGrow: { flex: '1 1 180px', minWidth: 0 },
  swatchRow: { display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' },
  swatch: {
    width: 26,
    height: 26,
    border: 'none',
    borderRadius: 999,
    cursor: 'pointer',
    padding: 0,
  },
  colorPick: {
    width: 26,
    height: 26,
    overflow: 'hidden',
    borderRadius: 999,
    border: '1px solid var(--border)',
  },
  hexInput: {
    width: 88,
    padding: '0.28rem 0.4rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '0.78rem',
    fontWeight: 700,
  },
  previewTile: {
    flex: '0 0 auto',
    width: 88,
    borderRadius: 10,
    padding: '0.4rem 0.35rem',
    display: 'grid',
    gap: '0.28rem',
    justifyItems: 'center',
    boxShadow: '0 4px 12px rgba(0,0,0,0.16)',
  },
  previewEyebrow: {
    fontSize: '0.58rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
  },
  previewPill: {
    background: '#fff',
    borderRadius: 999,
    padding: '0.08rem 0.4rem',
    fontSize: '0.78rem',
    fontWeight: 800,
  },
  hireDriverCard: {
    display: 'grid',
    gap: '0.5rem',
    padding: '0.5rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
  },
  hireFeeRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '0.55rem',
    padding: '0 0.15rem 0.15rem',
  },
  hireFeeField: { display: 'grid', gap: '0.2rem', fontSize: 13, minWidth: 0 },
  hireFeeInput: {
    width: '100%',
    maxWidth: '100%',
    padding: '6px 8px',
    borderRadius: 8,
    border: '1px solid #cbd5e1',
    boxSizing: 'border-box',
  },
  toggleRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.7rem',
    padding: '0.1rem 0.15rem',
    borderRadius: 8,
    background: 'transparent',
    border: 'none',
    cursor: 'default',
  },
  toggleTitle: { display: 'block', fontSize: '0.86rem' },
  toggleHint: { display: 'block', marginTop: 2, fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600, lineHeight: 1.3 },
  sectionLead: { margin: '0 0 0.65rem', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  scratchServiceList: { display: 'grid', gap: '0.55rem' },
  scratchBlock: {
    display: 'grid',
    gap: '0.45rem',
    padding: '0.45rem 0.5rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
  },
  scratchHead: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.7rem',
  },
  scratchPayLine: {
    display: 'grid',
    gap: '0.35rem',
    padding: '0.35rem 0.4rem',
    borderRadius: 8,
    border: '1px dashed var(--border)',
  },
  scratchPayHead: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.55rem',
  },
  scratchPayTitle: { fontSize: '0.82rem' },
  dealField: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.15rem',
    border: '1px solid var(--border)',
    borderRadius: 8,
    background: 'var(--bg-elevated)',
    padding: '0 0.4rem',
    minHeight: 36,
  },
  dealPrefix: { fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-muted)' },
  dealFieldOff: { opacity: 0.55, pointerEvents: 'none' },
  dealMiniLabel: {
    display: 'block',
    fontSize: '0.68rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
    marginBottom: 2,
  },
  scratchField: { display: 'grid', gap: 0, minWidth: 0 },
  scratchSelect: {
    width: '100%',
    minHeight: 36,
    borderRadius: 10,
    border: '1px solid var(--border)',
    padding: '0.35rem 0.5rem',
    fontSize: '0.82rem',
    fontWeight: 700,
    background: 'var(--bg)',
    color: 'var(--text)',
  },
  dealInput: {
    width: '100%',
    minWidth: 0,
    border: 'none',
    background: 'transparent',
    color: 'var(--text)',
    fontSize: '0.9rem',
    fontWeight: 700,
    padding: '0.4rem 0',
    outline: 'none',
  },
  switchOn: {
    width: 42,
    height: 24,
    border: 'none',
    borderRadius: 999,
    background: 'var(--accent)',
    padding: 2,
    cursor: 'pointer',
    flexShrink: 0,
  },
  switchOff: {
    width: 42,
    height: 24,
    border: 'none',
    borderRadius: 999,
    background: 'var(--border)',
    padding: 2,
    cursor: 'pointer',
    flexShrink: 0,
  },
  knobOn: {
    display: 'block',
    width: 20,
    height: 20,
    borderRadius: 999,
    background: '#fff',
    marginLeft: 'auto',
  },
  knobOff: {
    display: 'block',
    width: 20,
    height: 20,
    borderRadius: 999,
    background: '#fff',
  },
  modeBlock: { display: 'grid', gap: '0.28rem', minWidth: 0 },
  modeRow: { display: 'flex', gap: '0.35rem', flexWrap: 'wrap' },
  modeBtn: {
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text-muted)',
    borderRadius: 999,
    padding: '0.38rem 0.75rem',
    fontSize: '0.78rem',
    fontWeight: 650,
    cursor: 'pointer',
  },
  modeActive: {
    border: '1px solid var(--accent)',
    background: 'var(--accent-soft)',
    color: 'var(--accent-hover)',
    borderRadius: 999,
    padding: '0.38rem 0.75rem',
    fontSize: '0.78rem',
    fontWeight: 750,
    cursor: 'pointer',
  },
  hint: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.4 },
  slabs: { display: 'grid', gap: '0.4rem' },
  slabInput: {
    width: '100%',
    boxSizing: 'border-box',
    padding: '0.4rem 0.5rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '0.86rem',
  },
  removeBtn: {
    border: 'none',
    background: 'transparent',
    color: 'var(--danger, #b91c1c)',
    fontWeight: 700,
    fontSize: '0.75rem',
    cursor: 'pointer',
    padding: '0.25rem',
    justifySelf: 'start',
  },
  actions: {
    display: 'flex',
    gap: '0.5rem',
    flexWrap: 'wrap',
    flexShrink: 0,
    padding: '0.55rem 0.65rem',
    borderTop: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
  },
  statusLine: { margin: '0.25rem 0 0.75rem', fontSize: '0.88rem', fontWeight: 600 },
  pillOk: {
    fontSize: '0.7rem',
    fontWeight: 800,
    letterSpacing: '0.03em',
    textTransform: 'uppercase',
    padding: '0.15rem 0.45rem',
    borderRadius: 6,
    background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
    color: 'var(--accent)',
  },
  pillDanger: {
    fontSize: '0.7rem',
    fontWeight: 800,
    letterSpacing: '0.03em',
    textTransform: 'uppercase',
    padding: '0.15rem 0.45rem',
    borderRadius: 6,
    background: 'var(--danger-soft, #fee2e2)',
    color: 'var(--danger, #b42318)',
  },
  inlineLink: {
    color: 'var(--accent)',
    fontWeight: 600,
    textDecoration: 'underline',
    textUnderlineOffset: '2px',
  },
};
