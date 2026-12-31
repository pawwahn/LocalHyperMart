import { useEffect, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import {
  activityLabel,
  formatInr,
  formatIstDateTime,
  orderOutcomeLabel,
  type TechActivityKind,
  type TechActivityOrderGroup,
} from '../lib/technicianPerformance';

type Props = {
  group: TechActivityOrderGroup;
  onClose: () => void;
};

function kindClass(kind: TechActivityKind): string {
  if (kind === 'EARNED') return 'tech-act__kind--earn';
  if (kind === 'MISSED' || kind === 'IGNORED') return 'tech-act__kind--miss';
  return '';
}

export function TechnicianActivityOrderSheet({ group, onClose }: Props) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const earned = group.outcome === 'earned' && group.earnedAmount != null;

  return createPortal(
    <div
      className="tech-act__overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tech-act__sheet" role="dialog" aria-modal="true" aria-label={`Order ${group.orderNumber}`}>
        <div style={styles.handleRow} aria-hidden>
          <span style={styles.handle} />
        </div>
        <div style={styles.head}>
          <div style={styles.headText}>
            <p style={styles.kicker}>Order</p>
            <h2 style={styles.title}>{group.orderNumber}</h2>
            {group.detail ? <p style={styles.sub}>{group.detail}</p> : null}
          </div>
          <button type="button" style={styles.close} onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div style={styles.hero}>
          <span style={{ ...styles.badge, ...(earned ? styles.badgeEarn : group.outcome === 'missed' ? styles.badgeMiss : {}) }}>
            {orderOutcomeLabel(group.outcome)}
          </span>
          <div style={styles.heroAmt}>{earned ? formatInr(group.earnedAmount) : '—'}</div>
          <p style={styles.heroHint}>{earned ? 'You earned on this job' : 'Amount shows when job is completed'}</p>
        </div>

        <p style={styles.timelineTitle}>Timeline</p>
        <ol style={styles.timeline}>
          {group.events.map((row, i) => (
            <li key={`${row.at}-${row.kind}-${i}`} style={styles.event}>
              <div style={styles.eventRail} aria-hidden>
                <span style={styles.dot} />
                {i < group.events.length - 1 ? <span style={styles.line} /> : null}
              </div>
              <div style={styles.eventBody}>
                <p style={styles.eventWhen}>{formatIstDateTime(row.at)}</p>
                <p className={kindClass(row.kind as TechActivityKind)} style={styles.eventWhat}>
                  {activityLabel(row.kind as TechActivityKind)}
                  {row.detail ? ` · ${row.detail}` : ''}
                </p>
                {row.kind === 'EARNED' && row.amount != null ? (
                  <p style={styles.eventAmt}>{formatInr(row.amount)}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>

        <button type="button" style={styles.done} onClick={onClose}>
          Done
        </button>
      </div>
    </div>,
    document.body,
  );
}

const styles: Record<string, CSSProperties> = {
  handleRow: { display: 'flex', justifyContent: 'center', padding: '0.35rem 0 0.15rem' },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 999,
    background: 'color-mix(in srgb, var(--text-muted) 35%, transparent)',
  },
  head: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '0.5rem',
    padding: '0 0.15rem 0.45rem',
  },
  headText: { minWidth: 0 },
  kicker: {
    margin: 0,
    fontSize: '0.62rem',
    fontWeight: 800,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  },
  title: { margin: '0.1rem 0 0', fontSize: '1.05rem', fontWeight: 900, fontVariantNumeric: 'tabular-nums' },
  sub: { margin: '0.2rem 0 0', fontSize: '0.78rem', fontWeight: 650, color: 'var(--text-muted)', lineHeight: 1.35 },
  close: {
    appearance: 'none',
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    borderRadius: 10,
    width: 36,
    height: 36,
    cursor: 'pointer',
    fontSize: '0.85rem',
    color: 'var(--text-muted)',
    flexShrink: 0,
  },
  hero: {
    padding: '0.55rem 0.65rem',
    borderRadius: 12,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    display: 'grid',
    gap: '0.15rem',
    marginBottom: '0.5rem',
  },
  badge: {
    justifySelf: 'start',
    fontSize: '0.62rem',
    fontWeight: 800,
    padding: '0.18rem 0.42rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg-elevated))',
    color: 'var(--accent-hover)',
  },
  badgeEarn: {
    background: 'color-mix(in srgb, #15803d 14%, var(--bg-elevated))',
    color: '#15803d',
  },
  badgeMiss: {
    background: 'color-mix(in srgb, #b45309 14%, var(--bg-elevated))',
    color: '#b45309',
  },
  heroAmt: { fontSize: '1.45rem', fontWeight: 900, lineHeight: 1.1 },
  heroHint: { margin: 0, fontSize: '0.72rem', fontWeight: 650, color: 'var(--text-muted)' },
  timelineTitle: {
    margin: '0 0 0.35rem',
    fontSize: '0.68rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  },
  timeline: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 0 },
  event: { display: 'flex', gap: '0.55rem', minHeight: 52 },
  eventRail: { display: 'flex', flexDirection: 'column', alignItems: 'center', width: 14, flexShrink: 0, paddingTop: 4 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    background: 'var(--accent)',
    boxShadow: '0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent)',
  },
  line: { flex: 1, width: 2, marginTop: 4, background: 'var(--border)', borderRadius: 1 },
  eventBody: { flex: 1, paddingBottom: '0.55rem', borderBottom: '1px solid color-mix(in srgb, var(--border) 75%, transparent)' },
  eventWhen: { margin: 0, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' },
  eventWhat: { margin: '0.12rem 0 0', fontSize: '0.84rem', fontWeight: 800, lineHeight: 1.35 },
  eventAmt: { margin: '0.1rem 0 0', fontSize: '0.8rem', fontWeight: 900, color: '#15803d' },
  done: {
    marginTop: '0.55rem',
    width: '100%',
    minHeight: 44,
    borderRadius: 12,
    border: 'none',
    background: 'var(--accent)',
    color: 'var(--accent-fg, #fff)',
    fontWeight: 900,
    fontSize: '0.85rem',
    cursor: 'pointer',
  },
};