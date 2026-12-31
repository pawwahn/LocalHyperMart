import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/shared/ui';
import { fetchTechStats, type TechPerformanceStats } from '../api/technicianApi';
import {
  addDaysIso,
  formatInr,
  groupActivityByOrder,
  monthStartIstIso,
  todayIstIso,
} from '../lib/technicianPerformance';
import '../technicianPerformance.css';

type Preset = 'month' | '7d' | '30d' | 'custom';

function presetRange(preset: Preset, today: string): { from: string; to: string } {
  switch (preset) {
    case '7d':
      return { from: addDaysIso(today, -6), to: today };
    case '30d':
      return { from: addDaysIso(today, -29), to: today };
    case 'month':
      return { from: monthStartIstIso(today), to: today };
    default:
      return { from: monthStartIstIso(today), to: today };
  }
}

export function TechnicianPerformancePanel({
  token,
  refreshKey,
}: {
  token: string;
  refreshKey?: number;
}) {
  const today = useMemo(() => todayIstIso(), []);
  const [preset, setPreset] = useState<Preset>('month');
  const [from, setFrom] = useState(() => monthStartIstIso(today));
  const [to, setTo] = useState(today);
  const [stats, setStats] = useState<TechPerformanceStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTechStats(token, { from, to });
      setStats(data);
    } catch (err) {
      setStats(null);
      setError(err instanceof Error ? err.message : 'Could not load performance');
    } finally {
      setLoading(false);
    }
  }, [token, from, to]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const orderCount = useMemo(
    () => (stats?.activity?.length ? groupActivityByOrder(stats.activity).length : 0),
    [stats?.activity],
  );

  function applyPreset(next: Preset) {
    setPreset(next);
    if (next === 'custom') return;
    const range = presetRange(next, today);
    setFrom(range.from);
    setTo(range.to);
  }

  return (
    <section className="tech-perf" aria-label="Performance for selected dates">
      <div className="tech-perf__head">
        <div>
          <div className="tech-perf__title">Performance</div>
          <div className="tech-perf__earn">{stats ? formatInr(stats.earningsInRange) : '—'}</div>
          <div className="tech-perf__earn-hint">
            Earned in range · lifetime {stats ? formatInr(stats.earningsLifetime) : '—'}
          </div>
        </div>
        <div className="tech-perf__range">
          <div className="tech-perf__presets">
            {(
              [
                ['month', 'This month'],
                ['7d', '7 days'],
                ['30d', '30 days'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`tech-perf__preset${preset === id ? ' tech-perf__preset--on' : ''}`}
                onClick={() => applyPreset(id)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className={`tech-perf__preset${preset === 'custom' ? ' tech-perf__preset--on' : ''}`}
              onClick={() => setPreset('custom')}
            >
              Custom
            </button>
          </div>
          <label>
            <span className="sr-only">From</span>
            <input
              type="date"
              value={from}
              max={to}
              onChange={(e) => {
                setPreset('custom');
                setFrom(e.target.value);
              }}
            />
          </label>
          <span aria-hidden>–</span>
          <label>
            <span className="sr-only">To</span>
            <input
              type="date"
              value={to}
              min={from}
              max={today}
              onChange={(e) => {
                setPreset('custom');
                setTo(e.target.value);
              }}
            />
          </label>
          <Button type="button" size="sm" disabled={loading} onClick={() => void load()}>
            {loading ? '…' : 'Apply'}
          </Button>
        </div>
      </div>

      {error ? <p className="tech-perf__err">{error}</p> : null}

      {stats ? (
        <>
          <div className="tech-perf__grid">
            <StatCell label="Received" value={stats.invitesReceived} />
            <StatCell label="Accepted" value={stats.invitesAccepted} />
            <StatCell label="Declined" value={stats.invitesDeclined} />
            <StatCell label="Ignored" value={stats.invitesIgnored} />
            <StatCell label="Missed" value={stats.invitesMissed} />
            <StatCell label="Accept %" value={stats.inviteAcceptRatePercent} suffix="%" />
          </div>
          <div className="tech-perf__grid" style={{ marginTop: 0 }}>
            <StatCell label="Jobs done" value={stats.jobsCompleted} />
            <StatCell label="Not attended" value={stats.jobsNotAttended ?? 0} />
            <StatCell label="Active now" value={stats.jobsActive} />
          </div>

          <div className="tech-perf__activity-row">
            <div>
              <div className="tech-perf__detail-title">Orders in this period</div>
              <p className="tech-perf__activity-hint">
                {orderCount > 0
                  ? `${orderCount} order${orderCount === 1 ? '' : 's'} · tap for timeline`
                  : 'No invites or completed jobs in these dates.'}
              </p>
            </div>
            <Link
              className="tech-perf__activity-link"
              to={`/tech/activity?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`}
            >
              View activity
            </Link>
          </div>
        </>
      ) : null}
    </section>
  );
}

function StatCell({
  label,
  value,
  suffix,
}: {
  label: string;
  value: number;
  suffix?: string;
}) {
  return (
    <div className="tech-perf__cell">
      <strong>
        {value}
        {suffix ?? ''}
      </strong>
      <span>{label}</span>
    </div>
  );
}