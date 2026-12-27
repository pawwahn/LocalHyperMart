import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner, Button, LoadingBlock } from '@/shared/ui';
import {
  getPlatformDriverHireSettings,
  savePlatformDriverHireSettings,
} from '../api/hireDriversApi';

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

  if (loading) {
    return <LoadingBlock label="Loading platform settings…" />;
  }

  return (
    <div style={embedded ? panelStyles.rootEmbedded : panelStyles.root}>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}

      {!embedded ? (
        <header style={panelStyles.pageHero}>
          <div>
            <h2 style={panelStyles.pageHeroTitle}>Platform defaults</h2>
            <p style={panelStyles.pageHeroSub}>
              Subscription fallbacks, per-ride cut, security, search rings, and trip alerts — applied across all towns unless
              a town overrides.
            </p>
          </div>
        </header>
      ) : null}

      <div style={panelStyles.grid}>
        <Section
          accent="#166534"
          title="Driver subscriptions"
          subtitle="Used when a town leaves subscription at ₹0"
        >
          <FieldRow>
            <MoneyField label="Monthly default" value={monthly} onChange={setMonthly} />
            <MoneyField label="Yearly default" value={yearly} onChange={setYearly} />
          </FieldRow>
          <Callout>
            Per-town prices live under <strong>Town setup</strong>. Leave town at ₹0 to inherit these defaults.
          </Callout>
        </Section>

        <Section accent="#0f766e" title="Per completed ride" subtitle="Platform fee after trip completes">
          <MoneyField label="Platform fee" value={perRide} onChange={setPerRide} />
        </Section>

        <Section
          accent="#b45309"
          title="Security & no-show"
          subtitle="Deposit held with subscription; penalty on late start"
          wide
        >
          <FieldRow>
            <MoneyField label="Refundable security deposit" value={securityDeposit} onChange={setSecurityDeposit} />
            <MoneyField label="No-show penalty" value={noShowPenalty} onChange={setNoShowPenalty} />
          </FieldRow>
          <FieldRow>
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
          </FieldRow>
          <Callout>
            Security is topped up with subscription if balance is low. Drivers need deposit ≥ penalty before accept.
            Push alerts cover duty reminder, trip start, final warning, and penalty applied.
          </Callout>
        </Section>

        <Section accent="#4338ca" title="Schedule hints" subtitle="Buyer/driver warnings — not hard blocks">
          <FieldRow>
            <UnitField
              label="Avg speed"
              suffix="km/h"
              value={routeAvgSpeedKmh}
              onChange={setRouteAvgSpeedKmh}
              inputMode="decimal"
            />
            <UnitField
              label="Buffer"
              suffix="hr"
              value={routeFeasibilityBufferHours}
              onChange={setRouteFeasibilityBufferHours}
              inputMode="decimal"
            />
          </FieldRow>
          <p style={panelStyles.tinyHint}>Typical min hire ≈ (distance ÷ speed) × legs + buffer.</p>
        </Section>

        <Section accent="#0369a1" title="Driver search radius" subtitle="Nearby towns shown to buyers">
          <FieldRow>
            <UnitField label="Ring step" suffix="km" value={searchRingKm} onChange={setSearchRingKm} inputMode="decimal" />
            <UnitField
              label="Max radius"
              suffix="km"
              value={searchMaxRadiusKm}
              onChange={setSearchMaxRadiusKm}
              inputMode="decimal"
            />
          </FieldRow>
          <p style={panelStyles.tinyHint}>Towns can override under Town setup.</p>
        </Section>

        <Section accent="#7c3aed" title="Trip OTP SMS" subtitle="Optional DLT SMS channel" wide>
          <label style={panelStyles.checkCard}>
            <input
              type="checkbox"
              checked={tripOtpSmsEnabled}
              onChange={(e) => setTripOtpSmsEnabled(e.target.checked)}
              style={panelStyles.checkInput}
            />
            <span style={panelStyles.checkBody}>
              <span style={panelStyles.checkTitle}>Send trip start/end OTP via SMS</span>
              <span style={panelStyles.checkHint}>
                Off saves SMS — code still shows on the customer booking page and in push alerts. On also sends DLT SMS when{' '}
                <code style={panelStyles.code}>HLM_SMS_ENABLED</code> and templates are configured.
              </span>
            </span>
          </label>
        </Section>
      </div>

      <div style={panelStyles.saveBar}>
        <p style={panelStyles.saveHint}>Changes apply platform-wide after save.</p>
        <Button disabled={busy} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save settings'}
        </Button>
      </div>
    </div>
  );
}

