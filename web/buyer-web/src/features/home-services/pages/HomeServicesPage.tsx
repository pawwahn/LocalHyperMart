import { LoadingBlock } from '@/shared/ui';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { addressesNavTarget } from '@/features/shop/lib/addressReturn';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { useTown } from '@/shared/town/TownContext';
import { ApiError } from '@/shared/api/http';
import { listAddresses, type AddressDto } from '@/features/shop/api/shopApi';
import { CheckoutDismissedError, openGatewayCheckout, preloadGatewayCheckout } from '@/features/shop/lib/gatewayCheckout';
import { PaymentGatewayChoices, usePaymentGateways } from '@/features/shop/components/PaymentGatewayChoices';
import { confirmOnlinePaymentResilient } from '@/features/shop/api/shopApi';
import { resolveOnlineCheckout, tenDigitIndianPhone } from '@/features/shop/lib/loadOnlineCheckout';
import {
  fetchHomeServicesCatalog,
  placeHomeServiceOrder,
  retryHomeServicePayment,
  type HomeServiceCategory,
  type HomeServiceOption,
  type HomeServiceSubJob,
} from '../api/homeServicesApi';
import { HERO_PHOTO, HOW_PAY_PHOTO, HOW_SEE_PHOTO, HOW_WINDOW_PHOTO, categoryPhoto, jobHint, jobPhoto, optionPhoto } from './homeServiceImages';
import { HomeServicePriceBreakup } from './HomeServicePriceBreakup';
import { useWallet } from '@/features/shop/hooks/useWallet';
import { rupeeCommission } from '@/shared/lib/rupeeCommission';
import './homeServicesUi.css';

type SlotChoice = {
  id: string;
  dayKey: string;
  day: string;
  label: string;
  start: string;
  end: string;
};

type VisitDayChoice = {
  dayKey: string;
  day: string;
  weekday: string;
  dayNum: number;
};

function money(n: number) {
  return `₹${Number(n || 0).toFixed(0)}`;
}

function durationLabel(mins: number) {
  if (mins >= 60 && mins % 60 === 0) return `${mins / 60} hr`;
  if (mins > 60) return `${Math.floor(mins / 60)} hr ${mins % 60} min`;
  return `${mins} min`;
}

/** Dropdown shows saved label + line 1 only (not pincode mash) so choices stay distinct. */
function addressLine1Option(a: AddressDto): string {
  const line1 = a.line1?.trim();
  const tag = a.label?.trim();
  if (line1 && tag) return `${tag} · ${line1}`;
  if (line1) return line1;
  return tag || 'Address line 1';
}

function groupsOf(job: HomeServiceSubJob | null) {
  const groups: { group: string; label: string; multi: boolean; options: HomeServiceOption[] }[] = [];
  for (const option of job?.options ?? []) {
    const existing = groups.find((g) => g.group === option.group);
    if (existing) existing.options.push(option);
    else {
      groups.push({
        group: option.group,
        label: option.groupLabel || option.group,
        multi: option.group === 'TASK',
        options: [option],
      });
    }
  }
  return groups;
}

function defaultSelection(job: HomeServiceSubJob | null) {
  const selected: Record<string, string[]> = {};
  for (const group of groupsOf(job)) {
    selected[group.group] = group.multi ? [] : group.options[0] ? [group.options[0].code] : [];
  }
  return selected;
}

function selectedCodes(selection: Record<string, string[]>) {
  return Object.values(selection).flat();
}

function visitPrice(job: HomeServiceSubJob | null, codes: string[]) {
  if (!job) return 0;
  let visit = Number(job.defaultPrice || 0);
  const chosen = new Set(codes);
  for (const option of job.options ?? []) {
    if (!chosen.has(option.code)) continue;
    if (option.priceMode === 'REPLACE') visit = Number(option.price || 0);
    else visit += Number(option.price || 0);
  }
  return visit;
}

function istParts(when: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(when);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  return { year: pick('year'), month: pick('month'), day: pick('day'), hour: pick('hour') };
}

function istStamp(year: number, month: number, day: number, hour: number) {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const hh = String(hour).padStart(2, '0');
  return new Date(`${year}-${mm}-${dd}T${hh}:00:00+05:30`);
}

