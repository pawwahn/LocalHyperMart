import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Banner, Button, ConfirmDialog } from '@/shared/ui';
import { listTowns, type TownVm } from '@/features/towns/api/townsApi';
import {
  HOME_SERVICE_SKILLS,
  UPI_APPS,
  listServiceTechnicians,
  moderateServiceTechnician,
  updateServiceTechnician,
  type HomeServiceSkillCode,
  type ServiceTechnicianProfile,
} from '../api/homeServicesApi';
import './TechnicianAdminPanel.css';

type Props = { token: string };
type RosterFilter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'ONLINE' | 'OFFLINE';

const SKILL_LABEL: Record<string, string> = Object.fromEntries(
  HOME_SERVICE_SKILLS.map((s) => [s.code, s.label]),
);

const UPI_LABEL: Record<string, string> = Object.fromEntries(UPI_APPS.map((s) => [s.code, s.label]));

function formatAadhaar(raw?: string | null) {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length !== 12) return raw?.trim() || '';
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
}

function payoutLine(row: ServiceTechnicianProfile) {
  const bits: string[] = [];
  if (row.upiPhone) {
    const apps = (row.upiApps ?? []).map((code) => UPI_LABEL[code] ?? code).join(', ');
    bits.push(apps ? `UPI ${row.upiPhone} · ${apps}` : `UPI ${row.upiPhone}`);
  }
  const bank = row.bankAccount || row.bankAccountMasked;
  if (bank) {
    bits.push(row.ifsc ? `Bank ${bank} · ${row.ifsc}` : `Bank ${bank}`);
  }
  return bits.join(' · ');
}

const FILTERS: { id: RosterFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'ONLINE', label: 'Online' },
  { id: 'OFFLINE', label: 'Offline' },
  { id: 'REJECTED', label: 'Rejected' },
];

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

function shortTown(name: string) {
  return name.replace(/\s*\(.*\)\s*$/, '').replace(/,\s*Andhra Pradesh$/i, '').trim() || name;
}

function matchesFilter(row: ServiceTechnicianProfile, filter: RosterFilter) {
  if (filter === 'ALL') return true;
  if (filter === 'ONLINE') return row.onlineStatus;
  if (filter === 'OFFLINE') return row.approvalStatus === 'APPROVED' && !row.onlineStatus;
  return row.approvalStatus === filter;
}

function nextStep(row: ServiceTechnicianProfile) {
  if (row.approvalStatus === 'PENDING') {
    return row.appliedVia === 'SELF' ? 'Self-applied — approve or reject with a comment' : 'Approve to allow job invites';
  }
  if (row.approvalStatus === 'REJECTED') return row.rejectionReason || 'Rejected — re-approve if they should work';
  if (row.rejectionReason) return row.rejectionReason;
  if (!row.onlineStatus) return 'Ask them to re-login, then go online';
  return 'Ready for invites';
}

