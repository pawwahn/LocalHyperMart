import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner, Button } from '@/shared/ui';
import {
  blockDriverDate,
  fetchDriverMe,
  unblockDriverDate,
} from '../api/driverHireDriverApi';
import {
  compareIsoDate,
  daysInMonth,
  monthLabel,
  normalizeBlockedDate,
  parseMonthFromIso,
  todayIstIso,
  weekdayForIsoDate,
} from '../lib/driverCalendar';
import { DriverShell } from '../layout/DriverShell';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function DriverAvailabilityPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const today = todayIstIso();
  const initial = parseMonthFromIso(today);
  const [year, setYear] = useState(initial.year);
  const [monthIndex, setMonthIndex] = useState(initial.monthIndex);
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [blockedSource, setBlockedSource] = useState<Map<string, string>>(new Map());
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const me = await fetchDriverMe(token);
      const details = me.blockedDateDetails ?? [];
      const sourceMap = new Map<string, string>();
      const dates: string[] = [];
      for (const row of details) {
        const iso = normalizeBlockedDate(row.date);
        dates.push(iso);
        sourceMap.set(iso, (row.source ?? 'MANUAL').toUpperCase());
      }
      if (dates.length === 0) {
        for (const d of me.blockedDates ?? []) {
          const iso = normalizeBlockedDate(d);
          dates.push(iso);
          sourceMap.set(iso, 'MANUAL');
        }
      }
      setBlocked(new Set(dates));
      setBlockedSource(sourceMap);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load calendar');
    }
  }, [token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  function shiftMonth(delta: number) {
    let m = monthIndex + delta;
    let y = year;
    while (m < 0) {
      m += 12;
      y -= 1;
    }
    while (m > 11) {
      m -= 12;
      y += 1;
    }
    setMonthIndex(m);
    setYear(y);
    setSelected(null);
  }

  const cells = useMemo(() => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const firstIso = `${year}-${pad(monthIndex + 1)}-01`;
    const startPad = weekdayForIsoDate(firstIso);
    const totalDays = daysInMonth(year, monthIndex);
    const grid: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startPad; i++) grid.push({ iso: null, dayNum: null });
    for (let d = 1; d <= totalDays; d++) {
      grid.push({ iso: `${year}-${pad(monthIndex + 1)}-${pad(d)}`, dayNum: d });
    }
    return grid;
  }, [year, monthIndex]);

  const blockedThisMonth = useMemo(() => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const prefix = `${year}-${pad(monthIndex + 1)}-`;
    return [...blocked].filter((d) => d.startsWith(prefix)).sort();
  }, [blocked, year, monthIndex]);

  const upcomingBlocked = useMemo(
    () => [...blocked].filter((d) => compareIsoDate(d, today) >= 0).sort(),
    [blocked, today],
  );

  async function toggleDate(iso: string) {
    if (!token || busy || compareIsoDate(iso, today) < 0) return;
    if (blockedSource.get(iso) === 'BOOKING') {
      setError('This day is blocked for an accepted trip — buyers already cannot book you.');
      return;
    }
    const isBlocked = blocked.has(iso);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = isBlocked ? await unblockDriverDate(token, iso) : await blockDriverDate(token, iso);
      const details = updated.blockedDateDetails ?? [];
      const sourceMap = new Map<string, string>();
      const dates: string[] = [];
      for (const row of details) {
        const d = normalizeBlockedDate(row.date);
        dates.push(d);
        sourceMap.set(d, (row.source ?? 'MANUAL').toUpperCase());
      }
      if (dates.length === 0) {
        for (const d of updated.blockedDates ?? []) {
          const iso = normalizeBlockedDate(d);
          dates.push(iso);
          sourceMap.set(iso, 'MANUAL');
        }
      }
      setBlocked(new Set(dates));
      setBlockedSource(sourceMap);
      setNotice(isBlocked ? 'Day unblocked — you can receive invites again.' : 'Day blocked — no invites that day.');
      setSelected(iso);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update day');
    } finally {
      setBusy(false);
    }
  }

  function goToday() {
    const t = parseMonthFromIso(today);
    setYear(t.year);
    setMonthIndex(t.monthIndex);
    setSelected(today);
  }

  const selectedBlocked = selected ? blocked.has(selected) : false;
  const selectedBooking = selected ? blockedSource.get(selected) === 'BOOKING' : false;

  return (
    <DriverShell
      title="Your calendar"
      subtitle="Block days you cannot drive — buyers skip you on those dates"
      onRefresh={() => void reload()}
    >
      <div style={styles.page}>
        {error ? <Banner tone="danger">{error}</Banner> : null}
        {notice ? <Banner tone="success">{notice}</Banner> : null}

        <section style={styles.card}>
          <div style={styles.head}>
            <div style={styles.nav}>
              <Button type="button" variant="ghost" size="sm" onClick={() => shiftMonth(-1)} aria-label="Previous month">
                ‹
              </Button>
              <strong style={styles.monthLabel}>{monthLabel(year, monthIndex)}</strong>
              <Button type="button" variant="ghost" size="sm" onClick={() => shiftMonth(1)} aria-label="Next month">
                ›
              </Button>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={goToday}>
              Today
            </Button>
          </div>

          <p style={styles.hint}>Tap a day to block or unblock. Past days are view-only.</p>

          <div style={styles.weekRow} aria-hidden>
            {WEEKDAYS.map((w, i) => (
              <span key={`${w}-${i}`} style={styles.weekHead}>
                {w}
              </span>
            ))}
          </div>

          <div style={styles.grid} role="grid" aria-label={`${monthLabel(year, monthIndex)} availability`}>
            {cells.map((cell, idx) => {
              if (!cell.iso || cell.dayNum == null) {
                return <div key={`empty-${idx}`} style={styles.cellEmpty} />;
              }
              const isBlocked = blocked.has(cell.iso);
              const isBooking = blockedSource.get(cell.iso) === 'BOOKING';
              const isToday = cell.iso === today;
              const isPast = compareIsoDate(cell.iso, today) < 0;
              const iso = cell.iso;
              const isSelected = selected === iso;
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={busy}
                  aria-pressed={isBlocked}
                  aria-label={`${iso}${isBlocked ? (isBooking ? ', trip blocked' : ', blocked') : ''}${isPast ? ', past' : ''}`}
                  style={{
                    ...styles.cell,
                    ...(isBlocked ? (isBooking ? styles.cellTripBlocked : styles.cellBlocked) : null),
                    ...(isToday ? styles.cellToday : null),
                    ...(isPast ? styles.cellPast : null),
                    ...(isSelected ? styles.cellSelected : null),
                  }}
                  onClick={() => {
                    setSelected(iso);
                    if (!isPast && !isBooking) void toggleDate(iso);
                  }}
                >
                  <span style={styles.cellNum}>{cell.dayNum}</span>
                  {isBlocked ? <span style={styles.cellTag}>{isBooking ? 'Trip' : 'Off'}</span> : null}
                </button>
              );
            })}
          </div>

          {selected ? (
            <div style={styles.dayDetail}>
              <span style={styles.dayDetailDate}>{formatDayLabel(selected)}</span>
              {compareIsoDate(selected, today) < 0 ? (
                <span style={styles.muted}>Past day — change future dates on the calendar.</span>
              ) : selectedBooking ? (
                <span style={styles.muted}>Accepted trip — shown in red; buyers cannot select you this day.</span>
              ) : selectedBlocked ? (
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void toggleDate(selected)}>
                  Unblock this day
                </Button>
              ) : (
                <Button size="sm" disabled={busy} onClick={() => void toggleDate(selected)}>
                  Block this day
                </Button>
              )}
            </div>
          ) : null}
        </section>

        <section style={styles.card}>
          <p style={styles.listTitle}>Blocked in {monthLabel(year, monthIndex)}</p>
          {blockedThisMonth.length === 0 ? (
            <p style={styles.muted}>No blocked days this month — tap dates above to mark time off.</p>
          ) : (
            <ul style={styles.blockList}>
              {blockedThisMonth.map((d) => {
                const booking = blockedSource.get(d) === 'BOOKING';
                return (
                  <li key={d} style={{ ...styles.blockItem, ...(booking ? styles.blockItemTrip : null) }}>
                    <span>
                      {formatDayLabel(d)}
                      {booking ? ' · trip' : ''}
                    </span>
                    {compareIsoDate(d, today) >= 0 && !booking ? (
                      <button type="button" style={styles.linkBtn} disabled={busy} onClick={() => void toggleDate(d)}>
                        Unblock
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {upcomingBlocked.length > 0 ? (
          <section style={styles.cardCompact}>
            <p style={styles.listTitle}>Upcoming off days ({upcomingBlocked.length})</p>
            <p style={styles.upcomingLine}>{upcomingBlocked.slice(0, 8).map(formatShortDay).join(' · ')}</p>
            {upcomingBlocked.length > 8 ? (
              <p style={styles.muted}>+{upcomingBlocked.length - 8} more — browse months on the calendar.</p>
            ) : null}
          </section>
        ) : null}
      </div>
    </DriverShell>
  );
}

function formatDayLabel(iso: string): string {
  try {
    return new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatShortDay(iso: string): string {
  try {
    return new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  } catch {
    return iso;
  }
}

const styles: Record<string, CSSProperties> = {
  page: { display: 'grid', gap: '0.5rem', maxWidth: 420, width: '100%' },
  card: {
    padding: '0.65rem 0.75rem',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    display: 'grid',
    gap: '0.4rem',
  },
  cardCompact: {
    padding: '0.55rem 0.75rem',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--border)',
    background: 'color-mix(in srgb, var(--border) 20%, var(--bg-elevated))',
    display: 'grid',
    gap: '0.25rem',
  },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' },
  nav: { display: 'flex', alignItems: 'center', gap: '0.25rem' },
  monthLabel: { fontSize: '0.95rem', minWidth: '8.5rem', textAlign: 'center' },
  hint: { margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  weekRow: { display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginTop: '0.15rem' },
  weekHead: { fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)', textAlign: 'center' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 },
  cellEmpty: { minHeight: 44, aspectRatio: '1' },
  cell: {
    minHeight: 44,
    aspectRatio: '1',
    border: '1px solid var(--border)',
    borderRadius: 10,
    background: 'var(--bg)',
    display: 'grid',
    placeItems: 'center',
    alignContent: 'center',
    gap: 1,
    cursor: 'pointer',
    padding: 2,
    font: 'inherit',
    color: 'inherit',
  },
  cellBlocked: {
    background: 'color-mix(in srgb, #fecaca 35%, var(--bg))',
    borderColor: 'color-mix(in srgb, #b91c1c 40%, var(--border))',
    color: '#991b1b',
  },
  cellTripBlocked: {
    background: '#fecaca',
    borderColor: '#b91c1c',
    color: '#7f1d1d',
    fontWeight: 800,
  },
  blockItemTrip: {
    background: 'color-mix(in srgb, #fecaca 45%, var(--bg))',
    border: '1px solid color-mix(in srgb, #b91c1c 35%, var(--border))',
  },
  cellToday: { boxShadow: 'inset 0 0 0 2px var(--accent)' },
  cellPast: { opacity: 0.45 },
  cellSelected: { outline: '2px solid var(--accent)', outlineOffset: 1 },
  cellNum: { fontSize: '0.82rem', fontWeight: 800, lineHeight: 1 },
  cellTag: { fontSize: '0.58rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.02em' },
  dayDetail: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.5rem',
    paddingTop: '0.35rem',
    borderTop: '1px solid var(--border)',
  },
  dayDetailDate: { fontSize: '0.82rem', fontWeight: 800, flex: '1 1 auto' },
  listTitle: { margin: 0, fontSize: '0.85rem', fontWeight: 800 },
  muted: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  blockList: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.3rem' },
  blockItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: '0.8rem',
    padding: '0.3rem 0.4rem',
    borderRadius: 8,
    background: 'color-mix(in srgb, var(--border) 25%, var(--bg))',
  },
  linkBtn: {
    border: 'none',
    background: 'transparent',
    color: 'var(--accent-hover)',
    fontWeight: 800,
    fontSize: '0.78rem',
    cursor: 'pointer',
  },
  upcomingLine: { margin: 0, fontSize: '0.8rem', lineHeight: 1.45, fontWeight: 600 },
};