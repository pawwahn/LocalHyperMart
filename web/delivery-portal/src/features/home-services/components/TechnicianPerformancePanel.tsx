import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/shared/ui';
import { fetchTechStats, type TechPerformanceStats } from '../api/technicianApi';
import {
  activityLabel,
  addDaysIso,
  formatInr,
  formatIstDateTime,
  monthStartIstIso,
  todayIstIso,
  type TechActivityKind,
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

function kindClass(kind: TechActivityKind): string {
  if (kind === 'EARNED') return 'tech-perf__kind--earn';
  if (kind === 'MISSED' || kind === 'IGNORED') return 'tech-perf__kind--miss';
  return '';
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
            <StatCell label="Active now" value={stats.jobsActive} />
          </div>

          <div className="tech-perf__detail-title">Details in this period</div>
          {!stats.activity?.length ? (
            <p className="tech-perf__empty">No invites or completed jobs in these dates.</p>
          ) : (
            <div className="tech-perf__table-wrap">
              <table className="tech-perf__table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>What</th>
                    <th>Order</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.activity.map((row, i) => (
                    <tr key={`${row.at}-${row.kind}-${i}`}>
                      <td>{formatIstDateTime(row.at)}</td>
                      <td className={kindClass(row.kind as TechActivityKind)}>
                        {activityLabel(row.kind as TechActivityKind)}
                        {row.detail ? ` · ${row.detail}` : ''}
                      </td>
                      <td>{row.orderNumber}</td>
                      <td>{row.kind === 'EARNED' ? formatInr(row.amount) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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