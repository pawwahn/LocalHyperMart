import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { TechnicianShell } from '../layout/TechnicianShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner } from '@/shared/ui';
import { useTechnicianInviteAlert } from '../context/TechnicianInviteAlertContext';
import { TechnicianJobBrief } from '../components/TechnicianJobBrief';
import { HomeServiceTechnicianMetrics } from '../components/HomeServiceTechnicianMetrics';
import { emptyHomeServiceTechnicianStats, type HomeServiceTechnicianStats } from '../lib/homeServiceTechnicianStats';
import {
  acceptTechInvite,
  completeTechJob,
  declineTechInvite,
  enRouteTechJob,
  fetchTechInvites,
  fetchTechJobs,
  fetchTechnicianMe,
  fetchHomeServiceTechnicianStats,
  payIfAccept,
  setTechnicianOnline,
  startTechJob,
  type HomeServiceJob,
  type TechnicianProfile,
} from '../api/technicianApi';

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
  const [stats, setStats] = useState<HomeServiceTechnicianStats | null>(null);

  const reload = useCallback(async () => {
    if (!token) return;
    try {
      const [profile, inv, work, activity] = await Promise.all([
        fetchTechnicianMe(token),
        fetchTechInvites(token).catch(() => [] as HomeServiceJob[]),
        fetchTechJobs(token).catch(() => [] as HomeServiceJob[]),
        fetchHomeServiceTechnicianStats(token).catch(() => emptyHomeServiceTechnicianStats()),
      ]);
      setMe(profile);
      setInvites(inv);
      setJobs(work);
      setStats(activity);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load technician desk');
    }
  }, [token]);

  useEffect(() => {
    void reload();
  }, [reload, inviteAlertVersion]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setInterval(() => void reload(), 12_000);
    return () => window.clearInterval(timer);
  }, [token, reload]);

  const approved = me?.approvalStatus === 'APPROVED';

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

      {approved && stats ? <HomeServiceTechnicianMetrics stats={stats} /> : null}

      <div className={me?.onlineStatus ? 'td-online is-on' : 'td-online'}>
        <div>
          <div className="td-online-title">{me?.onlineStatus ? 'Online for work' : 'Offline'}</div>
          <div className="td-online-hint">
            {(me?.skills ?? []).join(' · ') || 'No skills'}
            {approved ? '' : ' · waiting approval'}
          </div>
        </div>
        <button
          type="button"
          className={me?.onlineStatus ? 'td-btn td-btn--ghost' : 'td-btn td-btn--primary'}
          disabled={!approved || busyId === 'online'}
          onClick={() => void toggleOnline()}
        >
          {me?.onlineStatus ? 'Go offline' : 'Go online'}
        </button>
      </div>

      <div className="td-seg" role="tablist">
        <button type="button" className={tab === 'invites' ? 'on' : undefined} onClick={() => setTab('invites')}>
          Invites · {invites.length}
        </button>
        <button type="button" className={tab === 'jobs' ? 'on' : undefined} onClick={() => setTab('jobs')}>
          Jobs · {jobs.length}
        </button>
      </div>

      {tab === 'invites' ? (
        invites.length === 0 ? (
          <p className="td-empty">No open invites. Stay online — alerts show your net pay before you accept.</p>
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
        <p className="td-empty">No assigned jobs yet.</p>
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
    <article className="td-job">
      <span className="td-pill">{job.statusLabel || job.status}</span>
      <TechnicianJobBrief job={job} invite={invite} pro />
      {invite ? (
        canAcceptInvite ? (
          <div className="td-job-actions">
            <button type="button" className="td-btn td-btn--primary" disabled={busy} onClick={onAccept}>
              Accept · {payIfAccept(job)}
            </button>
            <button type="button" className="td-btn td-btn--ghost" disabled={busy} onClick={onDecline}>
              Reject
            </button>
          </div>
        ) : (
          <p className="td-empty" style={{ padding: '0.5rem', margin: 0 }}>
            You already have a visit that day — accept is not available for this alert.
          </p>
        )
      ) : null}
      {!invite && onAction ? (
        <JobActionPanel job={job} status={status} busy={busy} startOtp={startOtp} endOtp={endOtp} setStartOtp={setStartOtp} setEndOtp={setEndOtp} onAction={onAction} />
      ) : null}
    </article>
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
      <div className="td-job-actions">
        <button type="button" className="td-btn td-btn--primary" disabled={busy} onClick={() => void onAction('en-route')}>
          On the way
        </button>
      </div>
    );
  }
  if (status === 'EN_ROUTE') {
    return (
      <div className="td-otp">
        <p>
          At the door, ask the customer to tap <strong>Ask for code</strong> on their booking, then type the 4-digit code
          they read aloud.
        </p>
        {job.startOtpRequested ? (
          <p style={{ color: 'var(--td-gold)' }}>Customer requested a start code — ask them to read it from their booking.</p>
        ) : (
          <p>Waiting for customer to request a code…</p>
        )}
        <label>
          <span>Customer start code</span>
          <input
            inputMode="numeric"
            maxLength={4}
            autoComplete="one-time-code"
            placeholder="····"
            value={startOtp}
            onChange={(e) => setStartOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        </label>
        <button
          type="button"
          className="td-btn td-btn--primary"
          disabled={busy || startOtp.length < 4}
          onClick={() => void onAction('start', { otp: startOtp })}
        >
          Start visit
        </button>
      </div>
    );
  }
  if (status === 'IN_PROGRESS' || status === 'STARTED') {
    return (
      <div className="td-otp">
        <p>
          When work is done, the customer taps <strong>Ask for code</strong> on their booking and reads the end code
          aloud. Type what they say to close the job.
        </p>
        {job.completeOtpRequested ? (
          <p style={{ color: 'var(--td-gold)' }}>Customer requested an end code — ask them to read it from their booking.</p>
        ) : (
          <p>Waiting for customer to request end code…</p>
        )}
        <label>
          <span>Customer end code</span>
          <input
            inputMode="numeric"
            maxLength={4}
            autoComplete="one-time-code"
            placeholder="····"
            value={endOtp}
            onChange={(e) => setEndOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        </label>
        <button
          type="button"
          className="td-btn td-btn--primary"
          disabled={busy || endOtp.length < 4}
          onClick={() => void onAction('complete', { otp: endOtp })}
        >
          Complete job
        </button>
      </div>
    );
  }
  return null;
}

const styles: Record<string, CSSProperties> = {
  list: { display: 'grid', gap: '0.45rem' },
};
