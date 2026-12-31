/** Shadow Lift — soft elevated buttons (Reports ss1: Run, CSV, active tab). */
export const SHADOW_LIFT_CSS = `
  :root {
    /* ss1 — visible lift on ivory QA/admin backgrounds */
    --shadow-lift-primary:
      0 1px 0 color-mix(in srgb, var(--hlm-primary-btn-bg, var(--highlight, var(--accent))) 25%, transparent),
      0 6px 16px color-mix(in srgb, var(--hlm-primary-btn-bg, var(--highlight, var(--accent))) 52%, transparent);
    --shadow-lift-primary-hover:
      0 1px 0 color-mix(in srgb, var(--hlm-primary-btn-bg, var(--highlight, var(--accent))) 28%, transparent),
      0 10px 22px color-mix(in srgb, var(--hlm-primary-btn-bg, var(--highlight, var(--accent))) 58%, transparent);
    --shadow-lift-surface:
      0 1px 0 rgba(15, 23, 42, 0.04),
      0 3px 10px rgba(15, 23, 42, 0.1);
    --shadow-lift-surface-hover:
      0 1px 0 rgba(15, 23, 42, 0.05),
      0 6px 14px rgba(15, 23, 42, 0.14);
    --shadow-lift-ghost-hover: 0 2px 8px color-mix(in srgb, #0f172a 6%, transparent);
    --shadow-lift-danger: 0 3px 10px color-mix(in srgb, var(--danger) 22%, transparent);
  }

  .hlm-shadow-lift {
    transition:
      transform var(--motion-fast, 120ms ease),
      box-shadow var(--motion-fast, 120ms ease),
      background var(--motion-fast, 120ms ease),
      border-color var(--motion-fast, 120ms ease);
  }

  .hlm-shadow-lift:hover:not(:disabled) {
    transform: translateY(-1px);
  }

  .hlm-shadow-lift:active:not(:disabled) {
    transform: translateY(0);
  }

  @media (hover: none) {
    .hlm-shadow-lift:hover:not(:disabled) {
      transform: none;
    }
  }

  .hlm-shadow-lift--primary {
    box-shadow: var(--shadow-lift-primary);
  }

  .hlm-shadow-lift--primary:hover:not(:disabled) {
    background: var(--highlight-hover, var(--accent-hover, var(--accent)));
    box-shadow: var(--shadow-lift-primary-hover);
  }

  .hlm-shadow-lift--secondary {
    box-shadow: var(--shadow-lift-surface);
  }

  .hlm-shadow-lift--secondary:hover:not(:disabled) {
    box-shadow: var(--shadow-lift-surface-hover);
  }

  .hlm-shadow-lift--ghost:hover:not(:disabled) {
    box-shadow: var(--shadow-lift-ghost-hover);
  }

  .hlm-shadow-lift--danger {
    box-shadow: var(--shadow-lift-danger);
  }

  .hlm-shadow-lift-chip {
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 0.38rem 0.72rem;
    background: var(--bg-elevated, var(--bg));
    color: var(--text-muted);
    font-weight: 650;
    font-size: 0.72rem;
    cursor: pointer;
    font-family: inherit;
    line-height: 1.25;
    box-shadow: var(--shadow-lift-surface);
    transition:
      transform var(--motion-fast, 120ms ease),
      box-shadow var(--motion-fast, 120ms ease),
      border-color var(--motion-fast, 120ms ease),
      background var(--motion-fast, 120ms ease),
      color var(--motion-fast, 120ms ease);
  }

  .hlm-shadow-lift-chip:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: var(--shadow-lift-surface-hover);
    color: var(--text);
  }

  .hlm-shadow-lift-chip[aria-pressed='true'],
  .hlm-shadow-lift-chip--on {
    border: 1.5px solid var(--accent);
    background: var(--accent-soft);
    color: var(--accent-hover, var(--accent));
    font-weight: 800;
    box-shadow:
      0 1px 0 color-mix(in srgb, var(--accent) 12%, transparent),
      0 3px 10px color-mix(in srgb, var(--accent) 28%, transparent);
  }

  .hlm-shadow-lift-chip[aria-pressed='true']:hover:not(:disabled),
  .hlm-shadow-lift-chip--on:hover:not(:disabled) {
    box-shadow:
      0 1px 0 color-mix(in srgb, var(--accent) 14%, transparent),
      0 6px 14px color-mix(in srgb, var(--accent) 32%, transparent);
  }

  .hlm-shadow-lift-tab {
    border: none;
    background: var(--bg-elevated);
    color: var(--text);
    font-weight: 800;
    box-shadow: var(--shadow-soft, var(--shadow-lift-surface));
  }

  .hlm-buyer-order-primary-btn,
  .hlm-booking-btn-primary,
  .hlm-booking-btn-ghost,
  .hlm-dtrip-btn,
  .hlm-diag-dock-btn,
  .hlm-hs-pay-primary {
    transition:
      transform var(--motion-fast, 120ms ease),
      box-shadow var(--motion-fast, 120ms ease);
  }

  .hlm-buyer-order-primary-btn,
  .hlm-hs-pay-primary {
    box-shadow: var(--shadow-lift-primary);
  }

  .hlm-buyer-order-primary-btn:hover:not(:disabled),
  .hlm-hs-pay-primary:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: var(--shadow-lift-primary-hover);
  }

  .hlm-booking-btn-primary {
    box-shadow: 0 4px 14px color-mix(in srgb, #db2777 35%, transparent);
  }

  .hlm-booking-btn-primary:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 6px 18px color-mix(in srgb, #db2777 42%, transparent);
  }

  .hlm-booking-btn-ghost {
    box-shadow: var(--shadow-lift-surface);
  }

  .hlm-booking-btn-ghost:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: var(--shadow-lift-surface-hover);
  }

  .hlm-dtrip-btn--primary:hover:not(:disabled),
  .hlm-dtrip-btn--success:hover:not(:disabled) {
    transform: translateY(-1px);
  }

  .hlm-diag-dock-btn {
    box-shadow: var(--shadow-lift-primary);
  }

  .hlm-diag-dock-btn:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: var(--shadow-lift-primary-hover);
  }

  @media (prefers-reduced-motion: reduce) {
    .hlm-shadow-lift,
    .hlm-shadow-lift-chip {
      transition: none;
    }
    .hlm-shadow-lift:hover:not(:disabled),
    .hlm-shadow-lift-chip:hover:not(:disabled),
    .hlm-buyer-order-primary-btn:hover:not(:disabled),
    .hlm-booking-btn-primary:hover:not(:disabled),
    .hlm-booking-btn-ghost:hover:not(:disabled),
    .hlm-dtrip-btn--primary:hover:not(:disabled),
    .hlm-diag-dock-btn:hover:not(:disabled) {
      transform: none;
    }
  }
`;