/** Cross-portal UX polish (ss3 checklist) — safe global CSS only. */
export const APP_POLISH_CSS = `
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