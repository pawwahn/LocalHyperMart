import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DriverShell } from '../layout/DriverShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner, Button } from '@/shared/ui';
import {
  acceptInvite,
  fetchDriverMe,
  fetchSecurityDepositLedger,
  requestSecurityDepositRefund,
  fetchTownDriverHireRegisterSettings,
  purchaseAcceptRecharge,
  purchaseSecurityDepositTopUp,
  waitForAcceptTopUp,
  type DriverHireAcceptRechargePlanVm,
  fetchDriverHireActivityStats,
  fetchInvites,
  type DriverHireActivityStats,
  fetchTrips,
  rejectInvite,
  setOnline,
  acknowledgePerRideFee,
  confirmDriverSubscriptionPayment,
  purchaseSubscription,
  waitForDriverSubscription,
  updateDriverKyc,
  uploadKycPhoto,
  type DriverHireTrip,
  type DriverProfile,
  type DriverSecurityLedgerRow,
} from '../api/driverHireDriverApi';
import { openRazorpayCheckout } from '@/shared/lib/razorpayCheckout';
import { useHireDriverInviteAlert } from '../context/HireDriverInviteAlertContext';
import { DriverHireActivityMetrics } from '../components/DriverHireActivityMetrics';
import { DriverKycFilePick } from '../components/DriverKycFilePick';
import { emptyDriverHireActivityStats } from '../lib/driverHireActivityStats';
import { DriverPerRideFeeAlert } from '../components/DriverPerRideFeeAlert';
import { DriverNoShowAcceptAlert } from '../components/DriverNoShowAcceptAlert';
import { DriverScheduleRiskAlert } from '../components/DriverScheduleRiskAlert';
import {
  DriverNoShowPenaltyNotice,
  DriverSecurityDepositPanel,
} from '../components/DriverSecurityDepositPanel';
import { DriverAcceptTopUpCheckoutDialog } from '../components/DriverAcceptTopUpCheckoutDialog';
import { DriverSecurityDepositTopUpDialog } from '../components/DriverSecurityDepositTopUpDialog';
import { SECURITY_DEPOSIT_TOPUP_ACK_PLAN } from '../lib/driverSecurityDepositAck';
import { formatSubscriptionEnd, resolveDriverSubscription } from '../lib/driverSubscriptionState';
import { CheckoutDismissedError } from '@/shared/lib/razorpayCheckout';
import { driverTripEndIso, formatDriverTripWhen } from '../lib/driverTripSchedule';
import { normalizeTripType, tripTypeLabel } from '../lib/driverHireTripType';

const TRIP_CARD_CSS = `
  a.hlm-dh-trip-link {
    transition: box-shadow 0.18s ease, transform 0.18s ease, border-color 0.18s ease;
  }
  a.hlm-dh-trip-link:hover {
    box-shadow: var(--shadow-elevated);
    border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
    transform: translateY(-1px);
  }
  a.hlm-dh-trip-link:active {
    transform: translateY(0);
  }
  @media (max-width: 400px) {
    .hlm-dh-trip-schedule {
      grid-template-columns: 1fr !important;
    }
  }
`;

