import { useEffect, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ShopServiceBanner } from '../config/shopServiceBanners';
import { visualForService } from '../config/servicePickerVisuals';
import {
  ServiceDiagnosticsIcon,
  ServiceDriverHireIcon,
  ServiceFoodIcon,
  ServiceGlamIcon,
  ServiceGroceryIcon,
  ServiceHomeIcon,
  ServiceLaundryIcon,
} from './JumpCardIcons';

type Props = {
  open: boolean;
  services: ShopServiceBanner[];
  onClose: () => void;
};

function ServicePickerArt({ id, accent, size }: { id: ShopServiceBanner['id']; accent: string; size: number }) {
  const iconStyle: CSSProperties = { width: size * 0.52, height: size * 0.52, display: 'block' };
  const shell: CSSProperties = {
    width: size,
    height: size,
    borderRadius: 16,
    display: 'grid',
    placeItems: 'center',
    background: 'color-mix(in srgb, #fff 72%, transparent)',
    boxShadow: '0 8px 20px color-mix(in srgb, var(--picker-accent) 18%, rgba(15, 23, 42, 0.12))',
    color: accent,
    flexShrink: 0,
  };
  const icon =
    id === 'grocery' ? (
      <ServiceGroceryIcon style={iconStyle} />
    ) : id === 'food' ? (
      <ServiceFoodIcon style={iconStyle} />
    ) : id === 'glam' ? (
      <ServiceGlamIcon style={iconStyle} />
    ) : id === 'diagnostics' ? (
      <ServiceDiagnosticsIcon style={iconStyle} />
    ) : id === 'driver-hire' ? (
      <ServiceDriverHireIcon style={iconStyle} />
    ) : id === 'home-services' ? (
      <ServiceHomeIcon style={iconStyle} />
    ) : (
      <ServiceLaundryIcon style={iconStyle} />
    );
  return (
    <span style={{ ...shell, ['--picker-accent' as string]: accent }} aria-hidden>
      {icon}
    </span>
  );
}

function ServicePickerCard({
  banner,
  onPick,
}: {
  banner: ShopServiceBanner;
  onPick: () => void;
}) {
  const visual = visualForService(banner.id);
  return (
    <li style={styles.gridItem}>
      <article style={{ ...styles.card, background: visual.cardBg }}>
        <div style={styles.artRow}>
          <ServicePickerArt id={banner.id} accent={banner.accent} size={visual.iconSize} />
        </div>
        <h3 style={styles.cardTitle}>{banner.title}</h3>
        <p style={styles.cardHint}>{banner.hint}</p>
        <button
          type="button"
          style={{ ...styles.cardCta, background: visual.buttonBg }}
          aria-label={banner.ariaLabel}
          onClick={onPick}
        >
          {banner.cta}
        </button>
      </article>
    </li>
  );
}

export function ServicesPickerSheet({ open, services, onClose }: Props) {
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    document.body.classList.add('hlm-scroll-lock');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('hlm-scroll-lock');
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  function pickService(banner: ShopServiceBanner) {
    onClose();
    navigate(banner.to);
  }

  return (
    <div style={styles.backdrop} role="presentation" onClick={onClose}>
      <div
        style={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="services-picker-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div style={styles.header}>
          <div style={styles.headerCopy}>
            <h2 id="services-picker-title" style={styles.title}>
              Services in your town
            </h2>
            <p style={styles.sub}>Grocery delivery, glam, laundry, lab tests, and more.</p>
          </div>
          <button type="button" style={styles.closeBtn} onClick={onClose} aria-label="Close services">
            ×
          </button>
        </div>
        <ul
          style={{
            ...styles.grid,
            gridTemplateColumns: services.length === 1 ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))',
          }}
        >
          {services.map((banner) => (
            <ServicePickerCard key={banner.id} banner={banner} onPick={() => pickService(banner)} />
          ))}
        </ul>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  backdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 90,
    background: 'rgba(15, 23, 42, 0.48)',
  },
  modal: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    width: 'min(calc(100% - 1.25rem), 32rem)',
    maxHeight: 'min(92dvh, 44rem)',
    overflowY: 'auto',
    boxSizing: 'border-box',
    margin: 0,
    background: 'var(--bg-elevated)',
    borderRadius: 18,
    padding: '1rem 0.95rem 1.05rem',
    boxShadow: '0 24px 64px rgba(15, 23, 42, 0.22)',
    WebkitOverflowScrolling: 'touch',
  },
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '0.45rem',
    marginBottom: '0.75rem',
  },
  headerCopy: { flex: '1 1 auto', minWidth: 0 },
  title: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '1.12rem',
    fontWeight: 800,
    letterSpacing: '-0.03em',
    lineHeight: 1.2,
  },
  closeBtn: {
    border: 'none',
    background: 'var(--bg-muted)',
    color: 'var(--text-muted)',
    width: 34,
    height: 34,
    borderRadius: 10,
    fontSize: '1.35rem',
    lineHeight: 1,
    cursor: 'pointer',
    flexShrink: 0,
  },
  sub: {
    margin: '0.28rem 0 0',
    fontSize: '0.76rem',
    color: 'var(--text-muted)',
    lineHeight: 1.35,
  },
  grid: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'grid',
    gap: '0.55rem',
    minWidth: 0,
  },
  gridItem: { margin: 0, padding: 0, minWidth: 0 },
  card: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    borderRadius: 14,
    padding: '0.65rem 0.55rem 0.55rem',
    minHeight: '100%',
    boxSizing: 'border-box',
    border: '1px solid color-mix(in srgb, var(--border) 55%, transparent)',
  },
  artRow: {
    display: 'flex',
    justifyContent: 'center',
    marginBottom: '0.35rem',
  },
  cardTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '0.9rem',
    fontWeight: 800,
    letterSpacing: '-0.02em',
    lineHeight: 1.2,
    textAlign: 'left',
  },
  cardHint: {
    margin: '0.28rem 0 0.5rem',
    fontSize: '0.68rem',
    fontWeight: 500,
    color: 'var(--text-muted)',
    lineHeight: 1.35,
    flex: '1 1 auto',
    textAlign: 'left',
  },
  cardCta: {
    width: '100%',
    minHeight: 40,
    marginTop: 'auto',
    border: 'none',
    borderRadius: 10,
    color: '#fff',
    fontSize: '0.78rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    cursor: 'pointer',
    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.12)',
  },
};