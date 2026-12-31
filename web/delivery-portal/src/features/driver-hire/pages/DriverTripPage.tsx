import { LoadingBlock } from '@/shared/ui';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DriverShell } from '../layout/DriverShell';
import { useAuth } from '@/shared/auth/AuthContext';
import {
  completeTrip,
  fetchDriverTrip,
  requestTripCompleteOtp,
  requestTripOtp,
  startTrip,
  type DriverHireTrip,
} from '../api/driverHireDriverApi';
import { driverTripEndIso, formatDriverTripWhen } from '../lib/driverTripSchedule';
import { otpSendButtonLabel, useOtpSendCooldown } from '@hlm-otp';
import { normalizeTripType, tripTypeLabel } from '../lib/driverHireTripType';

const PAGE_CSS = `
  .hlm-dtrip-root {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: -0.1rem 0 0;
    min-width: 0;
  }

  .hlm-dtrip-back {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.72rem;
    font-weight: 800;
    color: var(--accent-hover);
    text-decoration: none;
    padding: 0.2rem 0;
  }

  .hlm-dtrip-hero {
    position: relative;
    overflow: hidden;
    padding: 0.65rem 0.7rem 0.55rem;
    border-radius: var(--radius-lg);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-left: 4px solid var(--accent);
    box-shadow: var(--shadow-soft);
    display: grid;
    gap: 0.45rem;
  }

  .hlm-dtrip-hero::before {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 3.5rem;
    background: linear-gradient(
      125deg,
      color-mix(in srgb, var(--accent) 14%, transparent),
      transparent 70%
    );
    pointer-events: none;
  }

  .hlm-dtrip-hero-top {
    position: relative;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .hlm-dtrip-id-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    margin-top: 0.15rem;
  }

  .hlm-dtrip-kicker {
    margin: 0;
    font-size: 0.56rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .hlm-dtrip-num {
    margin: 0;
    font-size: 1.12rem;
    font-weight: 900;
    letter-spacing: -0.03em;
    line-height: 1.1;
  }

  .hlm-dtrip-type {
    font-size: 0.58rem;
    font-weight: 800;
    padding: 0.18rem 0.42rem;
    border-radius: 999px;
    letter-spacing: 0.02em;
    background: color-mix(in srgb, var(--accent) 12%, var(--bg-elevated));
    color: var(--accent-hover);
    border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--border));
  }

  .hlm-dtrip-type--one {
    background: color-mix(in srgb, var(--danger) 10%, var(--bg-elevated));
    color: #b91c1c;
    border-color: color-mix(in srgb, var(--danger) 28%, var(--border));
  }

  .hlm-dtrip-status {
    flex-shrink: 0;
    font-size: 0.58rem;
    font-weight: 800;
    padding: 0.28rem 0.5rem;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent-hover);
    border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--border));
    line-height: 1.2;
    text-align: center;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    max-width: 48%;
  }

  .hlm-dtrip-status--live {
    background: color-mix(in srgb, #22c55e 14%, var(--bg-elevated));
    color: #15803d;
    border-color: color-mix(in srgb, #22c55e 35%, var(--border));
  }

  .hlm-dtrip-status--done {
    background: var(--bg-muted);
    color: var(--text-muted);
    border-color: var(--border);
  }

  .hlm-dtrip-progress {
    position: relative;
    height: 5px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--border) 80%, transparent);
    overflow: hidden;
  }

  .hlm-dtrip-progress-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--accent), #22c55e);
    transition: width 0.35s ease;
  }

  .hlm-dtrip-schedule {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.32rem;
  }

  .hlm-dtrip-schedule-cell {
    display: grid;
    gap: 0.08rem;
    padding: 0.38rem 0.42rem;
    border-radius: 10px;
    background: var(--bg-muted);
    border: 1px solid color-mix(in srgb, var(--border) 90%, transparent);
    min-width: 0;
  }

  .hlm-dtrip-schedule-k {
    font-size: 0.54rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .hlm-dtrip-schedule-v {
    font-size: 0.7rem;
    font-weight: 750;
    color: var(--text);
    line-height: 1.25;
  }

  .hlm-dtrip-route {
    position: relative;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.45rem;
    padding: 0.45rem 0.5rem;
    border-radius: 12px;
    background: color-mix(in srgb, var(--bg-muted) 70%, var(--bg-elevated));
    border: 1px solid color-mix(in srgb, var(--border) 85%, transparent);
  }

  .hlm-dtrip-rail {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 12px;
    padding: 0.15rem 0;
    gap: 0;
  }

  .hlm-dtrip-dot {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    flex-shrink: 0;
  }

  .hlm-dtrip-dot--pick {
    background: #22c55e;
    box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.22);
  }

  .hlm-dtrip-dot--drop {
    background: #ef4444;
    box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.18);
  }

  .hlm-dtrip-rail-line {
    width: 2px;
    flex: 1 1 auto;
    min-height: 14px;
    margin: 0.1rem 0;
    border-radius: 2px;
    background: linear-gradient(180deg, #22c55e, #ef4444);
  }

  .hlm-dtrip-stops {
    display: grid;
    gap: 0.5rem;
    min-width: 0;
  }

  .hlm-dtrip-stop-k {
    font-size: 0.54rem;
    font-weight: 800;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .hlm-dtrip-stop-v {
    font-size: 0.82rem;
    font-weight: 800;
    color: var(--text);
    line-height: 1.25;
    word-break: break-word;
  }

  .hlm-dtrip-flow {
    border-radius: var(--radius-lg);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-soft);
    padding: 0.55rem 0.6rem 0.6rem;
    display: grid;
    gap: 0;
  }

  .hlm-dtrip-flow-title {
    margin: 0;
    font-size: 0.68rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .hlm-dtrip-flow-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
    margin-bottom: 0.45rem;
  }

  .hlm-dtrip-milestones {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.28rem;
    width: 100%;
    margin-bottom: 0.15rem;
  }

  .hlm-dtrip-pill {
    font-size: 0.58rem;
    font-weight: 800;
    padding: 0.22rem 0.45rem;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--bg-muted);
    color: var(--text-muted);
    letter-spacing: 0.02em;
  }

  .hlm-dtrip-pill--done {
    background: color-mix(in srgb, #22c55e 12%, var(--bg-elevated));
    color: #15803d;
    border-color: color-mix(in srgb, #22c55e 30%, var(--border));
  }

  .hlm-dtrip-pill--current {
    background: color-mix(in srgb, var(--accent) 14%, var(--bg-elevated));
    color: var(--accent-hover);
    border-color: color-mix(in srgb, var(--accent) 32%, var(--border));
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 10%, transparent);
  }

  .hlm-dtrip-flow--focus {
    padding: 0.65rem 0.7rem 0.7rem;
    background: linear-gradient(
      165deg,
      color-mix(in srgb, var(--accent) 8%, var(--bg-elevated)),
      var(--bg-elevated) 45%
    );
    border-color: color-mix(in srgb, var(--accent) 22%, var(--border));
  }

  .hlm-dtrip-focus-card {
    display: grid;
    gap: 0.55rem;
    padding: 0.15rem 0 0;
  }

  .hlm-dtrip-focus-title {
    margin: 0;
    font-size: 1.02rem;
    font-weight: 900;
    letter-spacing: -0.03em;
    line-height: 1.2;
    color: var(--text);
  }

  .hlm-dtrip-focus-hint {
    margin: 0.15rem 0 0;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--text-muted);
    line-height: 1.4;
  }

  .hlm-dtrip-complete-hero {
    text-align: center;
    padding: 0.35rem 0.25rem 0.15rem;
    display: grid;
    gap: 0.35rem;
  }

  .hlm-dtrip-complete-icon {
    width: 3rem;
    height: 3rem;
    margin: 0 auto;
    border-radius: 999px;
    display: grid;
    place-items: center;
    font-size: 1.35rem;
    background: color-mix(in srgb, #22c55e 18%, var(--bg-elevated));
    border: 1px solid color-mix(in srgb, #22c55e 35%, var(--border));
    box-shadow: 0 8px 24px color-mix(in srgb, #22c55e 22%, transparent);
  }

  .hlm-dtrip-flow-step {
    display: grid;
    grid-template-columns: 2rem 1fr;
    gap: 0.55rem;
    padding: 0.5rem 0;
    position: relative;
  }

  .hlm-dtrip-flow-step:not(:last-child) {
    border-bottom: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
  }

  .hlm-dtrip-flow-step:not(:last-child) .hlm-dtrip-marker::after {
    content: '';
    position: absolute;
    left: 50%;
    top: 2rem;
    bottom: -0.5rem;
    width: 2px;
    transform: translateX(-50%);
    background: color-mix(in srgb, var(--border) 90%, transparent);
  }

  .hlm-dtrip-flow-step--done .hlm-dtrip-marker::after {
    background: color-mix(in srgb, var(--accent) 35%, var(--border));
  }

  .hlm-dtrip-marker {
    position: relative;
    width: 2rem;
    height: 2rem;
    border-radius: 10px;
    display: grid;
    place-items: center;
    font-size: 0.72rem;
    font-weight: 900;
    flex-shrink: 0;
    background: var(--bg-muted);
    color: var(--text-muted);
    border: 1px solid var(--border);
  }

  .hlm-dtrip-flow-step--active .hlm-dtrip-marker {
    background: color-mix(in srgb, var(--accent) 18%, var(--bg-elevated));
    color: var(--accent-hover);
    border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 12%, transparent);
  }

  .hlm-dtrip-flow-step--done .hlm-dtrip-marker {
    background: color-mix(in srgb, #22c55e 16%, var(--bg-elevated));
    color: #15803d;
    border-color: color-mix(in srgb, #22c55e 35%, var(--border));
  }

  .hlm-dtrip-flow-step--locked {
    opacity: 0.62;
  }

  .hlm-dtrip-step-title {
    margin: 0;
    font-size: 0.82rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.25;
  }

  .hlm-dtrip-step-hint {
    margin: 0.12rem 0 0;
    font-size: 0.67rem;
    color: var(--text-muted);
    line-height: 1.35;
    font-weight: 600;
  }

  .hlm-dtrip-step-body {
    display: grid;
    gap: 0.38rem;
    min-width: 0;
    padding-bottom: 0.15rem;
  }

  .hlm-dtrip-btn {
    width: 100%;
    min-height: 44px;
    border: none;
    border-radius: 12px;
    font-size: 0.8rem;
    font-weight: 800;
    cursor: pointer;
    font-family: inherit;
    transition: transform 80ms ease, opacity 120ms ease, box-shadow 120ms ease;
  }

  .hlm-dtrip-btn:active:not(:disabled) {
    transform: scale(0.99);
  }

  .hlm-dtrip-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    box-shadow: none !important;
  }

  .hlm-dtrip-btn--primary {
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--accent) 92%, #fff),
      var(--accent-hover)
    );
    color: var(--text-inverse);
    box-shadow: 0 6px 18px color-mix(in srgb, var(--accent) 35%, transparent);
  }

  .hlm-dtrip-btn--success {
    background: linear-gradient(180deg, color-mix(in srgb, #059669 92%, #fff), #047857);
    color: #fff;
    box-shadow: 0 6px 18px rgba(5, 150, 105, 0.28);
  }

  .hlm-dtrip-otp-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.35rem;
    align-items: end;
  }

  @media (max-width: 360px) {
    .hlm-dtrip-otp-row {
      grid-template-columns: 1fr;
    }
    .hlm-dtrip-otp-row .hlm-dtrip-btn {
      width: 100%;
    }
  }

  .hlm-dtrip-field {
    display: grid;
    gap: 0.12rem;
    min-width: 0;
  }

  .hlm-dtrip-field-label {
    font-size: 0.56rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
  }

  .hlm-dtrip-input {
    width: 100%;
    min-height: 44px;
    padding: 0.4rem 0.55rem;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--bg-muted);
    font-size: 1.08rem;
    font-weight: 800;
    letter-spacing: 0.28em;
    text-align: center;
    font-variant-numeric: tabular-nums;
    box-sizing: border-box;
  }

  .hlm-dtrip-input:focus {
    outline: none;
    border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
    background: var(--bg-elevated);
  }

  .hlm-dtrip-done-chip {
    margin: 0;
    padding: 0.35rem 0.5rem;
    border-radius: 10px;
    font-size: 0.72rem;
    font-weight: 800;
    background: color-mix(in srgb, #22c55e 12%, var(--bg-elevated));
    color: #15803d;
    border: 1px solid color-mix(in srgb, #22c55e 28%, transparent);
    text-align: center;
  }

  .hlm-dtrip-banner {
    margin: 0;
    padding: 0.42rem 0.5rem;
    border-radius: 10px;
    font-size: 0.72rem;
    font-weight: 700;
    line-height: 1.35;
  }

  .hlm-dtrip-banner--ok {
    background: var(--success-soft);
    border: 1px solid color-mix(in srgb, var(--success) 35%, transparent);
    color: #047857;
  }

  .hlm-dtrip-banner--err {
    background: var(--danger-soft);
    border: 1px solid color-mix(in srgb, var(--danger) 35%, transparent);
    color: #b91c1c;
  }

  .hlm-dtrip-skeleton {
    margin: 0;
    padding: 1rem;
    text-align: center;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--text-muted);
  }

  @media (max-width: 400px) {
    .hlm-dtrip-schedule {
      grid-template-columns: 1fr;
    }
  }
`;

