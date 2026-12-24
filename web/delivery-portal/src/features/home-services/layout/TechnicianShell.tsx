import type { CSSProperties, ReactNode } from 'react';
import { PortalShell } from '@/shared/layout/PortalShell';

type Props = {
  title: string;
  subtitle?: string;
  onRefresh?: () => void;
  children: ReactNode;
};

export function TechnicianShell({ title, subtitle, onRefresh, children }: Props) {
  return (
    <PortalShell title={title} subtitle={subtitle} onRefresh={onRefresh} dense>
      <div style={styles.roleStrip} role="status">
        <span style={styles.rolePill}>KoyaKart technician</span>
        <span style={styles.roleHint}>InstaAssist and appliance jobs in your town.</span>
      </div>
      {children}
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
  },
  roleHint: { fontSize: '0.78rem', fontWeight: 650, color: 'var(--text-muted)' },
};
