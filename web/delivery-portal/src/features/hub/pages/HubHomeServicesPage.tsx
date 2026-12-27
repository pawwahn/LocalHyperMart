import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { HubShell } from '../layout/HubShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner, Button, Card, TextField } from '@/shared/ui';
import { fetchMyHub } from '../api/hubApi';
import { apiRequest } from '@/shared/api/http';
import {
  fetchHubSearchingJobs,
  HOME_SERVICE_SKILLS,
  hubAssignJob,
  listTownTechnicians,
  moderateTownTechnician,
  money,
  slotLabel,
  UPI_APPS,
  type HomeServiceJob,
  type TechnicianProfile,
} from '@/features/home-services/api/technicianApi';
import { HubWorkforceRoster } from '@/features/home-services/components/HubWorkforceRoster';

type Tab = 'apps' | 'jobs' | 'roster';

function formatAadhaar(raw?: string | null) {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length !== 12) return raw?.trim() || '';
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
}

const SKILL_LABEL: Record<string, string> = Object.fromEntries(HOME_SERVICE_SKILLS.map((s) => [s.code, s.label]));
const UPI_LABEL: Record<string, string> = Object.fromEntries(UPI_APPS.map((s) => [s.code, s.label]));

export function HubHomeServicesPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [tab, setTab] = useState<Tab>('apps');
  const [hubName, setHubName] = useState('');
  const [hubCanApprove, setHubCanApprove] = useState(false);
  const [hubRosterEnabled, setHubRosterEnabled] = useState(false);
  const [hubTownId, setHubTownId] = useState('');
  const [rows, setRows] = useState<TechnicianProfile[]>([]);
  const [jobs, setJobs] = useState<HomeServiceJob[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectComment, setRejectComment] = useState('');
  const [assignFor, setAssignFor] = useState<HomeServiceJob | null>(null);

  const pending = useMemo(() => rows.filter((r) => r.approvalStatus === 'PENDING'), [rows]);
  const approved = useMemo(() => rows.filter((r) => r.approvalStatus === 'APPROVED'), [rows]);

  const reload = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const me = await fetchMyHub(token);
      setHubName(me.hubName);
      setHubTownId(me.townId);
      const [techs, searching, shop] = await Promise.all([
        listTownTechnicians(token, me.townId),
        fetchHubSearchingJobs(token, me.townId).catch(() => [] as HomeServiceJob[]),
        apiRequest<{ hubTechnicianApprovalEnabled?: boolean; hubTechnicianRosterEnabled?: boolean }>(
          `/api/v1/towns/${me.townId}/shop-settings`,
        ).catch(() => ({ hubTechnicianApprovalEnabled: false, hubTechnicianRosterEnabled: false })),
      ]);
      setRows(techs);
      setJobs(searching);
      setHubCanApprove(shop.hubTechnicianApprovalEnabled === true);
      setHubRosterEnabled(shop.hubTechnicianRosterEnabled === true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load home services');
    }
  }, [token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function approve(row: TechnicianProfile) {
    if (!token) return;
    setBusyId(row.id);
    setError(null);
    try {
      await moderateTownTechnician(token, row.id, 'APPROVED', '');
      setNotice(`${row.displayName} approved. They must go online to receive invites.`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve');
    } finally {
      setBusyId(null);
    }
  }

  async function reject(row: TechnicianProfile) {
    if (!token) return;
    const comment = rejectComment.trim();
    if (!comment) {
      setError('Add a comment when rejecting');
      return;
    }
    setBusyId(row.id);
    setError(null);
    try {
      await moderateTownTechnician(token, row.id, 'REJECTED', comment);
      setNotice(`${row.displayName} rejected.`);
      setRejectId(null);
      setRejectComment('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject');
    } finally {
      setBusyId(null);
    }
  }

  async function assign(job: HomeServiceJob, tech: TechnicianProfile) {
    if (!token) return;
    setBusyId(job.id);
    setError(null);
    try {
      await hubAssignJob(token, job.id, tech.userId, tech.displayName);
      setNotice(`Assigned ${job.orderNumber} to ${tech.displayName}.`);
      setAssignFor(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <HubShell title="Home services" subtitle={hubName || 'Town technicians'} onRefresh={() => void reload()}>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}

      <div style={styles.kpis}>
        <span>
          Pending <b>{pending.length}</b>
        </span>
        <span>
          Approved <b>{approved.length}</b>
        </span>
        <span>
          Finding helper <b>{jobs.length}</b>
        </span>
        <span>{hubCanApprove ? 'You can approve applications' : 'App admin reviews applications'}</span>
      </div>

      <div
        style={{
          ...styles.tabs,
          gridTemplateColumns: hubRosterEnabled ? '1fr 1fr 1fr' : '1fr 1fr',
        }}
        role="tablist"
      >
        <button type="button" style={tab === 'apps' ? styles.tabOn : styles.tab} onClick={() => setTab('apps')}>
          Applications
        </button>
        {hubRosterEnabled ? (
          <button type="button" style={tab === 'roster' ? styles.tabOn : styles.tab} onClick={() => setTab('roster')}>
            Workforce
          </button>
        ) : null}
        <button type="button" style={tab === 'jobs' ? styles.tabOn : styles.tab} onClick={() => setTab('jobs')}>
          Open jobs
        </button>
      </div>

      {tab === 'roster' && hubRosterEnabled && hubTownId ? (
        <HubWorkforceRoster token={token} townId={hubTownId} />
      ) : null}

      {tab === 'apps' ? (
        <>
          {!hubCanApprove ? (
            <p style={styles.hint}>
              App admin has not enabled hub approval. You can still see town applications; only app admin can act.
            </p>
          ) : null}
          {pending.length === 0 ? <p style={styles.hint}>No pending applications.</p> : null}
          <div style={styles.list}>
            {pending.map((row) => (
              <Card key={row.id} padding="sm" style={styles.card}>
                <div style={styles.rowHead}>
                  <strong>{row.displayName}</strong>
                  <span style={styles.pill}>{row.appliedVia === 'SELF' ? 'Self-applied' : 'Admin'}</span>
                </div>
                <div style={styles.meta}>
                  {row.phone ?? '—'} · {(row.skills ?? []).map((code) => SKILL_LABEL[code] ?? code).join(', ') || 'No skills'}
                </div>
                <div style={styles.kyc}>
                  Aadhaar {formatAadhaar(row.aadhaarNumber) || row.aadhaarMasked || '—'}
                </div>
                {row.upiPhone || row.bankAccount || row.bankAccountMasked ? (
                  <div style={styles.meta}>
                    {row.upiPhone
                      ? `UPI ${row.upiPhone}${(row.upiApps ?? []).length ? ` · ${(row.upiApps ?? []).map((code) => UPI_LABEL[code] ?? code).join(', ')}` : ''}`
                      : null}
                    {row.upiPhone && (row.bankAccount || row.bankAccountMasked) ? ' · ' : null}
                    {row.bankAccount || row.bankAccountMasked
                      ? `Bank ${row.bankAccount || row.bankAccountMasked}${row.ifsc ? ` · ${row.ifsc}` : ''}`
                      : null}
                  </div>
                ) : (
                  <div style={styles.meta}>No payout details</div>
                )}
                {row.addressText ? <div style={styles.meta}>{row.addressText}</div> : null}
                {hubCanApprove ? (
                  rejectId === row.id ? (
                    <div style={styles.rejectBox}>
                      <TextField
                        label="Reject comment"
                        value={rejectComment}
                        onChange={(e) => setRejectComment(e.target.value)}
                      />
                      <div style={styles.actions}>
                        <Button type="button" size="sm" variant="danger" disabled={busyId === row.id} onClick={() => void reject(row)}>
                          Confirm reject
                        </Button>
                        <Button type="button" size="sm" variant="secondary" onClick={() => setRejectId(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div style={styles.actions}>
                      <Button type="button" size="sm" disabled={busyId === row.id} onClick={() => void approve(row)}>
                        Approve
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busyId === row.id}
                        onClick={() => {
                          setRejectId(row.id);
                          setRejectComment('');
                        }}
                      >
                        Reject with comment
                      </Button>
                    </div>
                  )
                ) : null}
              </Card>
            ))}
          </div>
          {approved.length > 0 ? (
            <p style={styles.hint}>
              Approved: {approved.map((r) => `${r.displayName}${r.onlineStatus ? ' (online)' : ''}`).join(', ')}
            </p>
          ) : null}
        </>
      ) : (
        <>
          {jobs.length === 0 ? <p style={styles.hint}>No bookings waiting for a helper.</p> : null}
          <div style={styles.list}>
            {jobs.map((job) => (
              <Card key={job.id} padding="sm" style={styles.card}>
                <div style={styles.rowHead}>
                  <strong>{job.orderNumber}</strong>
                  <span style={styles.pill}>{job.statusLabel || 'Finding technician'}</span>
                </div>
                <div style={styles.jobName}>{job.subJobName}</div>
                <div style={styles.meta}>{slotLabel(job)}</div>
                <div style={styles.pay}>
                  Work {money(job.visitOrFixedAmount)} · Helper net {money(job.technicianLabourNet)} after commission
                </div>
                {assignFor?.id === job.id ? (
                  <div style={styles.list}>
                    {approved.length === 0 ? (
                      <p style={styles.hint}>No approved technicians in this town.</p>
                    ) : (
                      approved.map((tech) => (
                        <button
                          key={tech.id}
                          type="button"
                          style={styles.assignBtn}
                          disabled={busyId === job.id}
                          onClick={() => void assign(job, tech)}
                        >
                          Assign {tech.displayName}
                          {tech.onlineStatus ? ' · online' : ''}
                        </button>
                      ))
                    )}
                    <Button type="button" size="sm" variant="secondary" onClick={() => setAssignFor(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button type="button" size="sm" onClick={() => setAssignFor(job)}>
                    Assign helper
                  </Button>
                )}
              </Card>
            ))}
          </div>
        </>
      )}
    </HubShell>
  );
}

const styles: Record<string, CSSProperties> = {
  kpis: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.45rem 0.85rem',
    fontSize: '0.8rem',
    fontWeight: 700,
    marginBottom: '0.45rem',
  },
  tabs: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', marginBottom: '0.5rem' },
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
  hint: { margin: '0 0 0.4rem', fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 650 },
  list: { display: 'grid', gap: '0.4rem' },
  card: { display: 'grid', gap: '0.22rem' },
  rowHead: { display: 'flex', justifyContent: 'space-between', gap: '0.4rem', alignItems: 'center' },
  jobName: { fontWeight: 800, fontSize: '0.9rem' },
  meta: { fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 650 },
  kyc: { fontSize: '0.8rem', fontWeight: 800 },
  pill: {
    fontSize: '0.68rem',
    fontWeight: 800,
    padding: '0.15rem 0.4rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg))',
  },
  pay: { fontSize: '0.8rem', fontWeight: 700 },
  actions: { display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.2rem' },
  rejectBox: { display: 'grid', gap: '0.35rem' },
  assignBtn: {
    textAlign: 'left',
    minHeight: 40,
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    fontWeight: 750,
    cursor: 'pointer',
    padding: '0.4rem 0.6rem',
  },
};
