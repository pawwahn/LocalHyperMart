import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { useTown } from '@/shared/town/TownContext';
import {
  fetchAvailableDrivers,
  fetchMyDriverHireOrders,
  placeDriverHire,
  syncDriverHirePayment,
  type DriverCard,
  type DriverHireOrder,
} from '@/features/driver-hire/api/driverHireApi';
import {
  formatDriverHireTripSchedule,
  partitionDriverHireTrips,
} from '@/features/driver-hire/lib/driverHireTripSections';
import { confirmOnlinePaymentResilient } from '@/features/shop/api/shopApi';
import { CheckoutDismissedError, openRazorpayCheckout } from '@/features/shop/lib/razorpayCheckout';
import { PickerDateField, PickerTimeField } from '@hlm-dates';
import {
  DRIVER_RATE_COLUMNS,
  driverRateSlots,
  moneyInr,
  moneyInrOrDash,
} from '@/features/driver-hire/lib/driverHireRateDisplay';
import {
  estimateDriverHireFare,
  formatHireDuration,
  hireDurationHours,
  hireOvernightNights,
  type DriverHireFareEstimateOpts,
} from '@/features/driver-hire/lib/driverHireFareEstimate';
import { LoadingBlock } from '@/shared/ui';
import {
  type DriverHireTripType,
  normalizeTripType,
  resolveRouteDisplay,
  tripTypeLabel,
} from '@/features/driver-hire/lib/driverHireTripType';
import { RouteGeoInput } from '@/features/driver-hire/components/RouteGeoInput';
import { ConfirmDialog } from '@/features/shop/components/ConfirmDialog';
import { useWallet } from '@/features/shop/hooks/useWallet';
import { evaluateScheduleRisk } from '@/features/driver-hire/lib/driverHireScheduleRisk';
import { maskBuyerDriverName } from '@/features/driver-hire/lib/driverDisplayName';
import {
  isHmBefore,
  isTripStartInPast,
  minTripStartTimeHm,
  minutesToTimeHm,
  timeHmToMinutes,
} from '@/features/driver-hire/lib/driverHireScheduleTimes';

const DISCLAIMER_KEY = 'hlm.driver-hire.disclaimer.ok';

const TAXI_GOLD = '#F7CE46';
const INK = '#0f1412';

const PICKER_FIELD_STYLE = {
  border: '1px solid var(--border)',
  borderRadius: 12,
  minHeight: 42,
  background: 'var(--bg-muted)',
  fontSize: '0.82rem',
  fontWeight: 700,
  boxShadow: 'none',
} as const;

const QUICK_START_TIMES = ['09:00', '12:00', '18:00'] as const;

function istDate(when: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(when);
}

