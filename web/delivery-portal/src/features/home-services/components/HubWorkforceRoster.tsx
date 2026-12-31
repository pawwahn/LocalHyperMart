import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Banner, Button, LoadingBlock } from '@/shared/ui';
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
  listTownTechnicians,
  type HomeServiceWorkforceMetrics,
  type TechnicianProfile,
} from '../api/technicianApi';

type Props = {
  token: string;
  townId: string;
};

const SKILL_LABEL: Record<string, string> = Object.fromEntries(
  HOME_SERVICE_SKILLS.map((s) => [s.code, s.label]),
);

export function HubWorkforceRoster({ token, townId }: Props) {
  const initialRange = rangeForReportPreset(DEFAULT_REPORT_DATE_PRESET);
  const [preset, setPreset] = useState<ReportDatePreset>(DEFAULT_REPORT_DATE_PRESET);
  const [fromYmd, setFromYmd] = useState(initialRange.from);
  const [toYmd, setToYmd] = useState(initialRange.to);
  const [rows, setRows] = useState<TechnicianProfile[]>([]);
  const [metrics, setMetrics] = useState<HomeServiceWorkforceMetrics | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const metricsByUser = useMemo(() => {
    const map = new Map<string, HomeServiceWorkforceMetrics['rows'][number]>();
    for (const row of metrics?.rows ?? []) {
      map.set(row.technicianUserId, row);
    }
    return map;
  }, [metrics]);

  const load = useCallback(async () => {
    if (!token || !townId) return;
    setLoading(true);
    setError(null);
    try {
      const [techs, stats] = await Promise.all([
        listTownTechnicians(token, townId),
        fetchHomeServiceWorkforceMetrics(token, { townId, from: fromYmd, to: toYmd }),
      ]);
      setRows(techs);
      setMetrics(stats);
    } catch (e) {
      setRows([]);
      setMetrics(null);
      setError(e instanceof Error ? e.message : 'Could not load roster');
    } finally {
      setLoading(false);
    }
  }, [token, townId, fromYmd, toYmd]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (row.approvalStatus !== 'APPROVED') return false;
      if (!q) return true;
      const skills = (row.skills ?? []).map((s) => SKILL_LABEL[s] ?? s).join(' ');
      return `${row.displayName} ${row.phone ?? ''} ${skills}`.toLowerCase().includes(q);
    });
  }, [rows, query]);

  const accepting = rows.filter((r) => r.approvalStatus === 'APPROVED' && r.onlineStatus).length;

  return (
    <div style={styles.wrap}>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <p style={styles.hint}>
        Helpers switch <strong>Accepting jobs</strong> on the technician desk when they can take visits. Job counts are
        completed orders in the selected range.
      </p>
      <div style={styles.kpis}>
        <span>
          Approved <b>{rows.filter((r) => r.approvalStatus === 'APPROVED').length}</b>
        </span>
        <span>
          Accepting now <b>{accepting}</b>
        </span>
        <span>
          Jobs done <b>{metrics?.summary.completedInRange ?? 0}</b>
        </span>
      </div>
      <DateRangePresetBar
        preset={preset}
        from={fromYmd}
        to={toYmd}
        onPresetChange={(next: ReportDatePreset) => applyReportDatePreset(next, setPreset, setFromYmd, setToYmd)}
        onFromChange={setFromYmd}
        onToChange={setToYmd}
        ariaLabel="Job metrics range"
        dense
      />
      <div style={styles.toolbar}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name or mobile"
          style={styles.search}
        />
        <Button type="button" size="sm" variant="secondary" onClick={() => void load()}>
          Refresh
        </Button>
      </div>
      {loading ? <LoadingBlock variant="panel" /> : null}
      {!loading && visible.length === 0 ? <p style={styles.hint}>No approved helpers in this town.</p> : null}
      <div style={styles.list}>
        {visible.map((row) => {
          const stats = metricsByUser.get(row.userId);
          return (
            <div key={row.id} style={styles.card}>
              <div style={styles.head}>
                <strong>{row.displayName}</strong>
                <span style={row.onlineStatus ? styles.pillOn : styles.pillOff}>
                  {row.onlineStatus ? 'Accepting jobs' : 'Unavailable'}
                </span>
              </div>
              <div style={styles.meta}>
                {row.phone ? (
                  <a href={`tel:${row.phone}`} style={styles.phone}>
                    {row.phone}
                  </a>
                ) : (
                  '—'
                )}{' '}
                · {(row.skills ?? []).map((code) => SKILL_LABEL[code] ?? code).join(', ') || 'No skills'}
              </div>
              <div style={styles.stats}>
                <span>
                  Range jobs <b>{stats?.completedInRange ?? 0}</b>
                </span>
                <span>
                  InstaAssist <b>{stats?.instaAssistCompletedInRange ?? 0}</b>
                </span>
                <span>
                  Appliance <b>{stats?.applianceCompletedInRange ?? 0}</b>
                </span>
                <span>
                  All time <b>{stats?.lifetimeCompleted ?? 0}</b>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  wrap: { display: 'grid', gap: '0.4rem' },
  hint: { margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 650 },
  kpis: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.5rem 1rem',
    fontSize: '0.8rem',
    fontWeight: 700,
  },
  toolbar: { display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' },
  search: {
    flex: '1 1 12rem',
    minHeight: 40,
    borderRadius: 10,
    border: '1px solid var(--border)',
    padding: '0.35rem 0.55rem',
    font: 'inherit',
  },
  list: { display: 'grid', gap: '0.35rem' },
  card: {
    border: '1px solid var(--border)',
    borderRadius: 10,
    padding: '0.45rem 0.55rem',
    background: 'var(--bg-elevated)',
    display: 'grid',
    gap: '0.22rem',
  },
  head: { display: 'flex', justifyContent: 'space-between', gap: '0.4rem', alignItems: 'center' },
  meta: { fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 650 },
  phone: { color: 'var(--accent-hover)', fontWeight: 800, textDecoration: 'none' },
  stats: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.35rem 0.75rem',
    fontSize: '0.75rem',
    fontWeight: 650,
  },
  pillOn: {
    fontSize: '0.68rem',
    fontWeight: 800,
    padding: '0.12rem 0.4rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, var(--success) 16%, var(--bg))',
    color: 'var(--success)',
  },
  pillOff: {
    fontSize: '0.68rem',
    fontWeight: 800,
    padding: '0.12rem 0.4rem',
    borderRadius: 999,
    background: 'var(--bg-muted)',
    color: 'var(--text-muted)',
  },
};