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
      {children}
      <div
        aria-hidden
        style={{ height: 'calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px) + 1.5rem)', flexShrink: 0 }}
      />
    </PortalShell>
  );
}

const styles: Record<string, CSSProperties> = {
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
    minWidth: '4.25rem',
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
    fontSize: '0.68rem',
    fontWeight: 800,
    letterSpacing: '0.01em',
    whiteSpace: 'nowrap',
  },
};