import type { CSSProperties } from 'react';

/** Jali-inspired lattice tile (muted terracotta on cream). */
const JALI_TILE = encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56">
  <path fill="none" stroke="#c2410c" stroke-opacity="0.09" stroke-width="0.9" d="M0 28h56M28 0v56"/>
  <path fill="none" stroke="#b45309" stroke-opacity="0.07" stroke-width="0.7" d="M0 0l56 56M56 0L0 56"/>
  <circle cx="28" cy="28" r="2.2" fill="#ea580c" fill-opacity="0.08"/>
</svg>
`.trim());

export const FOOD_DESI_SHELL_CLASS = 'hlm-desi-food-shell';

export const FOOD_DESI_SHELL_STYLE: CSSProperties = {
  background: [
    'radial-gradient(ellipse 100% 70% at 0% 0%, rgba(254, 240, 138, 0.55), transparent 52%)',
    'radial-gradient(ellipse 90% 65% at 100% 8%, rgba(253, 186, 116, 0.42), transparent 50%)',
    'radial-gradient(ellipse 80% 50% at 50% 100%, rgba(22, 101, 52, 0.06), transparent 55%)',
    'linear-gradient(180deg, #fffbf5 0%, #fff7ed 45%, #ffedd5 100%)',
  ].join(', '),
  ['--bg' as string]: '#fff7ed',
  ['--bg-elevated' as string]: '#ffffff',
  ['--bg-muted' as string]: '#ffedd5',
  ['--border' as string]: 'rgba(180, 83, 9, 0.14)',
  ['--text' as string]: '#422006',
  ['--text-muted' as string]: '#78716c',
  ['--shadow-card' as string]: '0 12px 32px rgba(120, 53, 15, 0.08), 0 1px 0 rgba(255, 255, 255, 0.9) inset',
};

export const FOOD_DESI_SKIN = `
.hlm-desi-food-shell {
  position: relative;
  isolation: isolate;
}
.hlm-desi-food-shell::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  opacity: 0.9;
  background-image: url("data:image/svg+xml,${JALI_TILE}");
  background-size: 56px 56px;
  mask-image: linear-gradient(180deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.08) 55%, transparent 100%);
  -webkit-mask-image: linear-gradient(180deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.08) 55%, transparent 100%);
}
.hlm-desi-food-shell > * {
  position: relative;
  z-index: 1;
}
.hlm-desi-food-shell header {
  background: color-mix(in srgb, #fffbf5 90%, white) !important;
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}
.hlm-desi-food-shell header button[aria-label^="Change town"] {
  border: 1px solid color-mix(in srgb, #b45309 28%, transparent) !important;
  background: linear-gradient(180deg, #ffffff 0%, #fff7ed 100%) !important;
  box-shadow: 0 8px 22px rgba(120, 53, 15, 0.07) !important;
}
.hlm-desi-food-shell .hlm-buyer-tabbar {
  background: color-mix(in srgb, #fffbf5 92%, #ffedd5) !important;
  border-top: 1px solid color-mix(in srgb, #b45309 16%, transparent) !important;
}
@media (min-width: 1024px) {
  .hlm-buyer-shell.hlm-desi-food-shell {
    background:
      radial-gradient(ellipse 100% 70% at 0% 0%, rgba(254, 240, 138, 0.45), transparent 52%),
      radial-gradient(ellipse 90% 65% at 100% 8%, rgba(253, 186, 116, 0.35), transparent 50%),
      linear-gradient(180deg, #fffbf5 0%, #fff7ed 48%, #ffedd5 100%);
    box-shadow:
      0 0 0 1px color-mix(in srgb, #b45309 14%, transparent),
      0 24px 64px rgba(120, 53, 15, 0.1);
  }
}

.hlm-desi-food-wrap {
  display: grid;
  gap: 0.75rem;
}
.hlm-desi-masthead {
  position: relative;
  border-radius: 18px;
  padding: 0.85rem 0.95rem 0.9rem;
  color: #fffaf3;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, #fcd34d 35%, transparent);
  background:
    linear-gradient(125deg, #7c2d12 0%, #c2410c 42%, #ea580c 78%, #9a3412 100%);
  box-shadow: 0 16px 40px rgba(124, 45, 18, 0.22);
}
.hlm-desi-masthead::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.35;
  background-image: url("data:image/svg+xml,${JALI_TILE}");
  background-size: 48px 48px;
  mix-blend-mode: soft-light;
}
.hlm-desi-masthead-band {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: linear-gradient(
    90deg,
    #ff9933 0%,
    #ff9933 33%,
    #ffffff 50%,
    #138808 66%,
    #138808 100%
  );
  opacity: 0.55;
}
.hlm-desi-masthead-body {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 0.28rem;
}
.hlm-desi-kicker {
  font-size: 0.65rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255, 250, 240, 0.88);
}
.hlm-desi-masthead h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.28rem, 4.2vw, 1.55rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.12;
}
.hlm-desi-masthead p {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.4;
  color: rgba(255, 247, 237, 0.92);
}
.hlm-desi-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.35rem;
}
.hlm-desi-chips span {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.2);
}

.hlm-desi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 168px), 1fr));
  gap: 0.8rem;
}
.hlm-desi-card-link {
  text-decoration: none;
  color: inherit;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.hlm-desi-card-link > div:first-child {
  border-radius: 16px !important;
  border: 1px solid color-mix(in srgb, #b45309 18%, #fef3c7) !important;
  background: #ffffff !important;
  box-shadow: var(--shadow-card) !important;
}
.hlm-desi-meta {
  padding: 0 0.15rem;
  font-size: 0.74rem;
  color: var(--text-muted);
}
.hlm-desi-muted {
  margin: 0;
  font-size: 0.9rem;
  color: var(--text-muted);
}
.hlm-desi-muted a {
  color: #c2410c;
  font-weight: 800;
}
.hlm-desi-error {
  margin: 0;
  font-size: 0.9rem;
  color: #b91c1c;
}
`;

export const FOOD_DESI_SHELL_PROPS = {
  hideTitle: true,
  showDeliveryBanner: false,
  shellClassName: FOOD_DESI_SHELL_CLASS,
  shellStyle: FOOD_DESI_SHELL_STYLE,
} as const;