import { useEffect, useState, type CSSProperties } from 'react';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner, Button, TextField } from '@/shared/ui';
import {
  getPlatformDriverHireSettings,
  savePlatformDriverHireSettings,
} from '../api/hireDriversApi';

export function DriverHirePlatformFeesPanel() {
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
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Load failed'))
      .finally(() => setLoading(false));
  }, [token]);

  async function save() {
    if (!token) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await savePlatformDriverHireSettings(token, {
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
      });
      setNotice('Saved — driver hire platform settings updated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {loading ? <p style={panelStyles.muted}>Loading…</p> : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}
      <div style={panelStyles.form}>
        <TextField
          label="Default monthly subscription (₹)"
          value={monthly}
          onChange={(e) => setMonthly(e.target.value)}
          inputMode="decimal"
        />
        <TextField label="Default yearly subscription (₹)" value={yearly} onChange={(e) => setYearly(e.target.value)} inputMode="decimal" />
        <p style={panelStyles.muted}>
          Used when a town leaves driver subscription at ₹0. Set per-town amounts under Driver hire → Town setup.
        </p>
        <TextField label="Per completed ride — platform fee (₹)" value={perRide} onChange={(e) => setPerRide(e.target.value)} inputMode="decimal" />
        <TextField
          label="Refundable security deposit (₹)"
          value={securityDeposit}
          onChange={(e) => setSecurityDeposit(e.target.value)}
          inputMode="decimal"
        />
        <TextField
          label="No-show penalty (₹)"
          value={noShowPenalty}
          onChange={(e) => setNoShowPenalty(e.target.value)}
          inputMode="decimal"
        />
        <TextField
          label="No-show grace after trip start (minutes)"
          value={noShowGraceMinutes}
          onChange={(e) => setNoShowGraceMinutes(e.target.value)}
          inputMode="numeric"
        />
        <TextField
          label="Duty reminder before trip (minutes)"
          value={dutyReminderMinutes}
          onChange={(e) => setDutyReminderMinutes(e.target.value)}
          inputMode="numeric"
        />
        <p style={panelStyles.muted}>
          Security is collected with subscription (top-up if balance is low). Drivers must hold enough deposit to cover
          the penalty before accepting. Penalty is deducted from deposit when a driver accepts but does not start the
          trip in time. Push alerts: duty reminder, trip start, final no-show warning, and penalty applied.
        </p>
        <TextField
          label="Schedule hint — avg speed (km/h)"
          value={routeAvgSpeedKmh}
          onChange={(e) => setRouteAvgSpeedKmh(e.target.value)}
          inputMode="decimal"
        />
        <TextField
          label="Schedule hint — buffer (hours)"
          value={routeFeasibilityBufferHours}
          onChange={(e) => setRouteFeasibilityBufferHours(e.target.value)}
          inputMode="decimal"
        />
        <p style={panelStyles.muted}>
          Used for buyer/driver schedule warnings (not hard blocks). Typical min hire ≈ (distance ÷ speed) × legs +
          buffer.
        </p>
        <TextField
          label="Driver search ring step (km)"
          value={searchRingKm}
          onChange={(e) => setSearchRingKm(e.target.value)}
          inputMode="decimal"
        />
        <TextField
          label="Max driver search radius (km)"
          value={searchMaxRadiusKm}
          onChange={(e) => setSearchMaxRadiusKm(e.target.value)}
          inputMode="decimal"
        />
        <p style={panelStyles.muted}>
          Buyers see drivers from nearby towns within these distances. Towns can override under Town setup.
        </p>
        <label style={panelStyles.checkRow}>
          <input
            type="checkbox"
            checked={tripOtpSmsEnabled}
            onChange={(e) => setTripOtpSmsEnabled(e.target.checked)}
          />
          <span>
            Send trip start/end OTP via SMS
            <span style={panelStyles.checkHint}>
              {' '}
              — Off saves SMS: code still shows on the customer booking page and in push/alerts. On also sends DLT SMS
              when HLM_SMS_ENABLED and templates are configured.
            </span>
          </span>
        </label>
        <Button disabled={busy} onClick={() => void save()}>
          Save settings
        </Button>
      </div>
    </>
  );
}

export function DriverHirePlatformPage() {
  return (
    <PortalShell
      title="Driver hire — platform fees"
      subtitle="Subscription, per-ride fee, and trip OTP SMS"
    >
      <DriverHirePlatformFeesPanel />
    </PortalShell>
  );
}

const panelStyles: Record<string, CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 420 },
  muted: { margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' },
  checkRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 8,
    fontSize: '0.85rem',
    fontWeight: 700,
    lineHeight: 1.35,
    cursor: 'pointer',
  },
  checkHint: { fontWeight: 500, color: 'var(--text-muted)' },
};