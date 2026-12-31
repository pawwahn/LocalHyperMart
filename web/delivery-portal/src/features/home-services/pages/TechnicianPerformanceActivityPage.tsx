import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TechnicianShell } from '../layout/TechnicianShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { Button } from '@/shared/ui';
import { fetchTechStats } from '../api/technicianApi';
import { TechnicianActivityOrderSheet } from '../components/TechnicianActivityOrderSheet';
import {
  addDaysIso,
  formatInr,
  formatIstDateTime,
  groupActivityByOrder,
  monthStartIstIso,
  orderOutcomeLabel,
  todayIstIso,
  type TechActivityOrderGroup,
} from '../lib/technicianPerformance';
import '../technicianPerformance.css';
import '../technicianActivity.css';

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

export function TechnicianPerformanceActivityPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [searchParams, setSearchParams] = useSearchParams();
  const today = useMemo(() => todayIstIso(), []);

  const fromParam = searchParams.get('from');
  const toParam = searchParams.get('to');
  const [preset, setPreset] = useState<Preset>('month');
  const [from, setFrom] = useState(() => fromParam || monthStartIstIso(today));
  const [to, setTo] = useState(() => toParam || today);
  const [groups, setGroups] = useState<TechActivityOrderGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<TechActivityOrderGroup | null>(null);

  const syncQuery = useCallback(
    (nextFrom: string, nextTo: string) => {
      setSearchParams({ from: nextFrom, to: nextTo }, { replace: true });
    },
    [setSearchParams],
  );

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTechStats(token, { from, to });
      setGroups(groupActivityByOrder(data.activity ?? []));
    } catch (err) {
      setGroups([]);
      setError(err instanceof Error ? err.message : 'Could not load activity');
    } finally {
      setLoading(false);
    }
  }, [token, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  function applyPreset(next: Preset) {
    setPreset(next);
    if (next === 'custom') return;
    const range = presetRange(next, today);
    setFrom(range.from);
    setTo(range.to);
    syncQuery(range.from, range.to);
  }

  function applyCustomRange() {
    syncQuery(from, to);
    void load();
  }

  return (
    <TechnicianShell title="Order activity" subtitle="Invites and earnings by order">
      <Link to="/tech" className="tech-act__back">
        ← Desk
      </Link>

      <section className="tech-perf tech-act__range-card" aria-label="Date range">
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
          <Button type="button" size="sm" disabled={loading} onClick={() => applyCustomRange()}>
            {loading ? '…' : 'Apply'}
          </Button>
        </div>
      </section>

      {error ? <p className="tech-perf__err">{error}</p> : null}

      {!loading && groups.length === 0 ? (
        <p className="tech-perf__empty">No invites or completed jobs in these dates.</p>
      ) : (
        <ul className="tech-act__orders">
          {groups.map((g) => (
            <li key={g.orderNumber}>
              <button type="button" className="tech-act__order" onClick={() => setSelected(g)}>
                <div className="tech-act__order-main">
                  <span className="tech-act__order-id">{g.orderNumber}</span>
                  {g.detail ? <span className="tech-act__order-detail">{g.detail}</span> : null}
                </div>
                <div className="tech-act__order-meta">
                  <span className={`tech-act__outcome tech-act__outcome--${g.outcome}`}>
                    {orderOutcomeLabel(g.outcome)}
                  </span>
                  <span className="tech-act__order-earn">
                    {g.earnedAmount != null ? formatInr(g.earnedAmount) : '—'}
                  </span>
                  <span className="tech-act__order-when">{formatIstDateTime(g.latestAt)}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected ? <TechnicianActivityOrderSheet group={selected} onClose={() => setSelected(null)} /> : null}
    </TechnicianShell>
  );
}