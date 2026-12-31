/** Shop home (`/shop`) — premium quick-commerce layout. */

export const SHOP_HOME_EXPERIENCE_CSS = `
  .hlm-shop-home-shell {
    --hlm-shop-home-bg: #e9ecf3;
    /* Must be <= shop header height or sticky top inserts a gap above search on mobile Chrome. */
    --hlm-shop-chrome-h: 5.45rem;
    --hlm-shop-sticky-top: calc(env(safe-area-inset-top, 0px) + var(--hlm-shop-chrome-h));
    background:
      radial-gradient(95% 50% at 12% -8%, color-mix(in srgb, var(--highlight, #f59e0b) 14%, #fff) 0%, transparent 48%),
      radial-gradient(85% 45% at 88% -4%, color-mix(in srgb, var(--accent) 16%, #fff) 0%, transparent 52%),
      linear-gradient(180deg, #fff 0%, var(--hlm-shop-home-bg) 32%, color-mix(in srgb, var(--hlm-shop-home-bg) 92%, #dfe4ee) 100%);
  }

  .hlm-shop-home-shell .hlm-shop-chrome-card {
    background: linear-gradient(145deg, #fff 0%, color-mix(in srgb, var(--accent-soft) 40%, #fff) 100%);
    border: 1px solid color-mix(in srgb, var(--accent) 9%, transparent);
    box-shadow:
      0 1px 0 rgba(255, 255, 255, 0.92) inset,
      0 12px 30px rgba(15, 23, 42, 0.07);
    border-radius: 0 0 18px 18px;
  }

  .hlm-shop-home-top {
    display: grid;
    gap: 0.45rem;
    position: sticky;
    top: var(--hlm-shop-sticky-top);
    z-index: 12;
    padding-bottom: 0.55rem;
    background: linear-gradient(
      180deg,
      #fff 0%,
      color-mix(in srgb, var(--hlm-shop-home-bg) 94%, #fff) 55%,
      color-mix(in srgb, var(--hlm-shop-home-bg) 78%, transparent) 100%
    );
    margin: 0 calc(-1 * var(--shell-pad, 0.85rem));
    padding-left: var(--shell-pad, 0.85rem);
    padding-right: var(--shell-pad, 0.85rem);
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
  }

  .hlm-shop-home-discovery {
    display: grid;
    gap: 0.38rem;
    min-width: 0;
    padding-top: 0.05rem;
  }

  .hlm-shop-home-discovery--home {
    gap: 0.42rem;
    padding-top: 0.12rem;
  }

  .hlm-shop-home-recent {
    min-width: 0;
  }

  .hlm-shop-home-shell .hlm-shop-home-discovery .hlm-cat-browse-hints {
    margin-top: 0;
    gap: 0.42rem;
  }

  .hlm-shop-home-shell .hlm-shop-home-discovery .hlm-cat-browse-hint {
    min-height: 32px;
    padding: 0.26rem 0.72rem;
    font-size: 0.74rem;
  }

  .hlm-shop-home-shell .hlm-shop-home-recent-chip {
    min-height: 32px;
  }

  @media (max-width: 719px) {
    .hlm-shop-home-shell.hlm-buyer-shell {
      gap: 0 !important;
      padding-top: 0.2rem !important;
    }

    .hlm-shop-home-shell > header {
      padding-bottom: 0 !important;
    }

    .hlm-shop-home-shell > main {
      margin-top: 0;
    }

    .hlm-shop-home-shell .hlm-shop-chrome-card {
      border-radius: 18px 18px 0 0 !important;
      border-bottom: none;
      box-shadow: none;
      padding-bottom: 0.35rem;
    }

    .hlm-shop-home-top {
      position: relative;
      top: auto;
      margin-top: 0;
      padding-top: 0.15rem;
      padding-bottom: 0.5rem;
      gap: 0.38rem;
      background: #fff;
      border-radius: 0 0 18px 18px;
      box-shadow:
        0 1px 0 rgba(255, 255, 255, 0.92) inset,
        0 12px 30px rgba(15, 23, 42, 0.07);
      border: 1px solid color-mix(in srgb, var(--accent) 9%, transparent);
      border-top: none;
    }

    .hlm-shop-home-shell .hlm-kbd-hint {
      display: none;
    }

    .hlm-shop-home-search-shell {
      min-height: 54px !important;
      border-radius: 20px !important;
    }

    .hlm-shop-home-feed {
      gap: 0.82rem;
    }

    .hlm-shop-home-spotlight {
      gap: 0.65rem;
    }
  }

  @media (min-width: 720px) {
    .hlm-shop-home-top {
      position: static;
      background: transparent;
      margin: 0;
      padding-left: 0;
      padding-right: 0;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      padding-bottom: 0.15rem;
    }
  }

  .hlm-shop-home-search-shell {
    border: 1px solid color-mix(in srgb, var(--accent) 8%, rgba(15, 23, 42, 0.06)) !important;
    border-radius: 18px !important;
    min-height: 52px !important;
    background: linear-gradient(180deg, #fff 0%, color-mix(in srgb, var(--accent-soft) 18%, #fff) 100%) !important;
    box-shadow:
      0 1px 0 rgba(255, 255, 255, 0.95) inset,
      0 2px 4px rgba(15, 23, 42, 0.04),
      0 16px 36px color-mix(in srgb, var(--accent) 12%, rgba(15, 23, 42, 0.08)) !important;
    transition: box-shadow 0.2s ease, border-color 0.2s ease;
  }

  .hlm-shop-home-search-shell:focus-within {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent) !important;
    box-shadow:
      0 1px 0 rgba(255, 255, 255, 0.95) inset,
      0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent),
      0 18px 40px color-mix(in srgb, var(--accent) 16%, rgba(15, 23, 42, 0.1)) !important;
  }

  .hlm-shop-home-feed {
    display: grid;
    gap: 0.7rem;
    min-width: 0;
  }

  .hlm-shop-home-spotlight {
    display: grid;
    gap: 0.55rem;
    min-width: 0;
  }

  .hlm-shop-home-shell .hlm-home-promo-band {
    border-radius: 20px;
    min-height: clamp(7.4rem, 17vw, 9rem);
    box-shadow:
      0 1px 0 rgba(255, 255, 255, 0.2) inset,
      0 14px 36px color-mix(in srgb, var(--accent) 28%, rgba(15, 23, 42, 0.12));
  }

  .hlm-shop-home-rail-stack {
    display: grid;
    gap: 0.65rem;
    min-width: 0;
  }

  .hlm-shop-home-rail-card {
    padding: 0.65rem 0.6rem 0.7rem;
    border-radius: 20px;
    background: #fff;
    border: 1px solid rgba(15, 23, 42, 0.05);
    box-shadow:
      0 1px 0 rgba(255, 255, 255, 0.95) inset,
      0 10px 26px rgba(15, 23, 42, 0.06);
    min-width: 0;
  }

  .hlm-product-rail {
    display: grid;
    gap: 0.42rem;
    min-width: 0;
    position: relative;
    z-index: 1;
    isolation: isolate;
  }

  .hlm-product-rail-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-width: 0;
  }

  .hlm-product-rail-title {
    margin: 0;
    padding-left: 0.55rem;
    font-family: var(--font-editorial, var(--font-display));
    font-size: 1.05rem;
    font-weight: 650;
    letter-spacing: -0.025em;
    color: var(--text);
    min-width: 0;
    position: relative;
    text-wrap: balance;
  }

  .hlm-product-rail-title::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.12em;
    bottom: 0.12em;
    width: 3px;
    border-radius: 999px;
    background: linear-gradient(180deg, var(--accent) 0%, color-mix(in srgb, var(--accent) 55%, #14a82e) 100%);
  }

  .hlm-product-rail-arrows {
    display: flex;
    gap: 0.32rem;
    flex-shrink: 0;
  }

  .hlm-product-rail-arrow {
    width: 36px;
    height: 36px;
    padding: 0;
    border-radius: 12px;
    border: 1px solid rgba(15, 23, 42, 0.08);
    background: #f8f9fb;
    color: #4b5563;
    cursor: pointer;
    display: grid;
    place-items: center;
    transition: transform 140ms ease, background 140ms ease, box-shadow 140ms ease;
  }

  .hlm-product-rail-arrow:active {
    transform: scale(0.96);
  }

  @media (hover: hover) and (pointer: fine) {
    .hlm-product-rail-arrow:hover {
      background: #fff;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
    }
  }

  .hlm-store-rail {
    display: grid;
    gap: 0.42rem;
    min-width: 0;
  }

  .hlm-store-rail-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-width: 0;
  }

  .hlm-store-rail-title {
    margin: 0;
    padding-left: 0.55rem;
    font-family: var(--font-display);
    font-size: 1.02rem;
    font-weight: 800;
    letter-spacing: -0.035em;
    color: #14121a;
    min-width: 0;
    position: relative;
  }

  .hlm-store-rail-title::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.1em;
    bottom: 0.1em;
    width: 3px;
    border-radius: 999px;
    background: linear-gradient(180deg, #f59e0b 0%, #ea580c 100%);
  }

  .hlm-store-rail-see-all {
    border: none;
    background: color-mix(in srgb, var(--accent) 10%, #fff);
    color: var(--accent);
    font-weight: 800;
    font-size: 0.72rem;
    padding: 0.32rem 0.62rem;
    border-radius: 999px;
    cursor: pointer;
    flex-shrink: 0;
    transition: transform 140ms ease, background 140ms ease;
  }

  .hlm-store-rail-see-all:active {
    transform: scale(0.97);
  }

  .hlm-buy-again-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.55rem;
    width: 100%;
    min-height: 52px;
    padding: 0.5rem 0.62rem;
    border-radius: 16px;
    border: 1px solid color-mix(in srgb, var(--accent) 16%, transparent);
    background: linear-gradient(
      98deg,
      color-mix(in srgb, var(--accent-soft) 70%, #fff) 0%,
      #fff 72%
    );
    box-shadow: 0 8px 22px color-mix(in srgb, var(--accent) 12%, rgba(15, 23, 42, 0.08));
  }

  .hlm-buy-again-copy {
    min-width: 0;
    display: grid;
    gap: 0.08rem;
  }

  .hlm-buy-again-title {
    display: block;
    font-size: 0.8rem;
    font-weight: 800;
    letter-spacing: -0.025em;
    color: #14121a;
  }

  .hlm-buy-again-sub {
    display: block;
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hlm-buy-again-cta {
    flex-shrink: 0;
    min-height: 38px;
    padding: 0 0.95rem;
    border: none;
    border-radius: 999px;
    background: var(--accent);
    color: var(--text-inverse);
    font-size: 0.74rem;
    font-weight: 800;
    cursor: pointer;
    box-shadow: 0 6px 16px color-mix(in srgb, var(--accent) 35%, transparent);
  }

  .hlm-buy-again-cta:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }

  .hlm-shop-home-shell .hlm-jump-carousel-wrap {
    margin-top: 0.15rem;
  }

  .hlm-shop-home-shell .hlm-jump-card {
    border-radius: 18px;
    min-height: 9.55rem;
  }

  .hlm-shop-home-categories--home {
    gap: 1.1rem;
    margin: 0.2rem -0.85rem 0;
    padding: 0.55rem 0.85rem 1rem;
    background: transparent;
    border-radius: 0;
    box-shadow: none;
  }

  .hlm-shop-home-category-intro {
    margin: 0.15rem 0 0.35rem;
    padding: 0 0.1rem;
  }

  .hlm-shop-home-category-intro h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.12rem;
    font-weight: 800;
    letter-spacing: -0.04em;
    color: #14121a;
  }

  .hlm-shop-home-category-intro p {
    margin: 0.22rem 0 0;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--text-muted);
    line-height: 1.35;
  }

  @media (min-width: 520px) {
    .hlm-shop-home-categories--home {
      margin-left: 0;
      margin-right: 0;
    }
  }
`;

export function ensureShopHomeExperienceCss() {
  if (typeof document === 'undefined') return;
  const id = 'hlm-shop-home-experience-css';
  let style = document.getElementById(id) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = id;
    document.head.appendChild(style);
  }
  style.textContent = SHOP_HOME_EXPERIENCE_CSS;
}