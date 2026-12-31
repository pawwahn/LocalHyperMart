export type LoadingSkeletonVariant =
  | 'page'
  | 'panel'
  | 'list'
  | 'table'
  | 'detail'
  | 'dashboard'
  | 'grid'
  | 'wallet'
  | 'route'
  | 'buyer-order'
  | 'service-booking'
  | 'legal'
  | 'compact-list';

type Props = {
  /** Screen-reader / aria label only — not shown visually. */
  label?: string;
  variant?: LoadingSkeletonVariant;
};

/** Layout-shaped loading placeholder (no spinner). */
export function LoadingBlock({ label = 'Loading…', variant = 'page' }: Props) {
  return (
    <div className={`hlm-load hlm-load--${variant}`} role="status" aria-live="polite" aria-label={label}>
      <SkeletonLayout variant={variant} />
    </div>
  );
}

function SkeletonLayout({ variant }: { variant: LoadingSkeletonVariant }) {
  switch (variant) {
    case 'route':
      return (
        <>
          <div className="hlm-skeleton hlm-sk-bar" />
          <div className="hlm-skeleton hlm-sk-card-tall" />
        </>
      );
    case 'panel':
      return (
        <>
          <div className="hlm-skeleton hlm-sk-line hlm-sk-w-55" />
          <div className="hlm-skeleton hlm-sk-line" />
          <div className="hlm-skeleton hlm-sk-line hlm-sk-w-80" />
        </>
      );
    case 'list':
      return (
        <>
          <div className="hlm-skeleton hlm-sk-line hlm-sk-w-40" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="hlm-skeleton hlm-sk-row-card" />
          ))}
        </>
      );
    case 'table':
      return (
        <>
          <div className="hlm-skeleton hlm-sk-line hlm-sk-w-35" />
          <div className="hlm-skeleton hlm-sk-table" />
        </>
      );
    case 'detail':
      return (
        <>
          <div className="hlm-skeleton hlm-sk-hero" />
          <div className="hlm-skeleton hlm-sk-line hlm-sk-w-30" />
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="hlm-skeleton hlm-sk-item-row" />
          ))}
        </>
      );
    case 'dashboard':
      return (
        <>
          <div className="hlm-sk-kpi-row">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="hlm-skeleton hlm-sk-kpi" />
            ))}
          </div>
          <div className="hlm-skeleton hlm-sk-card-tall" />
        </>
      );
    case 'grid':
      return (
        <>
          <div className="hlm-skeleton hlm-sk-banner" />
          <div className="hlm-sk-tile-grid">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="hlm-skeleton hlm-sk-tile" />
            ))}
          </div>
        </>
      );
    case 'wallet':
      return (
        <>
          <div className="hlm-skeleton hlm-sk-wallet-hero" />
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="hlm-skeleton hlm-sk-ledger-row" />
          ))}
        </>
      );
    case 'buyer-order':
      return (
        <>
          <div className="hlm-skeleton hlm-sk-back" />
          <div className="hlm-skeleton hlm-sk-order-hero" />
          <div className="hlm-skeleton hlm-sk-card" />
          <div className="hlm-skeleton hlm-sk-card" />
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="hlm-skeleton hlm-sk-item-row" />
          ))}
        </>
      );
    case 'service-booking':
      return (
        <>
          <div className="hlm-sk-service-banner">
            <div className="hlm-skeleton hlm-sk-service-thumb" />
            <div className="hlm-sk-service-copy">
              <div className="hlm-skeleton hlm-sk-line hlm-sk-w-40" />
              <div className="hlm-skeleton hlm-sk-line" />
              <div className="hlm-skeleton hlm-sk-line hlm-sk-w-55" />
            </div>
          </div>
          <div className="hlm-skeleton hlm-sk-back" />
          <div className="hlm-skeleton hlm-sk-card-tall" />
        </>
      );
    case 'legal':
      return (
        <div className="hlm-sk-legal">
          {Array.from({ length: 14 }, (_, i) => (
            <div
              key={i}
              className={`hlm-skeleton hlm-sk-line${i % 4 === 3 ? ' hlm-sk-w-55' : ''}`}
            />
          ))}
        </div>
      );
    case 'compact-list':
      return (
        <>
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="hlm-skeleton hlm-sk-row-card" />
          ))}
        </>
      );
    case 'page':
    default:
      return (
        <>
          <div className="hlm-skeleton hlm-sk-bar" />
          <div className="hlm-skeleton hlm-sk-card" />
          <div className="hlm-skeleton hlm-sk-card" />
        </>
      );
  }
}