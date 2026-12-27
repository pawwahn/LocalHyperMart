import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Banner, Button } from '@/shared/ui';
import { TechnicianProfileEditDialog } from './TechnicianProfileEditDialog';
import { listTowns, type TownVm } from '@/features/towns/api/townsApi';
import {
  DEFAULT_REPORT_DATE_PRESET,
  applyReportDatePreset,
  rangeForReportPreset,
  type ReportDatePreset,
} from '@hlm-dates/istReportPresets';
import { DateRangePresetBar } from '@hlm-dates/DateRangePresetBar';
import {
  HOME_SERVICE_SKILLS,
  fetchHomeServiceWorkforceMetrics,
  listServiceTechnicians,
  type HomeServiceWorkforceMetrics,
  type ServiceTechnicianProfile,
} from '../api/homeServicesApi';
import '../components/TechnicianAdminPanel.css';
import './TechnicianRosterPanel.css';

type Props = {
  token: string;
  /** Hub view: town is fixed and town picker hidden. */
  hubTownId?: string;
  initialTownId?: string;
};

type KindFilter = 'ALL' | 'INSTA_ASSIST' | 'APPLIANCE';
type DeskFilter = 'ALL' | 'ACCEPTING' | 'UNAVAILABLE';
type AccountFilter = 'ALL' | 'APPROVED' | 'PENDING' | 'REJECTED';

const SKILL_LABEL: Record<string, string> = Object.fromEntries(
  HOME_SERVICE_SKILLS.map((s) => [s.code, s.label]),
);

/** Roster table: short labels keep role cells on one line. */
const SKILL_ROSTER_SHORT: Record<string, string> = {
  INSTA_ASSIST: 'Insta',
  WASHING_MACHINE: 'WM',
};

function skillRosterLabel(code: string) {
  const key = code.toUpperCase();
  return SKILL_ROSTER_SHORT[key] ?? SKILL_LABEL[key] ?? code;
}

function rolesSummary(skills: string[]) {
  return (skills ?? []).map(skillRosterLabel).join(' · ');
}

function rolesTitle(skills: string[]) {
  return (skills ?? []).map((s) => SKILL_LABEL[s.toUpperCase()] ?? s).join(', ');
}

function shortTown(name: string) {
  return name.replace(/\s*\(.*\)\s*$/, '').replace(/,\s*Andhra Pradesh$/i, '').trim() || name;
}

function hasInstaAssist(skills: string[]) {
  return skills.some((s) => s.toUpperCase() === 'INSTA_ASSIST');
}

function hasAppliance(skills: string[]) {
  return skills.some((s) => s.toUpperCase() !== 'INSTA_ASSIST');
}

function matchesKind(row: ServiceTechnicianProfile, kind: KindFilter) {
  if (kind === 'ALL') return true;
  if (kind === 'INSTA_ASSIST') return hasInstaAssist(row.skills ?? []);
  return hasAppliance(row.skills ?? []);
}

function deskLabel(row: ServiceTechnicianProfile) {
  if (row.approvalStatus !== 'APPROVED') return '—';
  return row.onlineStatus ? 'On desk' : 'Off desk';
}

function deskTitle(row: ServiceTechnicianProfile) {
  if (row.approvalStatus !== 'APPROVED') return undefined;
  return row.onlineStatus ? 'Accepting jobs on technician desk' : 'Unavailable today';
}