const PAGE_CSS = `
  .hlm-dh-root {
    --hlm-dh-book-bar-h: 8.75rem;
    margin: -0.35rem calc(-1 * var(--shell-pad)) 0;
    width: calc(100% + 2 * var(--shell-pad));
    max-width: 100vw;
    min-width: 0;
    display: flex;
    flex-direction: column;
    min-height: calc(100dvh - var(--shell-header-height, 3.25rem));
    padding-bottom: calc(
      var(--tabbar-h, 3.65rem) + var(--hlm-dh-book-bar-h) + env(safe-area-inset-bottom, 0px) + 0.4rem
    );
    background: var(--bg);
  }

  .hlm-dh-hero {
    padding: 0.55rem var(--shell-pad) 0.85rem;
    background:
      radial-gradient(120% 90% at 100% -20%, rgba(247, 206, 70, 0.22), transparent 55%),
      linear-gradient(152deg, #053d1c 0%, var(--hero-deep) 48%, #0a5c28 100%);
    color: #fff;
    box-shadow: 0 10px 32px rgba(0, 58, 14, 0.28);
  }

  .hlm-dh-map-kicker {
    margin: 0;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: ${TAXI_GOLD};
  }

  .hlm-dh-toolbar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }

  .hlm-dh-back {
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.1);
    color: #fff;
    width: 36px;
    height: 36px;
    border-radius: 11px;
    font-size: 1.25rem;
    line-height: 1;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 140ms ease, border-color 140ms ease;
    backdrop-filter: blur(6px);
  }

  .hlm-dh-hero-tag {
    margin: 0.45rem 0 0 2.75rem;
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1.35;
    color: rgba(255, 255, 255, 0.82);
    max-width: 28rem;
  }

  @media (hover: hover) {
    .hlm-dh-back:hover {
      background: rgba(255, 255, 255, 0.18);
      border-color: rgba(255, 255, 255, 0.35);
    }

    .hlm-dh-quick-chip:hover:not(.hlm-dh-quick-chip--on) {
      border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
      background: var(--accent-soft);
    }

    .hlm-dh-cta:not(:disabled):hover {
      filter: brightness(1.04);
      box-shadow: 0 10px 28px rgba(247, 206, 70, 0.45);
    }
  }

  .hlm-dh-page-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.15rem;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.15;
    color: #fff;
  }

  .hlm-dh-sheet {
    position: relative;
    flex: 1;
    min-height: 0;
    margin-top: -0.55rem;
    padding: 0.55rem var(--shell-pad) 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    border-radius: 18px 18px 0 0;
    background: var(--bg);
    box-shadow: 0 -4px 24px rgba(15, 20, 18, 0.06);
  }

  .hlm-dh-sheet > .hlm-dh-flow--pick {
    flex: 1 1 auto;
    min-height: 0;
  }

  .hlm-dh-flow {
    width: 100%;
    max-width: 36rem;
    margin-inline: auto;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    min-width: 0;
  }

  .hlm-dh-flow--wide {
    max-width: min(54rem, 100%);
  }

  .hlm-dh-flow--pick {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .hlm-dh-plan-card {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.55rem 0.55rem 0.5rem;
    border-radius: var(--radius-lg);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-card);
  }

  .hlm-dh-plan-divider {
    height: 1px;
    margin: 0.1rem 0;
    background: linear-gradient(90deg, transparent, var(--border), transparent);
  }

  .hlm-dh-route {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 0.3rem 0.4rem;
    align-items: stretch;
    padding: 0.15rem 0.1rem 0.05rem;
  }

  .hlm-dh-route-rail {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0.35rem 0 0.2rem;
    gap: 0;
  }

  .hlm-dh-dot {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    flex-shrink: 0;
  }

  .hlm-dh-dot--pick {
    background: #22c55e;
    box-shadow: 0 0 0 3px rgba(34,197,94,0.25);
  }

  .hlm-dh-dot--drop {
    background: #ef4444;
    box-shadow: 0 0 0 3px rgba(239,68,68,0.22);
  }

  .hlm-dh-route-line {
    flex: 1;
    width: 2px;
    min-height: 18px;
    margin: 3px 0;
    border-radius: 2px;
    background: linear-gradient(180deg, #22c55e, #ef4444);
    opacity: 0.45;
  }

  .hlm-dh-route-fields {
    display: grid;
    gap: 0.35rem;
    min-width: 0;
  }

  .hlm-dh-geo-wrap {
    position: relative;
    min-width: 0;
  }

  .hlm-dh-geo-hint {
    display: block;
    font-size: 0.62rem;
    font-weight: 600;
    color: var(--text-muted);
    margin-top: 2px;
    padding-left: 0.25rem;
  }

  .hlm-dh-schedule-risk {
    margin-top: 0.5rem;
    padding: 0.65rem 0.75rem;
    border-radius: 12px;
    border: 2px solid var(--danger, #c62828);
    background: rgba(198, 40, 40, 0.06);
  }

  .hlm-dh-schedule-risk-title {
    margin: 0 0 0.35rem;
    font-size: 0.82rem;
    font-weight: 800;
    color: var(--danger, #c62828);
  }

  .hlm-dh-schedule-risk-body,
  .hlm-dh-schedule-risk-note {
    margin: 0 0 0.35rem;
    font-size: 0.75rem;
    line-height: 1.45;
    color: var(--text);
  }

  .hlm-dh-schedule-risk-note {
    color: var(--text-muted);
  }

  .hlm-dh-schedule-risk-ack {
    display: flex;
    gap: 0.45rem;
    align-items: flex-start;
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1.35;
    cursor: pointer;
  }

  .hlm-dh-route-distance {
    margin: 0.35rem 0 0;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--text-muted);
  }

  .hlm-dh-route-preview-dist {
    font-size: 0.65rem;
    font-weight: 700;
    color: var(--text-muted);
    margin-left: 0.35rem;
  }

  .hlm-dh-geo-suggest {
    position: absolute;
    z-index: 40;
    left: 0;
    right: 0;
    top: 100%;
    margin: 4px 0 0;
    padding: 0.25rem 0;
    list-style: none;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: var(--shadow-card);
    max-height: 12rem;
    overflow: auto;
  }

  .hlm-dh-geo-suggest button {
    width: 100%;
    text-align: left;
    border: none;
    background: transparent;
    padding: 0.35rem 0.5rem;
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--text);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .hlm-dh-geo-suggest button:hover,
  .hlm-dh-geo-suggest button:focus-visible {
    background: var(--bg-muted);
  }

  .hlm-dh-geo-suggest-sub {
    font-size: 0.65rem;
    font-weight: 500;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hlm-dh-route-input {
    width: 100%;
    border: none;
    background: var(--bg-muted);
    border-radius: 10px;
    font-size: 0.84rem;
    font-weight: 600;
    color: var(--text);
    padding: 0.42rem 0.5rem;
    outline: none;
    min-width: 0;
    transition: box-shadow 140ms ease, background 140ms ease;
  }

  .hlm-dh-route-input:focus {
    background: var(--bg-elevated);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 30%, transparent);
  }

  .hlm-dh-trip-type-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem 0.5rem;
  }

  .hlm-dh-trip-type-label {
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .hlm-dh-trip-type-chips {
    display: flex;
    gap: 0.32rem;
    flex-wrap: wrap;
  }

  .hlm-dh-route-preview {
    margin: 0.15rem 0 0;
    padding: 0.48rem 0.52rem;
    border-radius: 11px;
    border: 1.5px solid color-mix(in srgb, var(--text) 22%, var(--border));
    background: var(--bg-muted);
    font-size: 0.78rem;
    font-weight: 700;
    line-height: 1.4;
    color: var(--text);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .hlm-dh-route-preview-tag {
    flex-shrink: 0;
    font-size: 0.58rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 0.18rem 0.42rem;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--hero-deep);
    border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  }

  .hlm-dh-route-preview-path {
    min-width: 0;
    flex: 1 1 auto;
  }

  .hlm-dh-route-preview--round .hlm-dh-route-leg--return {
    color: var(--accent-hover);
    font-weight: 800;
  }

  .hlm-dh-route-leg {
    white-space: nowrap;
  }

  .hlm-dh-route-arrow {
    margin: 0 0.12rem;
    color: var(--text-muted);
    font-weight: 800;
  }

  .hlm-dh-oneway-backdrop {
    position: fixed;
    inset: 0;
    z-index: 95;
    background: rgba(15, 20, 18, 0.55);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.85rem;
  }

  .hlm-dh-oneway-dialog {
    width: 100%;
    max-width: 22rem;
    padding: 1rem 1rem 0.9rem;
    border-radius: var(--radius-lg);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-elevated);
  }

  .hlm-dh-oneway-warn {
    margin: 0.55rem 0 0;
    font-size: 0.82rem;
    font-weight: 700;
    line-height: 1.45;
    color: var(--danger);
  }

  .hlm-dh-oneway-sub {
    margin: 0.4rem 0 0;
    font-size: 0.74rem;
    line-height: 1.4;
    color: var(--text-muted);
    font-weight: 600;
  }

  .hlm-dh-route-input::placeholder {
    color: var(--text-muted);
    font-weight: 500;
  }

  .hlm-dh-route-divider {
    height: 1px;
    background: color-mix(in srgb, var(--border) 70%, transparent);
  }

  .hlm-dh-swap {
    align-self: center;
    border: 1px solid var(--border);
    background: var(--bg-muted);
    color: var(--accent);
    width: 38px;
    height: 38px;
    border-radius: 12px;
    font-size: 1rem;
    font-weight: 800;
    cursor: pointer;
    flex-shrink: 0;
    box-shadow: var(--shadow-soft);
  }

  .hlm-dh-schedule-card {
    display: grid;
    gap: 0.32rem;
    padding: 0;
    background: transparent;
    border: none;
    box-shadow: none;
  }

  .hlm-dh-schedule-title {
    margin: 0;
    font-size: 0.7rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .hlm-dh-schedule {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.28rem;
  }

  @media (min-width: 520px) {
    .hlm-dh-schedule--round {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  .hlm-dh-hire-duration {
    margin: 0;
    flex: 1 1 100%;
    font-size: 0.65rem;
    font-weight: 650;
    color: var(--text-muted);
    line-height: 1.25;
  }

  .hlm-dh-hire-duration strong {
    color: var(--text);
    font-weight: 800;
  }

  .hlm-dh-driver-est {
    display: block;
    margin-top: 0.08rem;
    font-size: 0.62rem;
    font-weight: 800;
    color: var(--accent);
  }

  .hlm-dh-rate-value--est {
    font-weight: 800;
    color: var(--accent);
  }

  .hlm-dh-field {
    display: grid;
    gap: 0.12rem;
    min-width: 0;
  }

  .hlm-dh-field-label {
    font-size: 0.58rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
  }

  .hlm-dh-schedule .hlm-picker-date-wrap:focus-within .hlm-picker-date-input,
  .hlm-dh-schedule .hlm-picker-time-wrap:focus-within .hlm-picker-time-input {
    border-color: var(--accent) !important;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent);
    background: var(--bg-elevated) !important;
  }

  .hlm-dh-schedule .hlm-picker-date-icon,
  .hlm-dh-schedule .hlm-picker-time-icon {
    color: var(--accent);
  }

  .hlm-dh-schedule-foot {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'duration duration'
      'quick halting';
    align-items: center;
    gap: 0.22rem 0.35rem;
  }

  .hlm-dh-hire-duration {
    grid-area: duration;
    min-height: 2.5em;
  }

  .hlm-dh-quick-times {
    grid-area: quick;
  }

  .hlm-dh-halting-row {
    grid-area: halting;
    justify-self: end;
  }

  @media (max-width: 520px) {
    .hlm-dh-schedule-foot {
      grid-template-columns: 1fr;
      grid-template-areas:
        'duration'
        'quick'
        'halting';
    }

    .hlm-dh-halting-row {
      justify-self: stretch;
      justify-content: space-between;
      padding-top: 0.15rem;
      border-top: 1px solid color-mix(in srgb, ${TAXI_GOLD} 22%, var(--border));
    }
  }

  .hlm-dh-quick-times {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.22rem;
    min-width: 0;
    flex: 1 1 auto;
  }

  .hlm-dh-quick-label {
    font-size: 0.62rem;
    font-weight: 700;
    color: var(--text-muted);
    margin-right: 0.1rem;
  }

  .hlm-dh-quick-chip {
    border: 1px solid color-mix(in srgb, var(--border) 85%, transparent);
    background: var(--bg-elevated);
    color: var(--text);
    border-radius: 999px;
    padding: 0.22rem 0.45rem;
    font-size: 0.64rem;
    font-weight: 800;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .hlm-dh-quick-chip--on {
    background: var(--accent);
    border-color: var(--hero-deep);
    color: #fff;
    box-shadow: 0 2px 10px color-mix(in srgb, var(--accent) 35%, transparent);
  }

  .hlm-dh-halting-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.22rem 0.3rem;
    margin: 0;
    flex: 0 1 auto;
  }

  .hlm-dh-halting-label {
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
    min-width: 4.5rem;
    font-size: 0.58rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .hlm-dh-halting-chips {
    display: flex;
    gap: 0.32rem;
  }

  .hlm-dh-halt-badge {
    display: inline-flex;
    align-items: center;
    font-size: 0.62rem;
    font-weight: 800;
    padding: 0.18rem 0.42rem;
    border-radius: 999px;
    background: color-mix(in srgb, #0ea5e9 16%, var(--bg-elevated));
    border: 1px solid color-mix(in srgb, #0ea5e9 35%, transparent);
    color: #0369a1;
  }

  .hlm-dh-tip {
    display: none;
  }

  .hlm-dh-section-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.15rem 0.1rem 0.05rem;
  }

  .hlm-dh-section-kicker {
    margin: 0;
    font-size: 0.58rem;
    font-weight: 800;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--accent);
  }

  .hlm-dh-section-title {
    margin: 0.08rem 0 0;
    font-size: 0.92rem;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: var(--text);
    line-height: 1.2;
  }

  .hlm-dh-drivers-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .hlm-dh-drivers-title {
    margin: 0;
    font-size: 0.78rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: var(--text);
  }

  .hlm-dh-drivers-actions {
    display: flex;
    gap: 0.35rem;
  }

  .hlm-dh-text-btn {
    border: none;
    background: none;
    padding: 0.25rem 0.35rem;
    font-size: 0.68rem;
    font-weight: 750;
    color: var(--accent);
    cursor: pointer;
  }

  .hlm-dh-rates-block {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    min-width: 0;
    min-height: 0;
    flex: 0 1 auto;
    padding: 0.5rem;
    border-radius: var(--radius-lg);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-card);
  }

  .hlm-dh-rates-block--fill {
    flex: 1 1 auto;
    min-height: 9rem;
    min-width: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    max-height: calc(
      100dvh - var(--shell-header-height, 3.25rem) - var(--hlm-dh-book-bar-h) - var(--tabbar-h, 3.65rem) -
        env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 12rem
    );
  }

  .hlm-dh-rates-block--searched {
    min-height: 9rem;
  }

  @media (min-width: 900px) {
    .hlm-dh-rates-block--fill,
    .hlm-dh-rates-block--searched {
      min-height: 12rem;
    }

    .hlm-dh-rates-block--fill {
      max-height: calc(
        100dvh - var(--shell-header-height, 3.25rem) - var(--hlm-dh-book-bar-h) - var(--tabbar-h, 3.65rem) -
          env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 7rem
      );
    }

    .hlm-dh-book-stage--pick .hlm-dh-rates-block--fill {
      max-height: calc(
        100dvh - var(--shell-header-height, 3.25rem) - var(--hlm-dh-book-bar-h) - var(--tabbar-h, 3.65rem) -
          env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 5.5rem
      );
    }
  }

  .hlm-dh-table-wrap {
    flex: 1 1 auto;
    min-height: 6rem;
    min-width: 0;
    overflow: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    border: 1.5px solid color-mix(in srgb, var(--text) 22%, var(--border));
    border-radius: 12px;
    background: var(--bg-muted);
    padding: 0.35rem 0.32rem 0.38rem;
    scroll-padding-bottom: 0.5rem;
  }

  .hlm-dh-rates-block--fill .hlm-dh-table-wrap,
  .hlm-dh-rates-block--fill .hlm-dh-mobile-drivers {
    mask-image: linear-gradient(to bottom, #000 calc(100% - 1.1rem), transparent 100%);
  }

  .hlm-dh-table-wrap--wide {
    display: none;
  }

  .hlm-dh-mobile-drivers {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    flex: 1 1 auto;
    min-height: 6rem;
    min-width: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    scroll-padding-bottom: 0.5rem;
    padding-bottom: 0.25rem;
  }

  @media (min-width: 560px) {
    .hlm-dh-table-wrap--wide {
      display: block;
    }

    .hlm-dh-mobile-drivers {
      display: none;
    }
  }

  .hlm-dh-table {
    width: 100%;
    min-width: 34.5rem;
    border-collapse: separate;
    border-spacing: 0 0.4rem;
    table-layout: auto;
    --hlm-dh-row-outline: color-mix(in srgb, var(--text) 38%, #94a3b8);
  }

  .hlm-dh-table th,
  .hlm-dh-table td {
    padding: 0.42rem 0.28rem;
    vertical-align: middle;
  }

  .hlm-dh-table thead th {
    border-bottom: 1.5px solid color-mix(in srgb, var(--text) 25%, var(--border));
  }

  .hlm-dh-table tbody td {
    background: var(--bg-elevated);
    border-top: 1.5px solid var(--hlm-dh-row-outline);
    border-bottom: 1.5px solid var(--hlm-dh-row-outline);
    padding-top: 0.5rem;
    padding-bottom: 0.5rem;
  }

  .hlm-dh-table tbody td:first-child {
    border-left: 1.5px solid var(--hlm-dh-row-outline);
    border-radius: 10px 0 0 10px;
  }

  .hlm-dh-table tbody td:last-child {
    border-right: 1.5px solid var(--hlm-dh-row-outline);
    border-radius: 0 10px 10px 0;
  }

  .hlm-dh-table thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 0.48rem 0.28rem;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
    text-align: center;
    line-height: 1.2;
    background: linear-gradient(180deg, var(--bg-elevated), var(--bg-muted));
    box-shadow: 0 1px 0 var(--border);
  }

  .hlm-dh-col-driver {
    width: 8.25rem;
    min-width: 7.5rem;
  }

  .hlm-dh-col-rate {
    width: 3.35rem;
    min-width: 3.15rem;
  }

  .hlm-dh-table th.hlm-dh-th-driver,
  .hlm-dh-table .hlm-dh-td-driver {
    position: sticky;
    left: 0;
    z-index: 2;
    background: var(--bg-elevated);
    box-shadow: 4px 0 8px -4px rgba(15, 23, 42, 0.12);
  }

  .hlm-dh-table thead th.hlm-dh-th-driver {
    z-index: 3;
    background: linear-gradient(180deg, var(--bg-elevated), var(--bg-muted));
  }

  .hlm-dh-table tbody tr.hlm-dh-tr--on td {
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent) 65%, var(--text));
  }

  .hlm-dh-table tbody tr.hlm-dh-tr--on .hlm-dh-td-driver {
    background: var(--accent-soft);
  }

  .hlm-dh-table th.hlm-dh-th-driver {
    text-align: left;
    padding-left: 0.4rem;
    padding-right: 0.2rem;
  }

  .hlm-dh-col-pick {
    width: 2rem;
    min-width: 2rem;
  }

  .hlm-dh-table .hlm-dh-td-rate {
    border-left: 1px solid color-mix(in srgb, var(--text) 12%, var(--border));
  }

  .hlm-dh-table thead th:not(.hlm-dh-th-driver):not(.hlm-dh-th-pick) {
    border-left: 1px solid color-mix(in srgb, var(--text) 12%, var(--border));
  }

  .hlm-dh-table th.hlm-dh-th-pick {
    padding: 0.42rem 0.4rem 0.42rem 0.12rem;
  }

  .hlm-dh-table tbody tr {
    cursor: pointer;
    transition: background 100ms ease;
  }

  .hlm-dh-table tbody tr:active td {
    background: color-mix(in srgb, var(--bg-muted) 55%, var(--bg-elevated));
  }

  .hlm-dh-table tbody tr.hlm-dh-tr--on {
    box-shadow: none;
  }

  .hlm-dh-table tbody tr.hlm-dh-tr--on td:first-child {
    box-shadow: inset 4px 0 0 var(--accent);
  }

  .hlm-dh-td-driver {
    text-align: left;
    padding-left: 0.4rem;
    padding-right: 0.2rem;
    overflow: hidden;
  }

  .hlm-dh-driver-name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    font-size: 0.78rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.22;
    overflow: hidden;
    color: var(--text);
  }

  .hlm-dh-driver-meta {
    margin: 0.12rem 0 0;
    font-size: 0.67rem;
    color: var(--text-muted);
    font-weight: 600;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hlm-dh-rating {
    font-weight: 700;
    color: #b45309;
  }

  .hlm-dh-td-rate {
    text-align: center;
    padding-left: 0.12rem;
    padding-right: 0.12rem;
  }

  .hlm-dh-rate-value {
    font-size: 0.74rem;
    font-weight: 800;
    color: var(--text);
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    white-space: nowrap;
  }

  .hlm-dh-m-card {
    width: 100%;
    text-align: left;
    padding: 0.55rem 0.58rem 0.52rem;
    border-radius: 12px;
    border: 1.5px solid color-mix(in srgb, var(--text) 38%, #94a3b8);
    background: var(--bg-elevated);
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
    cursor: pointer;
    transition: border-color 120ms ease, box-shadow 120ms ease, background 120ms ease;
    -webkit-tap-highlight-color: transparent;
  }

  .hlm-dh-m-card--on {
    border-color: color-mix(in srgb, var(--accent) 70%, var(--text));
    background: var(--accent-soft);
    box-shadow:
      0 2px 10px rgba(0, 145, 17, 0.12),
      inset 4px 0 0 var(--accent);
  }

  .hlm-dh-m-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.45rem;
  }

  .hlm-dh-m-head .hlm-dh-driver-id {
    flex: 1;
    min-width: 0;
  }

  .hlm-dh-m-card .hlm-dh-driver-name {
    font-size: 0.84rem;
    -webkit-line-clamp: 2;
  }

  .hlm-dh-m-card .hlm-dh-driver-meta {
    font-size: 0.7rem;
    margin-top: 0.14rem;
  }

  .hlm-dh-m-card .hlm-dh-check {
    width: 22px;
    height: 22px;
    flex-shrink: 0;
    margin-top: 0.1rem;
  }

  .hlm-dh-m-rates {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.32rem;
    margin-top: 0.48rem;
  }

  .hlm-dh-m-rate {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 2.65rem;
    padding: 0.28rem 0.2rem;
    border-radius: 9px;
    background: color-mix(in srgb, var(--bg-muted) 72%, var(--bg-elevated));
    border: 1px solid color-mix(in srgb, var(--border) 65%, transparent);
  }

  .hlm-dh-m-card--on .hlm-dh-m-rate {
    border-color: color-mix(in srgb, ${TAXI_GOLD} 28%, var(--border));
    background: color-mix(in srgb, ${TAXI_GOLD} 8%, var(--bg-muted));
  }

  .hlm-dh-m-rate-label {
    font-size: 0.58rem;
    font-weight: 800;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: var(--text-muted);
    line-height: 1.1;
    text-align: center;
  }

  .hlm-dh-m-rate-amt {
    margin-top: 0.14rem;
    font-size: 0.8rem;
    font-weight: 800;
    color: var(--text);
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }

  .hlm-dh-m-rate-amt--empty {
    color: var(--text-muted);
    font-weight: 600;
    font-size: 0.76rem;
  }

  .hlm-dh-rate-value--empty {
    color: var(--text-muted);
    font-weight: 600;
  }

  .hlm-dh-td-pick {
    text-align: center;
    padding-right: 0.45rem;
  }

  .hlm-dh-check {
    display: inline-grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 5px;
    border: 2px solid var(--border);
    font-size: 0.65rem;
    font-weight: 900;
    line-height: 1;
    color: transparent;
    vertical-align: middle;
  }

  .hlm-dh-check--on {
    border-color: var(--hero-deep);
    background: var(--accent);
    color: #fff;
  }

  .hlm-dh-empty {
    text-align: center;
    padding: 0.85rem 0.75rem;
    border-radius: var(--radius-md);
    border: 1px dashed var(--border);
    background: var(--bg-muted);
    font-size: 0.78rem;
    color: var(--text-muted);
    line-height: 1.45;
    width: 100%;
  }

  .hlm-dh-rates-block--idle {
    justify-content: center;
    align-items: stretch;
    padding: 0.55rem;
    min-height: auto;
  }

  .hlm-dh-waiting {
    display: grid;
    gap: 0.55rem;
    width: 100%;
  }

  .hlm-dh-steps {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.35rem;
  }

  .hlm-dh-step {
    display: grid;
    gap: 0.18rem;
    justify-items: center;
    text-align: center;
    padding: 0.45rem 0.28rem 0.5rem;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: var(--bg-muted);
    min-width: 0;
  }

  .hlm-dh-step-num {
    width: 1.65rem;
    height: 1.65rem;
    border-radius: 999px;
    display: grid;
    place-items: center;
    font-size: 0.72rem;
    font-weight: 900;
    color: var(--text-muted);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
  }

  .hlm-dh-step-label {
    font-size: 0.68rem;
    font-weight: 800;
    color: var(--text);
    line-height: 1.15;
  }

  .hlm-dh-step-hint {
    font-size: 0.58rem;
    font-weight: 600;
    color: var(--text-muted);
    line-height: 1.2;
  }

  .hlm-dh-step--done {
    border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
    background: var(--accent-soft);
  }

  .hlm-dh-step--done .hlm-dh-step-num {
    background: var(--accent);
    border-color: var(--hero-deep);
    color: #fff;
  }

  .hlm-dh-step--active {
    border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
    background: var(--bg-elevated);
    box-shadow: 0 4px 14px rgba(0, 145, 17, 0.1);
  }

  .hlm-dh-step--active .hlm-dh-step-num {
    background: var(--highlight-soft);
    border-color: color-mix(in srgb, ${TAXI_GOLD} 65%, var(--border));
    color: ${INK};
  }

  .hlm-dh-waiting-msg {
    margin: 0;
    text-align: center;
    font-size: 0.74rem;
    font-weight: 600;
    line-height: 1.4;
    color: var(--text-muted);
    padding: 0 0.25rem;
  }

  .hlm-dh-book-stage {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    min-width: 0;
    flex: 1 1 auto;
    min-height: 0;
  }

  @media (min-width: 900px) {
    .hlm-dh-book-stage--pick {
      display: grid;
      grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
      gap: 0.55rem;
      align-items: stretch;
    }

    .hlm-dh-book-stage--pick .hlm-dh-plan-card {
      max-height: calc(
        100dvh - var(--shell-header-height, 3.25rem) - var(--hlm-dh-book-bar-h) - var(--tabbar-h, 3.65rem) - 5.5rem
      );
      overflow: auto;
      overscroll-behavior: contain;
    }
  }

  .hlm-dh-book-results {
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
    min-width: 0;
  }

  .hlm-dh-book-results--pick {
    flex: 1 1 auto;
    min-height: 0;
  }

  .hlm-dh-scroll-hint {
    margin: 0;
    font-size: 0.62rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: var(--text-muted);
    line-height: 1.25;
  }

  .hlm-dh-segment {
    display: flex;
    padding: 0.2rem;
    border-radius: 14px;
    background: var(--bg-muted);
    border: 1px solid var(--border);
    gap: 0.15rem;
    width: 100%;
  }

  .hlm-dh-segment button {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    border-radius: 11px;
    padding: 0.48rem 0.35rem;
    font-size: 0.72rem;
    font-weight: 800;
    color: var(--text-muted);
    cursor: pointer;
    line-height: 1.15;
    transition: color 140ms ease, background 140ms ease, box-shadow 140ms ease;
  }

  .hlm-dh-segment button[aria-selected="true"] {
    background: var(--bg-elevated);
    color: var(--text);
    box-shadow: var(--shadow-soft);
    outline: 2px solid color-mix(in srgb, var(--accent) 25%, transparent);
  }

  .hlm-dh-segment-badge {
    display: inline-flex;
    margin-left: 0.22rem;
    min-width: 1rem;
    padding: 0 0.32rem;
    border-radius: 999px;
    font-size: 0.58rem;
    font-weight: 800;
    background: var(--accent);
    color: #fff;
  }

  .hlm-dh-trips {
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
    min-height: 0;
    flex: 1 1 auto;
    overflow: auto;
    overscroll-behavior: contain;
    padding-bottom: 0.25rem;
  }

  .hlm-dh-trip-card {
    border: 1px solid color-mix(in srgb, var(--border) 75%, #fff);
    border-radius: 14px;
    padding: 0.45rem 0.5rem;
    background: var(--bg-elevated);
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.06);
    display: grid;
    gap: 0.35rem;
    cursor: pointer;
    text-align: left;
    width: 100%;
    font: inherit;
    color: inherit;
  }

  .hlm-dh-trip-card:active {
    transform: scale(0.995);
  }

  .hlm-dh-trip-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.45rem;
  }

  .hlm-dh-trip-meta {
    margin: 0;
    font-size: 0.62rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .hlm-dh-trip-num {
    margin: 0.12rem 0 0;
    font-size: 0.88rem;
    font-weight: 800;
    letter-spacing: -0.02em;
  }

  .hlm-dh-trip-when {
    margin: 0.1rem 0 0;
    display: grid;
    gap: 0.12rem;
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--text-muted);
    line-height: 1.35;
    text-align: left;
  }

  .hlm-dh-trip-when-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.22rem;
  }

  .hlm-dh-trip-when-k {
    font-size: 0.58rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
    flex: 0 0 auto;
    min-width: 2.35rem;
  }

  .hlm-dh-trip-when-v {
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--text);
  }

  .hlm-dh-trip-status {
    flex-shrink: 0;
    font-size: 0.62rem;
    font-weight: 800;
    padding: 0.26rem 0.45rem;
    border-radius: 999px;
    background: color-mix(in srgb, ${TAXI_GOLD} 28%, var(--bg-muted));
    color: ${INK};
    line-height: 1.2;
    max-width: 42%;
    text-align: right;
  }

  .hlm-dh-trip-route {
    font-size: 0.76rem;
    line-height: 1.35;
    display: grid;
    gap: 0.22rem;
  }

  .hlm-dh-trip-route span {
    display: flex;
    gap: 0.35rem;
    align-items: flex-start;
  }

  .hlm-dh-driver-trust {
    padding: 0.38rem 0.42rem;
    border-radius: 12px;
    background: color-mix(in srgb, #22c55e 10%, var(--bg-muted));
    border: 1px solid color-mix(in srgb, #22c55e 28%, transparent);
    display: grid;
    gap: 0.28rem;
  }

  .hlm-dh-driver-trust-title {
    margin: 0;
    font-size: 0.6rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #166534;
  }

  .hlm-dh-driver-trust-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0.28rem 0.45rem;
    font-size: 0.72rem;
    line-height: 1.25;
  }

  .hlm-dh-driver-trust-grid dt {
    margin: 0;
    font-size: 0.58rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--text-muted);
  }

  .hlm-dh-driver-trust-grid dd {
    margin: 0.06rem 0 0;
    font-weight: 800;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }

  .hlm-dh-driver-trust-grid a {
    color: var(--accent);
    text-decoration: none;
  }

  .hlm-dh-trip-pending {
    margin: 0;
    font-size: 0.72rem;
    color: var(--text-muted);
    line-height: 1.35;
  }

  .hlm-dh-footer {
    position: fixed;
    left: 50%;
    transform: translateX(-50%);
    width: min(100%, calc(36rem + 2 * var(--shell-pad)));
    bottom: calc(3.65rem + env(safe-area-inset-bottom, 0px));
    z-index: 24;
    padding: 0.45rem var(--shell-pad) 0.5rem;
    pointer-events: none;
    box-sizing: border-box;
  }

  .hlm-dh-footer--wide {
    width: min(100%, calc(54rem + 2 * var(--shell-pad)));
  }

  .hlm-dh-footer-inner {
    pointer-events: auto;
    display: grid;
    gap: 0.38rem;
    padding: 0.55rem 0.6rem 0.58rem;
    border-radius: var(--radius-lg);
    background: color-mix(in srgb, var(--bg-elevated) 96%, transparent);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-elevated);
    backdrop-filter: blur(12px);
    max-width: 36rem;
    margin-inline: auto;
  }

  .hlm-dh-footer--wide .hlm-dh-footer-inner {
    max-width: 54rem;
  }

  .hlm-dh-footer-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.72rem;
    color: var(--text-muted);
  }

  .hlm-dh-wallet-use {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
    margin: 0 0 0.65rem;
    padding: 0.5rem 0.55rem;
    border-radius: 12px;
    border: 1px solid color-mix(in srgb, ${TAXI_GOLD} 38%, var(--border));
    background: color-mix(in srgb, ${TAXI_GOLD} 10%, var(--bg-elevated));
    font-size: 0.78rem;
    line-height: 1.35;
    cursor: pointer;
  }
  .hlm-dh-wallet-use input {
    margin-top: 0.15rem;
    flex-shrink: 0;
  }
  .hlm-dh-footer-wallet {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.72rem;
    color: var(--text-muted);
    margin-bottom: 0.15rem;
  }
  .hlm-dh-footer-wallet label {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    cursor: pointer;
    font-weight: 650;
  }
  .hlm-dh-footer-wallet strong {
    color: #0f766e;
    font-weight: 800;
  }
  .hlm-dh-footer-fee {
    font-weight: 800;
    color: var(--text);
    font-size: 0.82rem;
  }

  .hlm-dh-cta {
    min-height: 50px;
    border: none;
    border-radius: 14px;
    font-size: 0.9rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    background: linear-gradient(180deg, ${TAXI_GOLD} 0%, color-mix(in srgb, ${TAXI_GOLD} 88%, #e8a800) 100%);
    color: ${INK};
    cursor: pointer;
    box-shadow: 0 6px 22px rgba(247, 206, 70, 0.38);
  }

  .hlm-dh-cta:disabled {
    opacity: 0.55;
    cursor: not-allowed;
    box-shadow: none;
  }

  .hlm-dh-cta--route {
    background: color-mix(in srgb, ${TAXI_GOLD} 88%, #fff);
    color: ${INK};
    font-size: 0.84rem;
  }

  .hlm-dh-footer-hint {
    margin: 0;
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--text-muted);
    line-height: 1.3;
  }

  .hlm-dh-route--warn .hlm-dh-route-input::placeholder {
    color: color-mix(in srgb, var(--danger) 75%, var(--text-muted));
    font-weight: 700;
  }

  .hlm-dh-disclaimer-backdrop {
    position: fixed;
    inset: 0;
    z-index: 90;
    background: rgba(0,0,0,0.55);
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding: 0.75rem;
    animation: hlm-dh-fade 240ms ease both;
  }

  @keyframes hlm-dh-fade {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .hlm-dh-disclaimer {
    width: 100%;
    max-width: var(--shell-max);
    background: var(--bg-elevated);
    border-radius: 20px;
    padding: 1rem 1rem 0.85rem;
    animation: hlm-dh-rise 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @keyframes hlm-dh-rise {
    from { transform: translateY(24px); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
  }
`;

