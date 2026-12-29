import type { ReactNode } from 'react';
import { PortalShell } from '@/shared/layout/PortalShell';
import '../technicianDeskTheme.css';

type Props = {
  title: string;
  subtitle?: string;
  onRefresh?: () => void;
  children: ReactNode;
};

export function TechnicianShell({ title, subtitle, onRefresh, children }: Props) {
  return (
    <PortalShell title={title} subtitle={subtitle} onRefresh={onRefresh} dense>
      <div className="td-pro">
        <div className="td-ribbon" role="status">
          <span className="td-ribbon-label">Field desk</span>
          <span className="td-ribbon-copy">Home helper &amp; appliance visits · your town</span>
        </div>
        {children}
      </div>
    </PortalShell>
  );
}