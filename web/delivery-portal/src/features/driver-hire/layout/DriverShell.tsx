import type { CSSProperties, ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';

type Props = {
  title: string;
  subtitle?: string;
  onRefresh?: () => void;
  children: ReactNode;
};

const NAV = [
  { to: '/hire-driver', label: 'Home', icon: '⌂', end: true },
  { to: '/hire-driver/config', label: 'Rates', icon: '₹', end: false },
  { to: '/hire-driver/history', label: 'History & pay', icon: '📋', end: false },
  { to: '/hire-driver/calendar', label: 'Calendar', icon: '📅', end: false },
] as const;

export function DriverShell({ title, subtitle, onRefresh, children }: Props) {
  return (
    <PortalShell
      title={title}
      subtitle={subtitle}
      onRefresh={onRefresh}
      dense
      footerNav={
        <nav style={styles.tabbar} aria-label="Hire driver">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              style={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}
            >
              {({ isActive }) => (
                <span style={{ ...styles.tabInner, ...(isActive ? styles.tabInnerActive : null) }}>
                  <span style={styles.tabIcon} aria-hidden>
                    {item.icon}
                  </span>
                  <span style={styles.tabLabel}>{item.label}</span>
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      }
    >
      <div style={styles.roleStrip} role="status">
        <span style={styles.rolePill}>Koyakart hire driver</span>
        <span style={styles.roleHint}>You are signed in as Koyakart hire driver.</span>
      </div>
      {children}
      <div
        aria-hidden
        style={{ height: 'calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px) + 1.5rem)', flexShrink: 0 }}
      />
    </PortalShell>
  );
}

const styles: Record<string, CSSProperties> = {
  roleStrip: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.35rem 0.5rem',
    margin: '-0.15rem 0 0.45rem',
    padding: '0.38rem 0.5rem',
    borderRadius: 12,
    background: 'color-mix(in srgb, #059669 10%, var(--bg-elevated))',
    border: '1px solid color-mix(in srgb, #059669 28%, var(--border))',
  },
  rolePill: {
    fontSize: '0.58rem',
    fontWeight: 900,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    padding: '0.2rem 0.42rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, #059669 22%, var(--bg-elevated))',
    color: '#047857',
    border: '1px solid color-mix(in srgb, #059669 35%, transparent)',
    flexShrink: 0,
  },
  roleHint: {
    fontSize: '0.68rem',
    fontWeight: 650,
    color: '#065f46',
    lineHeight: 1.35,
    minWidth: 0,
  },
  tabbar: {
    position: 'fixed',
    left: '50%',
    transform: 'translateX(-50%)',
    bottom: 0,
    width: '100%',
    maxWidth: 'var(--shell-max)',
    height: 'calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px))',
    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
    paddingLeft: '0.35rem',
    paddingRight: '0.35rem',
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: '0.2rem',
    boxSizing: 'border-box',
    background: 'color-mix(in srgb, var(--bg-elevated) 92%, var(--bg))',
    backdropFilter: 'blur(12px)',
    borderTop: '1px solid var(--border)',
    zIndex: 50,
    boxShadow: '0 -8px 28px rgba(15, 23, 42, 0.08)',
  },
  tab: {
    flex: '1 1 0',
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    textDecoration: 'none',
    color: 'var(--text-muted)',
    padding: '0.3rem 0.15rem',
    minHeight: 'var(--touch-min)',
  },
  tabActive: {
    flex: '1 1 0',
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    textDecoration: 'none',
    color: 'var(--accent-hover)',
    padding: '0.3rem 0.15rem',
    minHeight: 'var(--touch-min)',
  },
  tabInner: {
    display: 'grid',
    justifyItems: 'center',
    gap: '0.08rem',
    padding: '0.28rem 0.55rem',
    borderRadius: 12,
    minWidth: '3.5rem',
    transition: 'background 0.15s ease, box-shadow 0.15s ease',
  },
  tabInnerActive: {
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg-elevated))',
    boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--accent) 22%, var(--border))',
  },
  tabIcon: {
    fontSize: '0.95rem',
    lineHeight: 1,
  },
  tabLabel: {
    fontSize: '0.58rem',
    fontWeight: 800,
    letterSpacing: '0.01em',
    whiteSpace: 'nowrap',
    textAlign: 'center',
    lineHeight: 1.15,
    maxWidth: '4.5rem',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
};