function Section({
  title,
  subtitle,
  accent,
  wide,
  children,
}: {
  title: string;
  subtitle: string;
  accent: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section style={{ ...panelStyles.section, ...(wide ? panelStyles.sectionWide : null), borderLeftColor: accent }}>
      <header style={panelStyles.sectionHead}>
        <span style={{ ...panelStyles.sectionDot, background: accent }} aria-hidden />
        <div style={panelStyles.sectionTitles}>
          <h3 style={panelStyles.sectionTitle}>{title}</h3>
          <p style={panelStyles.sectionSub}>{subtitle}</p>
        </div>
      </header>
      <div style={panelStyles.sectionBody}>{children}</div>
    </section>
  );
}

function Callout({ children }: { children: ReactNode }) {
  return <p style={panelStyles.callout}>{children}</p>;
}

function MoneyField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label style={panelStyles.field}>
      <span style={panelStyles.fieldLabel}>{label}</span>
      <span style={panelStyles.unitWrap}>
        <span style={panelStyles.unitPrefix}>₹</span>
        <input
          style={panelStyles.unitInput}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          inputMode="decimal"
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
  inputMode?: 'decimal' | 'numeric';
}) {
  return (
    <label style={panelStyles.field}>
      <span style={panelStyles.fieldLabel}>{label}</span>
      <span style={panelStyles.unitWrap}>
        <input style={panelStyles.unitInputLead} value={value} onChange={(e) => onChange(e.target.value)} inputMode={inputMode} />
        <span style={panelStyles.unitSuffix}>{suffix}</span>
      </span>
    </label>
  );
}

function FieldRow({ children }: { children: ReactNode }) {
  return <div style={panelStyles.pairRow}>{children}</div>;
}

export function DriverHirePlatformPage() {
  return (
    <PortalShell title="Driver hire — platform fees" subtitle="Subscription, per-ride fee, and trip OTP SMS">
      <DriverHirePlatformFeesPanel />
    </PortalShell>
  );
}

