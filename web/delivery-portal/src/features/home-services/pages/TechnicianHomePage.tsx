import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { TechnicianShell } from '../layout/TechnicianShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner, Button, Card } from '@/shared/ui';
import { useTechnicianInviteAlert } from '../context/TechnicianInviteAlertContext';
import { TechnicianJobBrief } from '../components/TechnicianJobBrief';
import { TechnicianPerformancePanel } from '../components/TechnicianPerformancePanel';
import {
  acceptTechInvite,
  completeTechJob,
  declineTechInvite,
  enRouteTechJob,
  fetchTechInvites,
  fetchTechJobs,
  fetchTechnicianMe,
  fetchTechnicianSecurityDepositLedger,
  payIfAccept,
  requestTechnicianSecurityDepositRefund,
  setTechnicianOnline,
  startTechJob,
  type HomeServiceJob,
  type TechnicianProfile,
} from '../api/technicianApi';
import { DriverSecurityDepositPanel } from '@/features/driver-hire/components/DriverSecurityDepositPanel';
import type { DriverSecurityLedgerRow } from '@/features/driver-hire/api/driverHireDriverApi';

export function TechnicianHomePage() {
  const { session } = useAuth();
  const { inviteAlertVersion } = useTechnicianInviteAlert();
  const token = session?.accessToken ?? '';
  const [me, setMe] = useState<TechnicianProfile | null>(null);
  const [invites, setInvites] = useState<HomeServiceJob[]>([]);
  const [jobs, setJobs] = useState<HomeServiceJob[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tab, setTab] = useState<'invites' | 'jobs'>('invites');
  const [depositLedger, setDepositLedger] = useState<DriverSecurityLedgerRow[] | null>(null);
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);
  const depositLedgerWantedRef = useRef(false);

  const loadDepositLedger = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!token) return;
      try {
        setDepositLedger(await fetchTechnicianSecurityDepositLedger(token));
      } catch {
        if (!opts?.silent) setRefundError('Could not load security deposit ledger');
      }
    },
    [token],
  );

  const reload = useCallback(async () => {
    if (!token) return;
    try {
      const [profile, inv, work] = await Promise.all([
        fetchTechnicianMe(token),
        fetchTechInvites(token).catch(() => [] as HomeServiceJob[]),
        fetchTechJobs(token).catch(() => [] as HomeServiceJob[]),
      ]);
      setMe(profile);
      setInvites(inv);
      setJobs(work);
      setError(null);
      const balance = profile.securityDepositBalance ?? 0;
      const refundPending =
        (profile.securityDepositRefundStatus ?? '').toUpperCase() === 'REQUESTED';
      if (balance > 0 || refundPending) {
        if (depositLedgerWantedRef.current) {
          void loadDepositLedger({ silent: true });
        }
      } else {
        setDepositLedger(null);
        depositLedgerWantedRef.current = false;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load technician desk');
    }
  }, [token, loadDepositLedger]);

  async function submitDepositRefund() {
    if (!token) return;
    setRefundBusy(true);
    setRefundError(null);
    try {
      depositLedgerWantedRef.current = true;
      const res = await requestTechnicianSecurityDepositRefund(token);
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
  }, [reload, inviteAlertVersion]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setInterval(() => void reload(), 12_000);
    return () => window.clearInterval(timer);
  }, [token, reload]);

  const approved = me?.approvalStatus === 'APPROVED';
  const securityDepositRefundPending =
    (me?.securityDepositRefundStatus ?? '').toUpperCase() === 'REQUESTED';
  const showSecurityDepositPanel =
    securityDepositRefundPending || (me?.securityDepositBalance ?? 0) > 0;

  async function toggleOnline() {
    if (!token || !me || !approved) return;
    setBusyId('online');
    setError(null);
    try {
      const next = await setTechnicianOnline(token, !me.onlineStatus);
      setMe(next);
      setNotice(next.onlineStatus ? 'You are online for job invites.' : 'You are offline.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change online status');
    } finally {
      setBusyId(null);
    }
  }

  async function accept(job: HomeServiceJob) {
    if (!token) return;
    setBusyId(job.id);
    setError(null);
    try {
      await acceptTechInvite(token, job.id);
      setNotice(`Accepted ${job.subJobName}. You get ${payIfAccept(job)} after commission.`);
      setTab('jobs');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept');
    } finally {
      setBusyId(null);
    }
  }

  async function decline(job: HomeServiceJob) {
    if (!token) return;
    setBusyId(job.id);
    setError(null);
    try {
      await declineTechInvite(token, job.id);
      setNotice(`Declined ${job.orderNumber}. Other helpers in town will be notified.`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decline');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <TechnicianShell
      title="Technician desk"
      subtitle={me?.displayName ?? 'Home services'}
      onRefresh={() => void reload()}
    >
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}

      {me && me.approvalStatus !== 'APPROVED' ? (
        <Banner tone={me.approvalStatus === 'REJECTED' ? 'danger' : 'warning'}>
          {me.approvalStatus === 'REJECTED'
            ? `Rejected${me.rejectionReason ? `: ${me.rejectionReason}` : ''}. You cannot take jobs.`
            : 'Application pending. App admin (and hub, if enabled) must approve before you can go online.'}
        </Banner>
      ) : null}

      {approved && token ? (
        <TechnicianPerformancePanel token={token} refreshKey={inviteAlertVersion} />
      ) : null}

      {showSecurityDepositPanel && me ? (
        <DriverSecurityDepositPanel
          balance={me.securityDepositBalance ?? 0}
          required={0}
          penalty={0}
          rows={depositLedger}
          loading={depositLedgerWantedRef.current && depositLedger === null}
          online={me.onlineStatus}
          packMode
          refundStatus={me.securityDepositRefundStatus}
          refundRequestedAt={me.securityDepositRefundRequestedAt}
          refundRequestedAmount={me.securityDepositRefundRequestedAmount}
          refundPenaltiesDeducted={me.securityDepositRefundPenaltiesDeducted}
          refundPenaltyTripCount={me.securityDepositRefundPenaltyJobCount}
          refundBusy={refundBusy}
          refundError={refundError}
          onEnsureLedger={() => {
            depositLedgerWantedRef.current = true;
            void loadDepositLedger();
          }}
          onRequestRefund={() => void submitDepositRefund()}
        />
      ) : null}

      <Card padding="sm" style={styles.statusRow}>
        <div>
          <div style={styles.statusTitle}>{me?.onlineStatus ? 'Online' : 'Offline'}</div>
          <div style={styles.statusHint}>
            {(me?.skills ?? []).join(' · ') || 'No skills'}
            {approved ? '' : ' · waiting approval'}
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={!approved || busyId === 'online'}
          variant={me?.onlineStatus ? 'secondary' : 'primary'}
          onClick={() => void toggleOnline()}
        >
          {me?.onlineStatus ? 'Go offline' : 'Go online'}
        </Button>
      </Card>

      <div style={styles.tabs} role="tablist">
        <button type="button" style={tab === 'invites' ? styles.tabOn : styles.tab} onClick={() => setTab('invites')}>
          Invites {invites.length}
        </button>
        <button type="button" style={tab === 'jobs' ? styles.tabOn : styles.tab} onClick={() => setTab('jobs')}>
          Jobs {jobs.length}
        </button>
      </div>

      {tab === 'invites' ? (
        invites.length === 0 ? (
          <p style={styles.empty}>No open invites. Stay online to receive work alerts with your net pay.</p>
        ) : (
          <div style={styles.list}>
            {invites.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                busy={busyId === job.id}
                onAccept={() => void accept(job)}
                onDecline={() => void decline(job)}
              />
            ))}
          </div>
        )
      ) : jobs.length === 0 ? (
        <p style={styles.empty}>No assigned jobs yet.</p>
      ) : (
        <div style={styles.list}>
          {jobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              busy={busyId === job.id}
              onAction={async (action, payload) => {
                if (!token) return;
                setBusyId(job.id);
                setError(null);
                try {
                  if (action === 'en-route') await enRouteTechJob(token, job.id);
                  if (action === 'start' && payload?.otp) await startTechJob(token, job.id, payload.otp);
                  if (action === 'complete' && payload?.otp) await completeTechJob(token, job.id, payload.otp);
                  await reload();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Action failed');
                } finally {
                  setBusyId(null);
                }
              }}
            />
          ))}
        </div>
      )}
    </TechnicianShell>
  );
}

