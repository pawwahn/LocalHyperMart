import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { listEnabledTowns, type TownVm } from '@/features/towns/api/townsApi';
import { changeCartTown } from '@/features/shop/api/shopApi';
import { apiRequest } from '@/shared/api/http';
import { useAuth } from '@/shared/auth/AuthContext';
import {
  loadTownPreference,
  saveTownPreference,
  type TownPreference,
} from './townPreference';
import { applyTownTheme, DEFAULT_DEAL_PRICES, DEFAULT_TOWN_THEME, parseDealPrices } from './townTheme';
import { formatDeliveryWindow } from './deliveryWindow';

type TownContextValue = {
  towns: TownVm[];
  /** Empty until the buyer selects a town. */
  townId: string;
  townLabel: string;
  hasTown: boolean;
  themeColor: string;
  bestDealsEnabled: boolean;
  dealPrices: number[];
  codEnabled: boolean;
  upiEnabled: boolean;
  codCharge: number;
  platformFee: number;
  laundryEnabled: boolean;
  /** False while shop settings for the current town are still loading. */
  laundryReady: boolean;
  beautyEnabled: boolean;
  beautyReady: boolean;
  /** Town admin minimum online prepay for pay-at-parlour glam bookings. */
  beautyMinPrepayAmount: number;
  /** Extra fee on pay-at-parlour glam bookings. */
  beautyParlourPaymentFee: number;
  beautyScratchEnabled: boolean;
  beautyScratchPrepayFilter: 'BOTH' | 'FULL' | 'PARTIAL';
  beautyScratchRewardMax: number;
  beautyScratchRewardDisplayMax: number;
  beautyScratchRewardMin: number;
  beautyScratchMinOrderAmount: number;
  beautyScratchPartialEnabled: boolean;
  beautyScratchPartialRewardMax: number;
  beautyScratchPartialRewardMin: number;
  beautyScratchPartialMinPrepayAmount: number;
  beautyScratchPartialRewardDisplayMax: number;
  diagnosticsEnabled: boolean;
  diagnosticsReady: boolean;
  homeServicesEnabled: boolean;
  homeServicesReady: boolean;
  homeServicesCodEnabled: boolean;
  homeServicesUpiEnabled: boolean;
  homeServicesPlatformFeeFlat: number;
  homeServicesBookingFeeFlat: number;
  homeServicesCodSurchargeAmount: number;
  instaAssistBuyerCommissionPercent: number;
  instaAssistLabourCommissionPercent: number;
  foodDeliveryEnabled: boolean;
  foodDeliveryReady: boolean;
  driverHireEnabled: boolean;
  driverHireBookingFee: number;
  driverHireSearchRingKm: number;
  driverHireSearchMaxRadiusKm: number;
  driverHireRouteAvgSpeedKmh: number;
  driverHireRouteFeasibilityBufferHours: number;
  driverHireReady: boolean;
  groceryEnabled: boolean;
  groceryReady: boolean;
  vendorAgentDeliveryEnabled: boolean;
  diagnosticsPlatformFeeFlat: number;
  diagnosticsCodEnabled: boolean;
  diagnosticsCodSurchargeAmount: number;
  deliveryWindowLabel: string;
  loading: boolean;
  error: string | null;
  /** One-shot message after a town switch (cart cleared, etc.). */
  switchNotice: string | null;
  clearSwitchNotice: () => void;
  pickerOpen: boolean;
  openPicker: () => void;
  closePicker: () => void;
  selectTown: (town: TownVm) => Promise<void>;
  reloadTowns: () => Promise<void>;
};

const TownContext = createContext<TownContextValue | null>(null);

/** Short header label: "Chirala" or "Chirala, AP" — never "Chirala, Andhra Pradesh, AP". */
function shortTownName(displayName: string | null | undefined): string {
  if (!displayName) return '';
  const noParen = displayName.replace(/\s*\(.*\)\s*$/, '').trim();
  // displayName is often "Chirala, Andhra Pradesh"
  const beforeComma = noParen.split(',')[0]?.trim();
  return beforeComma || noParen;
}

