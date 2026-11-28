import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';

function useMinWidth(px: number): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(`(min-width: ${px}px)`).matches : false,
  );
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${px}px)`);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [px]);
  return matches;
}

function driverInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
  return (parts[0]?.slice(0, 2) ?? 'DR').toUpperCase();
}
import { Link } from 'react-router-dom';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner, Button, ThemeSaveToast } from '@/shared/ui';
import { fetchDriverMe, updateRates, type DriverProfile } from '../api/driverHireDriverApi';
import { rateInputValue } from '../lib/driverProfileRates';
import {
  experienceYearsToForm,
  formatExperienceYearsShort,
  parsePositiveExperience,
  sanitizeExperienceInput,
} from '../lib/experienceYears';
import { DriverShell } from '../layout/DriverShell';

type RateForm = {
  ratePerDay: string;
  ratePer12Hours: string;
  ratePerHour: string;
  ratePer6Hours: string;
  rateNightStayPerDay: string;
  rateNightPerHour: string;
  serviceCharge: string;
  experienceYears: string;
  experienceNotes: string;
  haltingAvailable: 'yes' | 'no';
};

const MONEY_FIELDS: {
  key: keyof RateForm;
  label: string;
  hint: string;
}[] = [
  { key: 'ratePerDay', label: 'Per day (24 hrs)', hint: 'Full calendar day with you' },
  { key: 'ratePer12Hours', label: '12 hours rate', hint: 'Half-day / long local trip' },
  { key: 'ratePerHour', label: 'Per hour rate', hint: 'Short hire, billed hourly' },
  { key: 'ratePer6Hours', label: '6 hours rate', hint: 'Medium trips in town' },
  {
    key: 'rateNightStayPerDay',
    label: 'Night stay charges',
    hint: 'After 10 PM until 6 AM next morning (per night)',
  },
  {
    key: 'rateNightPerHour',
    label: 'Night hour rate',
    hint: 'After 10 PM until 6 AM — billed per hour',
  },
  { key: 'serviceCharge', label: 'Service charges', hint: 'One-time per booking' },
];

function moneyDisplay(raw: string): string {
  const n = Number(raw);
  if (!raw.trim() || !Number.isFinite(n) || n <= 0) return '—';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: n % 1 === 0 ? 0 : 2 })}`;
}

function stars(rating?: number): string {
  const r = Number(rating ?? 4.5);
  if (!Number.isFinite(r)) return '★ —';
  return `★ ${r.toFixed(1)}`;
}

function profileToForm(me: DriverProfile): RateForm {
  return {
    ratePerDay: rateInputValue(me.ratePerDay),
    ratePer12Hours: rateInputValue(me.ratePer12Hours),
    ratePerHour: rateInputValue(me.ratePerHour),
    ratePer6Hours: rateInputValue(me.ratePer6Hours),
    rateNightStayPerDay: rateInputValue(me.rateNightStayPerDay),
    rateNightPerHour: rateInputValue(me.rateNightPerHour),
    serviceCharge: rateInputValue(me.serviceCharge),
    experienceYears: experienceYearsToForm(me.experienceYears),
    experienceNotes: me.experienceNotes ?? '',
    haltingAvailable: me.haltingAvailable ? 'yes' : 'no',
  };
}

