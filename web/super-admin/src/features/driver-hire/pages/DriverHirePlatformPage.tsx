import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner, Button, LoadingBlock } from '@/shared/ui';
import {
  getPlatformDriverHireSettings,
  parseDriverHireAcceptRechargePlans,
  savePlatformDriverHireSettings,
  type DriverHireAcceptRechargePlan,
} from '../api/hireDriversApi';
import { AcceptRechargePlansEditor, normalizePlansForApi } from '../components/AcceptRechargePlansEditor';
import './DriverHirePlatformFeesPanel.css';

const DEFAULT_ACCEPT_PLANS: DriverHireAcceptRechargePlan[] = [
  { id: '00000000-0000-4000-8000-000000000001', label: 'Starter', amountInr: 300, acceptCredits: 6, sortOrder: 1, active: true },
  { id: '00000000-0000-4000-8000-000000000002', label: 'Regular', amountInr: 500, acceptCredits: 12, sortOrder: 2, active: true },
];

function plansFromApi(raw: unknown): DriverHireAcceptRechargePlan[] {
  const parsed = parseDriverHireAcceptRechargePlans(raw);
  return parsed.length > 0 ? parsed : [...DEFAULT_ACCEPT_PLANS];
}

type PanelProps = { embedded?: boolean };

export function DriverHirePlatformFeesPanel({ embedded }: PanelProps) {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [monthly, setMonthly] = useState('299');
  const [yearly, setYearly] = useState('2999');
  const [perRide, setPerRide] = useState('25');
  const [tripOtpSmsEnabled, setTripOtpSmsEnabled] = useState(false);
  const [searchRingKm, setSearchRingKm] = useState('5');
  const [searchMaxRadiusKm, setSearchMaxRadiusKm] = useState('50');
  const [securityDeposit, setSecurityDeposit] = useState('1000');
  const [noShowPenalty, setNoShowPenalty] = useState('500');
  const [noShowGraceMinutes, setNoShowGraceMinutes] = useState('90');
  const [dutyReminderMinutes, setDutyReminderMinutes] = useState('60');
  const [routeAvgSpeedKmh, setRouteAvgSpeedKmh] = useState('65');
  const [routeFeasibilityBufferHours, setRouteFeasibilityBufferHours] = useState('3');
  const [acceptPlans, setAcceptPlans] = useState<DriverHireAcceptRechargePlan[]>(DEFAULT_ACCEPT_PLANS);
  const [subscriptionModeEnabled, setSubscriptionModeEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    void getPlatformDriverHireSettings(token)
      .then((s) => {
        if (!s) return;
        setMonthly(String(s.monthlySubscriptionAmount ?? 299));
        setYearly(String(s.yearlySubscriptionAmount ?? 2999));
        setPerRide(String(s.perRidePlatformFee ?? 25));
        setTripOtpSmsEnabled(s.tripOtpSmsEnabled === true);
        setSearchRingKm(String(s.searchRingKm ?? 5));
        setSearchMaxRadiusKm(String(s.searchMaxRadiusKm ?? 50));
        setSecurityDeposit(String(s.securityDepositAmount ?? 1000));
        setNoShowPenalty(String(s.noShowPenaltyAmount ?? 500));
        setNoShowGraceMinutes(String(s.noShowGraceMinutes ?? 90));
        setDutyReminderMinutes(String(s.dutyReminderMinutesBefore ?? 60));
        setRouteAvgSpeedKmh(String(s.routeAvgSpeedKmh ?? 65));
        setRouteFeasibilityBufferHours(String(s.routeFeasibilityBufferHours ?? 3));
        setAcceptPlans(plansFromApi(s.acceptRechargePlans));
        setSubscriptionModeEnabled(s.subscriptionModeEnabled === true);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Load failed'))
      .finally(() => setLoading(false));
  }, [token]);

  async function save() {
    if (!token) return;
    const normalizedPlans = normalizePlansForApi(acceptPlans);
    const incompletePlans = acceptPlans.length - normalizedPlans.length;
    if (incompletePlans > 0) {
      setError(
        incompletePlans === 1
          ? 'Fill in Pay (₹) and Credits on the new plan row, or remove it, before saving.'
          : `${incompletePlans} plan rows are missing Pay (₹) or Credits — complete or remove them before saving.`,
      );
      setNotice(null);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await savePlatformDriverHireSettings(token, {
        monthlySubscriptionAmount: Number(monthly),
        yearlySubscriptionAmount: Number(yearly),
        perRidePlatformFee: Number(perRide),
        tripOtpSmsEnabled,
        searchRingKm: Number(searchRingKm),
        searchMaxRadiusKm: Number(searchMaxRadiusKm),
        securityDepositAmount: Number(securityDeposit),
        noShowPenaltyAmount: Number(noShowPenalty),
        noShowGraceMinutes: Number(noShowGraceMinutes),
        dutyReminderMinutesBefore: Number(dutyReminderMinutes),
        routeAvgSpeedKmh: Number(routeAvgSpeedKmh),
        routeFeasibilityBufferHours: Number(routeFeasibilityBufferHours),
        acceptRechargePlans: normalizedPlans,
        subscriptionModeEnabled,
      });
      setSubscriptionModeEnabled(saved.subscriptionModeEnabled === true);
      const savedPlans = parseDriverHireAcceptRechargePlans(saved.acceptRechargePlans);
      if (savedPlans.length > 0) {
        setAcceptPlans(savedPlans);
      }
      setNotice('Saved — driver hire platform settings updated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <LoadingBlock label="Loading platform settings…" />;
  }

  return (
    <div className="dh-platform">
      <div className="dh-platform__banner">
        {error ? <Banner tone="danger">{error}</Banner> : null}
        {notice ? <Banner tone="success">{notice}</Banner> : null}
      </div>

      <div className="dh-platform__shell">
        <header className="dh-platform__head">
          <div className="dh-platform__headText">
            <h2 className="dh-platform__title">{embedded ? 'Platform fees' : 'Platform defaults'}</h2>
            <p className="dh-platform__subtitle">
              Defaults for every town — accept top-up packs, subscriptions, driver security, matching radius, and trip
              alerts. Towns can override top-up packs and pricing on <strong>Town setup</strong>.
            </p>
          </div>
          <div className="dh-platform__chips" aria-hidden>
            <span className="dh-platform__chip">Platform-wide</span>
            <span className="dh-platform__chip">Driver hire</span>
          </div>
        </header>

        <div className="dh-platform__layout">
          <div className="dh-platform__main">
            <SettingsGroup title="Accept top-up packs (default)" hint="Pay ₹ → ride accept credits; 1 credit per accept">
              <AcceptRechargePlansEditor
                plans={acceptPlans}
                onChange={setAcceptPlans}
                disabled={busy}
                caption="Drivers recharge from this table. Disabled rows are hidden. Purchases snapshot price and credits — later edits apply only to new top-ups."
              />
            </SettingsGroup>

            <SettingsGroup
              title="Subscription & revenue"
              hint={
                subscriptionModeEnabled
                  ? 'Monthly / yearly paywall on — prices below apply'
                  : 'Off = accept top-up packs only (no subscription paywall)'
              }
            >
              <div className="dh-platform__sms">
                <div className="dh-platform__smsHead">
                  <span className="dh-platform__smsTitle">Require monthly / yearly subscription</span>
                  <button
                    type="button"
                    className="dh-platform__switch"
                    data-on={subscriptionModeEnabled ? 'true' : 'false'}
                    aria-pressed={subscriptionModeEnabled}
                    aria-label={subscriptionModeEnabled ? 'Subscription mode on' : 'Subscription mode off'}
                    onClick={() => setSubscriptionModeEnabled((v) => !v)}
                  >
                    <span className="dh-platform__switchKnob" />
                  </button>
                </div>
                <p className="dh-platform__smsHint">
                  {subscriptionModeEnabled
                    ? 'Drivers pay subscription (and deposit) before going online. Set monthly / yearly / per-ride fees below.'
                    : 'No subscription at register or online. After KYC approval, drivers top up accept credits from the pack table above before they can accept hires.'}
                </p>
              </div>
              <fieldset
                className="dh-platform__fields dh-platform__fields--triple"
                disabled={!subscriptionModeEnabled}
                style={{ opacity: subscriptionModeEnabled ? 1 : 0.55 }}
              >
                <MoneyField
                  label="Monthly subscription"
                  value={monthly}
                  onChange={setMonthly}
                  disabled={!subscriptionModeEnabled}
                />
                <MoneyField
                  label="Yearly subscription"
                  value={yearly}
                  onChange={setYearly}
                  disabled={!subscriptionModeEnabled}
                />
                <MoneyField
                  label="Per completed ride"
                  value={perRide}
                  onChange={setPerRide}
                  disabled={!subscriptionModeEnabled}
                />
              </fieldset>
              {!subscriptionModeEnabled ? (
                <p className="dh-platform__note">
                  Subscription prices are saved but ignored while the toggle is off. Per-ride billing is also off when
                  you use accept credits.
                </p>
              ) : null}
            </SettingsGroup>

            <SettingsGroup title="Security & no-show" hint="Deposit + trip-start discipline">
              <fieldset className="dh-platform__fields">
                <MoneyField label="Refundable security deposit" value={securityDeposit} onChange={setSecurityDeposit} />
                <MoneyField label="No-show penalty" value={noShowPenalty} onChange={setNoShowPenalty} />
                <UnitField
                  label="Grace after trip start"
                  suffix="min"
                  value={noShowGraceMinutes}
                  onChange={setNoShowGraceMinutes}
                  inputMode="numeric"
                />
                <UnitField
                  label="Duty reminder before trip"
                  suffix="min"
                  value={dutyReminderMinutes}
                  onChange={setDutyReminderMinutes}
                  inputMode="numeric"
                />
              </fieldset>
              <p className="dh-platform__note">
                {subscriptionModeEnabled
                  ? 'Security is collected with subscription (topped up if low). Drivers must hold deposit ≥ penalty before accept.'
                  : 'With subscription off, set deposit to ₹0 unless you still want no-show penalties from a paid top-up balance later.'}{' '}
                Penalty applies when the driver does not start in time. Push covers duty reminder, trip start, final
                warning, and penalty.
              </p>
            </SettingsGroup>

            <SettingsGroup title="Matching & schedule" hint="Search rings + soft schedule hints">
              <fieldset className="dh-platform__fields">
                <UnitField label="Driver search ring step" suffix="km" value={searchRingKm} onChange={setSearchRingKm} inputMode="decimal" />
                <UnitField
                  label="Max search radius"
                  suffix="km"
                  value={searchMaxRadiusKm}
                  onChange={setSearchMaxRadiusKm}
                  inputMode="decimal"
                />
                <UnitField label="Schedule hint — avg speed" suffix="km/h" value={routeAvgSpeedKmh} onChange={setRouteAvgSpeedKmh} inputMode="decimal" />
                <UnitField
                  label="Schedule hint — buffer"
                  suffix="hr"
                  value={routeFeasibilityBufferHours}
                  onChange={setRouteFeasibilityBufferHours}
                  inputMode="decimal"
                />
              </fieldset>
              <p className="dh-platform__note">
                Buyers see drivers from nearby towns within these distances. Schedule fields warn on tight plans only —
                min hire ≈ (distance ÷ speed) × legs + buffer.
              </p>
            </SettingsGroup>
          </div>

          <aside className="dh-platform__aside">
            <div className="dh-platform__tips">
              <span className="dh-platform__tipsTitle">Quick guide</span>
              <ul>
                <li>Accept top-up defaults apply in every town unless Town setup overrides the pack table.</li>
                <li>Subscription off → drivers use top-up packs only; turn the toggle on to re-enable monthly/yearly.</li>
                <li>Search radius can be overridden per town on Town setup.</li>
              </ul>
            </div>

            <div className="dh-platform__sms">
              <div className="dh-platform__smsHead">
                <span className="dh-platform__smsTitle">Trip OTP SMS</span>
                <button
                  type="button"
                  className="dh-platform__switch"
                  data-on={tripOtpSmsEnabled ? 'true' : 'false'}
                  aria-pressed={tripOtpSmsEnabled}
                  aria-label={tripOtpSmsEnabled ? 'Trip OTP SMS on' : 'Trip OTP SMS off'}
                  onClick={() => setTripOtpSmsEnabled((v) => !v)}
                >
                  <span className="dh-platform__switchKnob" />
                </button>
              </div>
              <p className="dh-platform__smsHint">
                {tripOtpSmsEnabled
                  ? 'DLT SMS will send when HLM_SMS_ENABLED and templates are configured; push and buyer UI always show the code.'
                  : 'Off saves SMS — OTP still appears on the buyer booking page and in push alerts.'}
              </p>
            </div>
          </aside>
        </div>

        <footer className="dh-platform__foot">
          <p className="dh-platform__footHint">Changes apply platform-wide after you save.</p>
          <Button disabled={busy} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save settings'}
          </Button>
        </footer>
      </div>
    </div>
  );
}

function SettingsGroup({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="dh-platform__group">
      <div className="dh-platform__groupHead">
        <h3 className="dh-platform__groupTitle">{title}</h3>
        {hint ? <p className="dh-platform__groupHint">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function MoneyField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="dh-platform__field">
      <span className="dh-platform__label">{label}</span>
      <span className="dh-platform__control">
        <span className="dh-platform__prefix">₹</span>
        <input
          className="dh-platform__input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          inputMode="decimal"
          disabled={disabled}
        />
      </span>
    </label>
  );
}

function UnitField({
  label,
  suffix,
  value,
  onChange,
  inputMode,
}: {
  label: string;
  suffix: string;
  value: string;
  onChange: (v: string) => void;
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'];
}) {
  return (
    <label className="dh-platform__field">
      <span className="dh-platform__label">{label}</span>
      <span className="dh-platform__control">
        <input className="dh-platform__input" value={value} onChange={(e) => onChange(e.target.value)} inputMode={inputMode} />
        <span className="dh-platform__suffix">{suffix}</span>
      </span>
    </label>
  );
}

export function DriverHirePlatformPage() {
  return (
    <PortalShell title="Driver hire — platform fees" subtitle="Subscription, per-ride fee, and trip OTP SMS">
      <DriverHirePlatformFeesPanel />
    </PortalShell>
  );
}