function JobCard({
  job,
  busy,
  onAccept,
  onDecline,
  onAction,
}: {
  job: HomeServiceJob;
  busy?: boolean;
  onAccept?: () => void;
  onDecline?: () => void;
  onAction?: (action: 'en-route' | 'start' | 'complete', payload?: { otp?: string }) => void | Promise<void>;
}) {
  const invite = Boolean(onAccept && onDecline);
  const canAcceptInvite = invite && job.inviteAcceptAllowed !== false;
  const [startOtp, setStartOtp] = useState('');
  const [endOtp, setEndOtp] = useState('');
  const status = (job.status || '').toUpperCase();
  return (
    <Card padding="sm" style={styles.job}>
      <div style={styles.jobHead}>
        <span style={styles.pill}>{job.statusLabel || job.status}</span>
      </div>
      <TechnicianJobBrief job={job} invite={invite} />
      {invite ? (
        canAcceptInvite ? (
          <div style={styles.actions}>
            <Button type="button" size="sm" disabled={busy} onClick={onAccept}>
              Accept · {payIfAccept(job)}
            </Button>
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={onDecline}>
              Reject
            </Button>
          </div>
        ) : (
          <p style={styles.busyNote}>You already have a visit that day — accept is not available for this alert.</p>
        )
      ) : null}
      {!invite && onAction ? (
        <JobActionPanel job={job} status={status} busy={busy} startOtp={startOtp} endOtp={endOtp} setStartOtp={setStartOtp} setEndOtp={setEndOtp} onAction={onAction} />
      ) : null}
    </Card>
  );
}

