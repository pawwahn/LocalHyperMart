import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner, Button, LoadingBlock } from '@/shared/ui';
import { TechnicianAdminPanel } from '../components/TechnicianAdminPanel';
import { TechnicianRosterPanel } from '../components/TechnicianRosterPanel';
import { CatalogAdminPanel } from '../components/CatalogAdminPanel';
import { HomeServicesHistoryPanel } from '../components/HomeServicesHistoryPanel';
import {
  getPlatformHomeServicesSettings,
  savePlatformHomeServicesSettings,
} from '../api/homeServicesApi';
import './HomeServicesAdminPage.css';

type Tab = 'settings' | 'catalog' | 'technicians' | 'roster' | 'history';

const TOGGLES = [
  { key: 'master', title: 'Master enabled', hint: 'Towns can still turn services off' },
  { key: 'cod', title: 'COD by default', hint: 'Cash on delivery for new towns' },
  { key: 'upi', title: 'UPI by default', hint: 'Online payment for new towns' },
  { key: 'cancel', title: 'Free cancel', hint: 'Before the technician travels' },
  { key: 'walkin', title: 'Hub walk-in', hint: 'Book a visit at the hub' },
  { key: 'female', title: 'Female helper', hint: 'InstaAssist can request one' },
  { key: 'hubApprove', title: 'Hub can approve technicians', hint: 'Town hub admin can approve or reject applications with a comment' },
] as const;