type TripStage = 'assigned' | 'in_progress' | 'completed' | 'other';

function tripStage(status: string): TripStage {
  if (status === 'DRIVER_ASSIGNED') return 'assigned';
  if (status === 'TRIP_IN_PROGRESS') return 'in_progress';
  if (status === 'COMPLETED') return 'completed';
  return 'other';
}

function statusPillClass(stage: TripStage): string {
  if (stage === 'in_progress') return 'hlm-dtrip-status hlm-dtrip-status--live';
  if (stage === 'completed') return 'hlm-dtrip-status hlm-dtrip-status--done';
  return 'hlm-dtrip-status';
}

function flowStepClass(active: boolean, done: boolean, locked: boolean): string {
  const parts = ['hlm-dtrip-flow-step'];
  if (done) parts.push('hlm-dtrip-flow-step--done');
  else if (active) parts.push('hlm-dtrip-flow-step--active');
  if (locked) parts.push('hlm-dtrip-flow-step--locked');
  return parts.join(' ');
}

export function DriverTripPage() {
  const { orderId = '' } = useParams();
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [trip, setTrip] = useState<DriverHireTrip | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [endOtp, setEndOtp] = useState('');
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState<'otp' | 'start' | 'complete-otp' | 'complete' | null>(null);
  const tripStartOtpCooldown = useOtpSendCooldown();
  const tripEndOtpCooldown = useOtpSendCooldown();

  const refresh = useCallback(async () => {
    if (!token || !orderId) return;
    setLoadError(null);
    try {
      const o = await fetchDriverTrip(token, orderId);
      setTrip(o);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load trip');
    }
  }, [token, orderId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const stage = trip ? tripStage(trip.status) : 'other';
  const subtitle = trip ? `${trip.pickupText} → ${trip.dropText}` : undefined;
  const endIso = trip ? driverTripEndIso(trip) : null;
  const tripType = trip ? normalizeTripType(trip.tripType) : 'ROUND_TRIP';
  const typeLabel = trip?.tripTypeLabel ?? tripTypeLabel(tripType);

  const canSendOtp = stage === 'assigned' && !busy && !tripStartOtpCooldown.onCooldown;
  const canStart = stage === 'assigned' && otp.trim().length >= 4 && !busy;
  const canSendEndOtp = stage === 'in_progress' && !busy && !tripEndOtpCooldown.onCooldown;
  const canComplete = stage === 'in_progress' && endOtp.trim().length >= 4 && !busy;

  const progressPct = useMemo(() => {
    if (stage === 'completed') return 100;
    if (stage === 'in_progress') return 66;
    if (stage === 'assigned') return 33;
    return 12;
  }, [stage]);

  const flowTitle =
    stage === 'in_progress' ? 'Finish trip' : stage === 'completed' ? 'Trip closed' : 'Your checklist';

  const sendOtp = async () => {
    if (!token || !orderId) return;
    setBusy('otp');
    setBanner(null);
    try {
      const o = await requestTripOtp(token, orderId);
      setTrip(o);
      setBanner({ kind: 'ok', text: 'OTP sent to customer SMS. Ask them to share the code.' });
      tripStartOtpCooldown.start();
    } catch (e) {
      setBanner({ kind: 'err', text: e instanceof Error ? e.message : 'Could not send OTP' });
    } finally {
      setBusy(null);
    }
  };

  const verifyAndStart = async () => {
    if (!token || !orderId || !otp.trim()) return;
    setBusy('start');
    setBanner(null);
    try {
      const o = await startTrip(token, orderId, otp.trim());
      setTrip(o);
      setOtp('');
      setBanner({ kind: 'ok', text: 'Trip started. Drive safe!' });
    } catch (e) {
      setBanner({ kind: 'err', text: e instanceof Error ? e.message : 'OTP verification failed' });
    } finally {
      setBusy(null);
    }
  };

  const sendEndOtp = async () => {
    if (!token || !orderId) return;
    setBusy('complete-otp');
    setBanner(null);
    try {
      const o = await requestTripCompleteOtp(token, orderId);
      setTrip(o);
      setBanner({ kind: 'ok', text: 'End OTP sent to customer. Ask them to share the code.' });
      tripEndOtpCooldown.start();
    } catch (e) {
      setBanner({ kind: 'err', text: e instanceof Error ? e.message : 'Could not send end OTP' });
    } finally {
      setBusy(null);
    }
  };

  const finishTrip = async () => {
    if (!token || !orderId || !endOtp.trim()) return;
    setBusy('complete');
    setBanner(null);
    try {
      const o = await completeTrip(token, orderId, endOtp.trim());
      setTrip(o);
      setEndOtp('');
      setBanner({ kind: 'ok', text: 'Trip marked complete. Thank you!' });
    } catch (e) {
      setBanner({ kind: 'err', text: e instanceof Error ? e.message : 'Could not complete trip' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <DriverShell title="Active trip" subtitle={subtitle} onRefresh={() => void refresh()}>
      <style>{PAGE_CSS}</style>
      <div className="hlm-dtrip-root">
        <Link to="/hire-driver" className="hlm-dtrip-back">
          ← Back to trips
        </Link>

        {loadError ? (
          <p className="hlm-dtrip-banner hlm-dtrip-banner--err" role="alert">
            {loadError}
          </p>
        ) : !trip ? (
          <LoadingBlock variant="panel" />
        ) : (
          <>
            <article className="hlm-dtrip-hero" aria-label="Trip summary">
              <div className="hlm-dtrip-hero-top">
                <div style={{ minWidth: 0 }}>
                  <p className="hlm-dtrip-kicker">Driver · assigned booking</p>
                  <div className="hlm-dtrip-id-row">
                    <p className="hlm-dtrip-num">{trip.orderNumber}</p>
                    <span
                      className={
                        tripType === 'ONE_WAY' ? 'hlm-dtrip-type hlm-dtrip-type--one' : 'hlm-dtrip-type'
                      }
                    >
                      {typeLabel}
                    </span>
                  </div>
                </div>
                <span className={statusPillClass(stage)}>{trip.statusLabel}</span>
              </div>

              <div className="hlm-dtrip-progress" aria-hidden>
                <div className="hlm-dtrip-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>

              <div className="hlm-dtrip-schedule">
                <div className="hlm-dtrip-schedule-cell">
                  <span className="hlm-dtrip-schedule-k">Start</span>
                  <span className="hlm-dtrip-schedule-v">{formatDriverTripWhen(trip.tripStartAt)}</span>
                </div>
                <div className="hlm-dtrip-schedule-cell">
                  <span className="hlm-dtrip-schedule-k">End</span>
                  <span className="hlm-dtrip-schedule-v">
                    {endIso ? formatDriverTripWhen(endIso) : 'Same day'}
                  </span>
                </div>
              </div>

              {stage === 'completed' && trip.estimatedFareAmount != null && trip.estimatedFareAmount > 0 ? (
                <div
                  className="hlm-dtrip-schedule"
                  style={{ gridTemplateColumns: '1fr 1fr', marginTop: '0.1rem' }}
                >
                  <div className="hlm-dtrip-schedule-cell">
                    <span className="hlm-dtrip-schedule-k">Customer fare (est.)</span>
                    <span className="hlm-dtrip-schedule-v">
                      ₹{Number(trip.estimatedFareAmount).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="hlm-dtrip-schedule-cell">
                    <span className="hlm-dtrip-schedule-k">Buyer booking fee</span>
                    <span className="hlm-dtrip-schedule-v">
                      ₹{Number(trip.platformFeeAmount).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              ) : null}

              {stage === 'completed' &&
              trip.driverPerRidePlatformFee != null &&
              trip.driverPerRidePlatformFee > 0 ? (
                <div
                  className="hlm-dtrip-schedule"
                  style={{ gridTemplateColumns: '1fr 1fr', marginTop: '0.1rem' }}
                >
                  <div className="hlm-dtrip-schedule-cell">
                    <span className="hlm-dtrip-schedule-k">Koyakart trip fee (you)</span>
                    <span className="hlm-dtrip-schedule-v">
                      ₹{Number(trip.driverPerRidePlatformFee).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="hlm-dtrip-schedule-cell">
                    <span className="hlm-dtrip-schedule-k">Fee bill</span>
                    <span className="hlm-dtrip-schedule-v">
                      {trip.driverPerRidePlatformFeeBilled ? 'Sent' : 'Pending'}
                    </span>
                  </div>
                </div>
              ) : null}

              <div className="hlm-dtrip-route">
                <div className="hlm-dtrip-rail" aria-hidden>
                  <span className="hlm-dtrip-dot hlm-dtrip-dot--pick" />
                  <span className="hlm-dtrip-rail-line" />
                  <span className="hlm-dtrip-dot hlm-dtrip-dot--drop" />
                </div>
                <div className="hlm-dtrip-stops">
                  <div>
                    <div className="hlm-dtrip-stop-k">Pickup</div>
                    <div className="hlm-dtrip-stop-v">{trip.pickupText}</div>
                  </div>
                  <div>
                    <div className="hlm-dtrip-stop-k">Drop</div>
                    <div className="hlm-dtrip-stop-v">{trip.dropText}</div>
                  </div>
                </div>
              </div>
            </article>

            {banner ? (
              <p
                className={`hlm-dtrip-banner hlm-dtrip-banner--${banner.kind}`}
                role={banner.kind === 'err' ? 'alert' : 'status'}
              >
                {banner.text}
              </p>
            ) : null}

            <section
              className={
                stage === 'in_progress' ? 'hlm-dtrip-flow hlm-dtrip-flow--focus' : 'hlm-dtrip-flow'
              }
              aria-label="Trip actions"
            >
              <div className="hlm-dtrip-flow-head">
                <p className="hlm-dtrip-flow-title">{flowTitle}</p>
              </div>

              {stage === 'in_progress' || stage === 'completed' ? (
                <div className="hlm-dtrip-milestones" aria-label="Progress">
                  <span className="hlm-dtrip-pill hlm-dtrip-pill--done">OTP sent</span>
                  <span className="hlm-dtrip-pill hlm-dtrip-pill--done">Trip live</span>
                  <span
                    className={
                      stage === 'completed'
                        ? 'hlm-dtrip-pill hlm-dtrip-pill--done'
                        : 'hlm-dtrip-pill hlm-dtrip-pill--current'
                    }
                  >
                    {stage === 'completed' ? 'Completed' : 'End trip'}
                  </span>
                </div>
              ) : null}

              {stage === 'assigned' ? (
                <>
                  <div
                    className={flowStepClass(true, false, false)}
                    aria-labelledby="dtrip-step-1"
                  >
                    <span className="hlm-dtrip-marker" aria-hidden>
                      1
                    </span>
                    <div className="hlm-dtrip-step-body">
                      <div>
                        <p id="dtrip-step-1" className="hlm-dtrip-step-title">
                          Send OTP to customer
                        </p>
                        <p className="hlm-dtrip-step-hint">
                          You tap send — customer sees the code in the buyer app and tells you.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="hlm-dtrip-btn hlm-dtrip-btn--primary"
                        disabled={!canSendOtp}
                        onClick={() => void sendOtp()}
                      >
                        {otpSendButtonLabel({
                          sending: busy === 'otp',
                          onCooldown: tripStartOtpCooldown.onCooldown,
                          remainingSec: tripStartOtpCooldown.remainingSec,
                        })}
                      </button>
                    </div>
                  </div>

                  <div
                    className={flowStepClass(true, false, false)}
                    aria-labelledby="dtrip-step-2"
                  >
                    <span className="hlm-dtrip-marker" aria-hidden>
                      2
                    </span>
                    <div className="hlm-dtrip-step-body">
                      <div>
                        <p id="dtrip-step-2" className="hlm-dtrip-step-title">
                          Start trip with OTP
                        </p>
                        <p className="hlm-dtrip-step-hint">Type the code the customer reads from their screen.</p>
                      </div>
                      <div className="hlm-dtrip-otp-row">
                        <label className="hlm-dtrip-field">
                          <span className="hlm-dtrip-field-label">Customer OTP</span>
                          <input
                            className="hlm-dtrip-input"
                            value={otp}
                            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            placeholder="····"
                            disabled={busy != null}
                          />
                        </label>
                        <button
                          type="button"
                          className="hlm-dtrip-btn hlm-dtrip-btn--primary"
                          style={{ minWidth: '6.75rem' }}
                          disabled={!canStart}
                          onClick={() => void verifyAndStart()}
                        >
                          {busy === 'start' ? 'Checking…' : 'Start'}
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              ) : null}

              {stage === 'in_progress' ? (
                <div className="hlm-dtrip-focus-card" aria-labelledby="dtrip-step-3">
                  <div>
                    <p id="dtrip-step-3" className="hlm-dtrip-focus-title">
                      Close this ride
                    </p>
                    <p className="hlm-dtrip-focus-hint">
                      You send end OTP → customer app shows the code → you type it here to finish.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="hlm-dtrip-btn hlm-dtrip-btn--primary"
                    disabled={!canSendEndOtp}
                    onClick={() => void sendEndOtp()}
                  >
                    {otpSendButtonLabel({
                      sending: busy === 'complete-otp',
                      onCooldown: tripEndOtpCooldown.onCooldown,
                      remainingSec: tripEndOtpCooldown.remainingSec,
                    })}
                  </button>
                  <div className="hlm-dtrip-otp-row">
                    <label className="hlm-dtrip-field">
                      <span className="hlm-dtrip-field-label">Customer end OTP</span>
                      <input
                        className="hlm-dtrip-input"
                        value={endOtp}
                        onChange={(e) => setEndOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        placeholder="····"
                        disabled={busy != null}
                      />
                    </label>
                    <button
                      type="button"
                      className="hlm-dtrip-btn hlm-dtrip-btn--success"
                      style={{ minWidth: '6.75rem' }}
                      disabled={!canComplete}
                      onClick={() => void finishTrip()}
                    >
                      {busy === 'complete' ? 'Saving…' : 'Complete'}
                    </button>
                  </div>
                </div>
              ) : null}

              {stage === 'completed' ? (
                <div className="hlm-dtrip-complete-hero">
                  <div className="hlm-dtrip-complete-icon" aria-hidden>
                    ✓
                  </div>
                  <p className="hlm-dtrip-focus-title">Thank you — trip closed</p>
                  <p className="hlm-dtrip-focus-hint">
                    Ask the customer to rate you in the buyer app — liquid hearts after trip close. History &amp; pay →
                    Trips for earnings; Bills if Koyakart sent a fee invoice.
                  </p>
                </div>
              ) : null}
            </section>
          </>
        )}
      </div>
    </DriverShell>
  );
}