function JobActionPanel({
  job,
  status,
  busy,
  startOtp,
  endOtp,
  setStartOtp,
  setEndOtp,
  onAction,
}: {
  job: HomeServiceJob;
  status: string;
  busy?: boolean;
  startOtp: string;
  endOtp: string;
  setStartOtp: (v: string) => void;
  setEndOtp: (v: string) => void;
  onAction: (action: 'en-route' | 'start' | 'complete', payload?: { otp?: string }) => void | Promise<void>;
}) {
  if (status === 'ASSIGNED') {
    return (
      <div style={styles.actions}>
        <Button type="button" size="sm" disabled={busy} onClick={() => void onAction('en-route')}>
          On the way
        </Button>
      </div>
    );
  }
  if (status === 'EN_ROUTE') {
    return (
      <div style={styles.otpBox}>
        <p style={styles.otpHint}>
          At the door, ask the customer to tap <strong>Ask for code</strong> on their booking, then type the 4-digit code
          they read aloud.
        </p>
        {job.startOtpRequested ? (
          <p style={styles.otpReady}>Customer requested a start code — ask them to read it from their booking.</p>
        ) : (
          <p style={styles.otpWait}>Waiting for customer to request a code…</p>
        )}
        <label style={styles.otpField}>
          <span style={styles.otpFieldLabel}>Customer start code</span>
          <input
            style={styles.otpInput}
            inputMode="numeric"
            maxLength={4}
            autoComplete="one-time-code"
            placeholder="····"
            value={startOtp}
            onChange={(e) => setStartOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        </label>
        <Button type="button" size="sm" disabled={busy || startOtp.length < 4} onClick={() => void onAction('start', { otp: startOtp })}>
          Start visit
        </Button>
      </div>
    );
  }
  if (status === 'IN_PROGRESS' || status === 'STARTED') {
    return (
      <div style={styles.otpBox}>
        <p style={styles.otpHint}>
          When work is done, the customer taps <strong>Ask for code</strong> on their booking and reads the end code
          aloud. Type what they say to close the job.
        </p>
        {job.completeOtpRequested ? (
          <p style={styles.otpReady}>Customer requested an end code — ask them to read it from their booking.</p>
        ) : (
          <p style={styles.otpWait}>Waiting for customer to request end code…</p>
        )}
        <label style={styles.otpField}>
          <span style={styles.otpFieldLabel}>Customer end code</span>
          <input
            style={styles.otpInput}
            inputMode="numeric"
            maxLength={4}
            autoComplete="one-time-code"
            placeholder="····"
            value={endOtp}
            onChange={(e) => setEndOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        </label>
        <Button type="button" size="sm" disabled={busy || endOtp.length < 4} onClick={() => void onAction('complete', { otp: endOtp })}>
          Complete job
        </Button>
      </div>
    );
  }
  return null;
}

const styles: Record<string, CSSProperties> = {
  statusRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    marginBottom: '0.5rem',
  },
  statusTitle: { fontWeight: 800, fontSize: '0.95rem' },
  statusHint: { fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 650 },
  tabs: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', margin: '0.35rem 0 0.5rem' },
  tab: {
    minHeight: 40,
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    fontWeight: 800,
    cursor: 'pointer',
  },
  tabOn: {
    minHeight: 40,
    borderRadius: 10,
    border: '1px solid var(--accent)',
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg-elevated))',
    fontWeight: 800,
    cursor: 'pointer',
    color: 'var(--accent-hover)',
  },
  empty: { margin: '0.4rem 0', fontSize: '0.86rem', color: 'var(--text-muted)', fontWeight: 650 },
  list: { display: 'grid', gap: '0.45rem' },
  job: { display: 'grid', gap: '0.35rem' },
  jobHead: { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.4rem' },
  pill: {
    fontSize: '0.68rem',
    fontWeight: 800,
    padding: '0.15rem 0.4rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg))',
  },
  actions: { display: 'flex', gap: '0.4rem', marginTop: '0.1rem' },
  busyNote: { margin: '0.15rem 0 0', fontSize: '0.78rem', lineHeight: 1.35, color: 'var(--text-muted)', fontWeight: 650 },
  otpBox: { display: 'grid', gap: '0.35rem', marginTop: '0.15rem' },
  otpHint: { margin: 0, fontSize: '0.76rem', lineHeight: 1.35, color: 'var(--text-muted)', fontWeight: 650 },
  otpReady: {
    margin: 0,
    fontSize: '0.78rem',
    fontWeight: 800,
    lineHeight: 1.35,
    textAlign: 'center',
    color: 'var(--accent-hover)',
  },
  otpWait: { margin: 0, fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'center' },
  otpField: { display: 'grid', gap: '0.2rem' },
  otpFieldLabel: { fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)' },
  otpInput: {
    minHeight: 40,
    borderRadius: 10,
    border: '1px solid var(--border)',
    padding: '0.35rem 0.5rem',
    fontSize: '1rem',
    fontWeight: 800,
    letterSpacing: '0.12em',
    textAlign: 'center',
  },
};
