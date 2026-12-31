import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError } from '@/shared/api/http';
import { Banner, Button, Card, ConfirmDialog, LoadingBlock, TextField, Toast } from '@/shared/ui';
import {
  getTownConfig,
  listTowns,
  parseDriverHireAmount,
  saveTownDriverHireAcceptRechargePlans,
  saveTownDriverHireSubscriptionMode,
  saveTownDriverHireBookingFee,
  saveTownDriverHireSubscriptionAmounts,
  setTownDriverHireEnabled,
  type TownVm,
} from '@/features/towns/api/townsApi';
import {
  activateHireDriver,
  deactivateHireDriver,
  deleteHireDriver,
  fetchAdminDriverHireActivityStats,
  listDriverTownRequests,
  listHireDrivers,
  moderateHireDriver,
  type DriverHireAcceptRechargePlan,
  type DriverHireActivityStats,
  type HireDriverProfile,
  type HireDriverTownRequest,
} from '../api/hireDriversApi';
import { DriverHireActivityMetrics } from '../components/DriverHireActivityMetrics';
import {
  AcceptRechargePlansEditor,
  newAcceptRechargePlanRow,
  normalizePlansForApi,
} from '../components/AcceptRechargePlansEditor';
import { openKycMedia } from '../lib/viewKycMedia';
import { DriverHirePlatformFeesPanel } from './DriverHirePlatformPage';
import { DriverFulfillmentPanel } from '../components/DriverFulfillmentPanel';

type ApprovalFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';
type DriverBrowseFilter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'ONLINE' | 'UNPAID' | 'DEACTIVATED';

const ALL_TOWNS_VALUE = '__ALL__';
type ServiceTab = 'setup' | 'drivers' | 'fulfillment' | 'kyc' | 'town-requests' | 'platform';

const DRIVER_BROWSE_FILTERS: { id: DriverBrowseFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'ONLINE', label: 'Online' },
  { id: 'UNPAID', label: 'Unpaid sub' },
  { id: 'DEACTIVATED', label: 'Deactivated' },
];

const SERVICE_TABS: { id: ServiceTab; label: string }[] = [
  { id: 'setup', label: 'Town setup' },
  { id: 'drivers', label: 'Drivers' },
  { id: 'fulfillment', label: 'Trip metrics' },
  { id: 'kyc', label: 'KYC queue' },
  { id: 'town-requests', label: 'New towns' },
  { id: 'platform', label: 'Platform fees' },
];

const TAB_IDS = new Set<ServiceTab>(SERVICE_TABS.map((t) => t.id));

function parseTab(raw: string | null): ServiceTab {
  if (raw && TAB_IDS.has(raw as ServiceTab)) return raw as ServiceTab;
  return 'setup';
}