export function HomeServicesAdminPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: Tab =
    tabParam === 'technicians' || tabParam === 'catalog' || tabParam === 'roster' || tabParam === 'history'
      ? tabParam
      : 'settings';
  const catalogTownId = searchParams.get('townId') ?? '';
  const historyStarter = searchParams.get('scope') === 'starter';
  const setCatalogTownId = useCallback(
    (townId: string) => {
      setSearchParams(townId ? { tab: 'catalog', townId } : { tab: 'catalog' }, { replace: true });
    },
    [setSearchParams],
  );
  const setHistoryScope = useCallback(
    (scope: { townId: string; starterOnly: boolean }) => {
      if (scope.townId) {
        setSearchParams({ tab: 'history', townId: scope.townId }, { replace: true });
        return;
      }
      setSearchParams(scope.starterOnly ? { tab: 'history', scope: 'starter' } : { tab: 'history' }, { replace: true });
    },
    [setSearchParams],
  );
  const [masterEnabled, setMasterEnabled] = useState(false);
  const [codEnabled, setCodEnabled] = useState(true);
  const [upiEnabled, setUpiEnabled] = useState(true);
  const [platformFee, setPlatformFee] = useState('0');
  const [bookingFee, setBookingFee] = useState('0');
  const [codSurcharge, setCodSurcharge] = useState('0');
  const [freeCancel, setFreeCancel] = useState(true);
  const [hubWalkIn, setHubWalkIn] = useState(false);
  const [femaleHelper, setFemaleHelper] = useState(false);
  const [warrantyDays, setWarrantyDays] = useState('30');
  const [commission, setCommission] = useState('15');
  const [instaBuyerCommission, setInstaBuyerCommission] = useState('0');
  const [instaHelperCommission, setInstaHelperCommission] = useState('15');
  const [hubApprove, setHubApprove] = useState(false);
  const [inviteRingMinutes, setInviteRingMinutes] = useState('2');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    void getPlatformHomeServicesSettings(token)
      .then((s) => {
        if (!s) return;
        setMasterEnabled(s.homeServicesMasterEnabled === true);
        setCodEnabled(s.servicesCodEnabled !== false);
        setUpiEnabled(s.servicesUpiEnabled !== false);
        setPlatformFee(String(s.servicesPlatformFeeFlat ?? 0));
        setBookingFee(String(s.servicesBookingFeeFlat ?? 0));
        setCodSurcharge(String(s.servicesCodSurchargeAmount ?? 0));
        setFreeCancel(s.servicesFreeCancelBeforeTravel !== false);
        setHubWalkIn(s.hubWalkInEnabled === true);
        setFemaleHelper(s.femaleHelperEnabled === true);
        setWarrantyDays(String(s.warrantyDays ?? 30));
        setCommission(String(s.labourCommissionPercent ?? 15));
        setInstaBuyerCommission(String(s.instaAssistBuyerCommissionPercent ?? 0));
        setInstaHelperCommission(String(s.instaAssistLabourCommissionPercent ?? 15));
        setHubApprove(s.hubTechnicianApprovalEnabled === true);
        setInviteRingMinutes(String(s.inviteRingMinutes ?? 2));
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
      await savePlatformHomeServicesSettings(token, {
        homeServicesMasterEnabled: masterEnabled,
        servicesCodEnabled: codEnabled,
        servicesUpiEnabled: upiEnabled,
        servicesPlatformFeeFlat: Number(platformFee),
        servicesBookingFeeFlat: Number(bookingFee),
        servicesCodSurchargeAmount: Number(codSurcharge),
        servicesFreeCancelBeforeTravel: freeCancel,
        hubWalkInEnabled: hubWalkIn,
        femaleHelperEnabled: femaleHelper,
        warrantyDays: Number(warrantyDays),
        labourCommissionPercent: Number(commission),
        instaAssistBuyerCommissionPercent: Number(instaBuyerCommission),
        instaAssistLabourCommissionPercent: Number(instaHelperCommission),
        hubTechnicianApprovalEnabled: hubApprove,
        inviteRingMinutes: Number(inviteRingMinutes),
      });
      setNotice('Saved. Towns keep any overrides they already set.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  const toggleValue = {
    master: masterEnabled,
    cod: codEnabled,
    upi: upiEnabled,
    cancel: freeCancel,
    walkin: hubWalkIn,
    female: femaleHelper,
    hubApprove,
  };
  const setToggle = {
    master: setMasterEnabled,
    cod: setCodEnabled,
    upi: setUpiEnabled,
    cancel: setFreeCancel,
    walkin: setHubWalkIn,
    female: setFemaleHelper,
    hubApprove: setHubApprove,
  };

  return (
    <PortalShell
      title="Home services"
      subtitle={
        tab === 'technicians'
          ? 'Self-register queue — approve or reject. Hub can act when the settings toggle is on'
          : tab === 'roster'
            ? 'Town workforce — mobile, desk status, and completed jobs for technicians and InstaAssist helpers'
          : tab === 'catalog'
            ? 'Starter prices add services. Each town then sets its own rates'
            : tab === 'history'
              ? 'Catalog, settings, and technician history for all towns, starter prices, or one town'
              : 'App defaults. Each town can override these'
      }
    >
      <div className="hs-admin-tabs" role="tablist" aria-label="Home services sections">
        <button
          type="button"
          role="tab"
          className="hs-admin-tab"
          aria-selected={tab === 'settings'}
          onClick={() => setSearchParams({}, { replace: true })}
        >
          Settings
        </button>
        <button
          type="button"
          role="tab"
          className="hs-admin-tab"
          aria-selected={tab === 'catalog'}
          onClick={() =>
            setSearchParams(
              catalogTownId && !historyStarter ? { tab: 'catalog', townId: catalogTownId } : { tab: 'catalog' },
              { replace: true },
            )
          }
        >
          Catalog
        </button>
        <button
          type="button"
          role="tab"
          className="hs-admin-tab"
          aria-selected={tab === 'technicians'}
          onClick={() => setSearchParams({ tab: 'technicians' }, { replace: true })}
        >
          Approvals
        </button>
        <button
          type="button"
          role="tab"
          className="hs-admin-tab"
          aria-selected={tab === 'roster'}
          onClick={() => {
            const next: Record<string, string> = { tab: 'roster' };
            if (catalogTownId) next.townId = catalogTownId;
            setSearchParams(next, { replace: true });
          }}
        >
          Workforce
        </button>
        <button
          type="button"
          role="tab"
          className="hs-admin-tab"
          aria-selected={tab === 'history'}
          onClick={() =>
            setSearchParams(
              catalogTownId
                ? { tab: 'history', townId: catalogTownId }
                : historyStarter
                  ? { tab: 'history', scope: 'starter' }
                  : { tab: 'history' },
              { replace: true },
            )
          }
        >
          History
        </button>
      </div>
      {tab === 'technicians' ? <TechnicianAdminPanel token={token} /> : null}
      {tab === 'roster' ? (
        <TechnicianRosterPanel token={token} initialTownId={catalogTownId || undefined} />
      ) : null}
      {tab === 'catalog' ? (
        <CatalogAdminPanel token={token} townId={catalogTownId} onTownIdChange={setCatalogTownId} />
      ) : null}
      {tab === 'history' ? (
        <HomeServicesHistoryPanel
          token={token}
          townId={historyStarter ? '' : catalogTownId}
          starterOnly={historyStarter}
          onScopeChange={setHistoryScope}
        />
      ) : null}
      {tab === 'settings' && loading ? <LoadingBlock variant="panel" /> : null}
      {tab === 'settings' && error ? <Banner tone="danger">{error}</Banner> : null}
      {tab === 'settings' && notice ? <Banner tone="success">{notice}</Banner> : null}
      {tab === 'settings' && !loading ? (
        <div className="hs-set">
          <section className="hs-set-card">
            <div className="hs-set-head">
              <div>
                <h2>Service switches</h2>
                <p>These start every town. A town can change its own copy.</p>
              </div>
              <span className={masterEnabled ? 'hs-set-pill on' : 'hs-set-pill off'}>
                {masterEnabled ? 'Home services on' : 'Home services off'}
              </span>
            </div>
            <div className="hs-set-toggles">
              {TOGGLES.map((item) => {
                const on = toggleValue[item.key];
                return (
                  <label key={item.key} className="hs-set-toggle">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => setToggle[item.key](e.target.checked)}
                    />
                    <span className="hs-set-copy">
                      <strong>{item.title}</strong>
                      <small>{item.hint}</small>
                    </span>
                    <span className={on ? 'hs-set-state on' : 'hs-set-state'}>{on ? 'On' : 'Off'}</span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="hs-set-card">
            <div className="hs-set-head">
              <div>
                <h2>Fees and commission</h2>
                <p>App defaults. Towns can override per-town on the Catalog tab.</p>
              </div>
            </div>
            <div className="hs-set-rates hs-set-rates--common">
              <label>
                Platform fee ₹
                <input
                  inputMode="decimal"
                  value={platformFee}
                  onChange={(e) => setPlatformFee(e.target.value)}
                  aria-label="Platform fee"
                />
              </label>
              <label>
                COD surcharge ₹
                <input
                  inputMode="decimal"
                  value={codSurcharge}
                  onChange={(e) => setCodSurcharge(e.target.value)}
                  aria-label="COD surcharge"
                />
              </label>
              <label>
                Warranty days
                <input
                  inputMode="numeric"
                  value={warrantyDays}
                  onChange={(e) => setWarrantyDays(e.target.value)}
                  aria-label="Warranty days"
                />
              </label>
              <label>
                Invite ring minutes
                <input
                  inputMode="numeric"
                  value={inviteRingMinutes}
                  onChange={(e) => setInviteRingMinutes(e.target.value)}
                  aria-label="Invite ring minutes"
                />
              </label>
            </div>
            <div className="hs-set-fee-block">
              <p className="hs-set-fee-block-title">Technician work (repair)</p>
              <div className="hs-set-rates hs-set-rates--pair">
                <label>
                  Booking fee ₹
                  <input
                    inputMode="decimal"
                    value={bookingFee}
                    onChange={(e) => setBookingFee(e.target.value)}
                    aria-label="Booking fee for technician repair bookings"
                  />
                </label>
                <label>
                  Labour commission %
                  <input
                    inputMode="decimal"
                    value={commission}
                    onChange={(e) => setCommission(e.target.value)}
                    aria-label="Labour commission percent"
                  />
                </label>
              </div>
            </div>
            <div className="hs-set-fee-block">
              <p className="hs-set-fee-block-title">InstaAssist</p>
              <div className="hs-set-rates hs-set-rates--pair">
                <label>
                  Booker %
                  <input
                    inputMode="decimal"
                    value={instaBuyerCommission}
                    onChange={(e) => setInstaBuyerCommission(e.target.value)}
                    aria-label="InstaAssist booker commission percent"
                  />
                </label>
                <label>
                  Helper %
                  <input
                    inputMode="decimal"
                    value={instaHelperCommission}
                    onChange={(e) => setInstaHelperCommission(e.target.value)}
                    aria-label="InstaAssist helper commission percent"
                  />
                </label>
              </div>
            </div>
            <p className="hs-set-hint" style={{ padding: '0 0.65rem 0.35rem' }}>
              If an HSP ignores or rejects, remaining town technicians are rung again after this many minutes.
            </p>
            <div className="hs-set-foot">
              <p className="hs-set-hint">Town on/off lives in Towns → Settings. Payouts use Accounts.</p>
              <Button disabled={busy} onClick={() => void save()}>
                {busy ? 'Saving…' : 'Save settings'}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
    </PortalShell>
  );
}
