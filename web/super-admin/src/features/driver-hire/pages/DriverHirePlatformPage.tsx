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
      });
      setNotice('Saved — default subscription (when town is 0) and per-ride fee updated.');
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
        <Button disabled={busy} onClick={() => void save()}>
          Save settings
        </Button>
      </div>
    </>
  );
}

export function DriverHirePlatformPage() {
  return (
    <PortalShell title="Driver hire — platform fees" subtitle="Subscription (driver) and per-ride platform cut">
      <DriverHirePlatformFeesPanel />
    </PortalShell>
  );
}

const panelStyles: Record<string, CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 360 },
  muted: { margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' },
};