export function HireDriversAdminPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseTab(searchParams.get('tab'));

  const [towns, setTowns] = useState<TownVm[]>([]);
  const [townId, setTownId] = useState('');
  const [driverHireOn, setDriverHireOn] = useState(false);
  const [bookingFee, setBookingFee] = useState('0');
  const [driverTripFee, setDriverTripFee] = useState('0');
  const [monthlySub, setMonthlySub] = useState('299');
  const [yearlySub, setYearlySub] = useState('2999');
  const [townBusy, setTownBusy] = useState(false);
  const [feeBusy, setFeeBusy] = useState(false);
  const [subBusy, setSubBusy] = useState(false);
  const [acceptPlansUsePlatform, setAcceptPlansUsePlatform] = useState(true);
  const [townAcceptPlans, setTownAcceptPlans] = useState<DriverHireAcceptRechargePlan[]>([]);
  const [effectiveAcceptPlans, setEffectiveAcceptPlans] = useState<DriverHireAcceptRechargePlan[]>([]);
  const [acceptPlansBusy, setAcceptPlansBusy] = useState(false);
  const [subModeUsePlatform, setSubModeUsePlatform] = useState(true);
  const [subModeTownEnabled, setSubModeTownEnabled] = useState(false);
  const [subModeResolved, setSubModeResolved] = useState(false);
  const [subModeBusy, setSubModeBusy] = useState(false);

  const [drivers, setDrivers] = useState<HireDriverProfile[]>([]);
  const [driverId, setDriverId] = useState('');
  const [driverSearch, setDriverSearch] = useState('');
  const [driverBrowseFilter, setDriverBrowseFilter] = useState<DriverBrowseFilter>('ALL');
  const [driversAllTowns, setDriversAllTowns] = useState(false);
  const [kycFilter, setKycFilter] = useState<ApprovalFilter>('PENDING');
  const [kycAllTowns, setKycAllTowns] = useState(false);

  const [townRequests, setTownRequests] = useState<HireDriverTownRequest[]>([]);
  const [townRequestFilter, setTownRequestFilter] = useState<'NEW' | 'ALL'>('NEW');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDeactivate, setPendingDeactivate] = useState<HireDriverProfile | null>(null);
  const [pendingDelete, setPendingDelete] = useState<HireDriverProfile | null>(null);
  const [pendingReject, setPendingReject] = useState<HireDriverProfile | null>(null);
  const [rejectReasonDraft, setRejectReasonDraft] = useState('');

  const townIdRef = useRef(townId);
  townIdRef.current = townId;

  function setTab(next: ServiceTab) {
    setSearchParams(next === 'setup' ? {} : { tab: next }, { replace: true });
  }

  useEffect(() => {
    if (!token) return;
    void listTowns(token)
      .then((rows) => {
        setTowns(rows);
        setTownId((prev) => prev || rows[0]?.id || '');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load towns'));
  }, [token]);

  useEffect(() => {
    if (!token || !townId || tab !== 'setup') return;
    const loadForTown = townId;
    let cancelled = false;
    void getTownConfig(token, loadForTown)
      .then((config) => {
        if (cancelled || townIdRef.current !== loadForTown) return;
        setDriverHireOn(config.driverHireEnabled === true);
        setBookingFee(String(config.driverHireBookingFee ?? 0));
        setDriverTripFee(String(config.driverHireDriverBookingFee ?? 0));
        setMonthlySub(String(config.driverHireMonthlySubscriptionAmount ?? 0));
        setYearlySub(String(config.driverHireYearlySubscriptionAmount ?? 0));
        setAcceptPlansUsePlatform(config.driverHireAcceptRechargePlansUsePlatformDefault !== false);
        setTownAcceptPlans(
          config.driverHireAcceptRechargePlans?.length
            ? config.driverHireAcceptRechargePlans
            : [newAcceptRechargePlanRow(1)],
        );
        setEffectiveAcceptPlans(config.driverHireEffectiveAcceptRechargePlans ?? []);
        setSubModeUsePlatform(config.driverHireSubscriptionModeUsePlatformDefault !== false);
        setSubModeTownEnabled(config.driverHireSubscriptionModeEnabled === true);
        setSubModeResolved(config.driverHireSubscriptionModeEnabledResolved === true);
      })
      .catch((err) => {
        if (cancelled || townIdRef.current !== loadForTown) return;
        setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load town driver hire settings');
      });
    return () => {
      cancelled = true;
    };
  }, [token, townId, tab]);

  const loadDrivers = useCallback(async () => {
    if (!token || (!driversAllTowns && !townId)) {
      setDrivers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await listHireDrivers(token, driversAllTowns ? undefined : townId, undefined);
      setDrivers(list);
      setDriverId((prev) => (list.some((d) => d.id === prev) ? prev : list[0]?.id ?? ''));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load drivers');
      setDrivers([]);
    } finally {
      setLoading(false);
    }
  }, [token, townId, driversAllTowns]);

  const loadKyc = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    if (!kycAllTowns && !townId) {
      setDrivers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const status = kycFilter === 'ALL' ? undefined : kycFilter;
      const town = kycAllTowns ? undefined : townId;
      const list = await listHireDrivers(token, town, status);
      setDrivers(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load KYC queue');
      setDrivers([]);
    } finally {
      setLoading(false);
    }
  }, [token, townId, kycFilter, kycAllTowns]);

  const loadTownRequests = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const status = townRequestFilter === 'ALL' ? 'ALL' : 'NEW';
      setTownRequests(await listDriverTownRequests(token, status));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load town requests');
      setTownRequests([]);
    } finally {
      setLoading(false);
    }
  }, [token, townRequestFilter]);

  useEffect(() => {
    if (tab === 'drivers') void loadDrivers();
    else if (tab === 'kyc') void loadKyc();
    else if (tab === 'town-requests') void loadTownRequests();
    else setLoading(false);
  }, [tab, loadDrivers, loadKyc, loadTownRequests]);

  async function toggleDriverHire(next: boolean) {
    if (!token || !townId || townBusy) return;
    setTownBusy(true);
    setError(null);
    try {
      const cfg = await setTownDriverHireEnabled(token, townId, next);
      setDriverHireOn(cfg.driverHireEnabled === true);
      setToast(next ? 'Driver hire enabled for this town' : 'Driver hire off for this town');
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not update town');
    } finally {
      setTownBusy(false);
    }
  }

  async function saveBookingFee() {
    if (!token || !townId || feeBusy) return;
    setFeeBusy(true);
    setError(null);
    try {
      const buyer = parseDriverHireAmount(bookingFee);
      const driver = parseDriverHireAmount(driverTripFee);
      const saved = await saveTownDriverHireBookingFee(token, townId, { buyer, driver });
      setBookingFee(String(saved.driverHireBookingFee ?? buyer));
      setDriverTripFee(String(saved.driverHireDriverBookingFee ?? driver));
      setToast('Booking fees saved');
    } catch (err) {
      setError(driverHireSaveError(err, 'Could not save booking fee'));
    } finally {
      setFeeBusy(false);
    }
  }

  async function saveSubscriptionMode() {
    if (!token || !townId) return;
    setSubModeBusy(true);
    setError(null);
    try {
      const saved = await saveTownDriverHireSubscriptionMode(token, townId, {
        usePlatformDefault: subModeUsePlatform,
        enabled: subModeTownEnabled,
      });
      setSubModeUsePlatform(saved.driverHireSubscriptionModeUsePlatformDefault !== false);
      setSubModeTownEnabled(saved.driverHireSubscriptionModeEnabled === true);
      setSubModeResolved(saved.driverHireSubscriptionModeEnabledResolved === true);
      setToast('Subscription mode saved for this town');
    } catch (err) {
      setError(driverHireSaveError(err, 'Could not save subscription mode'));
    } finally {
      setSubModeBusy(false);
    }
  }

  async function saveAcceptRechargePlans() {
    if (!token || !townId) return;
    setAcceptPlansBusy(true);
    setError(null);
    try {
      const saved = await saveTownDriverHireAcceptRechargePlans(token, townId, {
        usePlatformDefault: acceptPlansUsePlatform,
        plans: normalizePlansForApi(townAcceptPlans),
      });
      setAcceptPlansUsePlatform(saved.driverHireAcceptRechargePlansUsePlatformDefault !== false);
      if (saved.driverHireAcceptRechargePlans?.length) {
        setTownAcceptPlans(saved.driverHireAcceptRechargePlans);
      }
      setEffectiveAcceptPlans(saved.driverHireEffectiveAcceptRechargePlans ?? []);
      setToast('Accept top-up plans saved for this town');
    } catch (err) {
      setError(driverHireSaveError(err, 'Could not save accept top-up plans'));
    } finally {
      setAcceptPlansBusy(false);
    }
  }

  async function saveSubscriptionFees() {
    if (!token || !townId || subBusy) return;
    setSubBusy(true);
    setError(null);
    try {
      const monthly = parseDriverHireAmount(monthlySub);
      const yearly = parseDriverHireAmount(yearlySub);
      const saved = await saveTownDriverHireSubscriptionAmounts(token, townId, { monthly, yearly });
      setMonthlySub(String(saved.driverHireMonthlySubscriptionAmount ?? monthly));
      setYearlySub(String(saved.driverHireYearlySubscriptionAmount ?? yearly));
      setToast('Driver subscription prices saved for this town');
    } catch (err) {
      setError(driverHireSaveError(err, 'Could not save subscription prices'));
    } finally {
      setSubBusy(false);
    }
  }

  function act(row: HireDriverProfile, approve: boolean) {
    if (!token) return;
    if (approve && (!row.aadhaarMediaId || !row.drivingLicenseMediaId)) {
      setError('Both ID scans must be uploaded before approval.');
      return;
    }
    if (!approve) {
      setRejectReasonDraft('');
      setPendingReject(row);
      return;
    }
    void runModeration(row, true, undefined);
  }

  async function runModeration(row: HireDriverProfile, approve: boolean, rejectionReason?: string) {
    if (!token) return;
    setBusyId(row.id);
    setError(null);
    try {
      await moderateHireDriver(token, row.id, approve, rejectionReason);
      if (tab === 'kyc') await loadKyc();
      else if (tab === 'drivers') await loadDrivers();
      setToast(approve ? 'Driver approved' : 'Driver rejected');
      setPendingReject(null);
      setRejectReasonDraft('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  }

  function refresh() {
    if (tab === 'drivers') void loadDrivers();
    else if (tab === 'kyc') void loadKyc();
    else if (tab === 'town-requests') void loadTownRequests();
  }

  const townName = driversAllTowns
    ? 'All towns'
    : (towns.find((t) => t.id === townId)?.displayName ?? 'this town');

  function townLabelForDriver(driverTownId: string) {
    return towns.find((t) => t.id === driverTownId)?.displayName ?? 'Unknown town';
  }

  function deactivateDriver(row: HireDriverProfile) {
    if (!token) return;
    setPendingDeactivate(row);
  }

  async function confirmDeactivate() {
    const row = pendingDeactivate;
    if (!token || !row) return;
    setBusyId(row.id);
    setError(null);
    try {
      await deactivateHireDriver(token, row.id);
      await loadDrivers();
      setToast(`${row.displayName} deactivated`);
      setPendingDeactivate(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Deactivate failed');
    } finally {
      setBusyId(null);
    }
  }

  async function activateDriver(row: HireDriverProfile) {
    if (!token) return;
    setBusyId(row.id);
    setError(null);
    try {
      await activateHireDriver(token, row.id);
      await loadDrivers();
      setToast(`${row.displayName} activated`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Activate failed');
    } finally {
      setBusyId(null);
    }
  }

  function removeDriver(row: HireDriverProfile) {
    if (!token) return;
    setPendingDelete(row);
  }

  async function confirmDelete() {
    const row = pendingDelete;
    if (!token || !row) return;
    setBusyId(row.id);
    setError(null);
    try {
      await deleteHireDriver(token, row.id);
      await loadDrivers();
      setToast(`${row.displayName} removed`);
      setPendingDelete(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setBusyId(null);
    }
  }
  const filteredBrowseDrivers = useMemo(
    () => filterHireDriverRows(drivers, driverSearch, driverBrowseFilter),
    [drivers, driverSearch, driverBrowseFilter],
  );
  const selectedDriver =
    filteredBrowseDrivers.find((d) => d.id === driverId) ?? filteredBrowseDrivers[0] ?? null;
  const pendingInTown = useMemo(
    () => (tab === 'drivers' ? drivers.filter((d) => d.approvalStatus === 'PENDING').length : 0),
    [tab, drivers],
  );

  useEffect(() => {
    if (tab !== 'drivers') return;
    setDriverSearch('');
    setDriverBrowseFilter('ALL');
  }, [townId, tab]);

  useEffect(() => {
    if (tab !== 'drivers' || filteredBrowseDrivers.length === 0) return;
    if (!filteredBrowseDrivers.some((d) => d.id === driverId)) {
      setDriverId(filteredBrowseDrivers[0].id);
    }
  }, [tab, filteredBrowseDrivers, driverId]);

  return (
    <PortalShell title="Koya Driver hire — town setup" onRefresh={refresh}>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Toast open={Boolean(toast)} message={toast ?? ''} tone="success" placement="center" durationMs={3500} onClose={() => setToast(null)} />

      <ConfirmDialog
        open={pendingDeactivate != null}
        title="Deactivate driver?"
        description={
          pendingDeactivate
            ? `${pendingDeactivate.displayName} will be taken offline and cannot sign in until you activate the account again.`
            : ''
        }
        confirmLabel="Deactivate"
        cancelLabel="Cancel"
        danger
        busy={busyId === pendingDeactivate?.id}
        onConfirm={() => void confirmDeactivate()}
        onClose={() => {
          if (busyId !== pendingDeactivate?.id) setPendingDeactivate(null);
        }}
      />

      <ConfirmDialog
        open={pendingDelete != null}
        title="Delete driver?"
        description={
          pendingDelete
            ? `Remove ${pendingDelete.displayName} from hire driver lists. Their phone number is freed so they can register again.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        typeToConfirm="DELETE"
        typeToConfirmLabel='Type DELETE to confirm'
        busy={busyId === pendingDelete?.id}
        onConfirm={() => void confirmDelete()}
        onClose={() => {
          if (busyId !== pendingDelete?.id) setPendingDelete(null);
        }}
      />

      <ConfirmDialog
        open={pendingReject != null}
        title="Reject driver?"
        description={
          <div style={{ display: 'grid', gap: '0.55rem' }}>
            <p style={{ margin: 0 }}>
              {pendingReject
                ? `The driver will see your reason for rejecting ${pendingReject.displayName}.`
                : ''}
            </p>
            <TextField
              label="Rejection reason"
              value={rejectReasonDraft}
              onChange={(e) => setRejectReasonDraft(e.target.value)}
              disabled={busyId === pendingReject?.id}
              placeholder="e.g. ID photo unclear"
            />
          </div>
        }
        confirmLabel="Reject"
        cancelLabel="Cancel"
        danger
        busy={busyId === pendingReject?.id}
        confirmDisabled={!rejectReasonDraft.trim()}
        onConfirm={() => {
          if (!pendingReject || !rejectReasonDraft.trim()) return;
          void runModeration(pendingReject, false, rejectReasonDraft.trim());
        }}
        onClose={() => {
          if (busyId !== pendingReject?.id) {
            setPendingReject(null);
            setRejectReasonDraft('');
          }
        }}
      />

      <div style={styles.serviceTabs} role="tablist" aria-label="Driver hire sections">
        {SERVICE_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            style={tab === item.id ? styles.serviceTabOn : styles.serviceTabOff}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'setup' ? (
        <>
          <section style={styles.hero}>
            <h2 style={styles.heroTitle}>How driver hire works</h2>
            <ol style={styles.steps}>
              <li>
                <strong>Drivers</strong> — Register in the delivery portal as <em>Hire driver</em> and upload Aadhaar + DL scans.
              </li>
              <li>
                <strong>You (Town setup)</strong> — Turn driver hire on, set buyer booking fee, and driver monthly / yearly
                subscription.
              </li>
              <li>
                <strong>KYC queue</strong> — Approve or reject drivers after both ID scans are on file (
                <button type="button" style={styles.textLink} onClick={() => setTab('kyc')}>
                  open KYC tab
                </button>
                ).
              </li>
            </ol>
          </section>

          <section style={styles.card}>
            <div style={styles.cardHead}>
              <span style={styles.stepNum}>1</span>
              <div>
                <h3 style={styles.cardTitle}>Town</h3>
                <p style={styles.cardSub}>When off, buyers cannot book a hired driver in {townName}.</p>
              </div>
            </div>
            <div style={styles.row}>
              <label style={styles.field}>
                Town
                <select style={styles.input} value={townId} onChange={(e) => setTownId(e.target.value)}>
                  {towns.map((town) => (
                    <option key={town.id} value={town.id}>
                      {town.displayName}
                    </option>
                  ))}
                </select>
              </label>
              <div style={styles.switchBlock}>
                <span style={styles.switchLabel}>Allow driver hire</span>
                <button
                  type="button"
                  disabled={townBusy}
                  style={driverHireOn ? styles.switchOn : styles.switchOff}
                  aria-pressed={driverHireOn}
                  onClick={() => void toggleDriverHire(!driverHireOn)}
                >
                  <span style={styles.knob} data-on={driverHireOn ? '1' : '0'} />
                  {townBusy ? 'Saving…' : driverHireOn ? 'On' : 'Off'}
                </button>
              </div>
            </div>
            <div style={{ ...styles.row, marginTop: '0.45rem', alignItems: 'flex-end' }}>
              <label style={styles.fieldGrow}>
                Buyer booking fee (₹)
                <span style={styles.fieldHint}>Paid before driver alerts</span>
                <input
                  style={styles.input}
                  value={bookingFee}
                  onChange={(e) => setBookingFee(e.target.value)}
                  inputMode="decimal"
                />
              </label>
              <label style={styles.fieldGrow}>
                Driver booking fee (₹)
                <span style={styles.fieldHint}>Billed after trip OTP start</span>
                <input
                  style={styles.input}
                  value={driverTripFee}
                  onChange={(e) => setDriverTripFee(e.target.value)}
                  inputMode="decimal"
                />
              </label>
              <Button size="sm" disabled={feeBusy} onClick={() => void saveBookingFee()}>
                {feeBusy ? 'Saving…' : 'Save fees'}
              </Button>
            </div>
            <div style={{ ...styles.row, marginTop: '0.45rem', alignItems: 'flex-end' }}>
              <label style={styles.fieldGrow}>
                Driver monthly subscription (₹)
                <input
                  style={styles.input}
                  value={monthlySub}
                  onChange={(e) => setMonthlySub(e.target.value)}
                  inputMode="decimal"
                />
              </label>
              <label style={styles.fieldGrow}>
                Driver yearly subscription (₹)
                <input
                  style={styles.input}
                  value={yearlySub}
                  onChange={(e) => setYearlySub(e.target.value)}
                  inputMode="decimal"
                />
              </label>
              <Button size="sm" disabled={subBusy} onClick={() => void saveSubscriptionFees()}>
                {subBusy ? 'Saving…' : 'Save subscription'}
              </Button>
            </div>
            <p style={styles.muted}>
              Shown to drivers on the Plan step. Leave at 0 to use defaults on the{' '}
              <button type="button" style={styles.textLink} onClick={() => setTab('platform')}>
                Platform fees
              </button>{' '}
              tab. Per-ride platform cut is also on that tab.
            </p>
          </section>

          <section style={styles.card}>
            <div style={styles.cardHead}>
              <span style={styles.stepNum}>2</span>
              <div>
                <h3 style={styles.cardTitle}>Accept top-up packs</h3>
                <p style={styles.cardSub}>
                  What drivers see when they recharge (1 credit = 1 trip accept). Override for this town or use
                  platform defaults.
                </p>
              </div>
            </div>
            <div style={styles.row}>
              <div style={styles.switchBlock}>
                <span style={styles.switchLabel}>Use platform default packs</span>
                <button
                  type="button"
                  disabled={acceptPlansBusy}
                  style={acceptPlansUsePlatform ? styles.switchOn : styles.switchOff}
                  aria-pressed={acceptPlansUsePlatform}
                  onClick={() => setAcceptPlansUsePlatform((v) => !v)}
                >
                  <span style={styles.knob} data-on={acceptPlansUsePlatform ? '1' : '0'} />
                  {acceptPlansUsePlatform ? 'On' : 'Off'}
                </button>
              </div>
              <Button size="sm" disabled={acceptPlansBusy} onClick={() => void saveAcceptRechargePlans()}>
                {acceptPlansBusy ? 'Saving…' : 'Save top-up plans'}
              </Button>
            </div>
            {acceptPlansUsePlatform ? (
              <>
                <p style={{ ...styles.muted, margin: '0.35rem 0 0.5rem' }}>
                  Drivers in {townName} use the table on{' '}
                  <button type="button" style={styles.textLink} onClick={() => setTab('platform')}>
                    Platform fees
                  </button>
                  . Preview (active rows):
                </p>
                <AcceptRechargePlansEditor
                  plans={effectiveAcceptPlans}
                  onChange={() => undefined}
                  readOnly
                  disabled
                />
              </>
            ) : (
              <div style={{ marginTop: '0.45rem' }}>
                <AcceptRechargePlansEditor
                  plans={townAcceptPlans}
                  onChange={setTownAcceptPlans}
                  disabled={acceptPlansBusy}
                  caption="Town-only catalog. Save here; platform defaults no longer apply for this town."
                />
              </div>
            )}
          </section>

          <section style={styles.card}>
            <div style={styles.cardHead}>
              <span style={styles.stepNum}>3</span>
              <div>
                <h3 style={styles.cardTitle}>Subscription mode</h3>
                <p style={styles.cardSub}>
                  Off = drivers use accept packs only. On = monthly/yearly paywall returns (legacy).
                </p>
              </div>
            </div>
            <div style={styles.row}>
              <div style={styles.switchBlock}>
                <span style={styles.switchLabel}>Use platform default</span>
                <button
                  type="button"
                  disabled={subModeBusy}
                  style={subModeUsePlatform ? styles.switchOn : styles.switchOff}
                  aria-pressed={subModeUsePlatform}
                  onClick={() => setSubModeUsePlatform((v) => !v)}
                >
                  <span style={styles.knob} data-on={subModeUsePlatform ? '1' : '0'} />
                  {subModeUsePlatform ? 'On' : 'Off'}
                </button>
              </div>
              {!subModeUsePlatform ? (
                <div style={styles.switchBlock}>
                  <span style={styles.switchLabel}>Require subscription in {townName}</span>
                  <button
                    type="button"
                    disabled={subModeBusy}
                    style={subModeTownEnabled ? styles.switchOn : styles.switchOff}
                    aria-pressed={subModeTownEnabled}
                    onClick={() => setSubModeTownEnabled((v) => !v)}
                  >
                    <span style={styles.knob} data-on={subModeTownEnabled ? '1' : '0'} />
                    {subModeTownEnabled ? 'On' : 'Off'}
                  </button>
                </div>
              ) : (
                <p style={{ ...styles.muted, margin: 0, flex: 1 }}>
                  Drivers see subscription mode: <strong>{subModeResolved ? 'On' : 'Off'}</strong> (from Platform
                  fees).
                </p>
              )}
              <Button size="sm" disabled={subModeBusy} onClick={() => void saveSubscriptionMode()}>
                {subModeBusy ? 'Saving…' : 'Save subscription mode'}
              </Button>
            </div>
          </section>
        </>
      ) : null}

      {tab === 'drivers' ? (
        <>
          <section style={styles.card}>
            <div style={styles.cardHead}>
              <span style={styles.stepNum}>1</span>
              <div>
                <h3 style={styles.cardTitle}>Town</h3>
                <p style={styles.cardSub}>
                  Pick a town or all towns. Approve pending drivers from the KYC queue tab.
                </p>
              </div>
            </div>
            <div style={styles.row}>
              <label style={styles.fieldGrow}>
                Town
                <select
                  style={styles.input}
                  value={driversAllTowns ? ALL_TOWNS_VALUE : townId}
                  onChange={(e) => {
                    if (e.target.value === ALL_TOWNS_VALUE) {
                      setDriversAllTowns(true);
                    } else {
                      setDriversAllTowns(false);
                      setTownId(e.target.value);
                    }
                  }}
                >
                  <option value={ALL_TOWNS_VALUE}>All towns</option>
                  {towns.map((town) => (
                    <option key={town.id} value={town.id}>
                      {town.displayName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {pendingInTown > 0 ? (
              <p style={styles.warn}>
                {pendingInTown} pending —{' '}
                <button type="button" style={styles.textLink} onClick={() => setTab('kyc')}>
                  review in KYC queue
                </button>
              </p>
            ) : null}
          </section>

          {loading ? (
            <LoadingBlock variant="table" label="Loading drivers…" />
          ) : drivers.length === 0 ? (
            <section style={styles.card}>
              <p style={styles.muted}>No hire drivers in {townName} yet. They register from the driver app.</p>
            </section>
          ) : (
            <section style={styles.card}>
              <div style={styles.cardHeadCompact}>
                <span style={styles.stepNumSm}>2</span>
                <h3 style={styles.cardTitleInline}>
                  Drivers <span style={styles.countPill}>{drivers.length}</span>
                </h3>
                <span style={styles.browseMeta}>
                  {filteredBrowseDrivers.length === drivers.length
                    ? 'Showing all'
                    : `${filteredBrowseDrivers.length} match`}
                </span>
              </div>

              <div style={styles.browseToolbar}>
                <label style={styles.searchField}>
                  <span style={styles.searchIcon} aria-hidden>
                    ⌕
                  </span>
                  <input
                    style={styles.searchInput}
                    value={driverSearch}
                    onChange={(e) => setDriverSearch(e.target.value)}
                    placeholder="Search name, phone, Aadhaar, DL…"
                    aria-label="Search drivers"
                  />
                  {driverSearch ? (
                    <button type="button" style={styles.searchClear} onClick={() => setDriverSearch('')} aria-label="Clear search">
                      ×
                    </button>
                  ) : null}
                </label>
                <div style={styles.filterRow} role="tablist" aria-label="Driver filters">
                  {DRIVER_BROWSE_FILTERS.map((item) => {
                    const count = countForBrowseFilter(drivers, item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={driverBrowseFilter === item.id}
                        style={driverBrowseFilter === item.id ? styles.chipOn : styles.chipOff}
                        onClick={() => setDriverBrowseFilter(item.id)}
                      >
                        {item.label}
                        {count > 0 ? <span style={styles.chipCount}>{count}</span> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={styles.driverWorkspace}>
                <div style={styles.driverListPane} role="listbox" aria-label="Driver list">
                  {filteredBrowseDrivers.length === 0 ? (
                    <p style={styles.listEmpty}>No drivers match this search or filter.</p>
                  ) : (
                    filteredBrowseDrivers.map((row) => (
                      <DriverListRow
                        key={row.id}
                        row={row}
                        townLabel={driversAllTowns ? townLabelForDriver(row.townId) : undefined}
                        selected={row.id === (selectedDriver?.id ?? '')}
                        onSelect={() => setDriverId(row.id)}
                      />
                    ))
                  )}
                </div>
                <div style={styles.driverDetailPane}>
                  {selectedDriver ? (
                    <DriverCard
                      row={selectedDriver}
                      townName={
                        driversAllTowns
                          ? townLabelForDriver(selectedDriver.townId)
                          : townName
                      }
                      token={token}
                      busy={busyId === selectedDriver.id}
                      detail
                      onApprove={() => void act(selectedDriver, true)}
                      onReject={() => void act(selectedDriver, false)}
                      onDeactivate={() => void deactivateDriver(selectedDriver)}
                      onActivate={() => void activateDriver(selectedDriver)}
                      onDelete={() => void removeDriver(selectedDriver)}
                    />
                  ) : (
                    <div style={styles.detailPlaceholder}>
                      <p style={styles.emptyTitle}>Pick a driver</p>
                      <p style={styles.muted}>Use search and filters on the left when you have many drivers in town.</p>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}
        </>
      ) : null}

      {tab === 'kyc' ? (
        <>
          <section style={styles.card}>
            <div style={styles.cardHead}>
              <span style={styles.stepNum}>1</span>
              <div>
                <h3 style={styles.cardTitle}>KYC queue</h3>
                <p style={styles.cardSub}>Verify ID scans, then approve or reject.</p>
              </div>
            </div>
            <div style={styles.row}>
              <label style={styles.field}>
                <span style={styles.checkRow}>
                  <input type="checkbox" checked={kycAllTowns} onChange={(e) => setKycAllTowns(e.target.checked)} />
                  All towns
                </span>
              </label>
              {!kycAllTowns ? (
                <label style={styles.fieldGrow}>
                  Town
                  <select style={styles.input} value={townId} onChange={(e) => setTownId(e.target.value)}>
                    {towns.map((town) => (
                      <option key={town.id} value={town.id}>
                        {town.displayName}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
            <div style={styles.filterRow} role="tablist" aria-label="Approval status">
              {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={kycFilter === key}
                  style={kycFilter === key ? styles.chipOn : styles.chipOff}
                  onClick={() => setKycFilter(key)}
                >
                  {key}
                </button>
              ))}
            </div>
          </section>

          {loading ? (
            <LoadingBlock variant="list" label="Loading queue…" />
          ) : drivers.length === 0 ? (
            <Card style={styles.emptyCard}>
              <p style={styles.emptyTitle}>No drivers in this filter</p>
              <p style={styles.muted}>Try ALL or ask the driver to finish ID photo upload on the app.</p>
            </Card>
          ) : (
            <div style={styles.list}>
              {drivers.map((row) => (
                <DriverCard
                  key={row.id}
                  row={row}
                  townName={towns.find((t) => t.id === row.townId)?.displayName ?? 'Unknown town'}
                  token={token}
                  busy={busyId === row.id}
                  onApprove={() => void act(row, true)}
                  onReject={() => void act(row, false)}
                />
              ))}
            </div>
          )}
        </>
      ) : null}

      {tab === 'town-requests' ? (
        <>
          <section style={styles.card}>
            <div style={styles.cardHead}>
              <span style={styles.stepNum}>1</span>
              <div>
                <h3 style={styles.cardTitle}>New town requests</h3>
                <p style={styles.cardSub}>
                  Drivers asked for hire-a-driver in towns you have not enabled yet. Enable the town under{' '}
                  <Link to="/towns" style={styles.link}>
                    Towns
                  </Link>{' '}
                  or Town setup.
                </p>
              </div>
            </div>
            <div style={styles.filterRow}>
              {(['NEW', 'ALL'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  style={townRequestFilter === key ? styles.chipOn : styles.chipOff}
                  onClick={() => setTownRequestFilter(key)}
                >
                  {key === 'NEW' ? 'Open' : 'All'}
                </button>
              ))}
            </div>
          </section>

          {loading ? (
            <LoadingBlock variant="list" label="Loading town requests…" />
          ) : townRequests.length === 0 ? (
            <Card style={styles.emptyCard}>
              <p style={styles.emptyTitle}>No town requests</p>
              <p style={styles.muted}>Drivers asked for hire-a-driver in towns you have not enabled yet.</p>
            </Card>
          ) : (
            <div style={styles.list}>
              {townRequests.map((row) => (
                <TownRequestCard key={row.id} row={row} />
              ))}
            </div>
          )}
        </>
      ) : null}

      {tab === 'fulfillment' ? <DriverFulfillmentPanel token={token} /> : null}

      {tab === 'platform' ? <DriverHirePlatformFeesPanel embedded /> : null}
    </PortalShell>
  );
}

function driverHireSaveError(err: unknown, fallback: string): string {
  const msg = err instanceof ApiError || err instanceof Error ? err.message : fallback;
  if (msg.toLowerCase().includes('internal server error')) {
    return 'Town service needs a rebuild — restart town-service (port 8082) or run .\\scripts\\start-dev.ps1 -Rebuild, then try again.';
  }
  return msg || fallback;
}

function driverInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function filterHireDriverRows(
  rows: HireDriverProfile[],
  search: string,
  filter: DriverBrowseFilter,
): HireDriverProfile[] {
  const q = search.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter === 'PENDING' && row.approvalStatus !== 'PENDING') return false;
    if (filter === 'APPROVED' && row.approvalStatus !== 'APPROVED') return false;
    if (filter === 'REJECTED' && row.approvalStatus !== 'REJECTED') return false;
    if (filter === 'ONLINE' && !row.onlineStatus) return false;
    if (filter === 'UNPAID' && row.subscriptionStatus !== 'PENDING_PAYMENT') return false;
    if (filter === 'DEACTIVATED' && row.accountStatus !== 'DISABLED') return false;
    if (!q) return true;
    const hay = `${row.displayName} ${row.phone ?? ''} ${row.aadhaarMasked} ${row.drivingLicenseNumber}`.toLowerCase();
    return hay.includes(q);
  });
}

function countForBrowseFilter(rows: HireDriverProfile[], filter: DriverBrowseFilter): number {
  if (filter === 'ALL') return rows.length;
  return filterHireDriverRows(rows, '', filter).length;
}

function DriverListRow({
  row,
  townLabel,
  selected,
  onSelect,
}: {
  row: HireDriverProfile;
  townLabel?: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const tone = approvalTone(row.approvalStatus);
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      style={selected ? styles.driverListItemOn : styles.driverListItem}
      onClick={onSelect}
    >
      <span style={styles.driverAvatar} aria-hidden>
        {driverInitials(row.displayName)}
      </span>
      <span style={styles.driverListBody}>
        <span style={styles.driverListName}>{row.displayName}</span>
        <span style={styles.driverListSub}>
          {row.phone ?? '—'}
          {townLabel ? <span> · {townLabel}</span> : null}
          {row.onlineStatus ? <span style={styles.driverListOnline}> · online</span> : null}
        </span>
      </span>
      <span style={styles.driverListBadges}>
        <span style={{ ...styles.miniStatus, ...tone }}>{row.approvalStatus}</span>
        {row.accountStatus === 'DISABLED' ? (
          <span style={{ ...styles.miniStatus, ...styles.toneWait }}>OFF</span>
        ) : null}
        {row.subscriptionStatus === 'PENDING_PAYMENT' ? (
          <span style={{ ...styles.miniStatus, ...styles.toneWait }}>UNPAID</span>
        ) : null}
      </span>
    </button>
  );
}

function DriverCard({
  row,
  townName,
  token,
  busy,
  detail,
  onApprove,
  onReject,
  onDeactivate,
  onActivate,
  onDelete,
}: {
  row: HireDriverProfile;
  townName: string;
  token: string;
  busy: boolean;
  detail?: boolean;
  onApprove: () => void;
  onReject: () => void;
  onDeactivate?: () => void;
  onActivate?: () => void;
  onDelete?: () => void;
}) {
  const scansReady = Boolean(row.aadhaarMediaId && row.drivingLicenseMediaId);
  const statusTone = approvalTone(row.approvalStatus);
  const [activityStats, setActivityStats] = useState<DriverHireActivityStats | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);

  useEffect(() => {
    if (!token || row.approvalStatus !== 'APPROVED' || !row.userId) {
      setActivityStats(null);
      return;
    }
    let cancelled = false;
    setActivityLoading(true);
    void fetchAdminDriverHireActivityStats(token, row.userId)
      .then((stats) => {
        if (!cancelled) setActivityStats(stats);
      })
      .catch(() => {
        if (!cancelled) setActivityStats(null);
      })
      .finally(() => {
        if (!cancelled) setActivityLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, row.userId, row.approvalStatus, row.updatedAt]);

  return (
    <Card padding="sm" style={detail ? styles.driverCardDetail : styles.driverCard}>
      <div style={styles.driverCardHead}>
        <div style={styles.nameBlock}>
          <h3 style={styles.driverName}>{row.displayName}</h3>
          <p style={styles.metaLine}>
            <a href={`tel:${row.phone}`} style={styles.phoneLink}>
              {row.phone}
            </a>
            <span style={styles.dot}>·</span>
            <span>{townName}</span>
            {row.onlineStatus ? (
              <>
                <span style={styles.dot}>·</span>
                <span style={styles.onlineTag}>Online</span>
              </>
            ) : null}
          </p>
        </div>
        <span style={{ ...styles.statusChip, ...statusTone }}>{row.approvalStatus}</span>
      </div>

      {row.accountStatus === 'DISABLED' ? (
        <p style={styles.warnInline}>Account deactivated — driver cannot sign in.</p>
      ) : null}

      <dl style={styles.dl}>
        <div style={styles.dlRow}>
          <dt style={styles.dt}>Login</dt>
          <dd style={styles.dd}>{row.accountStatus ?? 'ACTIVE'}</dd>
        </div>
        <div style={styles.dlRow}>
          <dt style={styles.dt}>IDs</dt>
          <dd style={styles.dd}>
            Aadhaar <strong>{row.aadhaarMasked}</strong>
            <span style={styles.dot}>·</span>
            DL <strong>{row.drivingLicenseNumber}</strong>
            {row.drivingLicenseValidUntil ? (
              <span style={styles.mutedInline}> valid {row.drivingLicenseValidUntil}</span>
            ) : null}
          </dd>
        </div>
        <div style={styles.dlRow}>
          <dt style={styles.dt}>Plan</dt>
          <dd style={styles.dd}>
            {row.subscriptionPlan}
            <span style={styles.dot}>·</span>
            <SubscriptionBadge status={row.subscriptionStatus} />
            {row.subscriptionValidUntil ? (
              <span style={styles.mutedInline}> until {formatDriverWhen(row.subscriptionValidUntil)}</span>
            ) : null}
          </dd>
        </div>
        <div style={styles.dlRow}>
          <dt style={styles.dt}>Per-ride OK</dt>
          <dd style={styles.dd}>
            {row.perRideFeeAcknowledgedAt ? (
              <>
                {formatDriverWhen(row.perRideFeeAcknowledgedAt)}
                {row.perRideFeeAckPlan ? (
                  <span style={styles.mutedInline}> ({row.perRideFeeAckPlan} plan)</span>
                ) : null}
              </>
            ) : (
              <span style={styles.mutedInline}>Not recorded</span>
            )}
          </dd>
        </div>
        <div style={styles.dlRow}>
          <dt style={styles.dt}>Emergency</dt>
          <dd style={styles.dd}>
            {row.emergencyContactName} ({row.emergencyContactPhone})
          </dd>
        </div>
      </dl>

      {row.approvalStatus === 'APPROVED' ? (
        activityLoading ? (
          <LoadingBlock variant="panel" />
        ) : activityStats ? (
          <DriverHireActivityMetrics
            audience="admin"
            stats={activityStats}
            acceptCreditsBalance={row.acceptCreditsBalance}
            securityDepositBalance={row.securityDepositBalance}
            subscriptionModeEnabled={row.subscriptionModeEnabled}
            displayRating={row.displayRating}
          />
        ) : (
          <p style={styles.mutedInline}>Hire activity metrics unavailable (refresh or check order service).</p>
        )
      ) : null}

      <div style={styles.docRow}>
        <DocChip
          label="Aadhaar scan"
          ready={Boolean(row.aadhaarMediaId)}
          onView={
            row.aadhaarMediaId
              ? () => void openKycMedia(token, row.aadhaarMediaId!).catch((e) => alert(e.message))
              : undefined
          }
        />
        <DocChip
          label="DL scan"
          ready={Boolean(row.drivingLicenseMediaId)}
          onView={
            row.drivingLicenseMediaId
              ? () => void openKycMedia(token, row.drivingLicenseMediaId!).catch((e) => alert(e.message))
              : undefined
          }
        />
      </div>

      {row.approvalStatus === 'PENDING' ? (
        <div style={styles.actions}>
          <Button
            size="sm"
            disabled={busy || !scansReady}
            title={scansReady ? 'Approve driver' : 'Wait for both ID scans'}
            onClick={onApprove}
          >
            Approve
          </Button>
          <Button size="sm" variant="danger" disabled={busy} onClick={onReject}>
            Reject
          </Button>
          {!scansReady ? (
            <span style={styles.actionHint}>Upload missing on driver app — refresh after they save photos.</span>
          ) : null}
        </div>
      ) : row.rejectionReason ? (
        <p style={styles.rejection}>Reason: {row.rejectionReason}</p>
      ) : null}

      {row.approvalStatus !== 'PENDING' && (onDeactivate || onActivate || onDelete) ? (
        <div style={styles.actions}>
          {row.accountStatus === 'DISABLED' && onActivate ? (
            <Button size="sm" disabled={busy} onClick={onActivate}>
              Activate
            </Button>
          ) : onDeactivate ? (
            <Button size="sm" variant="secondary" disabled={busy} onClick={onDeactivate}>
              Deactivate
            </Button>
          ) : null}
          {onDelete ? (
            <Button size="sm" variant="danger" disabled={busy} onClick={onDelete}>
              Delete
            </Button>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

function TownRequestCard({ row }: { row: HireDriverTownRequest }) {
  return (
    <Card padding="sm" style={styles.driverCard}>
      <div style={styles.driverCardHead}>
        <h3 style={styles.driverName}>{row.requestedTownName}</h3>
        <span style={{ ...styles.statusChip, ...styles.toneNeutral }}>{row.status}</span>
      </div>
      <p style={styles.metaLine}>
        {row.displayName} · {row.phone} · {row.subscriptionPlan}
      </p>
      <p style={styles.idsLine}>
        Aadhaar {row.aadhaarMasked} · DL {row.drivingLicenseNumber}
      </p>
      <p style={styles.mutedInline}>
        Emergency {row.emergencyContactName} ({row.emergencyContactPhone})
      </p>
      {row.createdAt ? <p style={styles.timestamp}>{new Date(row.createdAt).toLocaleString('en-IN')}</p> : null}
    </Card>
  );
}

function DocChip({
  label,
  ready,
  onView,
}: {
  label: string;
  ready: boolean;
  onView?: () => void;
}) {
  if (ready && onView) {
    return (
      <button type="button" style={styles.docChipOk} onClick={onView}>
        <span style={styles.docIcon}>✓</span>
        View {label}
      </button>
    );
  }
  return (
    <span style={styles.docChipMissing}>
      <span style={styles.docIcon}>!</span>
      {label} missing
    </span>
  );
}

function SubscriptionBadge({ status }: { status: string }) {
  const tone =
    status === 'ACTIVE' ? styles.subActive : status === 'PENDING_PAYMENT' ? styles.subPending : styles.subOther;
  return <span style={{ ...styles.subBadge, ...tone }}>{status.replace(/_/g, ' ')}</span>;
}

function formatDriverWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function approvalTone(status: string): CSSProperties {
  if (status === 'APPROVED') return styles.toneOk;
  if (status === 'REJECTED') return styles.toneBad;
  if (status === 'PENDING') return styles.toneWait;
  return styles.toneNeutral;
}

const styles: Record<string, CSSProperties> = {
  serviceTabs: {
    display: 'inline-flex',
    flexWrap: 'wrap',
    gap: '0.2rem',
    marginBottom: '0.75rem',
    padding: '0.28rem',
    borderRadius: 12,
    border: '1px solid var(--border)',
    background: 'color-mix(in srgb, var(--border) 18%, var(--bg))',
    boxShadow: 'inset 0 1px 0 color-mix(in srgb, #fff 40%, transparent)',
  },
  serviceTabOff: {
    padding: '0.42rem 0.85rem',
    borderRadius: 9,
    border: 'none',
    background: 'transparent',
    fontSize: '0.78rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
    cursor: 'pointer',
    transition: 'color 0.12s ease, background 0.12s ease, box-shadow 0.12s ease',
  },
  serviceTabOn: {
    padding: '0.42rem 0.85rem',
    borderRadius: 9,
    border: '1px solid color-mix(in srgb, var(--accent) 35%, var(--border))',
    background: 'var(--bg-elevated)',
    fontSize: '0.78rem',
    fontWeight: 800,
    color: 'var(--accent-hover)',
    cursor: 'pointer',
    boxShadow: '0 1px 3px color-mix(in srgb, var(--border) 65%, transparent), 0 0 0 1px color-mix(in srgb, #fff 35%, transparent) inset',
  },
  hero: {
    padding: '0.85rem 1rem',
    borderRadius: 16,
    background: 'linear-gradient(135deg, #ecfdf5 0%, #fff 50%, #f0fdf4 100%)',
    border: '1px solid var(--border, #e5e7eb)',
    marginBottom: '0.55rem',
  },
  heroTitle: { margin: '0 0 0.4rem', fontSize: '1rem', fontWeight: 900 },
  steps: { margin: 0, paddingLeft: '1.15rem', fontSize: '0.78rem', lineHeight: 1.5, color: 'var(--text-muted)' },
  link: { color: '#166534', fontWeight: 800, textDecoration: 'none' },
  textLink: {
    border: 'none',
    background: 'none',
    padding: 0,
    color: '#166534',
    fontWeight: 800,
    cursor: 'pointer',
    textDecoration: 'underline',
    fontSize: 'inherit',
  },
  card: {
    padding: '0.55rem 0.65rem',
    borderRadius: 12,
    border: '1px solid var(--border, #e5e7eb)',
    background: 'var(--bg-elevated, #fff)',
    marginBottom: '0.45rem',
    display: 'grid',
    gap: '0.4rem',
  },
  cardHead: { display: 'flex', gap: '0.45rem', alignItems: 'flex-start' },
  cardHeadCompact: { display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap', width: '100%' },
  stepNum: {
    width: 28,
    height: 28,
    borderRadius: '50%',
    background: '#166534',
    color: '#fff',
    fontWeight: 900,
    fontSize: '0.85rem',
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
  },
  stepNumSm: {
    width: 22,
    height: 22,
    borderRadius: '50%',
    background: '#166534',
    color: '#fff',
    fontWeight: 900,
    fontSize: '0.72rem',
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
  },
  cardTitle: { margin: 0, fontSize: '0.92rem', fontWeight: 900 },
  cardTitleInline: { margin: 0, fontSize: '0.86rem', fontWeight: 900 },
  cardSub: { margin: '0.15rem 0 0', fontSize: '0.72rem', lineHeight: 1.4, color: 'var(--text-muted)', fontWeight: 600 },
  row: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' },
  field: { display: 'grid', gap: '0.12rem', fontSize: '0.72rem', fontWeight: 700 },
  fieldGrow: { display: 'grid', gap: '0.12rem', fontSize: '0.72rem', fontWeight: 700, flex: '1 1 14rem', minWidth: 180 },
  fieldHint: { fontSize: '0.65rem', fontWeight: 600, color: 'var(--text-muted)' },
  input: {
    minHeight: 36,
    borderRadius: 8,
    border: '1px solid var(--border, #ddd)',
    padding: '0.35rem 0.5rem',
    fontSize: '0.85rem',
  },
  switchBlock: { display: 'grid', gap: '0.2rem' },
  switchLabel: { fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.03em', color: 'var(--text-muted)' },
  switchOn: {
    minHeight: 32,
    minWidth: 80,
    borderRadius: 999,
    border: '1px solid #166534',
    background: 'linear-gradient(135deg, #dcfce7, #bbf7d0)',
    fontWeight: 900,
    fontSize: '0.78rem',
    color: '#14532d',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    padding: '0 0.55rem',
  },
  switchOff: {
    minHeight: 32,
    minWidth: 80,
    borderRadius: 999,
    border: '1px solid #d1d5db',
    background: '#f3f4f6',
    fontWeight: 800,
    fontSize: '0.78rem',
    color: '#6b7280',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    padding: '0 0.55rem',
  },
  knob: {
    width: 14,
    height: 14,
    borderRadius: '50%',
    background: 'currentColor',
    opacity: 0.35,
    flexShrink: 0,
  },
  muted: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.45 },
  warn: { margin: 0, fontSize: '0.78rem', color: '#b45309', fontWeight: 700 },
  warnInline: { margin: '0 0 0.35rem', fontSize: '0.78rem', color: '#b45309', fontWeight: 700 },
  vendorPickRow: { display: 'flex', flexWrap: 'wrap', gap: '0.4rem' },
  vendorPickOn: {
    flex: '1 1 11rem',
    maxWidth: '100%',
    borderRadius: 10,
    border: '2px solid #166534',
    background: 'linear-gradient(135deg, #dcfce7, #fff)',
    padding: '0.35rem 0.45rem',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.35rem',
    justifyContent: 'space-between',
  },
  vendorPickOff: {
    flex: '1 1 11rem',
    maxWidth: '100%',
    borderRadius: 10,
    border: '1px solid var(--border, #ddd)',
    background: '#fff',
    padding: '0.35rem 0.45rem',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.35rem',
    justifyContent: 'space-between',
  },
  vendorPickSelect: {
    border: 0,
    background: 'transparent',
    padding: 0,
    margin: 0,
    fontSize: '0.82rem',
    fontWeight: 900,
    color: 'var(--text, #111)',
    cursor: 'pointer',
    textAlign: 'left',
    flex: '1 1 6rem',
    minHeight: 36,
  },
  miniStatus: {
    fontSize: '0.62rem',
    fontWeight: 800,
    textTransform: 'uppercase',
    padding: '0.15rem 0.4rem',
    borderRadius: 999,
  },
  checkRow: { display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem' },
  filterRow: { display: 'flex', flexWrap: 'wrap', gap: '0.35rem' },
  chipOff: {
    padding: '0.3rem 0.65rem',
    borderRadius: 999,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    fontSize: '0.75rem',
    fontWeight: 600,
    color: 'var(--text-muted)',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.3rem',
  },
  chipOn: {
    padding: '0.3rem 0.65rem',
    borderRadius: 999,
    border: '1px solid color-mix(in srgb, var(--accent) 50%, var(--border))',
    background: 'color-mix(in srgb, var(--accent) 10%, var(--bg-elevated))',
    fontSize: '0.75rem',
    fontWeight: 800,
    color: 'var(--accent-hover)',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.3rem',
  },
  chipCount: {
    fontSize: '0.65rem',
    fontWeight: 800,
    padding: '0.05rem 0.35rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, currentColor 12%, transparent)',
    opacity: 0.9,
  },
  countPill: {
    display: 'inline-block',
    marginLeft: '0.35rem',
    fontSize: '0.72rem',
    fontWeight: 800,
    padding: '0.1rem 0.45rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, #166534 12%, var(--bg))',
    color: '#166534',
    verticalAlign: 'middle',
  },
  browseMeta: { marginLeft: 'auto', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' },
  browseToolbar: { display: 'grid', gap: '0.4rem' },
  searchField: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    minHeight: 38,
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    padding: '0 0.5rem 0 0.35rem',
    gap: '0.25rem',
  },
  searchIcon: { fontSize: '1rem', opacity: 0.45, lineHeight: 1, padding: '0 0.15rem' },
  searchInput: {
    flex: 1,
    border: 0,
    background: 'transparent',
    fontSize: '0.85rem',
    minHeight: 36,
    outline: 'none',
    color: 'inherit',
  },
  searchClear: {
    border: 0,
    background: 'transparent',
    fontSize: '1.1rem',
    lineHeight: 1,
    color: 'var(--text-muted)',
    cursor: 'pointer',
    padding: '0.2rem 0.35rem',
  },
  driverWorkspace: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
    gap: '0.5rem',
    alignItems: 'start',
  },
  driverListPane: {
    display: 'grid',
    gap: '0.3rem',
    maxHeight: 'min(68vh, 540px)',
    overflowY: 'auto',
    padding: '0.35rem',
    borderRadius: 12,
    border: '1px solid var(--border)',
    background:
      'linear-gradient(180deg, color-mix(in srgb, #166534 4%, var(--bg-elevated)) 0%, var(--bg-elevated) 48px)',
  },
  driverListItem: {
    display: 'grid',
    gridTemplateColumns: '2.25rem 1fr auto',
    gap: '0.4rem',
    alignItems: 'center',
    width: '100%',
    textAlign: 'left',
    padding: '0.4rem 0.45rem',
    borderRadius: 10,
    border: '1px solid transparent',
    background: 'var(--bg-elevated)',
    cursor: 'pointer',
    font: 'inherit',
    color: 'inherit',
    boxShadow: '0 1px 0 color-mix(in srgb, var(--border) 60%, transparent)',
  },
  driverListItemOn: {
    display: 'grid',
    gridTemplateColumns: '2.25rem 1fr auto',
    gap: '0.4rem',
    alignItems: 'center',
    width: '100%',
    textAlign: 'left',
    padding: '0.4rem 0.45rem',
    borderRadius: 10,
    border: '1px solid color-mix(in srgb, #166534 45%, var(--border))',
    background: 'linear-gradient(135deg, #ecfdf5, var(--bg-elevated))',
    cursor: 'pointer',
    font: 'inherit',
    color: 'inherit',
    boxShadow: '0 2px 8px color-mix(in srgb, #166534 12%, transparent)',
  },
  driverAvatar: {
    width: 36,
    height: 36,
    borderRadius: 10,
    display: 'grid',
    placeItems: 'center',
    fontSize: '0.72rem',
    fontWeight: 900,
    color: '#14532d',
    background: 'linear-gradient(145deg, #dcfce7, #bbf7d0)',
    border: '1px solid color-mix(in srgb, #166534 25%, transparent)',
  },
  driverListBody: { display: 'grid', gap: '0.05rem', minWidth: 0 },
  driverListName: {
    fontSize: '0.82rem',
    fontWeight: 800,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  driverListSub: { fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 },
  driverListOnline: { color: '#15803d', fontWeight: 800 },
  driverListBadges: { display: 'grid', gap: '0.2rem', justifyItems: 'end' },
  driverDetailPane: { minWidth: 0 },
  driverCardDetail: {
    display: 'grid',
    gap: '0.5rem',
    marginTop: 0,
    border: '1px solid color-mix(in srgb, #166534 20%, var(--border))',
    background: 'linear-gradient(180deg, color-mix(in srgb, #ecfdf5 50%, var(--bg-elevated)) 0%, var(--bg-elevated) 80px)',
    boxShadow: '0 4px 18px color-mix(in srgb, var(--border) 80%, transparent)',
  },
  detailPlaceholder: {
    padding: '1.25rem 1rem',
    borderRadius: 12,
    border: '1px dashed var(--border)',
    textAlign: 'center',
    background: 'var(--bg)',
  },
  listEmpty: {
    margin: 0,
    padding: '1rem 0.5rem',
    fontSize: '0.8rem',
    color: 'var(--text-muted)',
    textAlign: 'center',
  },
  list: { display: 'grid', gap: '0.55rem' },
  emptyCard: { textAlign: 'center', padding: '1.5rem 1rem' },
  emptyTitle: { margin: '0 0 0.35rem', fontWeight: 800, fontSize: '1rem' },
  driverCard: { display: 'grid', gap: '0.5rem', marginTop: '0.35rem' },
  driverCardHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' },
  nameBlock: { minWidth: 0 },
  driverName: { margin: 0, fontSize: '1.05rem', fontWeight: 800, lineHeight: 1.25 },
  metaLine: { margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' },
  phoneLink: { color: 'var(--accent-hover)', fontWeight: 700, textDecoration: 'none' },
  dot: { margin: '0 0.35rem', opacity: 0.5 },
  onlineTag: { color: '#15803d', fontWeight: 700, fontSize: '0.75rem' },
  statusChip: {
    fontSize: '0.68rem',
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    padding: '0.25rem 0.55rem',
    borderRadius: 999,
    whiteSpace: 'nowrap',
  },
  toneWait: { background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' },
  toneOk: { background: '#dcfce7', color: '#15803d', border: '1px solid #bbf7d0' },
  toneBad: { background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' },
  toneNeutral: { background: 'var(--bg)', color: 'var(--text-muted)', border: '1px solid var(--border)' },
  dl: { margin: 0, display: 'grid', gap: '0.35rem' },
  dlRow: {
    display: 'grid',
    gridTemplateColumns: '4.5rem 1fr',
    gap: '0.35rem',
    alignItems: 'baseline',
    fontSize: '0.8rem',
  },
  dt: {
    margin: 0,
    fontWeight: 700,
    color: 'var(--text-muted)',
    fontSize: '0.72rem',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  },
  dd: { margin: 0, color: 'var(--text)', lineHeight: 1.4 },
  idsLine: { margin: 0, fontSize: '0.8rem', color: 'var(--text)' },
  mutedInline: { color: 'var(--text-muted)', fontSize: '0.78rem' },
  timestamp: { margin: '0.25rem 0 0', fontSize: '0.72rem', color: 'var(--text-muted)' },
  docRow: { display: 'flex', flexWrap: 'wrap', gap: '0.4rem' },
  docChipOk: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    padding: '0.35rem 0.65rem',
    borderRadius: 8,
    border: '1px solid color-mix(in srgb, var(--accent) 35%, var(--border))',
    background: 'color-mix(in srgb, var(--accent) 8%, var(--bg-elevated))',
    color: 'var(--accent-hover)',
    fontSize: '0.78rem',
    fontWeight: 700,
    cursor: 'pointer',
  },
  docChipMissing: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    padding: '0.35rem 0.65rem',
    borderRadius: 8,
    border: '1px solid #fecaca',
    background: '#fff7f7',
    color: '#b91c1c',
    fontSize: '0.78rem',
    fontWeight: 700,
  },
  docIcon: { fontSize: '0.72rem', fontWeight: 900 },
  subBadge: { fontSize: '0.72rem', fontWeight: 700, padding: '0.1rem 0.4rem', borderRadius: 6 },
  subActive: { background: '#dcfce7', color: '#166534' },
  subPending: { background: '#f1f5f9', color: '#475569' },
  subOther: { background: 'var(--bg)', color: 'var(--text-muted)' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center', marginTop: '0.15rem' },
  actionHint: { flex: '1 1 100%', fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  rejection: { margin: 0, fontSize: '0.78rem', color: 'var(--danger)' },
};