function addIstDays(year: number, month: number, day: number, add: number) {
  const next = new Date(Date.UTC(year, month - 1, day + add, 6, 0, 0));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

function hourLabel(hour: number) {
  if (hour === 12) return '12 pm';
  if (hour === 24) return '12 am';
  if (hour > 12) return `${hour - 12} pm`;
  return `${hour} am`;
}

const ARRIVAL_HOURS = 2;
const DAY_END_HOUR = 20;
const LATE_DAY_END_HOUR = 22;
const SLOT_START_HOURS = [8, 10, 12, 14, 16, 18];
const BOOKING_DAYS_AHEAD = 14;

function visitHours(durationMinutes: number) {
  const hours = Number(durationMinutes || 0) / 60;
  return Math.max(hours > 0 ? hours : ARRIVAL_HOURS, ARRIVAL_HOURS);
}

function latestFinishHour(workHours: number) {
  return workHours >= 10 ? DAY_END_HOUR : LATE_DAY_END_HOUR;
}

function istDayLabel(year: number, month: number, day: number, offsetFromToday: number) {
  if (offsetFromToday === 0) return 'Today';
  if (offsetFromToday === 1) return 'Tomorrow';
  const d = new Date(Date.UTC(year, month - 1, day, 6, 0, 0));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(d);
}

function istWeekdayShort(year: number, month: number, day: number) {
  const d = new Date(Date.UTC(year, month - 1, day, 6, 0, 0));
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(d);
}

function visitDaysFromSlots(slots: SlotChoice[]): VisitDayChoice[] {
  const seen = new Set<string>();
  const days: VisitDayChoice[] = [];
  for (const slot of slots) {
    if (seen.has(slot.dayKey)) continue;
    seen.add(slot.dayKey);
    const [year, month, day] = slot.dayKey.split('-').map(Number);
    days.push({
      dayKey: slot.dayKey,
      day: slot.day,
      weekday: istWeekdayShort(year, month, day),
      dayNum: day,
    });
  }
  return days;
}

function buildSlots(durationMinutes = 60, now = new Date()): SlotChoice[] {
  const workHours = visitHours(durationMinutes);
  const finishBy = latestFinishHour(workHours);
  const here = istParts(now);
  const days: { year: number; month: number; day: number; dayLabel: string }[] = [];
  for (let offset = 0; offset < BOOKING_DAYS_AHEAD; offset++) {
    const parts = offset === 0 ? here : addIstDays(here.year, here.month, here.day, offset);
    days.push({
      ...parts,
      dayLabel: istDayLabel(parts.year, parts.month, parts.day, offset),
    });
  }
  const slots: SlotChoice[] = [];
  for (const day of days) {
    for (const hour of SLOT_START_HOURS) {
      if (hour + workHours > finishBy) continue;
      const start = istStamp(day.year, day.month, day.day, hour);
      if (start.getTime() < now.getTime() + 2 * 60 * 60 * 1000) continue;
      const end = new Date(start.getTime() + workHours * 60 * 60 * 1000);
      const dayKey = `${day.year}-${day.month}-${day.day}`;
      slots.push({
        id: `${dayKey}-${hour}`,
        dayKey,
        day: day.dayLabel,
        label: `${hourLabel(hour)} – ${hourLabel(hour + ARRIVAL_HOURS)}`,
        start: start.toISOString(),
        end: end.toISOString(),
      });
    }
  }
  return slots;
}

function Photo({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const bust = src.includes('?') ? src : `${src}?v=4`;
  return <img className={className} src={bust} alt={alt} loading="lazy" decoding="async" />;
}

function startingPrice(category: HomeServiceCategory) {
  const prices = (category.subJobs ?? []).map((job) => Number(job.startsAt ?? job.defaultPrice ?? 0));
  return prices.length ? Math.min(...prices) : 0;
}

export function HomeServicesPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const catParam = params.get('cat') ?? '';
  const jobParam = params.get('job') ?? '';
  const addressesReturnTo = useMemo(() => {
    const q = params.toString();
    return q ? `/services?${q}` : '/services';
  }, [params]);
  const {
    townId,
    townLabel,
    hasTown,
    homeServicesEnabled,
    homeServicesReady,
    homeServicesCodEnabled,
    homeServicesUpiEnabled,
    homeServicesPlatformFeeFlat,
    homeServicesBookingFeeFlat,
    homeServicesCodSurchargeAmount,
    instaAssistBuyerCommissionPercent,
    instaAssistLabourCommissionPercent,
  } = useTown();
  const gateways = usePaymentGateways(token);
  const { balance: walletBalance } = useWallet();
  const [useWalletForBooking, setUseWalletForBooking] = useState(true);
  const [buyerWorkNote, setBuyerWorkNote] = useState('');

  const [categories, setCategories] = useState<HomeServiceCategory[]>([]);
  const [addresses, setAddresses] = useState<AddressDto[]>([]);
  const [selection, setSelection] = useState<Record<string, string[]>>({});
  const [addressId, setAddressId] = useState('');
  const [slotId, setSlotId] = useState('');
  const [visitDayKey, setVisitDayKey] = useState('');
  const [payMethod, setPayMethod] = useState<'UPI' | 'COD'>('UPI');
  const [gateway, setGateway] = useState('RAZORPAY');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showRateCard, setShowRateCard] = useState(false);
  const [showBreakup, setShowBreakup] = useState(false);
  const [instaAssistSafeTaskAck, setInstaAssistSafeTaskAck] = useState(false);
  const [noTechnicianWalletRefundAck, setNoTechnicianWalletRefundAck] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!token || !townId || !homeServicesEnabled) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([fetchHomeServicesCatalog(token, townId), listAddresses(token)])
      .then(([cats, addrs]) => {
        if (cancelled) return;
        setCategories(cats ?? []);
        setAddresses(addrs ?? []);
        const primary = (addrs ?? []).find((a) => a.isDefault) ?? addrs?.[0];
        if (primary) setAddressId(primary.id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load services'))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, townId, homeServicesEnabled]);

  useEffect(() => {
    if (homeServicesUpiEnabled) setPayMethod('UPI');
    else if (homeServicesCodEnabled) setPayMethod('COD');
  }, [homeServicesCodEnabled, homeServicesUpiEnabled]);

  useEffect(() => {
    if (gateways.gateway) setGateway(gateways.gateway);
  }, [gateways.gateway]);

  const selectedJob: HomeServiceSubJob | null = useMemo(() => {
    if (!jobParam) return null;
    for (const category of categories) {
      const hit = category.subJobs.find((job) => job.code === jobParam);
      if (hit) return hit;
    }
    return null;
  }, [categories, jobParam]);
  const selectedCategory = useMemo(() => {
    const byParam = categories.find((c) => c.code === catParam);
    if (byParam) return byParam;
    if (!selectedJob) return null;
    return categories.find((c) => c.subJobs.some((job) => job.code === selectedJob.code)) ?? null;
  }, [categories, catParam, selectedJob]);

  useEffect(() => {
    if (!selectedJob) return;
    setSelection(defaultSelection(selectedJob));
    setShowRateCard(false);
    setShowBreakup(false);
    setInstaAssistSafeTaskAck(false);
    setNoTechnicianWalletRefundAck(false);
    setVisitDayKey('');
    setSlotId('');
  }, [selectedJob?.code]);

  const groups = useMemo(() => groupsOf(selectedJob), [selectedJob]);
  const slots = useMemo(
    () => buildSlots(selectedJob?.durationMinutes || 60),
    [selectedJob?.durationMinutes],
  );
  const visitDays = useMemo(() => visitDaysFromSlots(slots), [slots]);
  const slotsForDay = useMemo(
    () => slots.filter((slot) => slot.dayKey === visitDayKey),
    [slots, visitDayKey],
  );
  const codes = selectedCodes(selection);
  const platformFee = homeServicesPlatformFeeFlat || 0;
  const codFee = payMethod === 'COD' ? homeServicesCodSurchargeAmount || 0 : 0;
  const visit = visitPrice(selectedJob, codes);
  const instaAssist = selectedCategory?.code === 'INSTA_ASSIST';
  const bookingFee = instaAssist ? 0 : homeServicesBookingFeeFlat || 0;
  const buyerCommission = instaAssist ? rupeeCommission(visit, instaAssistBuyerCommissionPercent) : 0;
  const helperLabourCommission = instaAssist ? rupeeCommission(visit, instaAssistLabourCommissionPercent) : 0;
  const helperCashAtVisit = Math.max(0, visit - helperLabourCommission);
  const serviceAmount = visit + platformFee + bookingFee;
  const total = serviceAmount + buyerCommission + codFee;
  const instaAssistSplitPay =
    instaAssist && payMethod === 'UPI' && (selectedJob?.pricingKind || '').toUpperCase() === 'FIXED';
  const onlineBookingDue = instaAssistSplitPay
    ? platformFee + buyerCommission + helperLabourCommission
    : total;
  const walletCredit =
    payMethod === 'UPI' && useWalletForBooking && walletBalance > 0
      ? Math.min(walletBalance, onlineBookingDue)
      : 0;
  const payNow = Math.max(0, onlineBookingDue - walletCredit);
  const showSplitPayBreakdown = showBreakup && payMethod === 'UPI';

  const missingGroup = groups.find((g) => !g.multi && !(selection[g.group]?.length));
  const chosenSlot =
    slotsForDay.find((slot) => slot.id === slotId) ?? slotsForDay[0] ?? slots[0] ?? null;

  useEffect(() => {
    if (visitDays.length === 0) {
      setVisitDayKey('');
      return;
    }
    if (!visitDays.some((d) => d.dayKey === visitDayKey)) {
      setVisitDayKey(visitDays[0].dayKey);
    }
  }, [visitDays, visitDayKey]);

  useEffect(() => {
    if (slotsForDay.length === 0) return;
    if (!slotsForDay.some((slot) => slot.id === slotId)) {
      setSlotId(slotsForDay[0].id);
    }
  }, [slotsForDay, slotId]);

  const screen: 'discover' | 'jobs' | 'book' = selectedJob ? 'book' : selectedCategory ? 'jobs' : 'discover';

  const searchHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const hits: { category: HomeServiceCategory; job: HomeServiceSubJob }[] = [];
    for (const category of categories) {
      for (const job of category.subJobs ?? []) {
        const hay = `${category.name} ${job.name} ${jobHint(job.code)} ${category.code} ${job.code}`.toLowerCase();
        const aliases = `${hay} ${category.code === 'REFRIGERATOR' ? 'fridge' : ''} ${category.code === 'WASHING_MACHINE' ? 'washer washing' : ''} ${category.code === 'INSTA_ASSIST' ? 'helper home' : ''} ${category.code === 'AC' ? 'air conditioner cooling' : ''}`;
        if (aliases.includes(q)) hits.push({ category, job });
      }
    }
    return hits;
  }, [categories, query]);

  const popularJobs = useMemo(() => {
    const wanted = ['INSTA_45', 'AC_FOAM_JET_1', 'FRIDGE_CHECKUP', 'WM_JET', 'TV_INSTALL', 'PARCEL_WORK'];
    const hits: { category: HomeServiceCategory; job: HomeServiceSubJob }[] = [];
    for (const code of wanted) {
      for (const category of categories) {
        const job = category.subJobs.find((item) => item.code === code);
        if (job) hits.push({ category, job });
      }
    }
    return hits;
  }, [categories]);

  function openCategory(code: string) {
    setQuery('');
    setParams({ cat: code });
  }

  function openJob(categoryCode: string, jobCode: string) {
    setQuery('');
    setParams({ cat: categoryCode, job: jobCode });
  }

  function toggleOption(group: string, code: string, multi: boolean) {
    setSelection((prev) => {
      const current = prev[group] ?? [];
      if (!multi) return { ...prev, [group]: [code] };
      const next = current.includes(code) ? current.filter((c) => c !== code) : [...current, code];
      return { ...prev, [group]: next };
    });
  }

  async function book() {
    if (!token || !townId || !selectedJob || !addressId || !chosenSlot) {
      setError('Choose a service, slot, and address');
      return;
    }
    if (missingGroup) {
      setError(`Choose ${missingGroup.label}`);
      return;
    }
    if (instaAssist && !instaAssistSafeTaskAck) {
      setError('Please confirm the safety note below to continue');
      return;
    }
    if (payMethod === 'UPI' && !noTechnicianWalletRefundAck) {
      setError('Please agree to the wallet refund terms below to continue');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const order = await placeHomeServiceOrder(token, {
        townId,
        subJobCode: selectedJob.code,
        addressId,
        slotStart: chosenSlot.start,
        slotEnd: chosenSlot.end,
        paymentMethod: payMethod,
        paymentGateway: payMethod === 'UPI' ? gateway : undefined,
        useWallet: payMethod === 'UPI' ? useWalletForBooking : undefined,
        noTechnicianRefundToWalletAck: payMethod === 'UPI' ? true : undefined,
        contactPhone: tenDigitIndianPhone(session?.phone) ?? undefined,
        optionCodes: codes,
        buyerWorkNote: buyerWorkNote.trim() || undefined,
      });
      if (payMethod === 'COD') {
        navigate(`/services/orders/${order.id}`);
        return;
      }
      const dueOnline = Number(order.onlineAmountDue ?? payNow);
      let payError: string | undefined;
      if (dueOnline > 0 && order.payment) {
        preloadGatewayCheckout();
        try {
          const checkout = await resolveOnlineCheckout({
            token,
            payment: order.payment,
            paymentGateway: gateway,
            retry: () => retryHomeServicePayment(token, order.id, gateway),
          });
          const paid = await openGatewayCheckout(checkout, {
            contact: session?.phone ?? undefined,
          });
          await confirmOnlinePaymentResilient(token, paid);
        } catch (err) {
          if (!(err instanceof CheckoutDismissedError)) {
            payError = err instanceof ApiError || err instanceof Error ? err.message : 'Payment failed';
          }
        }
      }
      if (!payError) {
        window.dispatchEvent(new Event('hlm:wallet-invalidate'));
      }
      navigate(`/services/orders/${order.id}`, payError ? { state: { payError } } : undefined);
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.message);
      } else {
        setError(e instanceof Error ? e.message : 'Booking failed');
      }
    } finally {
      setBusy(false);
    }
  }

  function shell(children: ReactNode, dock?: ReactNode) {
    return (
      <PortalShell hideTitle showDeliveryBanner={false} showStickyCart={false}>
        <div className="hlm-hs">
          {children}
          {dock}
        </div>
      </PortalShell>
    );
  }

  function jobCard(category: HomeServiceCategory, job: HomeServiceSubJob) {
    return (
      <button key={job.code} type="button" className="hlm-hs-job" onClick={() => openJob(category.code, job.code)}>
        <span className="hlm-hs-job-photo">
          <Photo src={jobPhoto(job.code, category.code)} alt={job.name} />
          <b>{durationLabel(job.durationMinutes)}</b>
        </span>
        <span className="hlm-hs-job-copy">
          <strong>{job.name}</strong>
          <em>
            {jobHint(job.code)} · {job.pricingKind === 'VISIT_THEN_QUOTE' ? 'Visit, then quote' : 'Fixed price'}
          </em>
        </span>
        <span className="hlm-hs-price">
          {money(job.startsAt ?? job.defaultPrice)}
          <small>{job.pricingKind === 'VISIT_THEN_QUOTE' ? 'Starts at' : 'Book'}</small>
        </span>
      </button>
    );
  }

  if (!hasTown) {
    return shell(
      <div className="hlm-hs-empty">
        <p className="hlm-hs-muted">Choose your town to see available services.</p>
      </div>,
    );
  }

  if (homeServicesReady && !homeServicesEnabled) {
    return shell(
      <div className="hlm-hs-empty">
        <p className="hlm-hs-muted">Home services are not available in this town yet.</p>
        <Link to="/shop">Back to shop</Link>
      </div>,
    );
  }

  return shell(
    <>
      {screen === 'discover' ? (
        <>
          <header className="hlm-hs-hero">
            <Photo src={HERO_PHOTO} alt="Illustrated male and female helpers arriving for a home visit" className="hlm-hs-hero-photo" />
            <div className="hlm-hs-hero-copy">
              <p className="hlm-hs-kicker">Koya Home · {townLabel || 'Your town'}</p>
              <h1>Help at your door</h1>
              <p>Book a helper or technician for your home.</p>
            </div>
          </header>
          <input
            className="hlm-hs-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search a job, e.g. fridge or AC"
            aria-label="Search home services"
          />
          {!query.trim() ? (
            <ol className="hlm-hs-how">
              <li>
                <Photo src={HOW_SEE_PHOTO} alt="" />
                <span>
                  <b>1. Pick a job</b>
                  <i>Choose the work you need</i>
                </span>
              </li>
              <li>
                <Photo src={HOW_WINDOW_PHOTO} alt="" />
                <span>
                  <b>2. Choose a time</b>
                  <i>Pick a 2-hour slot</i>
                </span>
              </li>
              <li>
                <Photo src={HOW_PAY_PHOTO} alt="" />
                <span>
                  <b>3. Pay and book</b>
                  <i>UPI or cash on visit</i>
                </span>
              </li>
            </ol>
          ) : null}
        </>
      ) : (
        <div className="hlm-hs-banner">
          <Photo
            src={screen === 'book' && selectedJob ? jobPhoto(selectedJob.code, selectedCategory?.code) : categoryPhoto(selectedCategory?.code || '')}
            alt={screen === 'book' ? selectedJob?.name || 'Service' : selectedCategory?.name || 'Service'}
          />
          <div className="hlm-hs-banner-copy">
            <button
              type="button"
              className="hlm-hs-back"
              onClick={() => (screen === 'book' && selectedCategory ? setParams({ cat: selectedCategory.code }) : setParams({}))}
            >
              ← {screen === 'book' ? selectedCategory?.name || 'Jobs' : 'All services'}
            </button>
            <h1>{screen === 'book' ? selectedJob?.name : selectedCategory?.name}</h1>
            <p>
              {screen === 'book'
                ? `${durationLabel(selectedJob?.durationMinutes || 60)} visit · ${
                    selectedCategory?.code === 'INSTA_ASSIST' ? 'helper' : 'technician'
                  } comes in the chosen window`
                : `${selectedCategory?.subJobs.length || 0} jobs · prices for ${townLabel || 'this town'}`}
            </p>
          </div>
        </div>
      )}

      {loading ? <LoadingBlock variant="panel" /> : null}
      {error ? <p className="hlm-hs-error">{error}</p> : null}

      {screen === 'discover' ? (
        query.trim() ? (
          <div className="hlm-hs-jobs">
            {searchHits.length === 0 ? <p className="hlm-hs-muted">No matching jobs.</p> : null}
            {searchHits.map(({ category, job }) => jobCard(category, job))}
          </div>
        ) : (
          <>
            <div className="hlm-hs-section">
              <h2>Choose a service</h2>
            </div>
            <div className="hlm-hs-cats">
              {categories.map((category) => (
                <button key={category.code} type="button" className="hlm-hs-cat" onClick={() => openCategory(category.code)}>
                  <Photo src={categoryPhoto(category.code)} alt={category.name} />
                  <span>
                    <strong>{category.name}</strong>
                    <em>
                      {category.subJobs.length} jobs · from {money(startingPrice(category))}
                    </em>
                  </span>
                </button>
              ))}
            </div>
            {popularJobs.length > 0 ? (
              <>
                <div className="hlm-hs-section">
                  <h2>Popular jobs</h2>
                </div>
                <div className="hlm-hs-popular">
                  {popularJobs.map(({ category, job }) => (
                    <button key={job.code} type="button" className="hlm-hs-pop" onClick={() => openJob(category.code, job.code)}>
                      <Photo src={jobPhoto(job.code, category.code)} alt={job.name} />
                      <strong>{job.name}</strong>
                      <em>
                        {durationLabel(job.durationMinutes)} · {money(job.startsAt ?? job.defaultPrice)}
                      </em>
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </>
        )
      ) : null}

      {screen === 'jobs' && selectedCategory ? (
        <div className="hlm-hs-jobs">
          {selectedCategory.subJobs.map((job) => jobCard(selectedCategory, job))}
        </div>
      ) : null}

      {screen === 'book' && selectedJob ? (
        <>
          <div className="hlm-hs-steps" aria-label="Booking steps">
            <span>
              <em>1</em> Job
            </span>
            <span className="on">
              <em>2</em> Details
            </span>
            <span>
              <em>3</em> Pay
            </span>
          </div>

          <section className="hlm-hs-panel">
            <div className="hlm-hs-summary no-thumb">
              <span>
                <strong>{selectedJob.name}</strong>
                <em className="hlm-hs-muted">
                  {selectedJob.pricingKind === 'VISIT_THEN_QUOTE' ? 'Visit fee now, repair quote after inspection' : 'Fixed price for this visit'}
                </em>
              </span>
              <span className="hlm-hs-price">{money(visit)}</span>
            </div>
          </section>

          {groups.map((group) => (
            <section key={group.group} className="hlm-hs-panel">
              <h2>{group.label}</h2>
              <div className={group.options.length <= 4 ? 'hlm-hs-opts photos' : 'hlm-hs-opts photos wrap'}>
                {group.options.map((option) => {
                  const on = (selection[group.group] ?? []).includes(option.code);
                  return (
                    <button
                      key={option.code}
                      type="button"
                      className={on ? 'hlm-hs-opt photo on' : 'hlm-hs-opt photo'}
                      onClick={() => toggleOption(group.group, option.code, group.multi)}
                    >
                      <Photo src={optionPhoto(option, selectedJob.code, selectedCategory?.code)} alt={option.name} />
                      <b>{option.name}</b>
                      <i>
                        {option.priceMode === 'REPLACE'
                          ? money(option.price)
                          : Number(option.price) > 0
                            ? `+${money(option.price)}`
                            : money(option.price)}
                      </i>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}

          <section className="hlm-hs-panel">
            <label className="hlm-hs-work-note-label">
              Describe the work (optional)
              <textarea
                className="hlm-hs-work-note"
                value={buyerWorkNote}
                maxLength={400}
                rows={3}
                placeholder="If the pictures above do not match your job, write a few words so your helper knows what you need."
                onChange={(e) => setBuyerWorkNote(e.target.value)}
              />
            </label>
          </section>

          {(selectedJob.rateCard ?? []).length > 0 ? (
            <section className="hlm-hs-panel">
              <button type="button" className="hlm-hs-rate" onClick={() => setShowRateCard((v) => !v)}>
                <span>Standard rate card</span>
                <span>{showRateCard ? 'Hide' : 'View'}</span>
              </button>
              {showRateCard
                ? (selectedJob.rateCard ?? []).map((line) => (
                    <div key={line.code} className="hlm-hs-rate-line">
                      <span>
                        {line.name} · {line.kind === 'PARTS' ? 'Parts' : 'Labour'}
                      </span>
                      <strong>{money(line.price)}</strong>
                    </div>
                  ))
                : null}
              <p className="hlm-hs-note">After inspection, extra work is quoted only from this rate card.</p>
            </section>
          ) : null}

          <section className="hlm-hs-panel">
            <h2>Visit date &amp; window</h2>
            <p className="hlm-hs-note">Pick a date, then an arrival window. Helper stays {durationLabel(selectedJob.durationMinutes || 60)} after arrival.</p>
            {slots.length === 0 ? (
              <p className="hlm-hs-muted">
                No window left that fits a {durationLabel(selectedJob.durationMinutes || 60)} visit. Try tomorrow morning.
              </p>
            ) : (
              <>
                <p className="hlm-hs-slot-step">1. Choose date</p>
                <div className="hlm-hs-visit-days" role="listbox" aria-label="Visit date">
                  {visitDays.map((day) => (
                    <button
                      key={day.dayKey}
                      type="button"
                      role="option"
                      aria-selected={day.dayKey === visitDayKey}
                      className={day.dayKey === visitDayKey ? 'hlm-hs-visit-day on' : 'hlm-hs-visit-day'}
                      onClick={() => setVisitDayKey(day.dayKey)}
                    >
                      <span className="hlm-hs-visit-day-wd">{day.weekday}</span>
                      <strong className="hlm-hs-visit-day-num">{day.dayNum}</strong>
                      <em className="hlm-hs-visit-day-lbl">{day.day}</em>
                    </button>
                  ))}
                </div>
                <p className="hlm-hs-slot-step">2. Choose arrival window</p>
                {slotsForDay.length === 0 ? (
                  <p className="hlm-hs-muted">No windows on this date — pick another day.</p>
                ) : (
                  <div className="hlm-hs-slots hlm-hs-slots-times" role="listbox" aria-label="Arrival window">
                    {slotsForDay.map((slot) => (
                      <button
                        key={slot.id}
                        type="button"
                        role="option"
                        aria-selected={slot.id === chosenSlot?.id}
                        className={slot.id === chosenSlot?.id ? 'hlm-hs-slot on' : 'hlm-hs-slot'}
                        onClick={() => setSlotId(slot.id)}
                      >
                        <b>{slot.label}</b>
                        <i>{durationLabel(selectedJob.durationMinutes || 60)} visit</i>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          <section className="hlm-hs-panel">
            <div className="hlm-hs-row two">
              <label className="hlm-hs-label">
                Address line 1 *
                <select value={addressId} required onChange={(e) => setAddressId(e.target.value)}>
                  {addresses.map((a) => (
                    <option key={a.id} value={a.id}>
                      {addressLine1Option(a)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="hlm-hs-label">
                Pay with
                <div className="hlm-hs-pay">
                  {homeServicesUpiEnabled ? (
                    <button type="button" className={payMethod === 'UPI' ? 'on' : undefined} onClick={() => setPayMethod('UPI')}>
                      UPI
                    </button>
                  ) : null}
                  {homeServicesCodEnabled ? (
                    <button type="button" className={payMethod === 'COD' ? 'on' : undefined} onClick={() => setPayMethod('COD')}>
                      COD
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
            {addresses.length === 0 ? (
              <p className="hlm-hs-note">
                Add a town address to book.{' '}
                <Link to={addressesNavTarget(addressesReturnTo)}>Add address</Link>
              </p>
            ) : (
              <p className="hlm-hs-note">
                Need another address? <Link to={addressesNavTarget(addressesReturnTo)}>Manage addresses</Link>
              </p>
            )}
            {payMethod === 'UPI' ? (
              <PaymentGatewayChoices value={gateway} onChange={setGateway} options={gateways.options} />
            ) : null}
            {payMethod === 'UPI' && walletBalance > 0 ? (
              <label className="hlm-hs-wallet-use">
                <input
                  type="checkbox"
                  checked={useWalletForBooking}
                  onChange={(e) => setUseWalletForBooking(e.target.checked)}
                />
                Use wallet balance <strong>{money(walletBalance)}</strong>
                {useWalletForBooking && walletCredit > 0 ? ` (−${money(walletCredit)} on this booking)` : ''}
              </label>
            ) : null}
            {selectedJob.pricingKind === 'VISIT_THEN_QUOTE' ? (
              <p className="hlm-hs-note">Visit fee now; repair quote after inspection from the rate card.</p>
            ) : null}
          </section>
        </>
      ) : null}
    </>,
    screen === 'book' && selectedJob ? (
      <div className={instaAssistSplitPay ? 'hlm-hs-dock hlm-hs-dock--split-pay' : 'hlm-hs-dock'}>
        {showSplitPayBreakdown ? (
          <HomeServicePriceBreakup
            visit={visit}
            visitLabel={selectedJob.pricingKind === 'VISIT_THEN_QUOTE' ? 'Visit fee' : 'Service'}
            platformFee={platformFee}
            bookingFee={bookingFee}
            commission={buyerCommission}
            commissionPercent={instaAssist ? instaAssistBuyerCommissionPercent : 0}
            codFee={codFee}
            total={total}
            helperLabourCommission={instaAssistSplitPay ? helperLabourCommission : 0}
            helperLabourCommissionPercent={instaAssistSplitPay ? instaAssistLabourCommissionPercent : 0}
            cashAtVisit={instaAssistSplitPay ? helperCashAtVisit : 0}
            payOnlineNow={instaAssistSplitPay ? onlineBookingDue : undefined}
            splitPayCompact={instaAssistSplitPay}
          />
        ) : null}
        <div>
          <small>{chosenSlot ? `${chosenSlot.day} ${chosenSlot.label}` : 'Pick a window'}</small>
          <div className="hlm-hs-dock-total">
            <strong>{money(payNow > 0 ? payNow : instaAssistSplitPay ? onlineBookingDue : total)}</strong>
            {instaAssistSplitPay ? (
              <span className="hlm-hs-muted" style={{ display: 'block', fontSize: '0.72rem' }}>
                Pay {money(helperCashAtVisit)} cash to helper · {money(total)} total
              </span>
            ) : walletCredit > 0 ? (
              <span className="hlm-hs-muted" style={{ display: 'block', fontSize: '0.72rem' }}>
                {money(total)} total · {money(walletCredit)} from wallet
              </span>
            ) : null}
            {payMethod === 'UPI' ? (
              <button
                type="button"
                className="hlm-hs-breakup-link"
                aria-expanded={showBreakup}
                onClick={() => setShowBreakup((open) => !open)}
              >
                Breakup
              </button>
            ) : null}
          </div>
        </div>
        <div className="hlm-hs-dock-actions">
          {payMethod === 'UPI' ? (
            <label className="hlm-hs-dock-safety">
              <input
                type="checkbox"
                checked={noTechnicianWalletRefundAck}
                onChange={(e) => setNoTechnicianWalletRefundAck(e.target.checked)}
              />
              <span>
                I agree: if no technician accepts, the full amount I pay credits to my KoyaKart wallet
              </span>
            </label>
          ) : null}
          {instaAssist ? (
            <label className="hlm-hs-dock-safety">
              <input
                type="checkbox"
                checked={instaAssistSafeTaskAck}
                onChange={(e) => setInstaAssistSafeTaskAck(e.target.checked)}
              />
              <span>I confirm this is everyday work — no hazardous or unsafe work.</span>
            </label>
          ) : null}
          <button
            type="button"
            className="hlm-hs-dock-pay"
            disabled={
              busy ||
              !selectedJob ||
              !addressId ||
              !chosenSlot ||
              Boolean(missingGroup) ||
              (payMethod === 'UPI' && !noTechnicianWalletRefundAck) ||
              (instaAssist && !instaAssistSafeTaskAck)
            }
            onClick={() => void book()}
          >
            {busy
              ? 'Booking…'
              : payMethod === 'COD'
                ? 'Book with COD'
                : payNow <= 0
                  ? 'Book with wallet'
                  : instaAssistSplitPay
                    ? `Pay ${money(payNow)} online & book`
                    : 'Pay & book'}
          </button>
        </div>
      </div>
    ) : null,
  );
}
