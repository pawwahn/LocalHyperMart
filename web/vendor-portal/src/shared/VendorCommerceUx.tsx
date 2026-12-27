import type { ReactNode } from 'react';

export function VendorTableSkeleton({ tall = false }: { tall?: boolean }) {
  return (
    <div className="vp-load" aria-busy="true" aria-label="Loading">
      <div className={`hlm-skeleton vp-sk ${tall ? 'vp-sk-table' : 'vp-sk-metrics'}`} />
      {tall ? <div className="hlm-skeleton vp-sk vp-sk-table" style={{ height: 120 }} /> : null}
    </div>
  );
}

export function VendorEmpty({
  title,
  hint,
  action,
}: {
  title: string;
  hint: string;
  action?: ReactNode;
}) {
  return (
    <div className="vp-empty" role="status">
      <p className="vp-empty-title">{title}</p>
      <p className="vp-empty-hint">{hint}</p>
      {action}
    </div>
  );
}