function labelFor(pref: TownPreference | null, towns: TownVm[], townId: string): string {
  const match = towns.find((t) => t.id === townId);
  const name = shortTownName(match?.displayName ?? (pref?.townId === townId ? pref.displayName : ''));
  if (!name) return 'Choose your town';
  const stateCode = match?.stateCode ?? (pref?.townId === townId ? pref.stateCode : undefined);
  return stateCode ? `${name}, ${stateCode}` : name;
}

export function TownProvider({ children }: { children: ReactNode }) {
  const { session, setSession } = useAuth();
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [pref, setPref] = useState<TownPreference | null>(() => loadTownPreference());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [themeColor, setThemeColor] = useState(DEFAULT_TOWN_THEME);
  const [bestDealsEnabled, setBestDealsEnabled] = useState(true);
  const [dealPrices, setDealPrices] = useState<number[]>(DEFAULT_DEAL_PRICES);
  const [codEnabled, setCodEnabled] = useState(true);
  const [upiEnabled, setUpiEnabled] = useState(true);
  const [codCharge, setCodCharge] = useState(0);
  const [platformFee, setPlatformFee] = useState(0);
  const [laundryEnabled, setLaundryEnabled] = useState(false);
  const [laundryReady, setLaundryReady] = useState(false);
  const [beautyEnabled, setBeautyEnabled] = useState(false);
  const [beautyReady, setBeautyReady] = useState(false);
  const [beautyMinPrepayAmount, setBeautyMinPrepayAmount] = useState(0);
  const [beautyParlourPaymentFee, setBeautyParlourPaymentFee] = useState(0);
  const [beautyScratchEnabled, setBeautyScratchEnabled] = useState(false);
  const [beautyScratchPrepayFilter, setBeautyScratchPrepayFilter] = useState<'BOTH' | 'FULL' | 'PARTIAL'>('BOTH');
  const [beautyScratchRewardMax, setBeautyScratchRewardMax] = useState(0);
  const [beautyScratchRewardDisplayMax, setBeautyScratchRewardDisplayMax] = useState(0);
  const [beautyScratchRewardMin, setBeautyScratchRewardMin] = useState(0);
  const [beautyScratchMinOrderAmount, setBeautyScratchMinOrderAmount] = useState(0);
  const [beautyScratchPartialEnabled, setBeautyScratchPartialEnabled] = useState(false);
  const [beautyScratchPartialRewardMax, setBeautyScratchPartialRewardMax] = useState(0);
  const [beautyScratchPartialRewardMin, setBeautyScratchPartialRewardMin] = useState(0);
  const [beautyScratchPartialMinPrepayAmount, setBeautyScratchPartialMinPrepayAmount] = useState(0);
  const [beautyScratchPartialRewardDisplayMax, setBeautyScratchPartialRewardDisplayMax] = useState(0);
  const [diagnosticsEnabled, setDiagnosticsEnabled] = useState(false);
  const [diagnosticsReady, setDiagnosticsReady] = useState(false);
  const [homeServicesEnabled, setHomeServicesEnabled] = useState(false);
  const [homeServicesReady, setHomeServicesReady] = useState(false);
  const [homeServicesCodEnabled, setHomeServicesCodEnabled] = useState(true);
  const [homeServicesUpiEnabled, setHomeServicesUpiEnabled] = useState(true);
  const [homeServicesPlatformFeeFlat, setHomeServicesPlatformFeeFlat] = useState(0);
  const [homeServicesBookingFeeFlat, setHomeServicesBookingFeeFlat] = useState(0);
  const [homeServicesCodSurchargeAmount, setHomeServicesCodSurchargeAmount] = useState(0);
  const [instaAssistBuyerCommissionPercent, setInstaAssistBuyerCommissionPercent] = useState(0);
  const [instaAssistLabourCommissionPercent, setInstaAssistLabourCommissionPercent] = useState(15);
  const [foodDeliveryEnabled, setFoodDeliveryEnabled] = useState(false);
  const [foodDeliveryReady, setFoodDeliveryReady] = useState(false);
  const [driverHireEnabled, setDriverHireEnabled] = useState(false);
  const [driverHireBookingFee, setDriverHireBookingFee] = useState(0);
  const [driverHireSearchRingKm, setDriverHireSearchRingKm] = useState(5);
  const [driverHireSearchMaxRadiusKm, setDriverHireSearchMaxRadiusKm] = useState(50);
  const [driverHireRouteAvgSpeedKmh, setDriverHireRouteAvgSpeedKmh] = useState(65);
  const [driverHireRouteFeasibilityBufferHours, setDriverHireRouteFeasibilityBufferHours] = useState(3);
  const [driverHireReady, setDriverHireReady] = useState(false);
  const [groceryEnabled, setGroceryEnabled] = useState(true);
  const [groceryReady, setGroceryReady] = useState(false);
  const [vendorAgentDeliveryEnabled, setVendorAgentDeliveryEnabled] = useState(false);
  const [diagnosticsPlatformFeeFlat, setDiagnosticsPlatformFeeFlat] = useState(0);
  const [diagnosticsCodEnabled, setDiagnosticsCodEnabled] = useState(true);
  const [diagnosticsCodSurchargeAmount, setDiagnosticsCodSurchargeAmount] = useState(0);
  const [windowStart, setWindowStart] = useState('17:00');
  const [windowEnd, setWindowEnd] = useState('19:00');
  const [clock, setClock] = useState(() => Date.now());
  const [switchNotice, setSwitchNotice] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const reloadTowns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await listEnabledTowns();
      setTowns(items);
    } catch (err) {
      setTowns([]);
      setError(err instanceof Error ? err.message : 'Could not load towns');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadTowns();
  }, [reloadTowns]);

  // After login / profile refresh, align stored preference with session town (session wins).
  useEffect(() => {
    if (!session?.townId) return;
    setPref((current) => {
      if (current?.townId === session.townId) return current;
      const match = towns.find((t) => t.id === session.townId);
      const next: TownPreference = {
        townId: session.townId,
        displayName: match?.displayName ?? current?.displayName ?? 'Selected town',
        stateCode: match?.stateCode ?? current?.stateCode,
      };
      saveTownPreference(next);
      return next;
    });
  }, [session?.townId, towns]);

  // Prompt until the buyer has a town (Gate A: no silent pilot-town fallback).
  useEffect(() => {
    if (loading) return;
    if (pref?.townId || session?.townId) return;
    if (towns.length === 0) return;
    setPickerOpen(true);
  }, [loading, pref?.townId, session?.townId, towns.length]);

  const townId = session?.townId || pref?.townId || '';
  const hasTown = Boolean(townId);
  const townLabel = hasTown ? labelFor(pref, towns, townId) : 'Choose your town';

  const prevTownIdRef = useRef(townId);
  useEffect(() => {
    const prev = prevTownIdRef.current;
    prevTownIdRef.current = townId;
    if (!prev && townId && pickerOpen) {
      setPickerOpen(false);
    }
  }, [townId, pickerOpen]);

  useEffect(() => {
    if (!townId) {
      setThemeColor(DEFAULT_TOWN_THEME);
      setBestDealsEnabled(true);
      setDealPrices(DEFAULT_DEAL_PRICES);
      setCodEnabled(true);
      setUpiEnabled(true);
      setCodCharge(0);
      setPlatformFee(0);
      setWindowStart('17:00');
      setWindowEnd('19:00');
      setLaundryEnabled(false);
      setBeautyEnabled(false);
      setDiagnosticsEnabled(false);
      setLaundryReady(true);
      setBeautyReady(true);
      setDiagnosticsReady(true);
      applyTownTheme(DEFAULT_TOWN_THEME);
      return;
    }
    let cancelled = false;
    setLaundryEnabled(false);
    setBeautyEnabled(false);
    setDiagnosticsEnabled(false);
    setFoodDeliveryEnabled(false);
    setGroceryEnabled(true);
    setLaundryReady(false);
    setBeautyReady(false);
    setDiagnosticsReady(false);
    setFoodDeliveryReady(false);
    setDriverHireReady(false);
    setGroceryReady(false);
    void apiRequest<{
      themeColor?: string;
      bestDealsEnabled?: boolean;
      dealPrices?: number[];
      codEnabled?: boolean;
      upiEnabled?: boolean;
      codCharge?: number;
      deliveryWindowStart?: string;
      deliveryWindowEnd?: string;
      laundryEnabled?: boolean;
      beautyEnabled?: boolean;
      beautyMinPrepayAmount?: number;
      beautyParlourPaymentFee?: number;
      beautyScratchEnabled?: boolean;
      beautyScratchPrepayFilter?: string;
      beautyScratchRewardMax?: number;
      beautyScratchRewardDisplayMax?: number;
      beautyScratchRewardMin?: number;
      beautyScratchMinOrderAmount?: number;
      beautyScratchPartialEnabled?: boolean;
      beautyScratchPartialRewardMax?: number;
      beautyScratchPartialRewardMin?: number;
      beautyScratchPartialMinPrepayAmount?: number;
      beautyScratchPartialRewardDisplayMax?: number;
      platformFee?: number;
      diagnosticsEnabled?: boolean;
      homeServicesEnabled?: boolean;
      homeServicesCodEnabled?: boolean;
      homeServicesUpiEnabled?: boolean;
      homeServicesPlatformFeeFlat?: number;
      homeServicesBookingFeeFlat?: number;
      homeServicesCodSurchargeAmount?: number;
      instaAssistBuyerCommissionPercent?: number;
      instaAssistLabourCommissionPercent?: number;
      foodDeliveryEnabled?: boolean;
      driverHireEnabled?: boolean;
      driverHireBookingFee?: number;
      driverHireSearchRingKm?: number;
      driverHireSearchMaxRadiusKm?: number;
      driverHireRouteAvgSpeedKmh?: number;
      driverHireRouteFeasibilityBufferHours?: number;
      groceryEnabled?: boolean;
      vendorAgentDeliveryEnabled?: boolean;
      diagnosticsPlatformFeeFlat?: number;
      diagnosticsCodEnabled?: boolean;
      diagnosticsCodSurchargeAmount?: number;
    }>(
      `/api/v1/towns/${townId}/shop-settings`,
      { timeoutMs: 8_000 },
    )
      .then((data) => {
        if (cancelled) return;
        const color = data?.themeColor?.trim() || DEFAULT_TOWN_THEME;
        setThemeColor(color);
        setBestDealsEnabled(data?.bestDealsEnabled !== false);
        setDealPrices(parseDealPrices(data?.dealPrices));
        setCodEnabled(data?.codEnabled !== false);
        setUpiEnabled(data?.upiEnabled !== false);
        const charge = Number(data?.codCharge);
        setCodCharge(Number.isFinite(charge) && charge >= 0 ? charge : 0);
        const fee = Number(data?.platformFee);
        setPlatformFee(Number.isFinite(fee) && fee >= 0 ? fee : 0);
        setWindowStart(data?.deliveryWindowStart || '17:00');
        setWindowEnd(data?.deliveryWindowEnd || '19:00');
        setLaundryEnabled(data?.laundryEnabled === true);
        setBeautyEnabled(data?.beautyEnabled === true);
        const glamMin = Number(data?.beautyMinPrepayAmount);
        setBeautyMinPrepayAmount(Number.isFinite(glamMin) && glamMin >= 0 ? glamMin : 0);
        const parlourFee = Number(data?.beautyParlourPaymentFee);
        setBeautyParlourPaymentFee(Number.isFinite(parlourFee) && parlourFee >= 0 ? parlourFee : 0);
        setBeautyScratchEnabled(data?.beautyScratchEnabled === true);
        const prepayFilter = String(data?.beautyScratchPrepayFilter ?? 'BOTH').toUpperCase();
        setBeautyScratchPrepayFilter(
          prepayFilter === 'FULL' || prepayFilter === 'PARTIAL' ? prepayFilter : 'BOTH',
        );
        const scratchMax = Number(data?.beautyScratchRewardMax);
        setBeautyScratchRewardMax(Number.isFinite(scratchMax) && scratchMax > 0 ? scratchMax : 0);
        const scratchDisplayMax = Number(data?.beautyScratchRewardDisplayMax);
        setBeautyScratchRewardDisplayMax(
          Number.isFinite(scratchDisplayMax) && scratchDisplayMax > 0 ? scratchDisplayMax : 0,
        );
        const scratchMin = Number(data?.beautyScratchRewardMin);
        setBeautyScratchRewardMin(Number.isFinite(scratchMin) && scratchMin > 0 ? scratchMin : 0);
        const scratchThreshold = Number(data?.beautyScratchMinOrderAmount);
        setBeautyScratchMinOrderAmount(Number.isFinite(scratchThreshold) && scratchThreshold > 0 ? scratchThreshold : 0);
        setBeautyScratchPartialEnabled(data?.beautyScratchPartialEnabled === true);
        const partialMax = Number(data?.beautyScratchPartialRewardMax);
        setBeautyScratchPartialRewardMax(Number.isFinite(partialMax) && partialMax > 0 ? partialMax : 0);
        const partialMin = Number(data?.beautyScratchPartialRewardMin);
        setBeautyScratchPartialRewardMin(Number.isFinite(partialMin) && partialMin > 0 ? partialMin : 0);
        const partialThreshold = Number(data?.beautyScratchPartialMinPrepayAmount);
        setBeautyScratchPartialMinPrepayAmount(
          Number.isFinite(partialThreshold) && partialThreshold > 0 ? partialThreshold : 0,
        );
        const partialDisplayMax = Number(data?.beautyScratchPartialRewardDisplayMax);
        setBeautyScratchPartialRewardDisplayMax(
          Number.isFinite(partialDisplayMax) && partialDisplayMax > 0 ? partialDisplayMax : 0,
        );
        setDiagnosticsEnabled(data?.diagnosticsEnabled === true);
        setHomeServicesEnabled(data?.homeServicesEnabled === true);
        setHomeServicesCodEnabled(data?.homeServicesCodEnabled !== false);
        setHomeServicesUpiEnabled(data?.homeServicesUpiEnabled !== false);
        const hsFee = Number(data?.homeServicesPlatformFeeFlat);
        setHomeServicesPlatformFeeFlat(Number.isFinite(hsFee) && hsFee >= 0 ? hsFee : 0);
        const hsBooking = Number(data?.homeServicesBookingFeeFlat);
        setHomeServicesBookingFeeFlat(Number.isFinite(hsBooking) && hsBooking >= 0 ? hsBooking : 0);
        const hsCod = Number(data?.homeServicesCodSurchargeAmount);
        setHomeServicesCodSurchargeAmount(Number.isFinite(hsCod) && hsCod >= 0 ? hsCod : 0);
        const instaBuyer = Number(data?.instaAssistBuyerCommissionPercent);
        setInstaAssistBuyerCommissionPercent(Number.isFinite(instaBuyer) && instaBuyer >= 0 ? instaBuyer : 0);
        const instaLabour = Number(data?.instaAssistLabourCommissionPercent);
        setInstaAssistLabourCommissionPercent(Number.isFinite(instaLabour) && instaLabour >= 0 ? instaLabour : 15);
        setFoodDeliveryEnabled(data?.foodDeliveryEnabled === true);
        setDriverHireEnabled(data?.driverHireEnabled === true);
        const dhFee = Number(data?.driverHireBookingFee);
        setDriverHireBookingFee(Number.isFinite(dhFee) && dhFee >= 0 ? dhFee : 0);
        const dhRing = Number(data?.driverHireSearchRingKm);
        setDriverHireSearchRingKm(Number.isFinite(dhRing) && dhRing > 0 ? dhRing : 5);
        const dhMax = Number(data?.driverHireSearchMaxRadiusKm);
        setDriverHireSearchMaxRadiusKm(Number.isFinite(dhMax) && dhMax > 0 ? dhMax : 50);
        const dhSpeed = Number(data?.driverHireRouteAvgSpeedKmh);
        setDriverHireRouteAvgSpeedKmh(Number.isFinite(dhSpeed) && dhSpeed >= 20 ? dhSpeed : 65);
        const dhBuf = Number(data?.driverHireRouteFeasibilityBufferHours);
        setDriverHireRouteFeasibilityBufferHours(Number.isFinite(dhBuf) && dhBuf >= 0 ? dhBuf : 3);
        setGroceryEnabled(data?.groceryEnabled !== false);
        setVendorAgentDeliveryEnabled(data?.vendorAgentDeliveryEnabled === true);
        const diagFee = Number(data?.diagnosticsPlatformFeeFlat);
        setDiagnosticsPlatformFeeFlat(Number.isFinite(diagFee) && diagFee >= 0 ? diagFee : 0);
        setDiagnosticsCodEnabled(data?.diagnosticsCodEnabled !== false);
        const diagCod = Number(data?.diagnosticsCodSurchargeAmount);
        setDiagnosticsCodSurchargeAmount(Number.isFinite(diagCod) && diagCod >= 0 ? diagCod : 0);
        setLaundryReady(true);
        setBeautyReady(true);
        setDiagnosticsReady(true);
        setHomeServicesReady(true);
        setFoodDeliveryReady(true);
        setDriverHireReady(true);
        setGroceryReady(true);
        applyTownTheme(color);
      })
      .catch(() => {
        if (cancelled) return;
        setThemeColor(DEFAULT_TOWN_THEME);
        setBestDealsEnabled(true);
        setDealPrices(DEFAULT_DEAL_PRICES);
        setCodEnabled(true);
        setUpiEnabled(true);
        setCodCharge(0);
        setPlatformFee(0);
        setWindowStart('17:00');
        setWindowEnd('19:00');
        setLaundryEnabled(false);
        setBeautyEnabled(false);
        setBeautyMinPrepayAmount(0);
        setBeautyParlourPaymentFee(0);
        setBeautyScratchEnabled(false);
        setBeautyScratchPrepayFilter('BOTH');
        setBeautyScratchRewardMax(0);
        setBeautyScratchRewardMin(0);
        setBeautyScratchMinOrderAmount(0);
        setDiagnosticsEnabled(false);
        setHomeServicesEnabled(false);
        setHomeServicesCodEnabled(true);
        setHomeServicesUpiEnabled(true);
        setHomeServicesPlatformFeeFlat(0);
        setHomeServicesBookingFeeFlat(0);
        setHomeServicesCodSurchargeAmount(0);
        setInstaAssistBuyerCommissionPercent(0);
        setFoodDeliveryEnabled(false);
        setDriverHireEnabled(false);
        setDriverHireBookingFee(0);
        setDriverHireSearchRingKm(5);
        setDriverHireSearchMaxRadiusKm(50);
        setDriverHireRouteAvgSpeedKmh(65);
        setDriverHireRouteFeasibilityBufferHours(3);
        setGroceryEnabled(true);
        setVendorAgentDeliveryEnabled(false);
        setDiagnosticsPlatformFeeFlat(0);
        setDiagnosticsCodEnabled(true);
        setDiagnosticsCodSurchargeAmount(0);
        setLaundryReady(true);
        setBeautyReady(true);
        setDiagnosticsReady(true);
        setHomeServicesReady(true);
        setFoodDeliveryReady(true);
        setDriverHireReady(true);
        setGroceryReady(true);
        applyTownTheme(DEFAULT_TOWN_THEME);
      });
    return () => {
      cancelled = true;
    };
  }, [townId]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const deliveryWindowLabel = useMemo(
    () => (hasTown ? formatDeliveryWindow(windowStart, windowEnd, clock) : ''),
    [hasTown, windowStart, windowEnd, clock],
  );

  const selectTown = useCallback(
    async (town: TownVm) => {
      const previousTownId = session?.townId || pref?.townId || '';
      const next: TownPreference = {
        townId: town.id,
        displayName: town.displayName,
        stateCode: town.stateCode,
      };
      saveTownPreference(next);
      setPref(next);
      setPickerOpen(false);
      setError(null);

      if (session) {
        const accessToken = session.accessToken;
        // Apply town on session immediately so shop-settings (laundry/glam tabs) reload for the new town.
        setSession({ ...session, townId: town.id });
        if (previousTownId && previousTownId !== town.id) {
          try {
            await changeCartTown(accessToken, town.id, true);
          } catch (err) {
            setSwitchNotice(
              err instanceof Error
                ? `Town updated, but cart sync failed: ${err.message}`
                : 'Town updated, but cart sync failed. Try adding an item again.',
            );
          }
        }
        void apiRequest('/api/v1/users/me', {
          method: 'PATCH',
          token: accessToken,
          body: { defaultTownId: town.id },
          timeoutMs: 8_000,
        }).catch(() => undefined);
      }
    },
    [session, setSession, pref?.townId, towns],
  );

  const value = useMemo(
    () => ({
      towns,
      townId,
      townLabel,
      hasTown,
      themeColor,
      bestDealsEnabled,
      dealPrices,
      codEnabled,
      upiEnabled,
      codCharge,
      platformFee,
      laundryEnabled,
      laundryReady,
      beautyEnabled,
      beautyReady,
      beautyMinPrepayAmount,
      beautyParlourPaymentFee,
      beautyScratchEnabled,
      beautyScratchPrepayFilter,
      beautyScratchRewardMax,
      beautyScratchRewardDisplayMax,
      beautyScratchRewardMin,
      beautyScratchMinOrderAmount,
      beautyScratchPartialEnabled,
      beautyScratchPartialRewardDisplayMax,
      beautyScratchPartialRewardMax,
      beautyScratchPartialRewardMin,
      beautyScratchPartialMinPrepayAmount,
      diagnosticsEnabled,
      diagnosticsReady,
      homeServicesEnabled,
      homeServicesReady,
      homeServicesCodEnabled,
      homeServicesUpiEnabled,
      homeServicesPlatformFeeFlat,
      homeServicesBookingFeeFlat,
      homeServicesCodSurchargeAmount,
      instaAssistBuyerCommissionPercent,
      instaAssistLabourCommissionPercent,
      foodDeliveryEnabled,
      foodDeliveryReady,
      driverHireEnabled,
      driverHireBookingFee,
      driverHireSearchRingKm,
      driverHireSearchMaxRadiusKm,
      driverHireRouteAvgSpeedKmh,
      driverHireRouteFeasibilityBufferHours,
      driverHireReady,
      groceryEnabled,
      groceryReady,
      vendorAgentDeliveryEnabled,
      diagnosticsPlatformFeeFlat,
      diagnosticsCodEnabled,
      diagnosticsCodSurchargeAmount,
      deliveryWindowLabel,
      loading,
      error,
      switchNotice,
      clearSwitchNotice: () => setSwitchNotice(null),
      pickerOpen,
      openPicker: () => setPickerOpen(true),
      closePicker: () => {
        // Keep picker open until a town is chosen.
        if (!session?.townId && !pref?.townId) return;
        setPickerOpen(false);
      },
      selectTown,
      reloadTowns,
    }),
    [
      towns,
      townId,
      townLabel,
      hasTown,
      themeColor,
      bestDealsEnabled,
      dealPrices,
      codEnabled,
      upiEnabled,
      codCharge,
      platformFee,
      laundryEnabled,
      laundryReady,
      beautyEnabled,
      beautyReady,
      beautyMinPrepayAmount,
      beautyParlourPaymentFee,
      beautyScratchEnabled,
      beautyScratchPrepayFilter,
      beautyScratchRewardMax,
      beautyScratchRewardDisplayMax,
      beautyScratchRewardMin,
      beautyScratchMinOrderAmount,
      beautyScratchPartialEnabled,
      beautyScratchPartialRewardDisplayMax,
      beautyScratchPartialRewardMax,
      beautyScratchPartialRewardMin,
      beautyScratchPartialMinPrepayAmount,
      diagnosticsEnabled,
      diagnosticsReady,
      homeServicesEnabled,
      homeServicesReady,
      homeServicesCodEnabled,
      homeServicesUpiEnabled,
      homeServicesPlatformFeeFlat,
      homeServicesBookingFeeFlat,
      homeServicesCodSurchargeAmount,
      instaAssistBuyerCommissionPercent,
      instaAssistLabourCommissionPercent,
      foodDeliveryEnabled,
      foodDeliveryReady,
      driverHireEnabled,
      driverHireBookingFee,
      driverHireSearchRingKm,
      driverHireSearchMaxRadiusKm,
      driverHireRouteAvgSpeedKmh,
      driverHireRouteFeasibilityBufferHours,
      driverHireReady,
      groceryEnabled,
      groceryReady,
      vendorAgentDeliveryEnabled,
      diagnosticsPlatformFeeFlat,
      diagnosticsCodEnabled,
      diagnosticsCodSurchargeAmount,
      deliveryWindowLabel,
      loading,
      error,
      switchNotice,
      pickerOpen,
      selectTown,
      reloadTowns,
      session?.townId,
      pref?.townId,
    ],
  );

  return <TownContext.Provider value={value}>{children}</TownContext.Provider>;
}

export function useTown(): TownContextValue {
  const ctx = useContext(TownContext);
  if (!ctx) throw new Error('useTown must be used within TownProvider');
  return ctx;
}