export function TechnicianAdminPanel({ token }: Props) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [filterTownId, setFilterTownId] = useState('');
  const [rows, setRows] = useState<ServiceTechnicianProfile[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<RosterFilter>('ALL');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rejectRow, setRejectRow] = useState<ServiceTechnicianProfile | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [editRow, setEditRow] = useState<ServiceTechnicianProfile | null>(null);
  const [editSkills, setEditSkills] = useState<HomeServiceSkillCode[]>([]);

  const townName = useMemo(() => {
    const map = new Map(towns.map((t) => [t.id, shortTown(t.displayName)]));
    return (id: string) => map.get(id) ?? id;
  }, [towns]);

  const counts = useMemo(() => {
    const scoped = filterTownId ? rows.filter((r) => r.townId === filterTownId) : rows;
    return {
      ALL: scoped.length,
      PENDING: scoped.filter((r) => r.approvalStatus === 'PENDING').length,
      APPROVED: scoped.filter((r) => r.approvalStatus === 'APPROVED').length,
      REJECTED: scoped.filter((r) => r.approvalStatus === 'REJECTED').length,
      ONLINE: scoped.filter((r) => r.onlineStatus).length,
      OFFLINE: scoped.filter((r) => r.approvalStatus === 'APPROVED' && !r.onlineStatus).length,
    };
  }, [rows, filterTownId]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (filterTownId && row.townId !== filterTownId) return false;
      if (!matchesFilter(row, filter)) return false;
      if (!q) return true;
      const skillHay = (row.skills ?? []).map((s) => `${s} ${SKILL_LABEL[s] ?? ''}`).join(' ');
      const hay = `${row.displayName} ${row.phone ?? ''} ${townName(row.townId)} ${skillHay} ${row.aadhaarNumber ?? ''} ${row.bankAccount ?? ''} ${row.upiPhone ?? ''} ${row.addressText ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rows, filterTownId, filter, query, townName]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setRows(await listServiceTechnicians(token));
    } catch (e) {
      setRows([]);
      setError(e instanceof Error ? e.message : 'Could not load technicians');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    void listTowns(token)
      .then((list) => {
        setTowns(list);
        const nrt = list.find((t) => /narsaraopet/i.test(t.displayName)) ?? list[0];
        if (nrt) setFilterTownId((prev) => prev || nrt.id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load towns'));
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const registered = searchParams.get('registered');
    if (!registered) return;
    setNotice(`${registered} registered. Approve them before job invites.`);
    setFilter('PENDING');
    setSearchParams({ tab: 'technicians' }, { replace: true });
  }, [searchParams, setSearchParams]);

  async function approve(row: ServiceTechnicianProfile) {
    if (!token) return;
    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      await moderateServiceTechnician(token, row.id, 'APPROVED');
      setNotice(`${row.displayName} approved. They must re-login, then go online to receive jobs.`);
      setFilter('APPROVED');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmReject() {
    if (!token || !rejectRow) return;
    const reason = rejectReason.trim();
    if (!reason) return;
    setBusyId(rejectRow.id);
    setError(null);
    setNotice(null);
    try {
      await moderateServiceTechnician(token, rejectRow.id, 'REJECTED', reason);
      setNotice(`${rejectRow.displayName} rejected.`);
      setRejectRow(null);
      setRejectReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="hs-tech">
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}

      <div className="hs-tech-roster-bar">
        <p className="hs-tech-roster-copy">
          Helpers can self-register from the delivery login. Approve or reject here. Hub can act only when that toggle is on in Settings.
        </p>
        <Link className="hs-tech-reg-cta" to="/home-services/technicians/register">
          Register technician
        </Link>
      </div>

      <div className="hs-tech-kpis" role="tablist" aria-label="Technician status">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="hs-tech-kpi"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
            <strong>{counts[item.id]}</strong>
          </button>
        ))}
      </div>

      <section className="hs-tech-card hs-tech-roster">
        <h2>Roster</h2>
        <div className="hs-tech-toolbar">
          <label className="hs-tech-field">
            Search
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name, phone, Aadhaar, skill"
            />
          </label>
          <label className="hs-tech-field">
            Town
            <select value={filterTownId} onChange={(e) => setFilterTownId(e.target.value)}>
              <option value="">All towns</option>
              {towns.map((t) => (
                <option key={t.id} value={t.id}>
                  {shortTown(t.displayName)}
                </option>
              ))}
            </select>
          </label>
          <Button type="button" size="sm" variant="secondary" onClick={() => void load()} style={{ minHeight: 36 }}>
            Refresh
          </Button>
        </div>

        {loading ? <p className="hs-tech-empty">Loading technicians…</p> : null}
        {!loading && visible.length === 0 ? (
          <p className="hs-tech-empty">
            No technicians match this view.{' '}
            <Link to="/home-services/technicians/register">Register one</Link>
          </p>
        ) : null}
        {!loading && visible.length > 0 ? (
          <div className="hs-tech-table-wrap">
            <table className="hs-tech-table">
              <thead>
                <tr>
                  <th>Technician</th>
                  <th>Town</th>
                  <th>Skills</th>
                  <th>Status</th>
                  <th>Online</th>
                  <th>Next step</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <div className="hs-tech-person">
                        <span className="hs-tech-avatar">{initials(row.displayName)}</span>
                        <div>
                          <div className="hs-tech-name">{row.displayName}</div>
                          <div className="hs-tech-sub">
                            {row.phone ?? '—'}
                            {row.appliedVia === 'SELF' ? ' · Self-applied' : ''}
                            {row.lastModeratedByRole ? ` · last by ${row.lastModeratedByRole}` : ''}
                          </div>
                          <div className="hs-tech-kyc">
                            Aadhaar {formatAadhaar(row.aadhaarNumber) || row.aadhaarMasked || '—'}
                            {payoutLine(row) ? ` · ${payoutLine(row)}` : ''}
                            {row.addressText ? ` · ${row.addressText}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>{townName(row.townId)}</td>
                    <td>
                      {(row.skills ?? []).map((skill) => (
                        <span key={skill} className="hs-tech-skill-mini">
                          {SKILL_LABEL[skill] ?? skill}
                        </span>
                      ))}
                    </td>
                    <td>
                      <span
                        className={`hs-tech-chip ${
                          row.approvalStatus === 'APPROVED' ? 'ok' : row.approvalStatus === 'REJECTED' ? 'bad' : 'wait'
                        }`}
                      >
                        {row.approvalStatus === 'PENDING' ? 'Pending' : row.approvalStatus === 'APPROVED' ? 'Approved' : 'Rejected'}
                      </span>
                    </td>
                    <td>
                      <span className={`hs-tech-chip ${row.onlineStatus ? 'on' : 'off'}`}>
                        {row.onlineStatus ? 'Online' : 'Offline'}
                      </span>
                    </td>
                    <td className="hs-tech-next">{nextStep(row)}</td>
                    <td>
                      <div className="hs-tech-actions">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={busyId === row.id}
                          onClick={() => {
                            setEditRow(row);
                            setEditSkills((row.skills ?? []).filter((s): s is HomeServiceSkillCode =>
                              HOME_SERVICE_SKILLS.some((item) => item.code === s),
                            ));
                          }}
                        >
                          Skills
                        </Button>
                        {row.approvalStatus !== 'APPROVED' ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyId === row.id}
                            onClick={() => void approve(row)}
                          >
                            Approve
                          </Button>
                        ) : null}
                        {row.approvalStatus !== 'REJECTED' ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            disabled={busyId === row.id}
                            onClick={() => {
                              setRejectRow(row);
                              setRejectReason('');
                            }}
                          >
                            Reject
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <ConfirmDialog
        open={Boolean(editRow)}
        title={editRow ? `Skillset · ${editRow.displayName}` : 'Skillset'}
        description={
          <div className="hs-tech-skills" role="group" aria-label="Edit skillset">
            {HOME_SERVICE_SKILLS.map((s) => (
              <button
                key={s.code}
                type="button"
                className="hs-tech-skill"
                aria-pressed={editSkills.includes(s.code)}
                onClick={() =>
                  setEditSkills((prev) => (prev.includes(s.code) ? prev.filter((c) => c !== s.code) : [...prev, s.code]))
                }
              >
                {s.label}
              </button>
            ))}
          </div>
        }
        confirmLabel="Save skills"
        danger={false}
        busy={Boolean(busyId)}
        confirmDisabled={editSkills.length === 0}
        onConfirm={() => {
          if (!token || !editRow || editSkills.length === 0) return;
          setBusyId(editRow.id);
          setError(null);
          void updateServiceTechnician(token, editRow.id, { skills: editSkills })
            .then(async () => {
              setNotice(`${editRow.displayName} skillset updated.`);
              setEditRow(null);
              await load();
            })
            .catch((err) => setError(err instanceof Error ? err.message : 'Could not update skills'))
            .finally(() => setBusyId(null));
        }}
        onClose={() => setEditRow(null)}
      />

      <ConfirmDialog
        open={Boolean(rejectRow)}
        title={rejectRow ? `Reject ${rejectRow.displayName}?` : 'Reject technician'}
        description={
          <div className="hs-tech-reject">
            <span>They will stop getting job invites.</span>
            <input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Reason"
              autoFocus
            />
          </div>
        }
        confirmLabel="Reject"
        danger
        busy={Boolean(busyId)}
        confirmDisabled={!rejectReason.trim()}
        onConfirm={() => void confirmReject()}
        onClose={() => {
          setRejectRow(null);
          setRejectReason('');
        }}
      />
    </div>
  );
}