export function DriverConfigPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [me, setMe] = useState<DriverProfile | null>(null);
  const [rates, setRates] = useState<RateForm>({
    ratePerDay: '',
    ratePer12Hours: '',
    ratePerHour: '',
    ratePer6Hours: '',
    rateNightStayPerDay: '',
    rateNightPerHour: '',
    serviceCharge: '',
    experienceYears: '',
    experienceNotes: '',
    haltingAvailable: 'no',
  });
  const [saveToastOpen, setSaveToastOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const profile = await fetchDriverMe(token);
      setMe(profile);
      setRates(profileToForm(profile));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load profile');
    }
  }, [token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const pricingWarning = useMemo(() => {
    const hasTripRate =
      (Number(rates.ratePerDay) || 0) > 0 ||
      (Number(rates.ratePer12Hours) || 0) > 0 ||
      (Number(rates.ratePer6Hours) || 0) > 0 ||
      (Number(rates.ratePerHour) || 0) > 0;
    if (!hasTripRate) {
      return 'Add at least one trip rate (24h, 12h, 6h, or per hour) — buyers need this to compare you.';
    }
    return null;
  }, [rates.ratePerDay, rates.ratePer12Hours, rates.ratePer6Hours, rates.ratePerHour]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!token || saving) return;
    setError(null);
    const expParsed = parsePositiveExperience(rates.experienceYears);
    if ('error' in expParsed) {
      setError(expParsed.error);
      return;
    }
    setSaving(true);
    try {
      const updated = await updateRates(token, {
        ratePerDay: Number(rates.ratePerDay) || 0,
        ratePer12Hours: Number(rates.ratePer12Hours) || 0,
        ratePerHour: Number(rates.ratePerHour) || 0,
        ratePer6Hours: Number(rates.ratePer6Hours) || 0,
        rateNightStayPerDay: Number(rates.rateNightStayPerDay) || 0,
        rateNightPerHour: Number(rates.rateNightPerHour) || 0,
        serviceCharge: Number(rates.serviceCharge) || 0,
        experienceYears: expParsed.value,
        experienceNotes: rates.experienceNotes.trim(),
        haltingAvailable: rates.haltingAvailable === 'yes',
      });
      setMe(updated);
      setRates(profileToForm(updated));
      setSaveToastOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  const approved = me?.approvalStatus === 'APPROVED';
  const subOk = me?.subscriptionStatus === 'ACTIVE';
  const wide = useMinWidth(880);
  const displayName = me?.displayName ?? 'You';

  return (
    <DriverShell
      title="Your rates"
      subtitle="Buyers compare these when you are online"
      onRefresh={() => void reload()}
    >
      <div style={{ ...styles.page, ...(wide ? styles.pageWide : null) }}>
        {error ? (
          <Banner tone="danger" style={wide ? styles.fullRowBanner : undefined}>
            {error}
          </Banner>
        ) : null}
        <div style={wide ? styles.stackCol : undefined}>
        {me ? (
          <section style={styles.statusCard} aria-label="Your listing status">
            <div style={styles.statusRow}>
              <StatusPill ok={approved} label={approved ? 'Approved' : me.approvalStatus} />
              <StatusPill ok={subOk} label={subOk ? 'Plan paid' : 'No plan'} />
              <StatusPill ok={me.onlineStatus} label={me.onlineStatus ? 'Online' : 'Offline'} />
            </div>
            {!approved ? (
              <p style={styles.statusHint}>
                Rates save anytime. You only appear to buyers after admin approval — finish ID on{' '}
                <Link to="/hire-driver" style={styles.inlineLink}>
                  Home
                </Link>
                .
              </p>
            ) : !subOk ? (
              <p style={styles.statusHint}>
                Pay your plan on{' '}
                <Link to="/hire-driver" style={styles.inlineLink}>
                  Home
                </Link>{' '}
                to go online.
              </p>
            ) : null}
          </section>
        ) : null}

        <section style={styles.previewCard} aria-label="Buyer preview">
          <SectionHeading title="How buyers see you" />
          <div style={styles.previewHero}>
            <span style={styles.avatar} aria-hidden>
              {driverInitials(displayName)}
            </span>
            <div style={styles.previewHeroText}>
              <strong style={styles.previewName}>{displayName}</strong>
              <span style={styles.previewRating}>{stars(me?.displayRating)}</span>
            </div>
          </div>
          <div style={styles.previewTableWrap}>
            <table style={styles.previewTable}>
              <thead>
                <tr>
                  <th style={styles.th}>Driver</th>
                  <th style={styles.th}>Rating</th>
                  <th style={styles.th}>24h</th>
                  <th style={styles.th}>12h</th>
                  <th style={styles.th}>6h</th>
                  <th style={styles.th}>Hr</th>
                  <th style={styles.th}>Night</th>
                  <th style={styles.th}>N/hr</th>
                  <th style={styles.th}>Svc</th>
                  <th style={styles.th}>Exp</th>
                  <th style={styles.th}>Halt</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={styles.td}>
                    <strong>{displayName}</strong>
                    {rates.experienceNotes.trim() ? (
                      <div style={styles.notePreview}>{rates.experienceNotes.trim().slice(0, 48)}</div>
                    ) : null}
                  </td>
                  <td style={styles.td}>{stars(me?.displayRating)}</td>
                  <td style={styles.tdMoney}>{moneyDisplay(rates.ratePerDay)}</td>
                  <td style={styles.tdMoney}>{moneyDisplay(rates.ratePer12Hours)}</td>
                  <td style={styles.tdMoney}>{moneyDisplay(rates.ratePer6Hours)}</td>
                  <td style={styles.tdMoney}>{moneyDisplay(rates.ratePerHour)}</td>
                  <td style={styles.tdMoney}>{moneyDisplay(rates.rateNightStayPerDay)}</td>
                  <td style={styles.tdMoney}>{moneyDisplay(rates.rateNightPerHour)}</td>
                  <td style={styles.tdMoney}>{moneyDisplay(rates.serviceCharge)}</td>
                  <td style={styles.td}>{formatExperienceYearsShort(Number(rates.experienceYears))}</td>
                  <td style={styles.td}>{rates.haltingAvailable === 'yes' ? 'Yes' : 'No'}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p style={styles.previewMeta}>Updates here as you type — table layout matches the buyer hire screen.</p>
        </section>
        </div>

        <form onSubmit={(e) => void save(e)} style={{ ...styles.form, ...styles.formCard }}>
          <SectionHeading title="Your prices (₹)" />
          {pricingWarning ? <Banner tone="info">{pricingWarning}</Banner> : null}
          <div style={styles.moneyGrid}>
            {MONEY_FIELDS.map(({ key, label, hint }) => (
              <label key={key} style={styles.field}>
                <span style={styles.fieldLabel}>{label}</span>
                <span style={styles.fieldHint}>{hint}</span>
                <div style={styles.moneyInputWrap} className="hlm-money-input-wrap">
                  <span style={styles.moneyPrefix} aria-hidden>
                    ₹
                  </span>
                  <input
                    style={styles.moneyInput}
                    className="hlm-money-input"
                    inputMode="decimal"
                    placeholder="0"
                    value={rates[key]}
                    onChange={(e) => setRates((r) => ({ ...r, [key]: e.target.value }))}
                  />
                </div>
              </label>
            ))}
          </div>

          <label style={styles.field}>
            <span style={styles.fieldLabel}>Available for halting?</span>
            <span style={styles.fieldHint}>Overnight halt with customer — buyers can filter for this</span>
            <select
              style={styles.select}
              value={rates.haltingAvailable}
              onChange={(e) =>
                setRates((r) => ({ ...r, haltingAvailable: e.target.value === 'yes' ? 'yes' : 'no' }))
              }
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>
          </label>

          <div style={styles.row2}>
            <label style={styles.field}>
              <span style={styles.fieldLabel}>Years of experience</span>
              <span style={styles.fieldHint}>Positive only · decimals OK (e.g. 8.5 → 8.5y for buyers)</span>
              <input
                style={styles.input}
                inputMode="decimal"
                min={0.1}
                step={0.1}
                placeholder="e.g. 8.5"
                value={rates.experienceYears}
                onChange={(e) =>
                  setRates((r) => ({ ...r, experienceYears: sanitizeExperienceInput(e.target.value) }))
                }
              />
            </label>
            <label style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <span style={styles.fieldLabel}>Short note for buyers</span>
              <span style={styles.fieldHint}>Languages, car type, outstation OK — one line under your name</span>
              <textarea
                style={styles.textarea}
                rows={2}
                maxLength={200}
                placeholder="e.g. Telugu & English · Sedan · All Andhra"
                value={rates.experienceNotes}
                onChange={(e) => setRates((r) => ({ ...r, experienceNotes: e.target.value }))}
              />
            </label>
          </div>

          <p style={styles.calendarLink}>
            Mark days off on the{' '}
            <Link to="/hire-driver/calendar" style={styles.inlineLink}>
              Calendar
            </Link>{' '}
            tab — block weeks ahead so buyers skip you.
          </p>
          <Button type="submit" size="lg" fullWidth disabled={saving} style={styles.saveBtn}>
            {saving ? 'Saving…' : 'Save rates'}
          </Button>
        </form>
      </div>

      <ThemeSaveToast
        open={saveToastOpen}
        message="Your rates are live for buyers when you are online."
        onClose={() => setSaveToastOpen(false)}
      />
    </DriverShell>
  );
}

function SectionHeading({ title }: { title: string }) {
  return (
    <div style={styles.sectionHead}>
      <span style={styles.sectionAccent} aria-hidden />
      <p style={styles.sectionTitle}>{title}</p>
    </div>
  );
}

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span style={{ ...styles.pill, ...(ok ? styles.pillOk : styles.pillWait) }}>
      <span style={{ ...styles.pillDot, ...(ok ? styles.pillDotOk : styles.pillDotWait) }} aria-hidden />
      {label}
    </span>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    display: 'grid',
    gap: '0.65rem',
    maxWidth: 540,
    width: '100%',
    margin: '0 auto',
  },
  pageWide: {
    maxWidth: 960,
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.05fr)',
    gap: '0.85rem',
    alignItems: 'start',
  },
  stackCol: { display: 'grid', gap: '0.55rem', minWidth: 0 },
  formCard: {
    padding: '0.7rem 0.8rem',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    boxShadow: 'var(--shadow-soft)',
  },
  noticeBanner: { fontSize: '0.82rem', padding: '0.55rem 0.75rem' },
  fullRowBanner: { gridColumn: '1 / -1' },
  statusCard: {
    padding: '0.7rem 0.8rem',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    display: 'grid',
    gap: '0.35rem',
    boxShadow: 'var(--shadow-soft)',
  },
  statusRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: '0.3rem',
    alignItems: 'stretch',
  },
  statusHint: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.4 },
  inlineLink: { color: 'var(--accent-hover)', fontWeight: 800, textDecoration: 'none' },
  pill: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.28rem',
    fontSize: '0.62rem',
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.02em',
    padding: '0.28rem 0.35rem',
    borderRadius: 999,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  pillDot: { width: 6, height: 6, borderRadius: 999, flexShrink: 0 },
  pillDotOk: { background: '#16a34a', boxShadow: '0 0 0 2px color-mix(in srgb, #16a34a 35%, transparent)' },
  pillDotWait: { background: '#94a3b8' },
  pillOk: { background: '#dcfce7', color: '#15803d', border: '1px solid #bbf7d0' },
  pillWait: { background: '#f1f5f9', color: '#475569', border: '1px solid var(--border)' },
  previewCard: {
    padding: '0.75rem 0.85rem',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid color-mix(in srgb, var(--accent) 22%, var(--border))',
    background:
      'linear-gradient(145deg, color-mix(in srgb, var(--accent) 8%, var(--bg-elevated)), var(--bg-elevated) 55%)',
    display: 'grid',
    gap: '0.45rem',
    boxShadow: 'var(--shadow-card)',
  },
  sectionHead: { display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 },
  sectionAccent: {
    width: 3,
    height: '1.05rem',
    borderRadius: 2,
    background: 'linear-gradient(180deg, var(--accent), color-mix(in srgb, var(--accent) 55%, #0f766e))',
    flexShrink: 0,
  },
  previewHero: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.55rem',
    padding: '0.45rem 0.5rem',
    borderRadius: 'var(--radius-md)',
    background: 'color-mix(in srgb, var(--accent) 6%, var(--bg-elevated))',
    border: '1px solid color-mix(in srgb, var(--accent) 14%, var(--border))',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    display: 'grid',
    placeItems: 'center',
    fontSize: '0.82rem',
    fontWeight: 900,
    color: 'var(--accent-hover)',
    background: 'color-mix(in srgb, var(--accent) 14%, #fff)',
    border: '1px solid color-mix(in srgb, var(--accent) 28%, var(--border))',
    flexShrink: 0,
  },
  previewHeroText: { display: 'grid', gap: '0.05rem', minWidth: 0 },
  previewName: { fontSize: '0.88rem', lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  previewRating: { fontSize: '0.78rem', fontWeight: 700, color: '#b45309' },
  previewMeta: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  previewTableWrap: {
    overflowX: 'auto',
    margin: '0 -0.1rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid color-mix(in srgb, var(--border) 85%, transparent)',
    background: 'var(--bg-elevated)',
  },
  previewTable: { width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' },
  th: {
    textAlign: 'left',
    fontWeight: 800,
    fontSize: '0.68rem',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
    color: 'var(--text-muted)',
    padding: '0.35rem 0.4rem',
    borderBottom: '1px solid var(--border)',
    whiteSpace: 'nowrap',
    background: 'color-mix(in srgb, var(--border) 22%, var(--bg-elevated))',
  },
  td: {
    padding: '0.4rem 0.4rem',
    borderBottom: '1px solid color-mix(in srgb, var(--border) 55%, transparent)',
    verticalAlign: 'top',
  },
  tdMoney: {
    padding: '0.4rem 0.4rem',
    borderBottom: '1px solid color-mix(in srgb, var(--border) 55%, transparent)',
    fontWeight: 800,
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--accent-hover)',
    whiteSpace: 'nowrap',
  },
  notePreview: { fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.1rem', lineHeight: 1.3 },
  form: { display: 'grid', gap: '0.5rem' },
  sectionTitle: { margin: 0, fontSize: '0.9rem', fontWeight: 800, letterSpacing: '-0.01em' },
  moneyGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '0.4rem',
  },
  row2: { display: 'grid', gap: '0.4rem' },
  field: { display: 'grid', gap: '0.12rem', minWidth: 0 },
  fieldLabel: { fontSize: '0.8rem', fontWeight: 800 },
  fieldHint: { fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600, lineHeight: 1.25 },
  moneyInputWrap: {
    display: 'flex',
    alignItems: 'stretch',
    minHeight: 40,
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    overflow: 'hidden',
    transition: 'border-color 0.15s, box-shadow 0.15s',
  },
  moneyPrefix: {
    display: 'grid',
    placeItems: 'center',
    padding: '0 0.5rem',
    fontSize: '0.88rem',
    fontWeight: 800,
    color: 'var(--accent-hover)',
    background: 'color-mix(in srgb, var(--accent) 7%, var(--bg-elevated))',
    borderRight: '1px solid var(--border)',
  },
  moneyInput: {
    flex: 1,
    minWidth: 0,
    border: 'none',
    padding: '0.4rem 0.55rem',
    fontSize: '0.92rem',
    fontWeight: 700,
    fontVariantNumeric: 'tabular-nums',
    background: 'transparent',
    outline: 'none',
  },
  input: {
    minHeight: 40,
    padding: '0.4rem 0.55rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    fontSize: '0.92rem',
    fontWeight: 700,
    fontVariantNumeric: 'tabular-nums',
    background: 'var(--bg-elevated)',
    transition: 'border-color 0.15s, box-shadow 0.15s',
  },
  select: {
    minHeight: 40,
    padding: '0.4rem 0.55rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    fontSize: '0.92rem',
    fontWeight: 700,
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    width: '100%',
  },
  textarea: {
    padding: '0.45rem 0.55rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    fontSize: '0.88rem',
    resize: 'vertical',
    minHeight: 56,
    fontFamily: 'inherit',
    background: 'var(--bg-elevated)',
    transition: 'border-color 0.15s, box-shadow 0.15s',
  },
  saveBtn: {
    boxShadow: '0 6px 18px color-mix(in srgb, var(--accent) 38%, transparent)',
    marginTop: '0.15rem',
  },
  calendarLink: { margin: 0, fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.4 },
};