export function DriverHomePage() {
  const { session } = useAuth();
  const { inviteAlertVersion, dismissInvite } = useHireDriverInviteAlert();
  const token = session?.accessToken ?? '';
  const [me, setMe] = useState<DriverProfile | null>(null);
  const [invites, setInvites] = useState<DriverHireTrip[]>([]);
  const [activityStats, setActivityStats] = useState<DriverHireActivityStats | null>(null);
  const [trips, setTrips] = useState<DriverHireTrip[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [kycBusy, setKycBusy] = useState(false);
  const [aadhaarFile, setAadhaarFile] = useState<File | null>(null);
  const [dlFile, setDlFile] = useState<File | null>(null);
  const [perTripFee, setPerTripFee] = useState(0);
  const [securityDepositRequired, setSecurityDepositRequired] = useState(0);
  const [noShowPenalty, setNoShowPenalty] = useState(500);
  const [selectedPlan, setSelectedPlan] = useState<'MONTHLY' | 'YEARLY' | null>(null);
  const [acceptPlans, setAcceptPlans] = useState<DriverHireAcceptRechargePlanVm[]>([]);
  const [selectedAcceptPlanId, setSelectedAcceptPlanId] = useState<string | null>(null);
  const [showAcceptCheckout, setShowAcceptCheckout] = useState(false);
  const [topUpAgainOpen, setTopUpAgainOpen] = useState(false);
  const [showDepositCheckout, setShowDepositCheckout] = useState(false);
  const [depositTermsAcked, setDepositTermsAcked] = useState(false);
  const [perRideAcked, setPerRideAcked] = useState(false);
  const [showPerRideAlert, setShowPerRideAlert] = useState(false);
  const [payBusy, setPayBusy] = useState(false);
  const [tripTab, setTripTab] = useState<'invites' | 'trips'>('invites');
  const [acceptTarget, setAcceptTarget] = useState<DriverHireTrip | null>(null);
  const [scheduleRiskTarget, setScheduleRiskTarget] = useState<DriverHireTrip | null>(null);
  const [dutyTerms, setDutyTerms] = useState({
    penalty: 500,
    graceMinutes: 90,
    depositBalance: 0,
  });
  const [depositLedger, setDepositLedger] = useState<DriverSecurityLedgerRow[] | null>(null);
  const [depositLedgerLoading, setDepositLedgerLoading] = useState(false);
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);
  const depositLedgerWantedRef = useRef(false);
  const navigate = useNavigate();

  const depositLedgerRef = useRef<DriverSecurityLedgerRow[] | null>(null);
  depositLedgerRef.current = depositLedger;

  const loadDepositLedger = useCallback(async (opts?: { silent?: boolean }) => {
    if (!token) return;
    const silent = opts?.silent === true && depositLedgerRef.current != null;
    if (!silent) setDepositLedgerLoading(true);
    try {
      setDepositLedger(await fetchSecurityDepositLedger(token));
    } catch {
      if (!silent) setDepositLedger(null);
    } finally {
      if (!silent) setDepositLedgerLoading(false);
    }
  }, [token]);

  const ensureDepositLedger = useCallback(() => {
    depositLedgerWantedRef.current = true;
    void loadDepositLedger({ silent: depositLedgerRef.current != null });
  }, [loadDepositLedger]);

  const reload = useCallback(async () => {
    if (!token) return;
    let profile: DriverProfile;
    try {
      profile = await fetchDriverMe(token);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed');
      return;
    }
    setError(null);

    const [inv, tr, stats] = await Promise.all([
      fetchInvites(token).catch(() => null),
      fetchTrips(token).catch(() => null),
      fetchDriverHireActivityStats(token).catch(() => emptyDriverHireActivityStats()),
    ]);

    let monthly = profile.subscriptionMonthlyAmount ?? 0;
    let yearly = profile.subscriptionYearlyAmount ?? 0;
    if (profile.townId) {
      try {
        const townPricing = await fetchTownDriverHireRegisterSettings(profile.townId);
        if (monthly <= 0) monthly = townPricing.monthly;
        if (yearly <= 0) yearly = townPricing.yearly;
        setPerTripFee(townPricing.perTripFee);
        setSecurityDepositRequired(townPricing.securityDepositRequired);
        setNoShowPenalty(townPricing.noShowPenalty);
        setAcceptPlans(townPricing.acceptRechargePlans);
      } catch {
        // keep profile values
      }
    }
    setMe({ ...profile, subscriptionMonthlyAmount: monthly, subscriptionYearlyAmount: yearly });
    if (inv !== null) setInvites(inv);
    if (tr !== null) setTrips(tr);
    setActivityStats(stats);
    const shouldTrackDepositLedger =
      profile.subscriptionStatus === 'ACTIVE' ||
      (profile.securityDepositBalance ?? 0) > 0 ||
      (profile.acceptCreditsBalance ?? 0) > 0;
    if (!shouldTrackDepositLedger) {
      setDepositLedger(null);
      depositLedgerWantedRef.current = false;
    } else if (depositLedgerWantedRef.current) {
      void loadDepositLedger({ silent: true });
    }
  }, [token, loadDepositLedger]);

  async function submitDepositRefund() {
    if (!token) return;
    setRefundBusy(true);
    setRefundError(null);
    try {
      depositLedgerWantedRef.current = true;
      const res = await requestSecurityDepositRefund(token);
      const net = res.requestedAmount ?? me?.securityDepositBalance ?? 0;
      setNotice(
        `Refund request sent for ${net.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })} (net after penalties). KoyaKart will pay after review.`,
      );
      await reload();
    } catch (e) {
      setRefundError(e instanceof Error ? e.message : 'Could not submit refund request');
    } finally {
      setRefundBusy(false);
    }
  }

  useEffect(() => {
    void reload();
    const t = window.setInterval(() => void reload(), 8000);
    return () => window.clearInterval(t);
  }, [reload, inviteAlertVersion]);

  const kycComplete = Boolean(me?.aadhaarMediaId && me?.drivingLicenseMediaId);
  const approved = me?.approvalStatus === 'APPROVED';
  const sub = resolveDriverSubscription(me);
  const subscriptionModeOn = me?.subscriptionModeEnabled === true;
  const packMode = !subscriptionModeOn;
  const penaltyAmount = me?.noShowPenaltyAmount ?? noShowPenalty;
  const depositTopUpDue = Math.max(0, (me?.securityDepositRequired ?? securityDepositRequired) - (me?.securityDepositBalance ?? 0));
  const acceptCredits = me?.acceptCreditsBalance ?? 0;
  const hasAcceptCredits = acceptCredits > 0;
  const depositSatisfied = depositTopUpDue <= 0;
  const packBillingReady = hasAcceptCredits && depositSatisfied;
  const subscriptionActive = subscriptionModeOn ? sub.inEffect : packBillingReady;
  const canAcceptTrips =
    (packMode ? hasAcceptCredits : subscriptionActive) &&
    depositSatisfied &&
    (penaltyAmount <= 0 || (me?.securityDepositBalance ?? 0) >= penaltyAmount);
  const canPay = kycComplete && approved;
  const canGoOnline = kycComplete && approved && (packMode ? true : subscriptionActive);
  /** Hide onboarding rail once ID, approval, and first billing step are done. */
  const driverSetupComplete =
    kycComplete && approved && (packMode ? hasAcceptCredits : subscriptionActive);
  const showSubscriptionPlanPicker = subscriptionModeOn && canPay && (sub.needsPayment || sub.renewalDue);
  const showAcceptPlanPicker =
    packMode && canPay && (!hasAcceptCredits || (acceptCredits <= 1 && depositSatisfied));
  const showSecurityDepositTopUpUi =
    depositTopUpDue > 0 &&
    canPay &&
    (packMode ? hasAcceptCredits : subscriptionModeOn && subscriptionActive);
  const showAcceptTopUpUi =
    showAcceptPlanPicker || (topUpAgainOpen && packMode && canPay);
  const selectedAcceptPlan = acceptPlans.find((p) => p.id === selectedAcceptPlanId) ?? null;
  /** Per-ride platform fee applies only when monthly/yearly subscription billing is on. */
  const effectivePerTripFee = subscriptionModeOn ? perTripFee : 0;
  const driverDutyAttentionNeeded =
    !driverSetupComplete ||
    showSubscriptionPlanPicker ||
    showAcceptTopUpUi ||
    (showSecurityDepositTopUpUi && showDepositCheckout) ||
    depositTopUpDue > 0 ||
    (subscriptionModeOn && (sub.renewalDue || (sub.expired && canPay)));
  const compactDutyCard = driverSetupComplete && !driverDutyAttentionNeeded;
  const securityDepositRefundPending =
    (me?.securityDepositRefundStatus ?? '').toUpperCase() === 'REQUESTED';
  const showSecurityDepositPanel =
    depositTopUpDue > 0 ||
    securityDepositRefundPending ||
    (me?.securityDepositBalance ?? 0) > 0 ||
    (!driverSetupComplete &&
      ((subscriptionModeOn && subscriptionActive) || packMode));

  async function toggleOnline() {
    if (!token || !me || !canGoOnline) return;
    setError(null);
    try {
      setMe(await setOnline(token, !me.onlineStatus));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change status');
    }
  }

  function selectPlan(plan: 'MONTHLY' | 'YEARLY') {
    if (!canPay || (subscriptionActive && !sub.renewalDue)) return;
    if (selectedPlan !== plan) {
      setSelectedPlan(plan);
      setPerRideAcked(false);
    }
    setShowPerRideAlert(true);
  }

  function selectAcceptPlan(planId: string) {
    if (!canPay) return;
    if (selectedAcceptPlanId !== planId) {
      setSelectedAcceptPlanId(planId);
      setPerRideAcked(false);
    }
    setShowPerRideAlert(true);
  }

  async function acknowledgePerRide() {
    if (!token) return;
    if (showSecurityDepositTopUpUi && depositTopUpDue > 0 && !showAcceptTopUpUi) {
      await acknowledgeDepositTopUpTerms();
      return;
    }
    const ackPlan = showAcceptTopUpUi ? selectedAcceptPlanId : selectedPlan;
    if (!ackPlan) return;
    setError(null);
    try {
      await acknowledgePerRideFee(token, ackPlan);
      setPerRideAcked(true);
      setShowPerRideAlert(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record per-ride confirmation');
    }
  }

  async function paySubscription(plan: 'MONTHLY' | 'YEARLY') {
    if (!token || !canPay || !perRideAcked) return;
    setError(null);
    setPayBusy(true);
    try {
      const res = await purchaseSubscription(token, plan);
      const checkout = res.payment?.checkout;
      if (checkout?.redirectUrl) {
        window.location.href = checkout.redirectUrl;
        return;
      }
      if (checkout?.gatewayOrderId && checkout.keyId) {
        const paid = await openRazorpayCheckout(
          {
            keyId: checkout.keyId,
            gatewayOrderId: checkout.gatewayOrderId,
            amountPaise: checkout.amountPaise ?? Math.round(res.amount * 100),
            currency: checkout.currency ?? 'INR',
            name: checkout.name ?? 'KoyaKart',
            description: checkout.description ?? 'Driver subscription',
          },
          { contact: me?.phone ?? undefined, name: me?.displayName },
        );
        await confirmDriverSubscriptionPayment(token, paid);
        const profile = await waitForDriverSubscription(token);
        setMe({
          ...profile,
          subscriptionMonthlyAmount: me?.subscriptionMonthlyAmount,
          subscriptionYearlyAmount: me?.subscriptionYearlyAmount,
        });
        setSelectedPlan(null);
        setPerRideAcked(false);
        setNotice(
          sub.renewalDue
            ? 'Subscription renewed — you stay visible to buyers in your town.'
            : 'Subscription active — tap Go online when you are ready.',
        );
        await reload();
      }
    } catch (e) {
      if (e instanceof CheckoutDismissedError) {
        setError(null);
      } else {
        setError(e instanceof Error ? e.message : 'Subscription payment failed');
      }
    } finally {
      setPayBusy(false);
    }
  }

  const readyToPaySubscription = showSubscriptionPlanPicker && selectedPlan !== null && perRideAcked;
  const readyToPayAcceptTopUp = showAcceptTopUpUi && selectedAcceptPlanId !== null && perRideAcked;

  async function payAcceptTopUp() {
    if (!token || !canPay || !perRideAcked || !selectedAcceptPlanId || !selectedAcceptPlan) return;
    setError(null);
    setPayBusy(true);
    const before = {
      credits: me?.acceptCreditsBalance ?? 0,
      deposit: me?.securityDepositBalance ?? 0,
    };
    try {
      const res = await purchaseAcceptRecharge(token, selectedAcceptPlanId);
      const checkout = res.payment?.checkout;
      if (checkout?.redirectUrl) {
        window.location.href = checkout.redirectUrl;
        return;
      }
      if (checkout?.gatewayOrderId && checkout.keyId) {
        const paid = await openRazorpayCheckout(
          {
            keyId: checkout.keyId,
            gatewayOrderId: checkout.gatewayOrderId,
            amountPaise: checkout.amountPaise ?? Math.round(res.amount * 100),
            currency: checkout.currency ?? 'INR',
            name: checkout.name ?? 'KoyaKart',
            description: checkout.description ?? 'Driver accept top-up',
          },
          { contact: me?.phone ?? undefined, name: me?.displayName },
        );
        await confirmDriverSubscriptionPayment(token, paid);
        const profile = await waitForAcceptTopUp(token, before);
        setMe(profile);
        setSelectedAcceptPlanId(null);
        setPerRideAcked(false);
        setShowAcceptCheckout(false);
        setTopUpAgainOpen(false);
        setNotice('Top-up confirmed — credits and security deposit are updated on your profile.');
        await reload();
      }
    } catch (e) {
      if (e instanceof CheckoutDismissedError) {
        setError(null);
      } else {
        setError(e instanceof Error ? e.message : 'Top-up payment failed');
      }
    } finally {
      setPayBusy(false);
    }
  }

  function openNoShowAccept(trip: DriverHireTrip) {
    setDutyTerms({
      penalty: me?.noShowPenaltyAmount ?? dutyTerms.penalty,
      graceMinutes: me?.noShowGraceMinutes ?? 90,
      depositBalance: me?.securityDepositBalance ?? 0,
    });
    setAcceptTarget(trip);
  }

  function beginSecurityDepositTopUp() {
    if (!canPay || depositTopUpDue <= 0) return;
    setDepositTermsAcked(false);
    setShowPerRideAlert(true);
  }

  async function acknowledgeDepositTopUpTerms() {
    if (!token) return;
    setError(null);
    try {
      await acknowledgePerRideFee(token, SECURITY_DEPOSIT_TOPUP_ACK_PLAN);
      setDepositTermsAcked(true);
      setShowPerRideAlert(false);
      setShowDepositCheckout(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record deposit confirmation');
    }
  }

  async function paySecurityDepositTopUp() {
    if (!token || !canPay || depositTopUpDue <= 0 || !depositTermsAcked) return;
    setError(null);
    setPayBusy(true);
    const beforeDeposit = me?.securityDepositBalance ?? 0;
    try {
      const res = await purchaseSecurityDepositTopUp(token);
      const checkout = res.payment?.checkout;
      if (checkout?.redirectUrl) {
        window.location.href = checkout.redirectUrl;
        return;
      }
      if (checkout?.gatewayOrderId && checkout.keyId) {
        const paid = await openRazorpayCheckout(
          {
            keyId: checkout.keyId,
            gatewayOrderId: checkout.gatewayOrderId,
            amountPaise: checkout.amountPaise ?? Math.round(res.amount * 100),
            currency: checkout.currency ?? 'INR',
            name: checkout.name ?? 'KoyaKart',
            description: checkout.description ?? 'Driver security deposit',
          },
          { contact: me?.phone ?? undefined, name: me?.displayName },
        );
        await confirmDriverSubscriptionPayment(token, paid);
        const profile = await waitForAcceptTopUp(token, { credits: acceptCredits, deposit: beforeDeposit });
        setMe(profile);
        setDepositTermsAcked(false);
        setShowDepositCheckout(false);
        depositLedgerWantedRef.current = true;
        setNotice('Security deposit updated — you can accept trips when the hold meets town requirements.');
        await reload();
      }
    } catch (e) {
      if (e instanceof CheckoutDismissedError) {
        setError(null);
      } else {
        setError(e instanceof Error ? e.message : 'Security deposit payment failed');
      }
    } finally {
      setPayBusy(false);
    }
  }

  function beginAccept(trip: DriverHireTrip) {
    if (!canAcceptTrips) {
      if (depositTopUpDue > 0) {
        beginSecurityDepositTopUp();
      } else {
        setError('Top up security deposit or accept credits before accepting trips.');
      }
      return;
    }
    if (trip.scheduleRiskWarning && trip.scheduleRiskMessage) {
      setScheduleRiskTarget(trip);
      return;
    }
    openNoShowAccept(trip);
  }

  function confirmScheduleRiskAccept() {
    const trip = scheduleRiskTarget;
    setScheduleRiskTarget(null);
    if (!trip) return;
    openNoShowAccept(trip);
  }

  async function confirmAccept() {
    if (!token || !acceptTarget) return;
    setError(null);
    try {
      await acceptInvite(token, acceptTarget.id);
      dismissInvite(acceptTarget.id);
      setAcceptTarget(null);
      setTripTab('trips');
      setNotice('Trip accepted — that day is blocked on your calendar (red). Buyers will not see you for that date.');
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not accept trip');
    }
  }

  async function reject(orderId: string) {
    if (!token) return;
    await rejectInvite(token, orderId);
    dismissInvite(orderId);
    await reload();
  }

  async function submitKyc() {
    if (!token || !me || !aadhaarFile || !dlFile) {
      setError('Add both Aadhaar and driving licence photos.');
      return;
    }
    setKycBusy(true);
    setError(null);
    setNotice(null);
    try {
      const [aadhaarMediaId, dlMediaId] = await Promise.all([
        uploadKycPhoto(token, aadhaarFile),
        uploadKycPhoto(token, dlFile),
      ]);
      setMe(await updateDriverKyc(token, aadhaarMediaId, dlMediaId));
      setAadhaarFile(null);
      setDlFile(null);
      setNotice('ID photos saved — admin can review your KYC now.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload ID photos');
    } finally {
      setKycBusy(false);
    }
  }

  return (
    <DriverShell
      title="Home"
      subtitle={
        me?.displayName?.trim()
          ? `Welcome back — trip invites & going online`
          : 'Trip invites & going online'
      }
      onRefresh={() => void reload()}
    >
      <style>{TRIP_CARD_CSS}</style>
      <div style={styles.page}>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}

      {showSecurityDepositTopUpUi ? (
        <Banner tone="danger">
          <strong>Security deposit below required hold</strong>
          {' — '}
          You need ₹{(me?.securityDepositRequired ?? securityDepositRequired).toLocaleString('en-IN')} held (you have ₹
          {(me?.securityDepositBalance ?? 0).toLocaleString('en-IN')}). Trip accepts are blocked until you add ₹
          {depositTopUpDue.toLocaleString('en-IN')}.
          <div style={{ marginTop: 8 }}>
            <Button size="sm" onClick={() => beginSecurityDepositTopUp()}>
              Add security deposit
            </Button>
          </div>
        </Banner>
      ) : null}

      {me && approved && activityStats !== null ? (
        <DriverHireActivityMetrics
          stats={activityStats}
          acceptCreditsBalance={me.acceptCreditsBalance}
          securityDepositBalance={me.securityDepositBalance}
          subscriptionModeEnabled={me.subscriptionModeEnabled}
          displayRating={me.displayRating}
          lowCreditsFootnote={
            packMode && (me.acceptCreditsBalance ?? 0) <= 1 && depositSatisfied
              ? 'Choose an accept top-up plan below — payment includes security deposit when due.'
              : depositTopUpDue > 0
                ? `Security deposit is short by ₹${depositTopUpDue.toLocaleString('en-IN')} — add deposit before you can accept trips.`
                : undefined
          }
        />
      ) : null}

      {me ? (
        <section
          style={{ ...styles.card, ...(compactDutyCard ? styles.compactDutyCard : null) }}
          aria-label={driverSetupComplete ? 'Availability' : 'Getting ready'}
        >
          {!driverSetupComplete ? (
            <>
              <h2 style={styles.cardTitle}>Before you go online</h2>
              <OnboardingRail
                kycComplete={kycComplete}
                approved={approved}
                subscriptionActive={subscriptionModeOn ? subscriptionActive : packBillingReady}
                packMode={packMode}
                onlineStatus={me.onlineStatus}
                approvalStatus={me.approvalStatus}
              />
            </>
          ) : null}

          {!kycComplete ? (
            <div style={styles.kycBlock}>
              <p style={styles.kycLead}>Upload clear photos — admin needs these to approve you.</p>
              <div style={styles.kycGrid}>
                <DriverKycFilePick
                  label="Aadhaar"
                  hint="Front side"
                  file={aadhaarFile}
                  onPick={setAadhaarFile}
                  idPrefix="home"
                />
                <DriverKycFilePick
                  label="Licence"
                  hint="Driving licence"
                  file={dlFile}
                  onPick={setDlFile}
                  idPrefix="home"
                />
              </div>
              <Button fullWidth size="lg" disabled={kycBusy || !aadhaarFile || !dlFile} onClick={() => void submitKyc()}>
                {kycBusy ? 'Uploading…' : 'Save ID photos'}
              </Button>
            </div>
          ) : null}

          {kycComplete && !approved ? (
            <Banner tone="info">KYC submitted — waiting for admin approval. You will be notified when approved.</Banner>
          ) : null}

          {!driverSetupComplete && subscriptionModeOn && subscriptionActive && sub.validUntil && !sub.renewalDue ? (
            <Banner tone="success">
              <strong>{sub.daysRemaining != null && sub.daysRemaining <= 1 ? 'Subscription ends tomorrow' : 'Subscription active'}</strong>
              {' — valid until '}
              {formatSubscriptionEnd(sub.validUntil)}.
            </Banner>
          ) : null}

          {!driverSetupComplete && packMode && packBillingReady ? (
            <Banner tone="success">
              <strong>Wallet ready</strong>
              {' — '}
              {me?.acceptCreditsBalance ?? 0} accept credit{(me?.acceptCreditsBalance ?? 0) === 1 ? '' : 's'}
              {depositTopUpDue <= 0 && (me?.securityDepositRequired ?? securityDepositRequired) > 0
                ? ` · Security hold ₹${(me?.securityDepositBalance ?? 0).toLocaleString('en-IN')} met`
                : ''}
            </Banner>
          ) : null}

          {subscriptionModeOn && sub.renewalDue && sub.validUntil ? (
            <Banner tone="warning">
              Subscription ends {formatSubscriptionEnd(sub.validUntil)}. Renew within 3 days or buyers will not see
              you in the driver list for this town.
            </Banner>
          ) : null}

          {subscriptionModeOn && sub.expired && canPay ? (
            <Banner tone="danger">
              Subscription ended — you are hidden from buyers until you renew. Choose a plan and pay below.
            </Banner>
          ) : null}

          {showSubscriptionPlanPicker ? (
            <div style={styles.payBlock}>
              <p style={styles.payHint}>
                {sub.renewalDue
                  ? 'Renew your plan — confirm per-ride charges — then pay to stay visible.'
                  : 'Choose a plan — then confirm per-ride charges — then pay to go online.'}
              </p>
              <div style={styles.planChoices}>
                <button
                  type="button"
                  style={{ ...styles.planCard, ...(selectedPlan === 'MONTHLY' ? styles.planCardOn : null) }}
                  aria-pressed={selectedPlan === 'MONTHLY'}
                  onClick={() => selectPlan('MONTHLY')}
                >
                  <span style={styles.planLabel}>Monthly</span>
                  <span style={styles.planPrice}>{rupee(me.subscriptionMonthlyAmount)}</span>
                  <span style={styles.planMeta}>30 days</span>
                </button>
                <button
                  type="button"
                  style={{ ...styles.planCard, ...(selectedPlan === 'YEARLY' ? styles.planCardOn : null) }}
                  aria-pressed={selectedPlan === 'YEARLY'}
                  onClick={() => selectPlan('YEARLY')}
                >
                  <span style={styles.planLabel}>Yearly</span>
                  <span style={styles.planPrice}>{rupee(me.subscriptionYearlyAmount)}</span>
                  <span style={styles.planMeta}>365 days</span>
                </button>
              </div>
              {selectedPlan && !perRideAcked ? (
                <p style={styles.planWait}>Finish the per-ride alert (tap OK) to unlock payment.</p>
              ) : null}
              {selectedPlan && perRideAcked ? (
                <p style={styles.planReady}>
                  {selectedPlan === 'MONTHLY' ? 'Monthly' : 'Yearly'} plan selected — you can pay below.
                </p>
              ) : null}
            </div>
          ) : null}

          {packMode && canPay && packBillingReady && !showAcceptPlanPicker ? (
            <section
              style={{
                ...styles.topUpAgainCard,
                ...(compactDutyCard && !topUpAgainOpen ? styles.topUpAgainCardCompact : null),
              }}
              aria-label="Top up again"
            >
              <div style={styles.topUpAgainHead}>
                <div>
                  <h3 style={styles.topUpAgainTitle}>Top up again</h3>
                  <p style={styles.topUpAgainLead}>
                    You have <strong>{me?.acceptCreditsBalance ?? 0}</strong> accept credit
                    {(me?.acceptCreditsBalance ?? 0) === 1 ? '' : 's'} — add more anytime. New credits stack on your
                    wallet{depositTopUpDue > 0 ? '; security top-up is included if still due.' : '.'}
                  </p>
                </div>
                <button
                  type="button"
                  style={styles.topUpAgainToggle}
                  aria-expanded={topUpAgainOpen}
                  onClick={() => {
                    setTopUpAgainOpen((open) => {
                      if (open) {
                        setSelectedAcceptPlanId(null);
                        setPerRideAcked(false);
                        setShowAcceptCheckout(false);
                      }
                      return !open;
                    });
                  }}
                >
                  {topUpAgainOpen ? 'Close' : 'Add credits'}
                </button>
              </div>
            </section>
          ) : null}

          {showAcceptTopUpUi ? (
            <div style={{ ...styles.payBlock, ...styles.packPayBlock }}>
              <p style={styles.payHint}>
                {showAcceptPlanPicker
                  ? 'Choose an accept top-up plan — confirm terms — then pay. Security deposit top-up is included when required.'
                  : 'Pick a pack — confirm — then pay. Credits are added to your current balance.'}
              </p>
              {acceptPlans.length === 0 ? (
                <Banner tone="warning">Top-up plans are not configured for your town yet — contact hub or admin.</Banner>
              ) : (
                <div style={styles.packPlanGrid}>
                  {acceptPlans.map((plan) => {
                    const on = selectedAcceptPlanId === plan.id;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        style={{ ...styles.packPlanCard, ...(on ? styles.packPlanCardOn : null) }}
                        aria-pressed={on}
                        onClick={() => selectAcceptPlan(plan.id)}
                      >
                        <span style={styles.packPlanLabel}>{plan.label ?? 'Top-up'}</span>
                        <span style={styles.packPlanPrice}>{rupee(plan.amountInr)}</span>
                        <span style={styles.packPlanMeta}>{plan.acceptCredits} accepts · 1 per trip</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {selectedAcceptPlanId && !perRideAcked ? (
                <p style={styles.planWait}>Finish the per-ride alert (tap OK) to open checkout.</p>
              ) : null}
              {readyToPayAcceptTopUp && selectedAcceptPlan ? (
                <p style={styles.planReady}>{selectedAcceptPlan.label ?? 'Plan'} selected — review breakdown and pay.</p>
              ) : null}
              {topUpAgainOpen && !showAcceptPlanPicker && readyToPayAcceptTopUp ? (
                <Button fullWidth size="lg" style={styles.paySubBtn} disabled={payBusy} onClick={() => setShowAcceptCheckout(true)}>
                  {payBusy ? 'Confirming payment…' : 'Review payment breakdown'}
                </Button>
              ) : null}
            </div>
          ) : null}

          <DriverPerRideFeeAlert
            open={showPerRideAlert}
            perTripFee={effectivePerTripFee}
            packMode={packMode}
            planLabel={
              showAcceptTopUpUi && selectedAcceptPlan
                ? selectedAcceptPlan.label ?? 'Top-up'
                : selectedPlan === 'YEARLY'
                  ? 'Yearly'
                  : 'Monthly'
            }
            securityDepositRequired={securityDepositRequired}
            securityDepositTopUp={Math.max(
              0,
              securityDepositRequired - (me?.securityDepositBalance ?? 0),
            )}
            noShowPenalty={noShowPenalty}
            securityDepositOnly={showSecurityDepositTopUpUi && depositTopUpDue > 0 && !showAcceptTopUpUi}
            onOk={acknowledgePerRide}
          />

          <DriverSecurityDepositTopUpDialog
            open={showDepositCheckout && depositTermsAcked && depositTopUpDue > 0}
            busy={payBusy}
            topUpDue={depositTopUpDue}
            balance={me?.securityDepositBalance ?? 0}
            required={me?.securityDepositRequired ?? securityDepositRequired}
            penalty={penaltyAmount}
            onCancel={() => {
              setShowDepositCheckout(false);
              setDepositTermsAcked(false);
            }}
            onPay={() => void paySecurityDepositTopUp()}
          />

          <DriverScheduleRiskAlert
            open={scheduleRiskTarget !== null}
            orderNumber={scheduleRiskTarget?.orderNumber ?? ''}
            scheduleRiskMessage={
              scheduleRiskTarget?.scheduleRiskMessage ??
              'Buyer schedule may not match driving time. Fare follows actual trip end.'
            }
            onCancel={() => setScheduleRiskTarget(null)}
            onAccept={confirmScheduleRiskAccept}
          />

          <DriverNoShowAcceptAlert
            open={acceptTarget !== null}
            orderNumber={acceptTarget?.orderNumber ?? ''}
            penaltyAmount={me?.noShowPenaltyAmount ?? noShowPenalty}
            graceMinutes={me?.noShowGraceMinutes ?? 90}
            securityDepositBalance={me?.securityDepositBalance ?? 0}
            securityDepositRequired={me?.securityDepositRequired ?? securityDepositRequired}
            onCancel={() => setAcceptTarget(null)}
            onAccept={confirmAccept}
            onAddSecurityDeposit={
              depositTopUpDue > 0 ? () => {
                setAcceptTarget(null);
                beginSecurityDepositTopUp();
              } : undefined
            }
          />

          {showSecurityDepositPanel ? (
            <DriverSecurityDepositPanel
              packMode={packMode}
              balance={me?.securityDepositBalance ?? 0}
              required={me?.securityDepositRequired ?? securityDepositRequired}
              penalty={penaltyAmount}
              rows={depositLedger}
              loading={depositLedgerLoading}
              defaultCollapsed={compactDutyCard}
              online={me?.onlineStatus}
              refundStatus={me?.securityDepositRefundStatus}
              refundRequestedAt={me?.securityDepositRefundRequestedAt}
              refundRequestedAmount={me?.securityDepositRefundRequestedAmount}
              refundPenaltiesDeducted={me?.securityDepositRefundPenaltiesDeducted}
              refundPenaltyTripCount={me?.securityDepositRefundPenaltyTripCount}
              refundBusy={refundBusy}
              refundError={refundError}
              onEnsureLedger={ensureDepositLedger}
              onRequestRefund={() => void submitDepositRefund()}
              onAddSecurityDeposit={
                showSecurityDepositTopUpUi ? () => beginSecurityDepositTopUp() : undefined
              }
            />
          ) : (
            <DriverNoShowPenaltyNotice penalty={penaltyAmount} />
          )}

          <DriverAcceptTopUpCheckoutDialog
            open={showAcceptCheckout && readyToPayAcceptTopUp}
            busy={payBusy}
            breakdown={
              selectedAcceptPlan
                ? {
                    planLabel: selectedAcceptPlan.label ?? 'Top-up',
                    packAmount: selectedAcceptPlan.amountInr,
                    acceptCredits: selectedAcceptPlan.acceptCredits,
                    securityDepositTopUp: depositTopUpDue,
                    total: selectedAcceptPlan.amountInr + depositTopUpDue,
                  }
                : null
            }
            onCancel={() => setShowAcceptCheckout(false)}
            onPay={() => void payAcceptTopUp()}
          />

          <Button
            fullWidth
            size="lg"
            disabled={
              showSubscriptionPlanPicker
                ? !readyToPaySubscription || payBusy
                : showAcceptPlanPicker
                  ? !readyToPayAcceptTopUp || payBusy
                  : !canGoOnline
            }
            onClick={() => {
              if (showSubscriptionPlanPicker && selectedPlan) {
                void paySubscription(selectedPlan);
                return;
              }
              if (showAcceptPlanPicker && readyToPayAcceptTopUp) {
                setShowAcceptCheckout(true);
                return;
              }
              void toggleOnline();
            }}
            style={
              canGoOnline && !showSubscriptionPlanPicker && !showAcceptPlanPicker
                ? me.onlineStatus
                  ? styles.onlineOn
                  : styles.onlineOff
                : readyToPaySubscription || (readyToPayAcceptTopUp && showAcceptPlanPicker)
                  ? styles.paySubBtn
                  : undefined
            }
          >
            {showSubscriptionPlanPicker
              ? payBusy
                ? 'Confirming payment…'
                : readyToPaySubscription
                  ? sub.renewalDue
                    ? 'Renew subscription'
                    : 'Pay subscription to go online'
                  : selectedPlan && !perRideAcked
                    ? 'Confirm per-ride charge first'
                    : 'Choose a plan above'
              : showAcceptPlanPicker
                ? payBusy
                  ? 'Confirming payment…'
                  : readyToPayAcceptTopUp
                    ? 'Review payment breakdown'
                    : selectedAcceptPlanId && !perRideAcked
                      ? 'Confirm per-ride charge first'
                      : 'Choose a top-up plan above'
                : !canGoOnline
                  ? onlineBlockedLabel(kycComplete, approved, subscriptionModeOn ? subscriptionActive : packBillingReady)
                  : me.onlineStatus
                    ? 'You are online — tap to go offline'
                    : 'Go online'}
          </Button>
        </section>
      ) : null}

      <section style={styles.tripPanel} aria-label="Trip requests and jobs">
        <div style={styles.tabBar} role="tablist" aria-label="Requests and trips">
          <button
            type="button"
            role="tab"
            aria-selected={tripTab === 'invites'}
            style={{ ...styles.tabBtn, ...(tripTab === 'invites' ? styles.tabBtnOn : null) }}
            onClick={() => setTripTab('invites')}
          >
            New requests
            {invites.length > 0 ? <span style={styles.tabCount}>{invites.length}</span> : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tripTab === 'trips'}
            style={{ ...styles.tabBtn, ...(tripTab === 'trips' ? styles.tabBtnOn : null) }}
            onClick={() => setTripTab('trips')}
          >
            Upcoming & active
            {trips.length > 0 ? <span style={styles.tabCount}>{trips.length}</span> : null}
          </button>
        </div>

        {tripTab === 'invites' ? (
          <QueueCard
            icon="📥"
            title="New requests"
            count={invites.length}
            emptyTitle="No open invites"
            emptyHint={queueHint(canGoOnline, me?.onlineStatus)}
            embedded
          >
            {invites.map((row) => (
              <TripInviteCard
                key={row.id}
                row={row}
                acceptDisabled={!canAcceptTrips}
                acceptDisabledHint={
                  depositTopUpDue > 0
                    ? `Add ₹${depositTopUpDue.toLocaleString('en-IN')} security deposit first`
                    : !hasAcceptCredits
                      ? 'Buy accept credits first'
                      : undefined
                }
                onAccept={() => beginAccept(row)}
                onReject={() => void reject(row.id)}
              />
            ))}
          </QueueCard>
        ) : (
          <QueueCard
            icon="🛣️"
            title="Upcoming & active"
            count={trips.length}
            emptyTitle="No trips yet"
            emptyHint="Accepted bookings show here with pickup and status."
            embedded
          >
            {trips.map((row) => (
              <Link
                key={row.id}
                to={`/hire-driver/trip/${row.id}`}
                data-trip-card="shut"
                className="hlm-dh-trip-link"
                style={{
                  ...styles.recordBlock,
                  ...styles.tripLink,
                  ...tripLinkAccent(row.status),
                }}
              >
                <div style={styles.tripLinkTop}>
                  <div style={styles.tripIdRow}>
                    <span style={styles.tripOrderNum}>{row.orderNumber}</span>
                    <TripTypeBadge row={row} />
                  </div>
                  <span style={tripStatusPillStyle(row.status)}>{row.statusLabel}</span>
                </div>
                <DriverTripCardBody row={row} showCta />
              </Link>
            ))}
            {trips.length > 0 ? (
              <button type="button" style={styles.calendarLink} onClick={() => navigate('/hire-driver/calendar')}>
                Open calendar — trip days show in red
              </button>
            ) : null}
          </QueueCard>
        )}
      </section>
      </div>
    </DriverShell>
  );
}

function rupee(amount?: number): string {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: n % 1 === 0 ? 0 : 2 })}`;
}

function onlineBlockedLabel(kyc: boolean, approved: boolean, billingOk: boolean): string {
  if (!kyc) return 'Upload ID photos first';
  if (!approved) return 'Available after admin approval';
  if (!billingOk) return 'Complete top-up plan below';
  return 'Go online';
}

function queueHint(canGoOnline: boolean, online?: boolean): string {
  if (!canGoOnline) return 'Finish setup above — then go online to get buyer invites.';
  if (!online) return 'You are offline — tap Go online when you are ready to drive.';
  return 'Waiting for buyers — new invites land here with sound.';
}

function QueueCard({
  icon,
  title,
  count,
  emptyTitle,
  emptyHint,
  children,
  embedded,
}: {
  icon: string;
  title: string;
  count: number;
  emptyTitle: string;
  emptyHint: string;
  children: ReactNode;
  embedded?: boolean;
}) {
  const hasItems = count > 0;
  return (
    <section style={{ ...styles.queueCard, ...(embedded ? styles.queueCardEmbedded : null) }} aria-label={title}>
      {!embedded ? (
      <header style={styles.queueHead}>
        <span style={styles.queueIcon} aria-hidden>
          {icon}
        </span>
        <div style={styles.queueTitleWrap}>
          <h2 style={styles.queueTitle}>{title}</h2>
          <p style={styles.queueSub}>{hasItems ? `${count} open` : emptyTitle}</p>
        </div>
        <span style={{ ...styles.countBadge, ...(hasItems ? styles.countBadgeOn : null) }} aria-label={`${count} items`}>
          {count}
        </span>
      </header>
      ) : null}
      {hasItems ? (
        <div style={styles.queueList}>{children}</div>
      ) : (
        <div style={styles.emptyBox}>
          <p style={styles.emptyTitle}>{emptyTitle}</p>
          <p style={styles.emptyHint}>{emptyHint}</p>
        </div>
      )}
    </section>
  );
}

function OnboardingRail({
  kycComplete,
  approved,
  subscriptionActive,
  packMode,
  onlineStatus,
  approvalStatus,
}: {
  kycComplete: boolean;
  approved: boolean;
  subscriptionActive: boolean;
  packMode?: boolean;
  onlineStatus: boolean;
  approvalStatus: string;
}) {
  const steps: { key: string; label: string; done: boolean; detail?: string }[] = [
    { key: 'kyc', label: 'ID', done: kycComplete },
    {
      key: 'ap',
      label: 'Approve',
      done: approved,
      detail: approved ? undefined : approvalStatus,
    },
    { key: 'pay', label: packMode ? 'Top-up' : 'Plan', done: subscriptionActive },
    { key: 'on', label: 'Online', done: onlineStatus },
  ];
  let currentIdx = steps.findIndex((s) => !s.done);
  if (currentIdx < 0) currentIdx = steps.length - 1;

  return (
    <ol style={styles.rail} aria-label="Setup steps">
      {steps.map((step, i) => {
        const done = step.done;
        const current = i === currentIdx && !done;
        return (
          <li key={step.key} style={styles.railItem} aria-current={current ? 'step' : undefined}>
            <span
              style={{
                ...styles.railDot,
                ...(done ? styles.railDone : null),
                ...(current ? styles.railCurrent : null),
              }}
            >
              {done ? '✓' : i + 1}
            </span>
            <span style={{ ...styles.railLabel, ...(current ? styles.railLabelOn : null) }}>{step.label}</span>
            {step.detail && current ? <span style={styles.railDetail}>{step.detail}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

function TripTypeBadge({ row }: { row: DriverHireTrip }) {
  const type = normalizeTripType(row.tripType);
  const typeLabel = row.tripTypeLabel ?? tripTypeLabel(type);
  const oneWay = type === 'ONE_WAY';
  return (
    <span style={oneWay ? styles.oneSideBadge : styles.roundBadge} role="status">
      {typeLabel}
    </span>
  );
}

function tripLinkAccent(status: string): CSSProperties {
  if (status === 'TRIP_IN_PROGRESS') {
    return {
      borderLeft: '4px solid #22c55e',
      background:
        'linear-gradient(90deg, color-mix(in srgb, #22c55e 8%, var(--bg-elevated)), var(--bg-elevated) 38%)',
    };
  }
  if (status === 'DRIVER_ASSIGNED') {
    return {
      borderLeft: '4px solid var(--accent)',
      background:
        'linear-gradient(90deg, color-mix(in srgb, var(--accent) 10%, var(--bg-elevated)), var(--bg-elevated) 40%)',
    };
  }
  return { borderLeft: '4px solid var(--border)' };
}

function tripStatusPillStyle(status: string): CSSProperties {
  if (status === 'TRIP_IN_PROGRESS') {
    return {
      ...styles.tripStatusPill,
      background: 'color-mix(in srgb, #22c55e 14%, var(--bg-elevated))',
      color: '#15803d',
      border: '1px solid color-mix(in srgb, #22c55e 35%, var(--border))',
    };
  }
  if (status === 'DRIVER_ASSIGNED') {
    return {
      ...styles.tripStatusPill,
      background: 'color-mix(in srgb, var(--accent) 12%, var(--bg-elevated))',
      color: 'var(--accent-hover)',
      border: '1px solid color-mix(in srgb, var(--accent) 30%, var(--border))',
    };
  }
  return styles.tripStatusPill;
}

function DriverTripCardBody({ row, showCta }: { row: DriverHireTrip; showCta?: boolean }) {
  const endIso = driverTripEndIso(row);
  const pickup = row.pickupText?.trim() || '—';
  const drop = row.dropText?.trim() || '—';

  return (
    <div style={styles.tripCardBody}>
      <div style={styles.tripRoutePanel}>
        <div style={styles.tripRouteRail} aria-hidden>
          <span style={styles.tripDotPick} />
          <span style={styles.tripDotLine} />
          <span style={styles.tripDotDrop} />
        </div>
        <div style={styles.tripRouteStops}>
          <div style={styles.tripStopRow}>
            <span style={styles.tripStopK}>Pickup</span>
            <span style={styles.tripStopV}>{pickup}</span>
          </div>
          <div style={styles.tripStopRow}>
            <span style={styles.tripStopK}>Drop</span>
            <span style={styles.tripStopV}>{drop}</span>
          </div>
        </div>
      </div>
      <div className="hlm-dh-trip-schedule" style={styles.tripSchedulePanel}>
        <div style={styles.tripScheduleCell}>
          <span style={styles.tripScheduleK}>Start</span>
          <span style={styles.tripScheduleV}>{formatDriverTripWhen(row.tripStartAt)}</span>
        </div>
        {endIso ? (
          <div style={styles.tripScheduleCell}>
            <span style={styles.tripScheduleK}>End</span>
            <span style={styles.tripScheduleV}>{formatDriverTripWhen(endIso)}</span>
          </div>
        ) : (
          <div style={{ ...styles.tripScheduleCell, ...styles.tripScheduleCellMuted }}>
            <span style={styles.tripScheduleK}>End</span>
            <span style={styles.tripScheduleVMuted}>Same as start</span>
          </div>
        )}
      </div>
      {showCta ? (
        <div style={styles.tripCtaBar}>
          <span style={styles.tripCtaLabel}>Open trip</span>
          <span style={styles.tripCtaAction}>Send OTP &amp; start →</span>
        </div>
      ) : null}
    </div>
  );
}

function TripInviteCard({
  row,
  onAccept,
  onReject,
  acceptDisabled,
  acceptDisabledHint,
}: {
  row: DriverHireTrip;
  onAccept: () => void;
  onReject: () => void;
  acceptDisabled?: boolean;
  acceptDisabledHint?: string;
}) {
  const type = normalizeTripType(row.tripType);
  const typeLabel = row.tripTypeLabel ?? tripTypeLabel(type);
  const oneWay = type === 'ONE_WAY';

  return (
    <article
      data-trip-card="shut"
      style={{
        ...styles.recordBlock,
        ...styles.inviteCard,
        borderLeft: `4px solid ${oneWay ? 'var(--danger)' : 'var(--accent)'}`,
      }}
    >
      <div style={styles.inviteHead}>
        <div style={styles.tripIdRow}>
          <span style={styles.tripOrderNum}>{row.orderNumber}</span>
          <span style={oneWay ? styles.oneSideBadge : styles.roundBadge} role="status">
            {typeLabel}
          </span>
        </div>
        <span style={styles.inviteNewPill}>New</span>
      </div>
      {row.scheduleRiskWarning ? (
        <div style={styles.scheduleRiskBanner} role="alert">
          <strong>Schedule warning</strong>
          <p style={styles.scheduleRiskText}>
            {row.scheduleRiskMessage ??
              'Hire window may be shorter than driving time. Fare is until trip end (OTP complete).'}
          </p>
        </div>
      ) : null}
      <DriverTripCardBody row={row} />
      {acceptDisabled && acceptDisabledHint ? (
        <p style={styles.inviteBlockedHint} role="status">
          {acceptDisabledHint}
        </p>
      ) : null}
      <div style={styles.inviteActions}>
        <Button size="sm" disabled={acceptDisabled} onClick={onAccept}>
          Accept
        </Button>
        <Button size="sm" variant="ghost" onClick={onReject}>
          Decline
        </Button>
      </div>
    </article>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    display: 'grid',
    gap: '0.75rem',
  },
  card: {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-lg)',
    padding: '0.85rem',
    display: 'grid',
    gap: '0.55rem',
    boxShadow: 'var(--shadow-soft)',
  },
  compactDutyCard: {
    padding: '0.65rem',
    gap: '0.4rem',
    boxShadow: 'none',
  },
  cardTitle: { margin: 0, fontSize: '0.95rem', fontWeight: 800 },
  rail: {
    listStyle: 'none',
    margin: 0,
    padding: '0.35rem',
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: '0.25rem',
    borderRadius: 10,
    background: 'color-mix(in srgb, var(--border) 30%, var(--bg))',
  },
  railItem: { display: 'grid', justifyItems: 'center', gap: '0.2rem', textAlign: 'center' },
  railDot: {
    width: 26,
    height: 26,
    borderRadius: 999,
    display: 'grid',
    placeItems: 'center',
    fontSize: '0.72rem',
    fontWeight: 800,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text-muted)',
  },
  railDone: { background: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' },
  railCurrent: { borderColor: 'var(--accent)', color: 'var(--accent-hover)', boxShadow: '0 0 0 2px color-mix(in srgb, var(--accent) 25%, transparent)' },
  railLabel: { fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)' },
  railLabelOn: { color: 'var(--text)', fontWeight: 800 },
  railDetail: { fontSize: '0.62rem', color: 'var(--text-muted)', fontWeight: 600, lineHeight: 1.2 },
  kycBlock: { display: 'grid', gap: '0.45rem' },
  kycLead: { margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  kycGrid: { display: 'grid', gap: '0.45rem' },
  payBlock: { display: 'grid', gap: '0.45rem' },
  payHint: { margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' },
  planChoices: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' },
  planCard: {
    display: 'grid',
    gap: '0.15rem',
    padding: '0.65rem 0.75rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    cursor: 'pointer',
    textAlign: 'left',
    font: 'inherit',
    color: 'inherit',
    transition: 'border-color 0.15s, box-shadow 0.15s',
  },
  planCardOn: {
    borderColor: 'var(--accent)',
    background: 'color-mix(in srgb, var(--accent) 7%, var(--bg-elevated))',
    boxShadow: '0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent)',
  },
  planWait: { margin: 0, fontSize: '0.74rem', fontWeight: 700, color: '#c2410c' },
  planReady: { margin: 0, fontSize: '0.74rem', fontWeight: 700, color: 'var(--accent-hover)' },
  paySubBtn: { background: 'var(--accent)', boxShadow: '0 4px 14px color-mix(in srgb, var(--accent) 40%, transparent)' },
  planLabel: { fontSize: '0.82rem', fontWeight: 800 },
  planPrice: { fontSize: '1.05rem', fontWeight: 800, color: 'var(--accent-hover)' },
  planMeta: { fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 },
  packPayBlock: {
    padding: '0.65rem',
    borderRadius: 16,
    border: '1px solid color-mix(in srgb, var(--accent) 22%, var(--border))',
    background:
      'linear-gradient(145deg, color-mix(in srgb, var(--accent) 5%, var(--bg-elevated)), var(--bg-elevated))',
    boxShadow: 'var(--shadow-elevated)',
  },
  packPlanGrid: { display: 'grid', gap: '0.45rem' },
  packPlanCard: {
    display: 'grid',
    gridTemplateColumns: '1fr auto',
    gridTemplateRows: 'auto auto',
    gap: '0.1rem 0.5rem',
    padding: '0.75rem 0.85rem',
    borderRadius: 14,
    border: '1px solid color-mix(in srgb, var(--border) 80%, transparent)',
    background: 'var(--bg)',
    cursor: 'pointer',
    textAlign: 'left',
    font: 'inherit',
    color: 'inherit',
    transition: 'border-color 0.15s, box-shadow 0.15s, transform 0.12s',
  },
  packPlanCardOn: {
    borderColor: 'var(--accent)',
    background:
      'linear-gradient(135deg, color-mix(in srgb, var(--accent) 12%, var(--bg-elevated)), var(--bg-elevated))',
    boxShadow: '0 10px 28px color-mix(in srgb, var(--accent) 22%, transparent)',
    transform: 'translateY(-1px)',
  },
  packPlanLabel: { gridColumn: '1', fontSize: '0.88rem', fontWeight: 900 },
  packPlanPrice: {
    gridColumn: '2',
    gridRow: '1 / span 2',
    alignSelf: 'center',
    fontSize: '1.15rem',
    fontWeight: 950,
    color: 'var(--accent-hover)',
  },
  packPlanMeta: { gridColumn: '1', fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 },
  topUpAgainCard: {
    padding: '0.75rem 0.85rem',
    borderRadius: 16,
    border: '1px solid color-mix(in srgb, var(--accent) 30%, var(--border))',
    background:
      'linear-gradient(135deg, color-mix(in srgb, var(--accent) 10%, var(--bg-elevated)), var(--bg-elevated))',
    boxShadow: '0 10px 28px color-mix(in srgb, var(--text) 6%, transparent)',
  },
  topUpAgainCardCompact: {
    padding: '0.55rem 0.65rem',
    borderRadius: 12,
    boxShadow: 'none',
  },
  topUpAgainHead: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  topUpAgainTitle: { margin: 0, fontSize: '0.9rem', fontWeight: 900, letterSpacing: '-0.01em' },
  topUpAgainLead: {
    margin: '0.25rem 0 0',
    fontSize: '0.72rem',
    color: 'var(--text-muted)',
    lineHeight: 1.4,
    fontWeight: 600,
    maxWidth: '28rem',
  },
  topUpAgainToggle: {
    flexShrink: 0,
    border: '1px solid color-mix(in srgb, var(--accent) 45%, var(--border))',
    borderRadius: 999,
    padding: '0.4rem 0.85rem',
    fontSize: '0.72rem',
    fontWeight: 800,
    cursor: 'pointer',
    font: 'inherit',
    color: 'var(--accent-hover)',
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg-elevated))',
    boxShadow: '0 4px 14px color-mix(in srgb, var(--accent) 18%, transparent)',
  },
  onlineOn: { background: '#0f766e', boxShadow: '0 4px 14px rgba(15, 118, 110, 0.35)' },
  onlineOff: { background: '#334155' },
  tripPanel: {
    display: 'grid',
    gap: '0.35rem',
  },
  tabBar: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '0.35rem',
    padding: '0.25rem',
    borderRadius: 12,
    background: 'color-mix(in srgb, var(--border) 28%, var(--bg))',
    border: '1px solid var(--border)',
  },
  tabBtn: {
    border: 'none',
    borderRadius: 10,
    padding: '0.55rem 0.4rem',
    fontSize: '0.78rem',
    fontWeight: 800,
    background: 'transparent',
    color: 'var(--text-muted)',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.35rem',
    font: 'inherit',
  },
  tabBtnOn: {
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    boxShadow: 'var(--shadow-soft)',
  },
  tabCount: {
    minWidth: '1.15rem',
    height: '1.15rem',
    borderRadius: 999,
    background: '#16a34a',
    color: '#fff',
    fontSize: '0.68rem',
    fontWeight: 800,
    display: 'inline-grid',
    placeItems: 'center',
    padding: '0 0.25rem',
  },
  calendarLink: {
    marginTop: '0.25rem',
    width: '100%',
    padding: '0.45rem',
    borderRadius: 10,
    border: '1px dashed color-mix(in srgb, #b91c1c 45%, var(--border))',
    background: 'color-mix(in srgb, #fecaca 22%, var(--bg))',
    color: '#991b1b',
    fontWeight: 700,
    fontSize: '0.74rem',
    cursor: 'pointer',
    font: 'inherit',
  },
  queueCard: {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-lg)',
    padding: '0.6rem 0.65rem',
    display: 'grid',
    gap: '0.45rem',
    minHeight: 0,
    boxShadow: 'var(--shadow-soft)',
  },
  queueCardEmbedded: {
    border: 'none',
    boxShadow: 'none',
    padding: '0.35rem 0.15rem 0.15rem',
    background: 'transparent',
  },
  queueHead: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '0.4rem',
    minWidth: 0,
  },
  queueIcon: {
    fontSize: '1rem',
    lineHeight: 1,
    flexShrink: 0,
    marginTop: '0.05rem',
  },
  queueTitleWrap: { flex: 1, minWidth: 0 },
  queueTitle: {
    margin: 0,
    fontSize: '0.8rem',
    fontWeight: 800,
    lineHeight: 1.2,
    letterSpacing: '-0.01em',
  },
  queueSub: {
    margin: '0.12rem 0 0',
    fontSize: '0.68rem',
    fontWeight: 600,
    color: 'var(--text-muted)',
    lineHeight: 1.3,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  countBadge: {
    flexShrink: 0,
    minWidth: 26,
    height: 26,
    padding: '0 0.35rem',
    borderRadius: 999,
    display: 'grid',
    placeItems: 'center',
    fontSize: '0.78rem',
    fontWeight: 900,
    background: 'color-mix(in srgb, var(--border) 35%, var(--bg))',
    color: 'var(--text-muted)',
    border: '1px solid var(--border)',
  },
  countBadgeOn: {
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg-elevated))',
    color: 'var(--accent-hover)',
    borderColor: 'color-mix(in srgb, var(--accent) 35%, var(--border))',
  },
  queueList: { display: 'grid', gap: '0.4rem' },
  emptyBox: {
    padding: '0.55rem 0.5rem',
    borderRadius: 10,
    border: '1px dashed color-mix(in srgb, var(--border) 80%, var(--text-muted))',
    background: 'color-mix(in srgb, var(--border) 18%, var(--bg))',
    display: 'grid',
    gap: '0.25rem',
    textAlign: 'center',
  },
  emptyTitle: { margin: 0, fontSize: '0.76rem', fontWeight: 800, color: 'var(--text)' },
  emptyHint: { margin: 0, fontSize: '0.66rem', color: 'var(--text-muted)', lineHeight: 1.35, fontWeight: 600 },
  recordBlock: {
    border: '1px solid color-mix(in srgb, var(--text-muted) 14%, var(--border))',
    borderRadius: 14,
    padding: '0.62rem 0.68rem',
    background: 'var(--bg-elevated)',
    boxShadow: 'var(--shadow-card)',
    display: 'grid',
    gap: '0.38rem',
  },
  inviteCard: {
    background:
      'linear-gradient(145deg, color-mix(in srgb, var(--accent) 6%, var(--bg-elevated)), var(--bg-elevated) 55%)',
  },
  inviteBlockedHint: {
    margin: '0.35rem 0 0',
    fontSize: '0.72rem',
    fontWeight: 800,
    color: '#b91c1c',
    lineHeight: 1.35,
  },
  inviteActions: { display: 'flex', gap: '0.4rem', marginTop: '0.1rem' },
  tripLink: {
    gap: '0.38rem',
    textDecoration: 'none',
    color: 'inherit',
    fontSize: '0.82rem',
  },
  tripLinkTop: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '0.4rem',
    minWidth: 0,
  },
  tripIdRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.32rem',
    minWidth: 0,
  },
  tripOrderNum: {
    fontSize: '0.88rem',
    fontWeight: 900,
    letterSpacing: '-0.02em',
    lineHeight: 1.15,
  },
  tripStatusPill: {
    flexShrink: 0,
    fontSize: '0.58rem',
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
    padding: '0.22rem 0.42rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, var(--accent) 10%, var(--bg-elevated))',
    color: 'var(--accent-hover)',
    border: '1px solid color-mix(in srgb, var(--accent) 25%, var(--border))',
    lineHeight: 1.2,
    maxWidth: '46%',
    textAlign: 'center',
  },
  inviteNewPill: {
    flexShrink: 0,
    fontSize: '0.58rem',
    fontWeight: 900,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    padding: '0.2rem 0.4rem',
    borderRadius: 999,
    background: '#fff7ed',
    color: '#c2410c',
    border: '1px solid color-mix(in srgb, #fb923c 45%, transparent)',
  },
  inviteHead: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  scheduleRiskBanner: {
    marginTop: '0.35rem',
    padding: '0.5rem 0.55rem',
    borderRadius: 10,
    border: '2px solid var(--danger)',
    background: 'rgba(198, 40, 40, 0.07)',
    fontSize: '0.72rem',
    lineHeight: 1.4,
  },
  scheduleRiskText: { margin: '0.25rem 0 0', fontWeight: 500 },
  oneSideBadge: {
    flexShrink: 0,
    fontSize: '0.62rem',
    fontWeight: 900,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    padding: '0.28rem 0.45rem',
    borderRadius: 8,
    background: 'var(--danger-soft)',
    color: 'var(--danger)',
    border: '1px solid color-mix(in srgb, var(--danger) 45%, transparent)',
  },
  roundBadge: {
    flexShrink: 0,
    fontSize: '0.62rem',
    fontWeight: 800,
    padding: '0.26rem 0.42rem',
    borderRadius: 8,
    background: 'var(--accent-soft)',
    color: 'var(--hero-deep)',
    border: '1px solid color-mix(in srgb, var(--accent) 35%, transparent)',
  },
  tripCardBody: { display: 'grid', gap: '0.35rem' },
  tripRoutePanel: {
    display: 'grid',
    gridTemplateColumns: 'auto 1fr',
    gap: '0.45rem',
    alignItems: 'stretch',
    padding: '0.42rem 0.48rem',
    borderRadius: 12,
    background: 'color-mix(in srgb, var(--border) 22%, var(--bg-muted))',
    border: '1px solid color-mix(in srgb, var(--border) 70%, transparent)',
  },
  tripRouteRail: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    paddingTop: '0.22rem',
    gap: 0,
  },
  tripDotPick: {
    width: 10,
    height: 10,
    borderRadius: 999,
    background: '#22c55e',
    boxShadow: '0 0 0 3px rgba(34,197,94,0.22)',
    flexShrink: 0,
  },
  tripDotLine: {
    width: 2,
    flex: '1 1 auto',
    minHeight: 12,
    margin: '0.12rem 0',
    borderRadius: 2,
    background: 'linear-gradient(180deg, #22c55e, #ef4444)',
  },
  tripDotDrop: {
    width: 10,
    height: 10,
    borderRadius: 999,
    background: '#ef4444',
    boxShadow: '0 0 0 3px rgba(239,68,68,0.18)',
    flexShrink: 0,
  },
  tripRouteStops: { display: 'grid', gap: '0.55rem', minWidth: 0 },
  tripStopRow: { display: 'grid', gap: '0.08rem' },
  tripStopK: {
    fontSize: '0.56rem',
    fontWeight: 800,
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  },
  tripStopV: {
    fontSize: '0.8rem',
    fontWeight: 800,
    color: 'var(--text)',
    lineHeight: 1.25,
    wordBreak: 'break-word',
  },
  tripSchedulePanel: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '0.32rem',
  },
  tripScheduleCell: {
    display: 'grid',
    gap: '0.1rem',
    padding: '0.38rem 0.42rem',
    borderRadius: 10,
    background: 'var(--bg-elevated)',
    border: '1px solid color-mix(in srgb, var(--border) 85%, transparent)',
    minWidth: 0,
  },
  tripScheduleCellMuted: {
    opacity: 0.75,
  },
  tripScheduleK: {
    fontSize: '0.56rem',
    fontWeight: 800,
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  },
  tripScheduleV: {
    fontSize: '0.7rem',
    fontWeight: 750,
    color: 'var(--text)',
    lineHeight: 1.25,
  },
  tripScheduleVMuted: {
    fontSize: '0.68rem',
    fontWeight: 650,
    color: 'var(--text-muted)',
  },
  tripCtaBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.4rem',
    padding: '0.42rem 0.5rem',
    borderRadius: 10,
    background: 'linear-gradient(90deg, color-mix(in srgb, var(--accent) 16%, var(--bg-elevated)), var(--bg-elevated))',
    border: '1px solid color-mix(in srgb, var(--accent) 28%, var(--border))',
  },
  tripCtaLabel: {
    fontSize: '0.68rem',
    fontWeight: 800,
    color: 'var(--text)',
  },
  tripCtaAction: {
    fontSize: '0.68rem',
    fontWeight: 900,
    color: 'var(--accent-hover)',
    whiteSpace: 'nowrap',
  },
};