/** Categories tab — quick-commerce browse chrome (Blinkit / Zepto–style). */

export const CATEGORIES_BROWSE_CSS = `
  .hlm-categories-browse-shell {
    --hlm-cat-browse-bg: #eef0f5;
    background:
      radial-gradient(120% 48% at 50% -8%, color-mix(in srgb, var(--accent) 14%, #fff) 0%, transparent 58%),
      linear-gradient(180deg, #fff 0%, var(--hlm-cat-browse-bg) 42%, var(--hlm-cat-browse-bg) 100%);
  }

  .hlm-categories-browse-shell .hlm-shop-chrome-card {
    background: linear-gradient(145deg, #fff 0%, color-mix(in srgb, var(--accent-soft) 45%, #fff) 100%);
    border: 1px solid color-mix(in srgb, var(--accent) 10%, transparent);
    box-shadow:
      0 1px 0 rgba(255, 255, 255, 0.9) inset,
      0 10px 28px rgba(15, 23, 42, 0.07);
  }

  .hlm-categories-browse-shell .hlm-shop-local-line {
    color: color-mix(in srgb, var(--text) 72%, var(--text-muted));
  }

  .hlm-cat-browse-stack {
    display: grid;
    gap: 0.55rem;
    margin-top: -0.05rem;
  }

  .hlm-cat-browse-hero {
    position: relative;
    overflow: hidden;
    border-radius: 18px;
    padding: 0.85rem 0.9rem 0.8rem;
    background:
      linear-gradient(125deg, #0a5c18 0%, var(--accent) 42%, #14a82e 88%);
    color: #fff;
    box-shadow:
      0 12px 32px color-mix(in srgb, var(--accent) 38%, transparent),
      0 1px 0 rgba(255, 255, 255, 0.22) inset;
    animation: hlm-hero-in 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .hlm-cat-browse-hero::before {
    content: '';
    position: absolute;
    width: 140px;
    height: 140px;
    right: -36px;
    top: -48px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(255, 255, 255, 0.22) 0%, transparent 68%);
    pointer-events: none;
  }

  .hlm-cat-browse-hero::after {
    content: '';
    position: absolute;
    inset: auto -20% -55% auto;
    width: 55%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(247, 206, 70, 0.35) 0%, transparent 70%);
    pointer-events: none;
  }

  .hlm-cat-browse-hero-inner {
    position: relative;
    z-index: 1;
    display: grid;
    gap: 0.2rem;
    max-width: 72%;
  }

  .hlm-cat-browse-kicker {
    margin: 0;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    opacity: 0.88;
  }

  .hlm-cat-browse-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.28rem;
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: 1.1;
  }

  .hlm-cat-browse-meta {
    margin: 0.15rem 0 0;
    font-size: 0.74rem;
    font-weight: 600;
    line-height: 1.35;
    color: rgba(255, 255, 255, 0.92);
  }

  .hlm-cat-browse-floats {
    position: absolute;
    right: 0.55rem;
    top: 50%;
    transform: translateY(-50%);
    z-index: 1;
    display: grid;
    gap: 0.35rem;
    pointer-events: none;
  }

  .hlm-cat-browse-float {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    padding: 0.22rem 0.48rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.16);
    backdrop-filter: blur(6px);
    border: 1px solid rgba(255, 255, 255, 0.22);
    font-size: 0.65rem;
    font-weight: 700;
    white-space: nowrap;
    animation: hlm-fade-up 480ms ease both;
  }

  .hlm-cat-browse-float:nth-child(2) { animation-delay: 60ms; }
  .hlm-cat-browse-float:nth-child(3) { animation-delay: 120ms; }

  .hlm-categories-search-shell {
    border: 1px solid rgba(15, 23, 42, 0.06) !important;
    border-radius: 16px !important;
    min-height: 50px !important;
    background: #fff !important;
    box-shadow:
      0 2px 4px rgba(15, 23, 42, 0.04),
      0 12px 28px rgba(15, 23, 42, 0.06) !important;
  }

  .hlm-cat-browse-hints {
    display: flex;
    flex-wrap: wrap;
    gap: 0.38rem;
    margin-top: 0.05rem;
  }

  .hlm-cat-browse-hint {
    border: 1px solid color-mix(in srgb, var(--hint-accent, var(--accent)) 18%, transparent);
    background: color-mix(in srgb, var(--hint-accent, var(--accent-soft)) 32%, #fff);
    color: color-mix(in srgb, var(--hint-accent, var(--accent)) 72%, #1c1a22);
    border-radius: 999px;
    min-height: 30px;
    padding: 0.22rem 0.68rem;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
    transition: transform 140ms ease, box-shadow 140ms ease;
  }

  .hlm-cat-browse-hint:active {
    transform: scale(0.97);
  }

  @media (hover: hover) and (pointer: fine) {
    .hlm-cat-browse-hint:hover {
      transform: translateY(-1px);
      box-shadow: 0 6px 14px color-mix(in srgb, var(--hint-accent, var(--accent)) 16%, transparent);
    }
  }

  .hlm-shop-home-categories--browse,
  .hlm-shop-home-categories--home {
    gap: 1.15rem;
    margin: 0.35rem -0.85rem 0;
    padding: 0.65rem 0.85rem 1.1rem;
    background: transparent;
    border-radius: 0;
    box-shadow: none;
  }

  .hlm-shop-home-aisle-full--browse,
  .hlm-shop-home-aisle-full--home {
    padding: 0.55rem 0.55rem 0.75rem;
    border-radius: 20px;
    background: #fff;
    box-shadow:
      0 1px 0 rgba(255, 255, 255, 0.95) inset,
      0 8px 24px rgba(15, 23, 42, 0.06);
    border: 1px solid rgba(15, 23, 42, 0.05);
    animation: hlm-fade-up 380ms ease both;
  }

  .hlm-cat-aisle-head {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    margin: 0 0 0.55rem;
    padding: 0.5rem 0.55rem;
    border-radius: 14px;
    background: linear-gradient(98deg, var(--aisle-glow) 0%, #fff 78%);
    border: 1px solid color-mix(in srgb, var(--aisle-accent) 14%, transparent);
  }

  .hlm-cat-aisle-head-icon {
    flex-shrink: 0;
    width: 38px;
    height: 38px;
    border-radius: 12px;
    display: grid;
    place-items: center;
    font-size: 1.15rem;
    line-height: 1;
    background: #fff;
    box-shadow: 0 4px 12px color-mix(in srgb, var(--aisle-accent) 18%, transparent);
  }

  .hlm-cat-aisle-head-copy {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 0.06rem;
  }

  .hlm-cat-aisle-head-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: 0.98rem;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.15;
    color: #1a1820;
  }

  .hlm-cat-aisle-head-tag {
    margin: 0;
    font-size: 0.68rem;
    font-weight: 600;
    color: color-mix(in srgb, var(--aisle-accent) 55%, #64748b);
    line-height: 1.25;
  }

  .hlm-cat-aisle-head-count {
    flex-shrink: 0;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--aisle-accent);
    padding: 0.2rem 0.42rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--aisle-glow) 65%, #fff);
  }

  .hlm-shop-home-categories--browse .hlm-cat-tile-visual,
  .hlm-shop-home-categories--home .hlm-cat-tile-visual {
    border-radius: 18px;
    border: none;
    background:
      linear-gradient(
        165deg,
        color-mix(in srgb, var(--cat-tint) 55%, #fff) 0%,
        var(--cat-tint) 48%,
        color-mix(in srgb, var(--cat-tint) 75%, #fff) 100%
      );
    box-shadow:
      0 1px 0 rgba(255, 255, 255, 0.65) inset,
      0 6px 16px color-mix(in srgb, var(--cat-tint) 42%, rgba(15, 23, 42, 0.1));
  }

  .hlm-shop-home-categories--browse .hlm-cat-tile-visual::after,
  .hlm-shop-home-categories--home .hlm-cat-tile-visual::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.28) 0%, transparent 42%);
    pointer-events: none;
  }

  .hlm-shop-home-categories--browse .hlm-cat-tile-photo,
  .hlm-shop-home-categories--home .hlm-cat-tile-photo {
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: center 88%;
    transform: translateY(4%) scale(1.12);
    filter: drop-shadow(0 6px 10px rgba(15, 23, 42, 0.12));
  }

  .hlm-shop-home-categories--browse .hlm-cat-tile-visual--emoji,
  .hlm-shop-home-categories--home .hlm-cat-tile-visual--emoji {
    background:
      linear-gradient(
        165deg,
        color-mix(in srgb, var(--cat-tint) 60%, #fff) 0%,
        var(--cat-tint) 100%
      );
  }

  .hlm-shop-home-categories--browse .hlm-cat-tile-emoji,
  .hlm-shop-home-categories--home .hlm-cat-tile-emoji {
    filter: drop-shadow(0 4px 8px rgba(15, 23, 42, 0.14));
  }

  .hlm-shop-home-categories--browse .hlm-cat-tile-label,
  .hlm-shop-home-categories--home .hlm-cat-tile-label {
    font-size: 0.7rem;
    font-weight: 800;
    color: #16141c;
  }

  .hlm-cat-browse-empty {
    margin: 0.75rem 0;
    padding: 1.35rem 1rem;
    text-align: center;
    border-radius: 20px;
    background: #fff;
    border: 1px dashed color-mix(in srgb, var(--accent) 22%, var(--border));
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
  }

  .hlm-cat-browse-empty-icon {
    font-size: 2.4rem;
    line-height: 1;
    margin-bottom: 0.45rem;
  }

  .hlm-cat-browse-empty-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.05rem;
    font-weight: 800;
    letter-spacing: -0.03em;
  }

  .hlm-cat-browse-empty-desc {
    margin: 0.35rem 0 0;
    font-size: 0.78rem;
    color: var(--text-muted);
    line-height: 1.45;
  }

  @media (min-width: 520px) {
    .hlm-shop-home-categories--browse,
    .hlm-shop-home-categories--home {
      margin-left: 0;
      margin-right: 0;
    }
  }
`;

export function ensureCategoriesBrowseCss() {
  if (typeof document === 'undefined') return;
  const id = 'hlm-categories-browse-css';
  let style = document.getElementById(id) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = id;
    document.head.appendChild(style);
  }
  style.textContent = CATEGORIES_BROWSE_CSS;
}