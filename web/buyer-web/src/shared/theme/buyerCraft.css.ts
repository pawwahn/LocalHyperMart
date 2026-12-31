/** KoyaKart buyer — high-craft motion & surfaces (not generic prompt UI). */
export const BUYER_CRAFT_CSS = `
  /* Links & text buttons — accent/weight only, never underline (MRK line-through stays on spans). */
  #root a,
  #root a:hover,
  #root a:focus-visible,
  #root button {
    text-decoration: none;
  }

  :root {
    --font-editorial: "Fraunces", "Georgia", serif;
    --hlm-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
    --hlm-ease-spring: cubic-bezier(0.34, 1.4, 0.64, 1);
  }

  .hlm-buyer-tabbar {
    position: relative;
  }

  .hlm-buyer-tabbar-glide {
    position: absolute;
    top: 6px;
    left: 0;
    height: calc(100% - 12px - env(safe-area-inset-bottom, 0px));
    border-radius: 14px;
    background: color-mix(in srgb, var(--accent) 12%, var(--bg-elevated));
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--accent) 22%, transparent),
      0 4px 14px color-mix(in srgb, var(--accent) 16%, rgba(15, 23, 42, 0.08));
    pointer-events: none;
    z-index: 0;
    transition:
      transform 320ms var(--hlm-ease-out),
      width 320ms var(--hlm-ease-out),
      opacity 180ms ease;
    will-change: transform, width;
  }

  .hlm-buyer-tab {
    position: relative;
    z-index: 1;
  }

  .hlm-buyer-tabbar .hlm-buyer-tab--active {
    color: var(--accent);
    font-weight: 700;
  }

  .hlm-buyer-tabbar .hlm-buyer-tab--active::before {
    display: none;
  }

  .hlm-buyer-main {
    animation: hlm-buyer-page-in 380ms var(--hlm-ease-out) both;
  }

  @keyframes hlm-buyer-page-in {
    from {
      opacity: 0;
      transform: translateX(10px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }

  .hlm-shop-home-shell.hlm-shop-header-compact .hlm-shop-local-row {
    max-height: 0;
    opacity: 0;
    margin: 0;
    overflow: hidden;
    transition:
      max-height 260ms var(--hlm-ease-out),
      opacity 200ms ease,
      margin 260ms var(--hlm-ease-out);
  }

  .hlm-shop-home-shell .hlm-shop-local-row {
    max-height: 4rem;
    opacity: 1;
    transition:
      max-height 260ms var(--hlm-ease-out),
      opacity 200ms ease,
      margin 260ms var(--hlm-ease-out);
  }

  .hlm-shop-home-shell.hlm-shop-header-compact .hlm-shop-loc-title,
  .hlm-shop-home-shell.hlm-shop-header-compact .shopLocTitle {
    font-size: 0.95rem !important;
  }

  .hlm-shop-home-feed > .hlm-stagger-block {
    opacity: 0;
    animation: hlm-stagger-up 520ms var(--hlm-ease-out) forwards;
  }

  .hlm-shop-home-feed > .hlm-stagger-block:nth-child(1) { animation-delay: 40ms; }
  .hlm-shop-home-feed > .hlm-stagger-block:nth-child(2) { animation-delay: 100ms; }
  .hlm-shop-home-feed > .hlm-stagger-block:nth-child(3) { animation-delay: 160ms; }
  .hlm-shop-home-feed > .hlm-stagger-block:nth-child(4) { animation-delay: 220ms; }
  .hlm-shop-home-feed > .hlm-stagger-block:nth-child(5) { animation-delay: 280ms; }
  .hlm-shop-home-feed > .hlm-stagger-block:nth-child(n + 6) { animation-delay: 320ms; }

  @keyframes hlm-stagger-up {
    from {
      opacity: 0;
      transform: translateY(14px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .hlm-section-eyebrow {
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .hlm-section-title {
    margin: 0;
    font-family: var(--font-editorial);
    font-weight: 650;
    font-size: clamp(1.05rem, 3.2vw, 1.28rem);
    letter-spacing: -0.02em;
    line-height: 1.2;
    color: var(--text);
  }

  .hlm-more-list {
    display: grid;
    gap: 0.45rem;
  }

  .hlm-more-row {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    padding: 0.72rem 0.85rem;
    min-height: 52px;
    background: var(--bg-elevated);
    border-radius: 16px;
    text-decoration: none;
    color: var(--text);
    border: 1px solid color-mix(in srgb, var(--border) 88%, transparent);
    box-shadow: 0 1px 0 rgba(255, 255, 255, 0.65) inset, var(--shadow-card);
    overflow: hidden;
    transition:
      transform 200ms var(--hlm-ease-out),
      box-shadow 200ms var(--hlm-ease-out),
      border-color 200ms ease;
  }

  .hlm-more-row:active {
    transform: scale(0.99);
  }

  .hlm-more-row__chev {
    flex-shrink: 0;
    font-size: 1.15rem;
    line-height: 1;
    color: var(--text-muted);
    transition: transform 220ms var(--hlm-ease-out), color 200ms ease;
  }

  .hlm-more-row:hover .hlm-more-row__chev {
    transform: translateX(3px);
    color: var(--accent);
  }

  .hlm-more-row__title {
    display: block;
    font-size: 0.92rem;
    font-weight: 800;
    letter-spacing: -0.02em;
  }

  .hlm-more-row__hint {
    display: block;
    margin-top: 0.12rem;
    font-size: 0.72rem;
    color: var(--text-muted);
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .hlm-cart-bar-enter {
    animation: hlm-cart-bar-enter 420ms var(--hlm-ease-spring) both;
  }

  @keyframes hlm-cart-bar-enter {
    from {
      opacity: 0;
      transform: translateY(18px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .hlm-odo {
    display: inline-flex;
    gap: 0.02em;
    font-variant-numeric: tabular-nums;
  }

  .hlm-odo-digit {
    display: inline-block;
    animation: hlm-odo-tick 380ms var(--hlm-ease-out) both;
  }

  @keyframes hlm-odo-tick {
    from {
      opacity: 0;
      transform: translateY(-0.55em) rotateX(-42deg);
    }
    to {
      opacity: 1;
      transform: translateY(0) rotateX(0);
    }
  }

  html[data-theme-transition='1']::view-transition-old(root) {
    animation: 420ms var(--hlm-ease-out) both hlm-theme-out;
  }

  html[data-theme-transition='1']::view-transition-new(root) {
    animation: 480ms var(--hlm-ease-out) both hlm-theme-curtain;
  }

  @keyframes hlm-theme-curtain {
    from {
      clip-path: inset(100% 0 0 0);
    }
    to {
      clip-path: inset(0 0 0 0);
    }
  }

  @keyframes hlm-theme-out {
    to {
      opacity: 0.92;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .hlm-buyer-tabbar-glide,
    .hlm-buyer-main,
    .hlm-shop-home-feed > .hlm-stagger-block,
    .hlm-cart-bar-enter,
    .hlm-odo-digit,
    .hlm-more-row,
    .hlm-more-row__chev {
      animation: none !important;
      transition: none !important;
      opacity: 1 !important;
      transform: none !important;
    }
    html[data-theme-transition='1']::view-transition-old(root),
    html[data-theme-transition='1']::view-transition-new(root) {
      animation: none !important;
    }
  }
`;