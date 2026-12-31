import { SHADOW_LIFT_CSS } from '../theme/shadowLift.css';

/** Cross-portal UX polish (ss3 checklist) — safe global CSS only. */
export const APP_POLISH_CSS = `
${SHADOW_LIFT_CSS}
  .hlm-tabular, .hlm-price, [data-hlm-price], .dues-td-num, .hlm-pill-segment-btn {
    font-variant-numeric: tabular-nums;
  }

  .hlm-shell-safe {
    padding-bottom: env(safe-area-inset-bottom, 0px);
    padding-left: env(safe-area-inset-left, 0px);
    padding-right: env(safe-area-inset-right, 0px);
  }

  .hlm-tap {
    position: relative;
  }
  .hlm-tap::after {
    content: '';
    position: absolute;
    inset: -6px;
  }

  .hlm-squircle {
    border-radius: 18px;
    corner-shape: squircle;
  }

  @supports (corner-shape: squircle) {
    .hlm-squircle {
      border-radius: 22px;
    }
  }

  .hlm-img-fade {
    opacity: 0;
    transition: opacity 0.35s ease;
    background: color-mix(in srgb, var(--border, #e2e8f0) 40%, #f8fafc);
  }
  .hlm-img-fade.is-loaded {
    opacity: 1;
  }

  .hlm-skeleton {
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--border, #e2e8f0) 55%, #fff) 0%,
      color-mix(in srgb, var(--bg-elevated, #f8fafc) 90%, #fff) 45%,
      color-mix(in srgb, var(--border, #e2e8f0) 55%, #fff) 100%
    );
    background-size: 200% 100%;
    animation: hlm-skeleton-glide 1.1s ease-in-out infinite;
    border-radius: 12px;
  }

  @keyframes hlm-skeleton-glide {
    0% { background-position: 100% 0; }
    100% { background-position: -100% 0; }
  }

  .hlm-load {
    display: grid;
    gap: 0.65rem;
    width: 100%;
    padding: 0.25rem 0 0.5rem;
  }
  .hlm-load--panel { gap: 0.45rem; padding: 0.35rem 0; }
  .hlm-load--route { padding: 1rem; max-width: 56rem; }
  .hlm-sk-bar { height: 1.35rem; width: min(42%, 14rem); border-radius: 10px; }
  .hlm-sk-line { height: 0.72rem; width: 100%; border-radius: 8px; }
  .hlm-sk-w-30 { width: 30%; }
  .hlm-sk-w-35 { width: 35%; }
  .hlm-sk-w-40 { width: 40%; }
  .hlm-sk-w-55 { width: 55%; }
  .hlm-sk-w-80 { width: 80%; }
  .hlm-sk-card { height: 5.5rem; border-radius: var(--radius-lg, 16px); }
  .hlm-sk-card-tall { height: 9rem; border-radius: var(--radius-lg, 16px); }
  .hlm-sk-row-card { height: 4.25rem; border-radius: var(--radius-md, 12px); }
  .hlm-sk-hero { height: 7.5rem; border-radius: var(--radius-lg, 16px); }
  .hlm-sk-item-row { height: 3.25rem; border-radius: var(--radius-md, 12px); }
  .hlm-sk-table { height: 12rem; border-radius: var(--radius-md, 12px); }
  .hlm-sk-banner { height: 9rem; border-radius: 20px; }
  .hlm-sk-tile-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
    gap: 0.55rem;
  }
  .hlm-sk-tile { aspect-ratio: 1; border-radius: 14px; }
  .hlm-sk-kpi-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
    gap: 0.5rem;
  }
  .hlm-sk-kpi { height: 4.5rem; border-radius: var(--radius-md, 12px); }
  .hlm-sk-wallet-hero { height: 6.5rem; border-radius: var(--radius-lg, 16px); }
  .hlm-sk-ledger-row { height: 2.75rem; border-radius: 10px; }
  .hlm-sk-back { height: 1.15rem; width: 6.5rem; border-radius: 8px; }
  .hlm-sk-order-hero { height: 6.75rem; border-radius: var(--radius-lg, 16px); }
  .hlm-sk-service-banner {
    display: grid;
    grid-template-columns: 4.5rem 1fr;
    gap: 0.65rem;
    align-items: center;
    padding: 0.65rem 0.75rem;
    border-radius: var(--radius-lg, 16px);
    background: color-mix(in srgb, var(--bg-elevated, #fff) 88%, var(--border, #e2e8f0));
    border: 1px solid color-mix(in srgb, var(--border, #e2e8f0) 80%, transparent);
  }
  .hlm-sk-service-thumb { aspect-ratio: 1; border-radius: 14px; }
  .hlm-sk-service-copy { display: grid; gap: 0.4rem; }
  .hlm-sk-legal { display: grid; gap: 0.42rem; padding: 0.25rem 0; }
  .hlm-load--buyer-order { gap: 0.55rem; }
  .hlm-load--service-booking { gap: 0.55rem; }
  .hlm-load--legal { gap: 0; }
  .hlm-load--compact-list { gap: 0.45rem; }

  @media (prefers-reduced-motion: reduce) {
    .hlm-skeleton { animation: none; }
    .hlm-pill-segment-glide { transition: none !important; }
    ::view-transition-old(root), ::view-transition-new(root) {
      animation: none !important;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    @view-transition {
      navigation: auto;
    }
  }

  .hlm-balance {
    text-wrap: balance;
  }

  .hlm-kbd-hint {
    font-size: 0.65rem;
    font-weight: 700;
    padding: 0.1rem 0.35rem;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, var(--border, #cbd5e1) 80%, transparent);
    background: color-mix(in srgb, var(--bg-elevated, #f8fafc) 80%, #fff);
    color: var(--text-muted, #64748b);
    font-family: inherit;
  }
`;

export function injectAppPolishStyles(): void {
  if (document.getElementById('hlm-app-polish')) return;
  const style = document.createElement('style');
  style.id = 'hlm-app-polish';
  style.textContent = APP_POLISH_CSS;
  document.head.appendChild(style);
}