const panelStyles: Record<string, CSSProperties> = {
  root: { display: 'grid', gap: '0.55rem', width: '100%' },
  rootEmbedded: { display: 'grid', gap: '0.45rem', width: '100%', marginTop: '-0.15rem' },
  pageHero: {
    padding: '0.75rem 0.9rem',
    borderRadius: 14,
    border: '1px solid var(--border)',
    background: 'linear-gradient(135deg, #ecfdf5 0%, #fff 42%, #f0f9ff 100%)',
  },
  pageHeroTitle: { margin: 0, fontSize: '1.05rem', fontWeight: 900 },
  pageHeroSub: { margin: '0.35rem 0 0', fontSize: '0.78rem', lineHeight: 1.45, color: 'var(--text-muted)', fontWeight: 600 },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
    gap: '0.45rem',
    alignItems: 'start',
  },
  section: {
    display: 'grid',
    gap: '0.45rem',
    padding: '0.55rem 0.65rem',
    borderRadius: 12,
    border: '1px solid var(--border)',
    borderLeftWidth: 3,
    background: 'var(--bg-elevated)',
    boxShadow: '0 1px 0 color-mix(in srgb, var(--border) 70%, transparent)',
  },
  sectionWide: { gridColumn: '1 / -1' },
  sectionHead: { display: 'flex', gap: '0.45rem', alignItems: 'flex-start' },
  sectionDot: { width: 8, height: 8, borderRadius: '50%', marginTop: '0.35rem', flexShrink: 0 },
  sectionTitles: { minWidth: 0 },
  sectionTitle: { margin: 0, fontSize: '0.88rem', fontWeight: 900, lineHeight: 1.25 },
  sectionSub: { margin: '0.12rem 0 0', fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.35 },
  sectionBody: { display: 'grid', gap: '0.4rem' },
  pairRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr))',
    gap: '0.4rem',
    alignItems: 'end',
  },
  field: { display: 'grid', gap: '0.12rem', minWidth: 0 },
  fieldLabel: { fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)' },
  unitWrap: {
    display: 'flex',
    alignItems: 'center',
    minHeight: 36,
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    overflow: 'hidden',
  },
  unitPrefix: {
    padding: '0 0.4rem',
    fontWeight: 800,
    fontSize: '0.82rem',
    color: '#166534',
    background: 'color-mix(in srgb, #166534 8%, var(--bg))',
    alignSelf: 'stretch',
    display: 'flex',
    alignItems: 'center',
  },
  unitSuffix: {
    padding: '0 0.45rem',
    fontSize: '0.72rem',
    fontWeight: 800,
    color: 'var(--text-muted)',
    background: 'color-mix(in srgb, var(--border) 35%, var(--bg))',
    alignSelf: 'stretch',
    display: 'flex',
    alignItems: 'center',
    flexShrink: 0,
  },
  unitInput: {
    border: 'none',
    background: 'transparent',
    width: '100%',
    minWidth: 0,
    padding: '0.35rem 0.45rem',
    fontSize: '0.88rem',
    fontWeight: 700,
    font: 'inherit',
    color: 'inherit',
    outline: 'none',
  },
  unitInputLead: {
    border: 'none',
    background: 'transparent',
    width: '100%',
    minWidth: 0,
    padding: '0.35rem 0.45rem',
    fontSize: '0.88rem',
    fontWeight: 700,
    font: 'inherit',
    color: 'inherit',
    outline: 'none',
  },
  callout: {
    margin: 0,
    padding: '0.4rem 0.5rem',
    borderRadius: 8,
    fontSize: '0.72rem',
    lineHeight: 1.4,
    fontWeight: 600,
    color: 'var(--text-muted)',
    background: 'color-mix(in srgb, var(--border) 28%, var(--bg))',
    border: '1px solid color-mix(in srgb, var(--border) 65%, transparent)',
  },
  tinyHint: { margin: 0, fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.35 },
  checkCard: {
    display: 'flex',
    gap: '0.5rem',
    alignItems: 'flex-start',
    padding: '0.45rem 0.5rem',
    borderRadius: 10,
    border: '1px solid color-mix(in srgb, #7c3aed 22%, var(--border))',
    background: 'linear-gradient(135deg, color-mix(in srgb, #7c3aed 6%, var(--bg)) 0%, var(--bg) 70%)',
    cursor: 'pointer',
  },
  checkInput: { marginTop: '0.2rem', width: 16, height: 16, flexShrink: 0, accentColor: '#7c3aed' },
  checkBody: { display: 'grid', gap: '0.15rem', minWidth: 0 },
  checkTitle: { fontSize: '0.82rem', fontWeight: 800, lineHeight: 1.3 },
  checkHint: { fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.4 },
  code: {
    fontSize: '0.68rem',
    fontWeight: 700,
    padding: '0.05rem 0.25rem',
    borderRadius: 4,
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
  },
  saveBar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.5rem',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0.55rem 0.65rem',
    borderRadius: 12,
    border: '1px solid color-mix(in srgb, #166534 28%, var(--border))',
    background: 'linear-gradient(90deg, color-mix(in srgb, #166534 7%, var(--bg-elevated)) 0%, var(--bg-elevated) 55%)',
    position: 'sticky',
    bottom: '0.35rem',
    zIndex: 2,
    boxShadow: '0 -4px 20px color-mix(in srgb, var(--border) 55%, transparent)',
  },
  saveHint: { margin: 0, fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)' },
};