function money(n: number) {
  return `₹${Number(n || 0).toFixed(0)}`;
}

function formatExperienceYears(y: number): string {
  if (!Number.isFinite(y) || y <= 0) return '';
  const label = y % 1 === 0 ? String(y) : y.toFixed(1).replace(/\.0$/, '');
  return `${label}y`;
}

function driverMetaParts(driver: DriverCard, serviceTownId: string): string[] {
  const parts = [
    `★${driver.displayRating.toFixed(1)}`,
    formatExperienceYears(driver.experienceYears) ?? '',
    driver.online ? 'On' : '',
    driver.haltingAvailable ? 'Halt' : '',
  ];
  if (driver.distanceKm != null && driver.distanceKm > 0) {
    const km =
      driver.distanceKm < 1 ? 'under 1 km' : `${driver.distanceKm % 1 === 0 ? driver.distanceKm : driver.distanceKm.toFixed(1)} km`;
    if (driver.homeTownId && driver.homeTownId !== serviceTownId && driver.homeTownDisplayName) {
      const short = driver.homeTownDisplayName.split(',')[0]?.trim() || driver.homeTownDisplayName;
      parts.push(`${short} · ${km}`);
    } else {
      parts.push(km);
    }
  }
  return parts.filter(Boolean);
}

function DriverMobileList({
  drivers,
  selected,
  onToggle,
  tripStartIso,
  returnEndIso,
  fareEstimateOpts,
  serviceTownId,
}: {
  drivers: DriverCard[];
  selected: Set<string>;
  onToggle: (userId: string) => void;
  tripStartIso: string;
  returnEndIso: string;
  fareEstimateOpts: DriverHireFareEstimateOpts;
  serviceTownId: string;
}) {
  const showEst = Boolean(tripStartIso && returnEndIso);
  return (
    <div className="hlm-dh-mobile-drivers" role="list" aria-label="Available drivers">
      {drivers.map((driver) => {
        const on = selected.has(driver.userId);
        const slots = driverRateSlots(driver);
        const meta = driverMetaParts(driver, serviceTownId).join(' · ');
        const est =
          showEst && tripStartIso && returnEndIso
            ? estimateDriverHireFare(driver, tripStartIso, returnEndIso, fareEstimateOpts)
            : null;
        return (
          <button
            key={driver.userId}
            type="button"
            role="listitem"
            className={`hlm-dh-m-card ${on ? 'hlm-dh-m-card--on' : ''}`}
            aria-pressed={on}
            onClick={() => onToggle(driver.userId)}
          >
            <div className="hlm-dh-m-head">
              <span className="hlm-dh-driver-id">
                <span className="hlm-dh-driver-name">{maskBuyerDriverName(driver.displayName)}</span>
                <p className="hlm-dh-driver-meta">
                  <span className="hlm-dh-rating">{meta}</span>
                  {est != null ? (
                    <span className="hlm-dh-driver-est">Est. {moneyInr(est)}</span>
                  ) : null}
                </p>
              </span>
              <span className={`hlm-dh-check ${on ? 'hlm-dh-check--on' : ''}`} aria-hidden>
                {on ? '✓' : ''}
              </span>
            </div>
            <div className="hlm-dh-m-rates" aria-label={`Rates for ${maskBuyerDriverName(driver.displayName)}`}>
              {slots.map((row) => (
                <div key={row.key} className="hlm-dh-m-rate" title={row.label}>
                  <span className="hlm-dh-m-rate-label">{row.shortLabel}</span>
                  <span
                    className={`hlm-dh-m-rate-amt ${row.amount > 0 ? '' : 'hlm-dh-m-rate-amt--empty'}`}
                  >
                    {moneyInrOrDash(row.amount)}
                  </span>
                </div>
              ))}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function DriverTable({
  drivers,
  selected,
  onToggle,
  tripStartIso,
  returnEndIso,
  fareEstimateOpts,
  serviceTownId,
}: {
  drivers: DriverCard[];
  selected: Set<string>;
  onToggle: (userId: string) => void;
  tripStartIso: string;
  returnEndIso: string;
  fareEstimateOpts: DriverHireFareEstimateOpts;
  serviceTownId: string;
}) {
  const showEst = Boolean(tripStartIso && returnEndIso);
  const onRowKey = (userId: string) => (e: KeyboardEvent<HTMLTableRowElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggle(userId);
    }
  };

  return (
    <>
      <DriverMobileList
        drivers={drivers}
        selected={selected}
        onToggle={onToggle}
        tripStartIso={tripStartIso}
        returnEndIso={returnEndIso}
        fareEstimateOpts={fareEstimateOpts}
        serviceTownId={serviceTownId}
      />
      <div className="hlm-dh-table-wrap hlm-dh-table-wrap--wide">
        <table className="hlm-dh-table">
          <colgroup>
            <col className="hlm-dh-col-driver" />
            {DRIVER_RATE_COLUMNS.map((col) => (
              <col key={col.key} className="hlm-dh-col-rate" />
            ))}
            {showEst ? <col className="hlm-dh-col-rate" /> : null}
            <col className="hlm-dh-col-pick" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="hlm-dh-th-driver">
                Driver
              </th>
              {DRIVER_RATE_COLUMNS.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  title={col.detail ? `${col.label} — ${col.detail}` : col.label}
                >
                  {col.shortLabel}
                </th>
              ))}
              {showEst ? (
                <th scope="col" title="Estimated fare for your start & return">
                  Est.
                </th>
              ) : null}
              <th scope="col" className="hlm-dh-th-pick" aria-label="Select" />
            </tr>
          </thead>
          <tbody>
            {drivers.map((driver) => {
              const on = selected.has(driver.userId);
              const slots = driverRateSlots(driver);
              const maskedName = maskBuyerDriverName(driver.displayName);
              const title = driver.experienceNotes
                ? `${maskedName} — ${driver.experienceNotes}`
                : maskedName;
              const est =
                showEst && tripStartIso && returnEndIso
                  ? estimateDriverHireFare(driver, tripStartIso, returnEndIso, fareEstimateOpts)
                  : null;

              return (
                <tr
                  key={driver.userId}
                  className={on ? 'hlm-dh-tr--on' : undefined}
                  onClick={() => onToggle(driver.userId)}
                  onKeyDown={onRowKey(driver.userId)}
                  tabIndex={0}
                  role="button"
                  aria-pressed={on}
                  title={title}
                >
                  <td className="hlm-dh-td-driver">
                    <span className="hlm-dh-driver-name">{maskBuyerDriverName(driver.displayName)}</span>
                    <p className="hlm-dh-driver-meta">
                      <span className="hlm-dh-rating">{driverMetaParts(driver, serviceTownId).join(' · ')}</span>
                    </p>
                  </td>
                  {slots.map((row) => (
                    <td key={row.key} className="hlm-dh-td-rate" title={row.label}>
                      <span className={`hlm-dh-rate-value ${row.amount > 0 ? '' : 'hlm-dh-rate-value--empty'}`}>
                        {moneyInrOrDash(row.amount)}
                      </span>
                    </td>
                  ))}
                  {showEst ? (
                    <td className="hlm-dh-td-rate hlm-dh-td-est" title="Estimated fare for your schedule">
                      <span
                        className={`hlm-dh-rate-value ${
                          est != null && est > 0 ? 'hlm-dh-rate-value--est' : 'hlm-dh-rate-value--empty'
                        }`}
                      >
                        {est != null && est > 0 ? moneyInr(est) : '—'}
                      </span>
                    </td>
                  ) : null}
                  <td className="hlm-dh-td-pick">
                    <span className={`hlm-dh-check ${on ? 'hlm-dh-check--on' : ''}`} aria-hidden>
                      {on ? '✓' : ''}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

type DhSection = 'book' | 'today' | 'upcoming';

export function HireDriverPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const {
    townId,
    hasTown,
    towns,
    driverHireEnabled,
    driverHireBookingFee,
    driverHireSearchRingKm,
    driverHireSearchMaxRadiusKm,
    driverHireRouteAvgSpeedKmh,
    driverHireRouteFeasibilityBufferHours,
    driverHireReady,
  } = useTown();

  const [section, setSection] = useState<DhSection>('book');
  const [myOrders, setMyOrders] = useState<DriverHireOrder[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [tripsError, setTripsError] = useState<string | null>(null);
  const [disclaimerOpen, setDisclaimerOpen] = useState(() => !localStorage.getItem(DISCLAIMER_KEY));
  const [pickup, setPickup] = useState('');
  const [drop, setDrop] = useState('');
  const [tripDate, setTripDate] = useState(() => istDate(new Date()));
  const minTripDate = useMemo(() => istDate(new Date()), []);
  const [tripTime, setTripTime] = useState('');
  const [returnDate, setReturnDate] = useState(() => istDate(new Date()));
  const [returnTime, setReturnTime] = useState('');
  const [drivers, setDrivers] = useState<DriverCard[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [searchRadiusKm, setSearchRadiusKm] = useState(5);
  const [canExpandSearch, setCanExpandSearch] = useState(false);
  const [searchAnchor, setSearchAnchor] = useState<{ lat: number; lng: number } | null>(null);
  const [pickupPinned, setPickupPinned] = useState(false);
  const [dropAnchor, setDropAnchor] = useState<{ lat: number; lng: number } | null>(null);
  const [dropPinned, setDropPinned] = useState(false);
  const [scheduleRiskAck, setScheduleRiskAck] = useState(false);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needHalting, setNeedHalting] = useState<'no' | 'yes'>('no');
  const [tripType, setTripType] = useState<DriverHireTripType>('ROUND_TRIP');
  const [oneWayAlertOpen, setOneWayAlertOpen] = useState(false);
  const [walletConfirmOpen, setWalletConfirmOpen] = useState(false);
  const [useWalletForFee, setUseWalletForFee] = useState(true);
  const { balance: walletBalance } = useWallet();

  const bookingFee = driverHireBookingFee ?? 0;
  const walletCreditTowardFee = useMemo(() => {
    if (!useWalletForFee || walletBalance <= 0 || bookingFee <= 0) return 0;
    return Math.min(walletBalance, bookingFee);
  }, [useWalletForFee, walletBalance, bookingFee]);
  const payNowForBooking = Math.max(0, bookingFee - walletCreditTowardFee);

  const tripStartIso = useMemo(() => {
    if (!tripDate || !tripTime) return '';
    return new Date(`${tripDate}T${tripTime}:00`).toISOString();
  }, [tripDate, tripTime]);

  const returnEndIso = useMemo(() => {
    if (tripType !== 'ROUND_TRIP' || !returnDate || !returnTime) return '';
    return new Date(`${returnDate}T${returnTime}:00`).toISOString();
  }, [tripType, returnDate, returnTime]);

  const hireDurationLabel = useMemo(() => {
    if (!tripStartIso || !returnEndIso) return '';
    const hours = hireDurationHours(tripStartIso, returnEndIso);
    if (hours == null) return '';
    return formatHireDuration(hours);
  }, [tripStartIso, returnEndIso]);

  const overnightNights = useMemo(() => {
    if (tripType !== 'ROUND_TRIP') return 0;
    return hireOvernightNights(tripDate, returnDate);
  }, [tripType, tripDate, returnDate]);

  const impliesHalting = overnightNights > 0;

  useEffect(() => {
    if (tripType !== 'ROUND_TRIP') return;
    if (impliesHalting) setNeedHalting('yes');
    else if (returnDate === tripDate) setNeedHalting('no');
  }, [impliesHalting, tripType, returnDate, tripDate]);

  const fareEstimateOpts = useMemo(
    () => ({
      halting: needHalting === 'yes',
      overnightNights,
    }),
    [needHalting, overnightNights],
  );

  const minStartTimeHm = useMemo(() => minTripStartTimeHm(tripDate), [tripDate]);

  const minReturnTimeHm = useMemo(() => {
    if (tripType !== 'ROUND_TRIP' || returnDate !== tripDate || !tripTime) return '';
    const startM = timeHmToMinutes(tripTime);
    if (startM == null) return '';
    return minutesToTimeHm(Math.min(startM + 1, 23 * 60 + 59));
  }, [tripType, returnDate, tripDate, tripTime]);

  const tripStartInPast = Boolean(tripStartIso && isTripStartInPast(tripStartIso));

  const clampStartTime = useCallback(
    (next: string) => {
      if (!next) {
        setTripTime('');
        return;
      }
      if (minStartTimeHm && isHmBefore(next, minStartTimeHm)) {
        setTripTime(minStartTimeHm);
        return;
      }
      setTripTime(next);
    },
    [minStartTimeHm],
  );

  const clampReturnTime = useCallback(
    (next: string) => {
      if (!next) {
        setReturnTime('');
        return;
      }
      if (minReturnTimeHm && isHmBefore(next, minReturnTimeHm)) {
        setReturnTime(minReturnTimeHm);
        return;
      }
      setReturnTime(next);
    },
    [minReturnTimeHm],
  );

  const canSearchDrivers = Boolean(tripStartIso && !tripStartInPast);

  useEffect(() => {
    if (!driverHireReady) return;
    const ring = driverHireSearchRingKm > 0 ? driverHireSearchRingKm : 5;
    setSearchRadiusKm(ring);
  }, [townId, driverHireReady, driverHireSearchRingKm]);

  const onPickupAnchor = useCallback((hit: { lat: number; lng: number } | null, pinned: boolean) => {
    setPickupPinned(pinned);
    if (hit) {
      setSearchAnchor(hit);
      return;
    }
    if (!pinned) {
      setSearchAnchor(null);
    }
  }, []);

  const onDropAnchor = useCallback((hit: { lat: number; lng: number } | null, pinned: boolean) => {
    setDropPinned(pinned);
    if (!pinned) setDropAnchor(null);
    else if (hit) setDropAnchor(hit);
  }, []);

  const scheduleRisk = useMemo(() => {
    const hireEnd =
      tripType === 'ROUND_TRIP' && returnEndIso
        ? returnEndIso
        : tripType === 'ONE_WAY'
          ? ''
          : '';
    return evaluateScheduleRisk(
      pickupPinned && searchAnchor ? searchAnchor : null,
      dropPinned && dropAnchor ? dropAnchor : null,
      tripType,
      tripStartIso,
      hireEnd,
      {
        avgSpeedKmh: driverHireRouteAvgSpeedKmh,
        bufferHours: driverHireRouteFeasibilityBufferHours,
      },
    );
  }, [
    pickupPinned,
    searchAnchor,
    dropPinned,
    dropAnchor,
    tripType,
    tripStartIso,
    returnEndIso,
    driverHireRouteAvgSpeedKmh,
    driverHireRouteFeasibilityBufferHours,
  ]);

  useEffect(() => {
    setScheduleRiskAck(false);
  }, [
    scheduleRisk?.scheduleRiskWarning,
    scheduleRisk?.scheduleRiskMessage,
    pickupPinned,
    dropPinned,
    tripStartIso,
    returnEndIso,
  ]);

  useEffect(() => {
    if (!hasTown || pickupPinned) return;
    const town = towns.find((t) => t.id === townId);
    if (town?.latitude != null && town?.longitude != null) {
      setSearchAnchor((prev) => prev ?? { lat: town.latitude!, lng: town.longitude! });
    }
  }, [hasTown, townId, towns, pickupPinned]);

  useEffect(() => {
    if (!hasTown || pickupPinned || !navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSearchAnchor({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 120_000 },
    );
  }, [hasTown, pickupPinned, townId]);

  const onTripDate = useCallback((next: string) => {
    if (next && next < minTripDate) return;
    setTripDate(next);
    setReturnDate((prev) => {
      if (!prev || (next && prev < next)) return next;
      return prev;
    });
  }, [minTripDate]);

  const onNeedHalting = useCallback(
    (v: 'no' | 'yes') => {
      setNeedHalting(v);
      if (v === 'no' && tripDate) {
        setReturnDate(tripDate);
      }
    },
    [tripDate],
  );

  const pickTripType = (next: DriverHireTripType) => {
    if (next === tripType) return;
    setTripType(next);
    if (next === 'ONE_WAY') {
      setReturnTime('');
      setOneWayAlertOpen(true);
    }
  };

  const { todayTrips, upcomingTrips } = useMemo(
    () => partitionDriverHireTrips(myOrders, minTripDate),
    [myOrders, minTripDate],
  );

  const loadMyTrips = useCallback(async () => {
    if (!session?.accessToken || !townId) return;
    setLoadingTrips(true);
    setTripsError(null);
    try {
      const list = await fetchMyDriverHireOrders(session.accessToken, townId);
      setMyOrders(list ?? []);
    } catch (e) {
      setTripsError(e instanceof Error ? e.message : 'Could not load trips');
      setMyOrders([]);
    } finally {
      setLoadingTrips(false);
    }
  }, [session?.accessToken, townId]);

  useEffect(() => {
    if (!session?.accessToken || !townId) return;
    void loadMyTrips();
  }, [session?.accessToken, townId, loadMyTrips]);

  useEffect(() => {
    if (section === 'book' || !townId || !session?.accessToken) return;
    const t = window.setInterval(() => void loadMyTrips(), 15000);
    return () => window.clearInterval(t);
  }, [section, loadMyTrips, session?.accessToken, townId]);

  const pageTitle =
    section === 'book' ? 'Book a driver' : section === 'today' ? "Today's trip" : 'Upcoming trips';

  const loadDrivers = useCallback(async () => {
    if (!session?.accessToken || !townId || !tripStartIso) return;
    setLoadingDrivers(true);
    setError(null);
    try {
      const result = await fetchAvailableDrivers(session.accessToken, townId, tripStartIso, {
        haltingRequired: needHalting === 'yes',
        latitude: searchAnchor?.lat,
        longitude: searchAnchor?.lng,
        searchRadiusKm,
      });
      setDrivers(result.drivers);
      setCanExpandSearch(result.canExpandSearch);
      setSearchRadiusKm(result.searchRadiusKm);
      if (result.anchorLatitude != null && result.anchorLongitude != null && !searchAnchor) {
        setSearchAnchor({ lat: result.anchorLatitude, lng: result.anchorLongitude });
      }
      setSelected(new Set());
    } catch (e) {
      setDrivers([]);
      setError(e instanceof Error ? e.message : 'Could not load drivers');
    } finally {
      setLoadingDrivers(false);
    }
  }, [
    session?.accessToken,
    townId,
    tripStartIso,
    needHalting,
    searchAnchor,
    searchRadiusKm,
  ]);

  useEffect(() => {
    if (tripStartIso) {
      void loadDrivers();
      return;
    }
    setDrivers([]);
    setSelected(new Set());
  }, [tripStartIso, loadDrivers, needHalting]);

  const expandDriverSearch = () => {
    const step = driverHireSearchRingKm > 0 ? driverHireSearchRingKm : 5;
    const max = driverHireSearchMaxRadiusKm > 0 ? driverHireSearchMaxRadiusKm : 50;
    setSearchRadiusKm((prev) => Math.min(max, prev + step));
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(drivers.map((d) => d.userId)));
  const clearAll = () => setSelected(new Set());

  const swapRoute = () => {
    setPickup(drop);
    setDrop(pickup);
    setSearchAnchor(dropAnchor);
    setDropAnchor(searchAnchor);
    setPickupPinned(dropPinned);
    setDropPinned(pickupPinned);
  };

  const acceptDisclaimer = () => {
    localStorage.setItem(DISCLAIMER_KEY, '1');
    setDisclaimerOpen(false);
  };

  const routePinned = pickupPinned && dropPinned && searchAnchor && dropAnchor;
  const canAttemptBook = selected.size > 0 && tripStartIso.length > 0 && !busy && Boolean(routePinned);
  const needsScheduleAck = scheduleRisk?.scheduleRiskWarning === true;
  const readyToBook =
    canAttemptBook &&
    pickup.trim().length > 0 &&
    drop.trim().length > 0 &&
    (!needsScheduleAck || scheduleRiskAck) &&
    (tripType !== 'ROUND_TRIP' || returnEndIso.length > 0) &&
    !tripStartInPast;

  const driverPickLayout = section === 'book' && canSearchDrivers && !loadingDrivers && drivers.length > 0;

  const bookBlocker = useMemo(() => {
    if (selected.size === 0) return 'Select at least one driver';
    if (!tripStartIso) return 'Set trip date & start time';
    if (tripStartInPast) return 'Trip start must be at least 15 minutes from now';
    if (!pickup.trim()) return 'Enter pickup location';
    if (!drop.trim()) return 'Enter drop location';
    if (!pickupPinned || !dropPinned) return 'Pick pickup & drop from suggestions';
    if (tripType === 'ROUND_TRIP' && !returnEndIso) return 'Set return date & time';
    if (needsScheduleAck && !scheduleRiskAck) return 'Confirm the schedule warning';
    return null;
  }, [
    selected.size,
    tripStartIso,
    pickup,
    drop,
    pickupPinned,
    dropPinned,
    tripType,
    returnEndIso,
    needsScheduleAck,
    scheduleRiskAck,
    tripStartInPast,
  ]);

  const executeBook = async () => {
    if (!session?.accessToken || !townId) return;
    if (!canAttemptBook) {
      setError('Pick at least one driver and set when you need them.');
      return;
    }
    if (!pickup.trim() || !drop.trim()) {
      setError('Enter pickup and drop before booking.');
      document.querySelector('.hlm-dh-route')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    setBusy(true);
    setError(null);
    let placedId: string | null = null;
    try {
      if (!searchAnchor || !dropAnchor) {
        setError('Pick pickup and drop from the suggestion list.');
        return;
      }
      const placed = await placeDriverHire(session.accessToken, {
        townId,
        pickupText: pickup.trim(),
        dropText: drop.trim(),
        tripStartAt: tripStartIso,
        tripType,
        tripEndAt: tripType === 'ROUND_TRIP' && returnEndIso ? returnEndIso : undefined,
        returnAt: tripType === 'ROUND_TRIP' && returnEndIso ? returnEndIso : undefined,
        driverUserIds: [...selected],
        paymentGateway: 'RAZORPAY',
        searchRadiusKm,
        searchLatitude: searchAnchor.lat,
        searchLongitude: searchAnchor.lng,
        pickupLatitude: searchAnchor.lat,
        pickupLongitude: searchAnchor.lng,
        dropLatitude: dropAnchor.lat,
        dropLongitude: dropAnchor.lng,
        scheduleRiskAcknowledged: needsScheduleAck ? scheduleRiskAck : undefined,
        useWallet: useWalletForFee,
      });
      placedId = placed.id;
      window.dispatchEvent(new Event('hlm:wallet-invalidate'));
      const checkout = placed.payment?.checkout;
      if (checkout?.gatewayOrderId && checkout.keyId) {
        try {
          const paid = await openRazorpayCheckout(
            {
              keyId: checkout.keyId,
              gatewayOrderId: checkout.gatewayOrderId,
              amountPaise: checkout.amountPaise ?? Math.round(placed.platformFeeAmount * 100),
              currency: checkout.currency ?? 'INR',
              name: checkout.name ?? 'KoyaKart',
              description: checkout.description ?? `Driver hire ${placed.orderNumber}`,
            },
            { contact: session.phone },
          );
          await confirmOnlinePaymentResilient(session.accessToken, {
            gateway: 'RAZORPAY',
            gatewayOrderId: checkout.gatewayOrderId,
            razorpayOrderId: paid.razorpayOrderId,
            razorpayPaymentId: paid.razorpayPaymentId,
            razorpaySignature: paid.razorpaySignature,
          });
          try {
            await syncDriverHirePayment(session.accessToken, placed.id);
          } catch {
            // booking detail page can reconcile
          }
        } catch (payErr) {
          if (payErr instanceof CheckoutDismissedError) {
            setError('Payment cancelled. Open your booking and complete payment to alert drivers.');
          } else {
            throw payErr;
          }
        }
      } else if (placed.paymentStatus === 'PAID' || placed.status !== 'AWAITING_PAYMENT') {
        // Wallet covered the full booking fee.
      } else {
        setError('Online payment is not configured. Drivers are not alerted until booking fee is paid.');
      }
      navigate(`/driver-hire/orders/${placed.id}`);
    } catch (e) {
      if (placedId) {
        navigate(`/driver-hire/orders/${placedId}`);
      }
      setError(e instanceof Error ? e.message : 'Booking failed');
    } finally {
      setBusy(false);
      setWalletConfirmOpen(false);
    }
  };

  const onBook = () => {
    if (!session?.accessToken || !townId) return;
    if (!canAttemptBook) {
      setError('Pick at least one driver and set when you need them.');
      return;
    }
    if (!pickup.trim() || !drop.trim()) {
      setError('Enter pickup and drop before booking.');
      document.querySelector('.hlm-dh-route')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    if (!readyToBook) {
      if (bookBlocker) setError(bookBlocker);
      return;
    }
    setWalletConfirmOpen(true);
  };

  const shellProps = {
    hideTitle: true,
    showDeliveryBanner: false,
    showStickyCart: false,
  } as const;

  if (!session) {
    return (
      <PortalShell {...shellProps}>
        <p style={{ fontSize: '0.85rem' }}>Please log in to book a driver.</p>
        <Link to="/login">Log in</Link>
      </PortalShell>
    );
  }

  if (driverHireReady && !driverHireEnabled) {
    return (
      <PortalShell {...shellProps}>
        <p style={{ fontSize: '0.85rem' }}>Driver hire is not live in your town yet.</p>
      </PortalShell>
    );
  }

  return (
    <PortalShell {...shellProps}>
      <style>{PAGE_CSS}</style>

      {disclaimerOpen ? (
        <div className="hlm-dh-disclaimer-backdrop" role="dialog" aria-modal aria-labelledby="dh-disclaimer-title">
          <div className="hlm-dh-disclaimer">
            <p className="hlm-dh-map-kicker" style={{ color: TAXI_GOLD, margin: 0 }}>
              Before you ride
            </p>
            <h2 id="dh-disclaimer-title" style={{ margin: '0.35rem 0 0', fontSize: '1.05rem', fontWeight: 800 }}>
              Independent drivers on KoyaKart
            </h2>
            <p style={{ margin: '0.45rem 0 0', fontSize: '0.8rem', lineHeight: 1.5, color: 'var(--text-muted)' }}>
              We connect you with drivers who set their own fares. There is no live GPS tracking on this service — your
              trip details are shared when you confirm booking.
            </p>
            <button type="button" className="hlm-dh-cta" style={{ width: '100%', marginTop: '0.75rem' }} onClick={acceptDisclaimer}>
              Got it — book a driver
            </button>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={walletConfirmOpen}
        title="Booking fee & wallet"
        description={
          walletCreditTowardFee > 0 && payNowForBooking <= 0
            ? `Your wallet covers the full ${money(bookingFee)} booking fee. Drivers will be alerted after you confirm.`
            : walletCreditTowardFee > 0
              ? `Booking fee ${money(bookingFee)}: ${money(walletCreditTowardFee)} from wallet, ${money(payNowForBooking)} online.`
              : `You pay ${money(bookingFee)} now to alert the drivers you picked.`
        }
        note="If no driver accepts, the booking fee (wallet + online) is refunded to your KoyaKart wallet."
        beforeActions={
          walletBalance > 0 ? (
            <label className="hlm-dh-wallet-use">
              <input
                type="checkbox"
                checked={useWalletForFee}
                onChange={(e) => setUseWalletForFee(e.target.checked)}
                disabled={busy}
              />
              <span>
                Use wallet balance <strong>{money(walletBalance)}</strong>
                {useWalletForFee && walletCreditTowardFee > 0
                  ? ` (−${money(walletCreditTowardFee)} on this fee)`
                  : ''}
              </span>
            </label>
          ) : null
        }
        confirmLabel={
          payNowForBooking <= 0
            ? `Book & alert drivers`
            : walletCreditTowardFee > 0
              ? `Pay ${money(payNowForBooking)} & alert drivers`
              : `Pay ${money(bookingFee)} & alert drivers`
        }
        cancelLabel="Go back"
        busy={busy}
        onClose={() => {
          if (!busy) setWalletConfirmOpen(false);
        }}
        onConfirm={() => void executeBook()}
      />

      {oneWayAlertOpen ? (
        <div className="hlm-dh-oneway-backdrop" role="dialog" aria-modal aria-labelledby="dh-oneway-title">
          <div className="hlm-dh-oneway-dialog">
            <p className="hlm-dh-map-kicker" style={{ margin: 0 }}>
              One side trip
            </p>
            <h2 id="dh-oneway-title" style={{ margin: '0.35rem 0 0', fontSize: '1.02rem', fontWeight: 800 }}>
              Extra may apply
            </h2>
            <p className="hlm-dh-oneway-warn" role="alert">
              Extra will be charged as Driver has to return by his own transport
            </p>
            <p className="hlm-dh-oneway-sub">Your driver sees this as a one side trip and can accept or decline.</p>
            <button
              type="button"
              className="hlm-dh-cta"
              style={{ width: '100%', marginTop: '0.75rem' }}
              onClick={() => setOneWayAlertOpen(false)}
            >
              Understood
            </button>
          </div>
        </div>
      ) : null}

      <div className="hlm-dh-root">
        <header className="hlm-dh-hero">
          <div className="hlm-dh-toolbar">
            <button type="button" className="hlm-dh-back" aria-label="Go back" onClick={() => navigate(-1)}>
              ‹
            </button>
            <h1 className="hlm-dh-page-title">{pageTitle}</h1>
          </div>
          {section === 'book' ? (
            <p className="hlm-dh-hero-tag">Local chauffeurs · compare rates · pick who you trust</p>
          ) : null}
        </header>

        <section className="hlm-dh-sheet" aria-label="Trip details">
          <div
            className={`hlm-dh-flow${section === 'book' && canSearchDrivers ? ' hlm-dh-flow--wide' : ''}${
              driverPickLayout ? ' hlm-dh-flow--pick' : ''
            }`}
          >
            <DriverHireSectionTabs
              section={section}
              todayCount={todayTrips.length}
              upcomingCount={upcomingTrips.length}
              onChange={setSection}
            />

            {!hasTown ? (
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Choose your town from the header first.</p>
          ) : section === 'today' ? (
            <DriverHireTripsPanel
              loading={loadingTrips}
              error={tripsError}
              orders={todayTrips}
              emptyLabel="No trip scheduled for today."
              showDriverTrust
              onOpen={(id) => navigate(`/driver-hire/orders/${id}`)}
            />
          ) : section === 'upcoming' ? (
            <DriverHireTripsPanel
              loading={loadingTrips}
              error={tripsError}
              orders={upcomingTrips}
              emptyLabel="No upcoming driver trips."
              showDriverTrust
              onOpen={(id) => navigate(`/driver-hire/orders/${id}`)}
            />
          ) : (
            <div className={`hlm-dh-book-stage${driverPickLayout ? ' hlm-dh-book-stage--pick' : ''}`}>
              <article className="hlm-dh-plan-card" aria-label="Trip plan">
                <div className="hlm-dh-trip-type-row" role="group" aria-labelledby="dh-trip-type-label">
                  <span id="dh-trip-type-label" className="hlm-dh-trip-type-label">
                    Trip type
                  </span>
                  <div className="hlm-dh-trip-type-chips">
                    <button
                      type="button"
                      className={`hlm-dh-quick-chip ${tripType === 'ONE_WAY' ? 'hlm-dh-quick-chip--on' : ''}`}
                      onClick={() => pickTripType('ONE_WAY')}
                    >
                      One side
                    </button>
                    <button
                      type="button"
                      className={`hlm-dh-quick-chip ${tripType === 'ROUND_TRIP' ? 'hlm-dh-quick-chip--on' : ''}`}
                      onClick={() => pickTripType('ROUND_TRIP')}
                    >
                      Round trip
                    </button>
                  </div>
                </div>

                <div
                  className={`hlm-dh-route ${selected.size > 0 && (!pickup.trim() || !drop.trim()) ? 'hlm-dh-route--warn' : ''}`}
                >
                  <div className="hlm-dh-route-rail" aria-hidden>
                    <span className="hlm-dh-dot hlm-dh-dot--pick" />
                    <span className="hlm-dh-route-line" />
                    <span className="hlm-dh-dot hlm-dh-dot--drop" />
                  </div>
                  <div className="hlm-dh-route-fields">
                    {session?.accessToken ? (
                      <RouteGeoInput
                        token={session.accessToken}
                        value={pickup}
                        onChange={setPickup}
                        onAnchor={onPickupAnchor}
                        enabledTowns={towns}
                        placeholder="Pickup address"
                        inputClassName="hlm-dh-route-input"
                        ariaLabel="Pickup location"
                      />
                    ) : (
                      <input
                        className="hlm-dh-route-input"
                        value={pickup}
                        onChange={(e) => setPickup(e.target.value)}
                        placeholder="Pickup address"
                        aria-label="Pickup location"
                        autoComplete="street-address"
                      />
                    )}
                    {session?.accessToken ? (
                      <RouteGeoInput
                        token={session.accessToken}
                        value={drop}
                        onChange={setDrop}
                        onAnchor={onDropAnchor}
                        enabledTowns={towns}
                        placeholder="Drop address"
                        inputClassName="hlm-dh-route-input"
                        ariaLabel="Drop location"
                      />
                    ) : (
                      <input
                        className="hlm-dh-route-input"
                        value={drop}
                        onChange={(e) => setDrop(e.target.value)}
                        placeholder="Drop address"
                        aria-label="Drop location"
                      />
                    )}
                  </div>
                  <button type="button" className="hlm-dh-swap" aria-label="Swap pickup and drop" onClick={swapRoute}>
                    ⇅
                  </button>
                </div>

                {pickup.trim() && drop.trim() ? (
                  <RoutePreviewBar
                    pickup={pickup.trim()}
                    drop={drop.trim()}
                    tripType={tripType}
                    oneWayKm={scheduleRisk?.oneWayKm}
                  />
                ) : null}

                {scheduleRisk?.scheduleRiskWarning && scheduleRisk.scheduleRiskMessage ? (
                  <div className="hlm-dh-schedule-risk" role="alert">
                    <p className="hlm-dh-schedule-risk-title">Schedule may not be achievable</p>
                    <p className="hlm-dh-schedule-risk-body">{scheduleRisk.scheduleRiskMessage}</p>
                    <p className="hlm-dh-schedule-risk-note">
                      Indicative driver fare still uses your full hire window until trip end. You can book after
                      confirming below.
                    </p>
                    <label className="hlm-dh-schedule-risk-ack">
                      <input
                        type="checkbox"
                        checked={scheduleRiskAck}
                        onChange={(e) => setScheduleRiskAck(e.target.checked)}
                      />
                      I understand this timing may not work and fare follows actual trip end
                    </label>
                  </div>
                ) : scheduleRisk && scheduleRisk.oneWayKm > 0 ? (
                  <p className="hlm-dh-route-distance" aria-live="polite">
                    ~{scheduleRisk.oneWayKm} km one way
                    {scheduleRisk.suggestedMinHireHours != null
                      ? ` · typical hire ~${formatHireDuration(scheduleRisk.suggestedMinHireHours)} or more`
                      : ''}
                  </p>
                ) : null}

                <div className="hlm-dh-plan-divider" aria-hidden />

                <TripScheduleSection
                  tripDate={tripDate}
                  minTripDate={minTripDate}
                  tripTime={tripTime}
                  returnDate={returnDate}
                  returnTime={returnTime}
                  tripType={tripType}
                  needHalting={needHalting}
                  impliesHalting={impliesHalting}
                  overnightNights={overnightNights}
                  hireDurationLabel={hireDurationLabel}
                  minStartTimeHm={minStartTimeHm}
                  minReturnTimeHm={minReturnTimeHm}
                  startInPast={tripStartInPast}
                  onDate={onTripDate}
                  onStart={clampStartTime}
                  onReturnDate={setReturnDate}
                  onReturnTime={clampReturnTime}
                  onNeedHalting={onNeedHalting}
                />
              </article>

              <div className={`hlm-dh-book-results${driverPickLayout ? ' hlm-dh-book-results--pick' : ''}`}>
                <header className="hlm-dh-section-head">
                  <div>
                    <p className="hlm-dh-section-kicker">Step 3</p>
                    <h2 className="hlm-dh-section-title">
                      {canSearchDrivers
                        ? loadingDrivers
                          ? 'Finding drivers…'
                          : `${drivers.length} available${selected.size > 0 ? ` · ${selected.size} picked` : ''}`
                        : "Who's available?"}
                    </h2>
                    {canSearchDrivers && !loadingDrivers ? (
                      <>
                        <p className="hlm-dh-map-kicker" style={{ color: 'var(--text-muted)', marginTop: 4 }}>
                          Within {searchRadiusKm} km
                          {pickupPinned
                            ? ' · pickup location'
                            : locating
                              ? ' · locating…'
                              : searchAnchor
                                ? ' · using your area'
                                : ''}
                        </p>
                        {drivers.length > 2 ? (
                          <p className="hlm-dh-scroll-hint">Scroll the list to see every driver and rate.</p>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                  {drivers.length > 1 ? (
                    <div className="hlm-dh-drivers-actions">
                      <button type="button" className="hlm-dh-text-btn" onClick={selectAll}>
                        All
                      </button>
                      <button type="button" className="hlm-dh-text-btn" onClick={clearAll}>
                        Clear
                      </button>
                    </div>
                  ) : null}
                </header>

                <div
                  className={`hlm-dh-rates-block${
                    !canSearchDrivers || loadingDrivers ? ' hlm-dh-rates-block--idle' : ' hlm-dh-rates-block--searched'
                  }${drivers.length > 0 ? ' hlm-dh-rates-block--fill' : ''}`}
                  aria-live="polite"
                >
                  {loadingDrivers ? (
                    <LoadingBlock variant="compact-list" label="Checking who's online for your slot…" />
                  ) : !canSearchDrivers ? (
                    <DriverPickEmptyState
                      hasRoute={Boolean(pickup.trim() && drop.trim())}
                      hasTime={canSearchDrivers}
                    />
                  ) : drivers.length === 0 ? (
                    <div className="hlm-dh-empty">
                      No drivers online within {searchRadiusKm} km for this slot.
                      {canExpandSearch ? (
                        <>
                          {' '}
                          <button type="button" className="hlm-dh-text-btn" onClick={expandDriverSearch}>
                            Search up to {Math.min(
                              driverHireSearchMaxRadiusKm,
                              searchRadiusKm + driverHireSearchRingKm,
                            )}{' '}
                            km
                          </button>
                        </>
                      ) : (
                        ' Try another time or invite more drivers after booking.'
                      )}
                    </div>
                  ) : (
                    <>
                      <DriverTable
                        drivers={drivers}
                        selected={selected}
                        onToggle={toggle}
                        tripStartIso={tripStartIso}
                        returnEndIso={returnEndIso}
                        fareEstimateOpts={fareEstimateOpts}
                        serviceTownId={townId}
                      />
                      {canExpandSearch ? (
                        <button
                          type="button"
                          className="hlm-dh-text-btn"
                          style={{ marginTop: '0.35rem' }}
                          onClick={expandDriverSearch}
                        >
                          Include drivers up to{' '}
                          {Math.min(driverHireSearchMaxRadiusKm, searchRadiusKm + driverHireSearchRingKm)} km
                        </button>
                      ) : null}
                    </>
                  )}
                </div>

                {error ? (
                  <p style={{ color: 'var(--danger)', fontSize: '0.78rem', margin: 0, fontWeight: 600 }} role="alert">
                    {error}
                  </p>
                ) : null}
              </div>
            </div>
          )}
          </div>
        </section>
      </div>

      {hasTown && section === 'book' ? (
        <StickyBookingBar
          selected={selected.size}
          fee={bookingFee}
          walletBalance={walletBalance}
          walletApplied={walletCreditTowardFee}
          payNow={payNowForBooking}
          useWallet={useWalletForFee}
          onUseWalletChange={setUseWalletForFee}
          busy={busy}
          canAttempt={canAttemptBook}
          ready={readyToBook}
          blocker={bookBlocker}
          wide={canSearchDrivers}
          onBook={() => void onBook()}
        />
      ) : null}
    </PortalShell>
  );
}

function RoutePreviewBar({
  pickup,
  drop,
  tripType,
  oneWayKm,
}: {
  pickup: string;
  drop: string;
  tripType: DriverHireTripType;
  oneWayKm?: number;
}) {
  const label = tripTypeLabel(tripType);

  const dist =
    oneWayKm != null && oneWayKm > 0 ? (
      <span className="hlm-dh-route-preview-dist">~{oneWayKm} km one way</span>
    ) : null;

  if (tripType === 'ROUND_TRIP') {
    return (
      <div className="hlm-dh-route-preview hlm-dh-route-preview--round" aria-live="polite">
        <span className="hlm-dh-route-preview-tag">{label}</span>
        {dist}
        <span className="hlm-dh-route-preview-path">
          <span className="hlm-dh-route-leg">{pickup}</span>
          <span className="hlm-dh-route-arrow" aria-hidden>
            →
          </span>
          <span className="hlm-dh-route-leg">{drop}</span>
          <span className="hlm-dh-route-arrow" aria-hidden>
            →
          </span>
          <span className="hlm-dh-route-leg hlm-dh-route-leg--return">{pickup}</span>
        </span>
      </div>
    );
  }

  return (
    <div className="hlm-dh-route-preview" aria-live="polite">
      <span className="hlm-dh-route-preview-tag">{label}</span>
      {dist}
      <span className="hlm-dh-route-preview-path">
        <span className="hlm-dh-route-leg">{pickup}</span>
        <span className="hlm-dh-route-arrow" aria-hidden>
          →
        </span>
        <span className="hlm-dh-route-leg">{drop}</span>
      </span>
    </div>
  );
}

function DriverPickEmptyState({ hasRoute, hasTime }: { hasRoute: boolean; hasTime: boolean }) {
  const stepCls = (done: boolean, active: boolean) =>
    `hlm-dh-step${done ? ' hlm-dh-step--done' : ''}${active ? ' hlm-dh-step--active' : ''}`;

  const msg = !hasRoute
    ? 'Add pickup and drop, then choose when you need the driver.'
    : !hasTime
      ? 'Pick trip date and start time to load live rates.'
      : 'Drivers and fares will appear here for your slot.';

  return (
    <div className="hlm-dh-waiting">
      <ul className="hlm-dh-steps" aria-label="Booking steps">
        <li className={stepCls(hasRoute, !hasRoute)}>
          <span className="hlm-dh-step-num" aria-hidden>
            {hasRoute ? '✓' : '1'}
          </span>
          <span className="hlm-dh-step-label">Route</span>
          <span className="hlm-dh-step-hint">Pickup & drop</span>
        </li>
        <li className={stepCls(hasTime, hasRoute && !hasTime)}>
          <span className="hlm-dh-step-num" aria-hidden>
            {hasTime ? '✓' : '2'}
          </span>
          <span className="hlm-dh-step-label">Time</span>
          <span className="hlm-dh-step-hint">Date & start</span>
        </li>
        <li className={stepCls(false, hasRoute && hasTime)}>
          <span className="hlm-dh-step-num" aria-hidden>
            3
          </span>
          <span className="hlm-dh-step-label">Driver</span>
          <span className="hlm-dh-step-hint">Compare & pick</span>
        </li>
      </ul>
      <p className="hlm-dh-waiting-msg">{msg}</p>
    </div>
  );
}

function formatQuickTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

function TripScheduleSection({
  tripDate,
  minTripDate,
  tripTime,
  returnDate,
  returnTime,
  tripType,
  needHalting,
  impliesHalting,
  overnightNights,
  hireDurationLabel,
  minStartTimeHm,
  minReturnTimeHm,
  startInPast,
  onDate,
  onStart,
  onReturnDate,
  onReturnTime,
  onNeedHalting,
}: {
  tripDate: string;
  minTripDate: string;
  tripTime: string;
  returnDate: string;
  returnTime: string;
  tripType: DriverHireTripType;
  needHalting: 'no' | 'yes';
  impliesHalting: boolean;
  overnightNights: number;
  hireDurationLabel: string;
  minStartTimeHm: string;
  minReturnTimeHm: string;
  startInPast: boolean;
  onDate: (v: string) => void;
  onStart: (v: string) => void;
  onReturnDate: (v: string) => void;
  onReturnTime: (v: string) => void;
  onNeedHalting: (v: 'no' | 'yes') => void;
}) {
  const minReturnDate = tripDate && tripDate >= minTripDate ? tripDate : minTripDate;

  return (
    <div className="hlm-dh-schedule-card" aria-label="When do you need the driver?">
      <p className="hlm-dh-schedule-title">When do you need them?</p>
      <div className={`hlm-dh-schedule${tripType === 'ROUND_TRIP' ? ' hlm-dh-schedule--round' : ''}`}>
        <label className="hlm-dh-field">
          <span className="hlm-dh-field-label">Trip date</span>
          <PickerDateField
            aria-label="Trip date"
            allowTyping
            value={tripDate}
            min={minTripDate}
            style={PICKER_FIELD_STYLE}
            onChange={onDate}
          />
        </label>
        <label className="hlm-dh-field">
          <span className="hlm-dh-field-label">Start time</span>
          <PickerTimeField
            aria-label="Trip start time"
            allowTyping
            value={tripTime}
            min={minStartTimeHm || undefined}
            style={PICKER_FIELD_STYLE}
            onChange={onStart}
          />
        </label>
        {startInPast ? (
          <p className="hlm-dh-geo-hint" style={{ gridColumn: '1 / -1', color: 'var(--danger, #c62828)' }}>
            Start time is in the past. Pick a time at least 15 minutes from now.
          </p>
        ) : null}
        {tripType === 'ROUND_TRIP' ? (
          <>
            <label className="hlm-dh-field">
              <span className="hlm-dh-field-label">Return date</span>
              <PickerDateField
                aria-label="Return date"
                allowTyping
                value={returnDate}
                min={minReturnDate}
                style={PICKER_FIELD_STYLE}
                onChange={(next) => {
                  if (next && next < minReturnDate) return;
                  onReturnDate(next);
                }}
              />
            </label>
            <label className="hlm-dh-field">
              <span className="hlm-dh-field-label">Return time</span>
              <PickerTimeField
                aria-label="Return time"
                allowTyping
                value={returnTime}
                min={minReturnTimeHm || undefined}
                style={PICKER_FIELD_STYLE}
                onChange={onReturnTime}
              />
            </label>
          </>
        ) : null}
      </div>
      <div className="hlm-dh-schedule-foot">
        {hireDurationLabel ? (
          <p className="hlm-dh-hire-duration">
            Hire span: <strong>{hireDurationLabel}</strong>
            {impliesHalting ? (
              <>
                {' '}
                · overnight <strong>{overnightNights === 1 ? '1 night' : `${overnightNights} nights`}</strong>
              </>
            ) : null}{' '}
            (est. fares below)
          </p>
        ) : null}
        <div className="hlm-dh-quick-times" aria-label="Quick start times">
          <span className="hlm-dh-quick-label">Quick</span>
          {QUICK_START_TIMES.map((slot) => (
            <button
              key={slot}
              type="button"
              className={`hlm-dh-quick-chip ${tripTime === slot ? 'hlm-dh-quick-chip--on' : ''}`}
              onClick={() => onStart(slot)}
            >
              {formatQuickTime(slot)}
            </button>
          ))}
        </div>
        <div className="hlm-dh-halting-row" role="group" aria-labelledby="dh-halting-label">
          <span
            id="dh-halting-label"
            className="hlm-dh-halting-label"
            title={
              impliesHalting
                ? 'Return is on a later date — halting on'
                : needHalting === 'yes'
                  ? 'Driver may stay overnight with you'
                  : 'Same-day return — no overnight halting'
            }
          >
            Halting?
            {needHalting === 'yes' ? <span className="hlm-dh-halt-badge">On</span> : null}
          </span>
          <div className="hlm-dh-halting-chips">
            <button
              type="button"
              className={`hlm-dh-quick-chip ${needHalting === 'no' ? 'hlm-dh-quick-chip--on' : ''}`}
              onClick={() => onNeedHalting('no')}
            >
              No
            </button>
            <button
              type="button"
              className={`hlm-dh-quick-chip ${needHalting === 'yes' ? 'hlm-dh-quick-chip--on' : ''}`}
              onClick={() => onNeedHalting('yes')}
            >
              Yes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function StickyBookingBar({
  selected,
  fee,
  walletBalance,
  walletApplied,
  payNow,
  useWallet,
  onUseWalletChange,
  busy,
  canAttempt,
  ready,
  blocker,
  wide,
  onBook,
}: {
  selected: number;
  fee: number;
  walletBalance: number;
  walletApplied: number;
  payNow: number;
  useWallet: boolean;
  onUseWalletChange: (on: boolean) => void;
  busy: boolean;
  canAttempt: boolean;
  ready: boolean;
  blocker: string | null;
  wide?: boolean;
  onBook: () => void;
}) {
  const ctaLabel = busy
    ? 'Opening payment…'
    : ready
      ? payNow <= 0
        ? 'Book · wallet covers fee'
        : `Book · pay ${money(payNow)} & alert drivers`
      : canAttempt
        ? 'Enter pickup & drop to book'
        : payNow <= 0
          ? `Book · wallet ${money(fee)}`
          : `Book · pay ${money(payNow)} & alert drivers`;

  return (
    <div className={`hlm-dh-footer${wide ? ' hlm-dh-footer--wide' : ''}`}>
      <div className="hlm-dh-footer-inner">
        {walletBalance > 0 ? (
          <div className="hlm-dh-footer-wallet">
            <label>
              <input
                type="checkbox"
                checked={useWallet}
                onChange={(e) => onUseWalletChange(e.target.checked)}
                disabled={busy}
              />
              Wallet {money(walletBalance)}
            </label>
            {useWallet && walletApplied > 0 ? (
              <strong>−{money(walletApplied)} applied</strong>
            ) : null}
          </div>
        ) : null}
        <div className="hlm-dh-footer-row">
          <span>
            {selected > 0 ? `${selected} driver${selected === 1 ? '' : 's'} selected` : 'Pick one or more drivers'}
          </span>
          <span className="hlm-dh-footer-fee">
            {walletApplied > 0 && payNow > 0
              ? `Fee ${money(fee)} · pay ${money(payNow)}`
              : payNow <= 0 && walletApplied > 0
                ? `Fee ${money(fee)} · wallet`
                : `Fee ${money(fee)}`}
          </span>
        </div>
        {selected > 0 && blocker && !ready ? (
          <p className="hlm-dh-footer-hint" role="status">
            {blocker}
          </p>
        ) : null}
        <button
          type="button"
          className={`hlm-dh-cta ${!ready && canAttempt ? 'hlm-dh-cta--route' : ''}`}
          disabled={!canAttempt}
          onClick={onBook}
        >
          {ctaLabel}
        </button>
      </div>
    </div>
  );
}

function DriverHireSectionTabs({
  section,
  todayCount,
  upcomingCount,
  onChange,
}: {
  section: DhSection;
  todayCount: number;
  upcomingCount: number;
  onChange: (next: DhSection) => void;
}) {
  const tabs: { id: DhSection; label: string; count?: number }[] = [
    { id: 'book', label: 'Book' },
    { id: 'today', label: 'Today', count: todayCount },
    { id: 'upcoming', label: 'Upcoming', count: upcomingCount },
  ];
  return (
    <div className="hlm-dh-segment" role="tablist" aria-label="Driver hire sections">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={section === tab.id}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {tab.count != null && tab.count > 0 ? (
            <span className="hlm-dh-segment-badge" aria-label={`${tab.count} trips`}>
              {tab.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

function DriverHireTripsPanel({
  loading,
  error,
  orders,
  emptyLabel,
  showDriverTrust,
  onOpen,
}: {
  loading: boolean;
  error: string | null;
  orders: DriverHireOrder[];
  emptyLabel: string;
  showDriverTrust: boolean;
  onOpen: (orderId: string) => void;
}) {
  if (loading && orders.length === 0) {
    return <LoadingBlock variant="list" label="Loading your trips…" />;
  }
  if (error) {
    return <div className="hlm-dh-empty" role="alert">{error}</div>;
  }
  if (orders.length === 0) {
    return <div className="hlm-dh-empty">{emptyLabel}</div>;
  }
  return (
    <div className="hlm-dh-trips">
      {orders.map((order) => (
        <DriverHireTripCard
          key={order.id}
          order={order}
          showDriverTrust={showDriverTrust}
          onOpen={() => onOpen(order.id)}
        />
      ))}
    </div>
  );
}

function DriverHireTripCard({
  order,
  showDriverTrust,
  onOpen,
}: {
  order: DriverHireOrder;
  showDriverTrust: boolean;
  onOpen: () => void;
}) {
  const driver = order.assignedDriver;
  const hasTrust =
    driver &&
    (driver.phone || driver.aadhaarLast4 || driver.drivingLicenseLast4 || driver.displayName);
  const schedule = formatDriverHireTripSchedule(order);

  return (
    <button type="button" className="hlm-dh-trip-card" onClick={onOpen}>
      <div className="hlm-dh-trip-head">
        <div>
          <p className="hlm-dh-trip-meta">Trip</p>
          <p className="hlm-dh-trip-num">{order.orderNumber}</p>
          <div className="hlm-dh-trip-when">
            <span className="hlm-dh-trip-when-row">
              <span className="hlm-dh-trip-when-k">Start</span>
              <span className="hlm-dh-trip-when-v">{schedule.start}</span>
            </span>
            {schedule.end ? (
              <span className="hlm-dh-trip-when-row">
                <span className="hlm-dh-trip-when-k">End</span>
                <span className="hlm-dh-trip-when-v">{schedule.end}</span>
              </span>
            ) : null}
          </div>
        </div>
        <span className="hlm-dh-trip-status">{order.statusLabel}</span>
      </div>
      <div className="hlm-dh-trip-route">
        <span style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--text-muted)' }}>
          {order.tripTypeLabel ?? tripTypeLabel(normalizeTripType(order.tripType))}
        </span>
        <span style={{ fontWeight: 700 }}>{resolveRouteDisplay(order)}</span>
      </div>
      {showDriverTrust && hasTrust ? (
        <DriverTrustPanel driver={driver} />
      ) : showDriverTrust && order.assignedDriverUserId == null ? (
        <p className="hlm-dh-trip-pending">
          {order.status === 'AWAITING_PAYMENT'
            ? 'Complete payment to alert drivers.'
            : 'Driver details appear once someone accepts your trip.'}
        </p>
      ) : null}
    </button>
  );
}

function DriverTrustPanel({ driver }: { driver: DriverCard }) {
  const phone = driver.phone?.trim();
  return (
    <div className="hlm-dh-driver-trust" onClick={(e) => e.stopPropagation()}>
      <p className="hlm-dh-driver-trust-title">Your driver</p>
      <dl className="hlm-dh-driver-trust-grid">
        <div>
          <dt>Name</dt>
          <dd>{driver.displayName}</dd>
        </div>
        <div>
          <dt>Phone</dt>
          <dd>
            {phone ? (
              <a href={`tel:${phone}`} onClick={(e) => e.stopPropagation()}>
                {phone}
              </a>
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div>
          <dt>Aadhaar (last 4)</dt>
          <dd>{driver.aadhaarLast4 ? `···· ${driver.aadhaarLast4}` : '—'}</dd>
        </div>
        <div>
          <dt>Driving licence (last 4)</dt>
          <dd>{driver.drivingLicenseLast4 ? `···· ${driver.drivingLicenseLast4}` : '—'}</dd>
        </div>
      </dl>
    </div>
  );
}