export function TechnicianRosterPanel({ token, hubTownId, initialTownId }: Props) {
  const hubMode = Boolean(hubTownId);
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [townId, setTownId] = useState(hubTownId ?? '');
  const [rows, setRows] = useState<ServiceTechnicianProfile[]>([]);
  const [metrics, setMetrics] = useState<HomeServiceWorkforceMetrics | null>(null);
  const initialRange = rangeForReportPreset(DEFAULT_REPORT_DATE_PRESET);
  const [preset, setPreset] = useState<ReportDatePreset>(DEFAULT_REPORT_DATE_PRESET);
  const [fromYmd, setFromYmd] = useState(initialRange.from);
  const [toYmd, setToYmd] = useState(initialRange.to);
  const [kind, setKind] = useState<KindFilter>('ALL');
  const [desk, setDesk] = useState<DeskFilter>('ALL');
  const [account, setAccount] = useState<AccountFilter>('APPROVED');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editRow, setEditRow] = useState<ServiceTechnicianProfile | null>(null);

  const metricsByUser = useMemo(() => {
    const map = new Map<string, HomeServiceWorkforceMetrics['rows'][number]>();
    for (const row of metrics?.rows ?? []) {
      map.set(row.technicianUserId, row);
    }
    return map;
  }, [metrics]);

  const townName = useMemo(() => {
    const map = new Map(towns.map((t) => [t.id, shortTown(t.displayName)]));
    return (id: string) => map.get(id) ?? id;
  }, [towns]);

  const load = useCallback(async () => {
    if (!token || !townId) return;
    setLoading(true);
    setError(null);
    try {
      const [techs, stats] = await Promise.all([
        listServiceTechnicians(token, townId),
        fetchHomeServiceWorkforceMetrics(token, {
          townId,
          from: fromYmd,
          to: toYmd,
        }),
      ]);
      setRows(techs);
      setMetrics(stats);
    } catch (e) {
      setRows([]);
      setMetrics(null);
      setError(e instanceof Error ? e.message : 'Could not load workforce roster');
    } finally {
      setLoading(false);
    }
  }, [token, townId, fromYmd, toYmd]);

  useEffect(() => {
    if (!token || hubMode) return;
    void listTowns(token)
      .then((list) => {
        setTowns(list);
        setTownId((prev) => prev || initialTownId || list[0]?.id || '');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load towns'));
  }, [token, hubMode, initialTownId]);

  useEffect(() => {
    if (hubTownId) setTownId(hubTownId);
  }, [hubTownId]);

  useEffect(() => {
    if (!hubMode && initialTownId) setTownId(initialTownId);
  }, [hubMode, initialTownId]);

  useEffect(() => {
    void load();
  }, [load]);

  const kpis = useMemo(() => {
    const scoped = rows.filter((r) => r.townId === townId || !townId);
    return {
      registered: scoped.length,
      approved: scoped.filter((r) => r.approvalStatus === 'APPROVED').length,
      accepting: scoped.filter((r) => r.approvalStatus === 'APPROVED' && r.onlineStatus).length,
      completed: metrics?.summary.completedInRange ?? 0,
      insta: metrics?.summary.instaAssistCompletedInRange ?? 0,
      appliance: metrics?.summary.applianceCompletedInRange ?? 0,
    };
  }, [rows, townId, metrics]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (townId && row.townId !== townId) return false;
      if (!matchesKind(row, kind)) return false;
      if (account !== 'ALL' && row.approvalStatus !== account) return false;
      if (desk === 'ACCEPTING' && !(row.approvalStatus === 'APPROVED' && row.onlineStatus)) return false;
      if (desk === 'UNAVAILABLE' && !(row.approvalStatus === 'APPROVED' && !row.onlineStatus)) return false;
      if (!q) return true;
      const skillHay = (row.skills ?? []).map((s) => `${s} ${SKILL_LABEL[s] ?? ''}`).join(' ');
      const hay = `${row.displayName} ${row.phone ?? ''} ${skillHay}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rows, townId, kind, account, desk, query]);

  return (
    <div className="hs-roster">
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}

      <p className="hs-tech-roster-copy">
        Approved helpers turn <strong>Accepting jobs</strong> on from their technician desk when they can take visits;
        they switch off when unavailable that day. Job counts use completed home-service orders in the selected date
        range.
        {!hubMode ? (
          <>
            {' '}
            Let hub admins see this roster per town under{' '}
            <Link to="/towns">Towns → Settings → Services</Link>.
          </>
        ) : null}
      </p>

      <div className="hs-roster-kpis">
        <div className="hs-roster-kpi">
          <span>Registered</span>
          <strong>{kpis.registered}</strong>
        </div>
        <div className="hs-roster-kpi">
          <span>Approved</span>
          <strong>{kpis.approved}</strong>
        </div>
        <div className="hs-roster-kpi accent">
          <span>Accepting now</span>
          <strong>{kpis.accepting}</strong>
        </div>
        <div className="hs-roster-kpi">
          <span>Jobs done (range)</span>
          <strong>{kpis.completed}</strong>
        </div>
        <div className="hs-roster-kpi">
          <span>InstaAssist</span>
          <strong>{kpis.insta}</strong>
        </div>
        <div className="hs-roster-kpi">
          <span>Appliance</span>
          <strong>{kpis.appliance}</strong>
        </div>
      </div>

      <DateRangePresetBar
        preset={preset}
        from={fromYmd}
        to={toYmd}
        onPresetChange={(next: ReportDatePreset) => applyReportDatePreset(next, setPreset, setFromYmd, setToYmd)}
        onFromChange={setFromYmd}
        onToChange={setToYmd}
        ariaLabel="Completed jobs date range"
        dense
      />

      <div className="hs-roster-filters" role="group" aria-label="Roster filters">
        <label className="hs-tech-field">
          Type
          <select value={kind} onChange={(e) => setKind(e.target.value as KindFilter)}>
            <option value="ALL">All roles</option>
            <option value="INSTA_ASSIST">InstaAssist helpers</option>
            <option value="APPLIANCE">Appliance technicians</option>
          </select>
        </label>
        <label className="hs-tech-field">
          Account
          <select value={account} onChange={(e) => setAccount(e.target.value as AccountFilter)}>
            <option value="ALL">All</option>
            <option value="APPROVED">Approved</option>
            <option value="PENDING">Pending</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </label>
        <label className="hs-tech-field">
          Desk
          <select value={desk} onChange={(e) => setDesk(e.target.value as DeskFilter)}>
            <option value="ALL">All</option>
            <option value="ACCEPTING">Accepting jobs</option>
            <option value="UNAVAILABLE">Unavailable</option>
          </select>
        </label>
        {!hubMode ? (
          <label className="hs-tech-field">
            Town
            <select value={townId} onChange={(e) => setTownId(e.target.value)}>
              {towns.map((t) => (
                <option key={t.id} value={t.id}>
                  {shortTown(t.displayName)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="hs-tech-field grow">
          Search
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or mobile" />
        </label>
        <Button type="button" size="sm" variant="secondary" onClick={() => void load()} style={{ minHeight: 36 }}>
          Refresh
        </Button>
      </div>

      <section className="hs-tech-card hs-roster-table-card">
        <h2>Workforce roster</h2>
        {loading ? <p className="hs-tech-empty">Loading roster…</p> : null}
        {!loading && visible.length === 0 ? <p className="hs-tech-empty">No people match these filters.</p> : null}
        {!loading && visible.length > 0 ? (
          <div className="hs-tech-table-wrap">
            <table className="hs-tech-table hs-roster-table">
              <colgroup>
                <col className="hs-roster-col-name" />
                {!hubMode ? <col className="hs-roster-col-town" /> : null}
                <col className="hs-roster-col-phone" />
                <col className="hs-roster-col-roles" />
                <col className="hs-roster-col-status" />
                <col className="hs-roster-col-status" />
                <col className="hs-roster-col-metric" />
                <col className="hs-roster-col-metric" />
                <col className="hs-roster-col-metric" />
                <col className="hs-roster-col-metric" />
                {!hubMode ? <col className="hs-roster-col-action" /> : null}
              </colgroup>
              <thead>
                <tr>
                  <th>Name</th>
                  {!hubMode ? <th>Town</th> : null}
                  <th>Mobile</th>
                  <th>Roles</th>
                  <th>Acct</th>
                  <th>Desk</th>
                  <th className="hs-roster-th-metric" title="Completed jobs in selected date range">
                    Jobs
                  </th>
                  <th className="hs-roster-th-metric" title="InstaAssist jobs in range">
                    Insta
                  </th>
                  <th className="hs-roster-th-metric" title="Appliance jobs in range">
                    Appl
                  </th>
                  <th className="hs-roster-th-metric" title="Lifetime completed">
                    Total
                  </th>
                  {!hubMode ? <th aria-label="Actions" /> : null}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const stats = metricsByUser.get(row.userId);
                  const accountOk = row.approvalStatus === 'APPROVED';
                  const accepting = accountOk && row.onlineStatus;
                  return (
                    <tr key={row.id} className="hs-roster-row">
                      <td className="hs-roster-name" title={row.displayName}>
                        {row.displayName}
                      </td>
                      {!hubMode ? (
                        <td className="hs-roster-town" title={townName(row.townId)}>
                          {townName(row.townId)}
                        </td>
                      ) : null}
                      <td>
                        {row.phone ? (
                          <a className="hs-roster-phone" href={`tel:${row.phone}`}>
                            {row.phone}
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="hs-roster-roles" title={rolesTitle(row.skills ?? [])}>
                        <span className="hs-roster-roles-text">{rolesSummary(row.skills ?? []) || '—'}</span>
                      </td>
                      <td>
                        <span
                          className={`hs-tech-chip ${
                            accountOk ? 'ok' : row.approvalStatus === 'REJECTED' ? 'bad' : 'wait'
                          }`}
                        >
                          {row.approvalStatus === 'PENDING'
                            ? 'Pending'
                            : accountOk
                              ? 'Approved'
                              : 'Rejected'}
                        </span>
                      </td>
                      <td>
                        {accountOk ? (
                          <span
                            className={`hs-tech-chip hs-roster-desk-chip ${accepting ? 'on' : 'off'}`}
                            title={deskTitle(row)}
                          >
                            {deskLabel(row)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="hs-roster-num">{stats?.completedInRange ?? 0}</td>
                      <td className="hs-roster-num">{stats?.instaAssistCompletedInRange ?? 0}</td>
                      <td className="hs-roster-num">{stats?.applianceCompletedInRange ?? 0}</td>
                      <td className="hs-roster-num muted">{stats?.lifetimeCompleted ?? 0}</td>
                      {!hubMode ? (
                        <td className="hs-roster-action">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={busyId === row.id}
                            onClick={() => setEditRow(row)}
                          >
                            Edit
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {!hubMode ? (
        <TechnicianProfileEditDialog
          open={Boolean(editRow)}
          row={editRow}
          token={token}
          towns={towns}
          busy={Boolean(busyId)}
          onClose={() => setEditRow(null)}
          onSaved={(msg) => {
            setNotice(msg);
            void load();
          }}
          onError={setError}
          setBusy={setBusyId}
        />
      ) : null}
    </div>
  );
}