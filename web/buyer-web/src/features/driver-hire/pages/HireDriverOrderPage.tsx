import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { useTown } from '@/shared/town/TownContext';
import {
  fetchAvailableDrivers,
  fetchDriverHireOrder,
  inviteMoreDrivers,
  refundDriverHireBooking,
  rateDriverHireBooking,
  retryDriverHirePayment,
  syncDriverHirePayment,
  type DriverCard,
  type DriverHireOrder,
} from '@/features/driver-hire/api/driverHireApi';
import { formatDriverHireTripSchedule } from '@/features/driver-hire/lib/driverHireTripSections';
import { fetchLatestTripOtpForOrder } from '@/features/driver-hire/lib/driverHireTripOtpFromAlerts';
import { normalizeTripType, resolveRouteDisplay, tripTypeLabel } from '@/features/driver-hire/lib/driverHireTripType';
import { confirmOnlinePaymentResilient } from '@/features/shop/api/shopApi';
import { CheckoutDismissedError, openRazorpayCheckout } from '@/features/shop/lib/razorpayCheckout';
import {
  driverRateRows,
  moneyInr,
  moneyInrOrDash,
} from '@/features/driver-hire/lib/driverHireRateDisplay';
import {
  estimateDriverHireFare,
  hireOvernightNights,
  type DriverHireFareEstimateOpts,
} from '@/features/driver-hire/lib/driverHireFareEstimate';
import { maskBuyerDriverName } from '@/features/driver-hire/lib/driverDisplayName';
import { StarRating } from '@/features/shop/components/StarRating';
import { LoadingBlock } from '@/shared/ui';

export function HireDriverOrderPage() {
  const { orderId = '' } = useParams();
  const { session } = useAuth();
  const { townId } = useTown();
  const [order, setOrder] = useState<DriverHireOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [drivers, setDrivers] = useState<DriverCard[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [tripOtp, setTripOtp] = useState<string | null>(null);
  const [tripEndOtp, setTripEndOtp] = useState<string | null>(null);
  const [ratingStars, setRatingStars] = useState(0);
  const [ratingComment, setRatingComment] = useState('');

  const refresh = useCallback(async () => {
    if (!session?.accessToken || !orderId) return;
    try {
      const o = await fetchDriverHireOrder(session.accessToken, orderId);
      setOrder(o);
      if (o.canInviteMoreDrivers) setInviteOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load booking');
    }
  }, [session?.accessToken, orderId]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    const token = session?.accessToken;
    if (!token || !orderId || !order || order.status !== 'DRIVER_ASSIGNED') {
      setTripOtp(null);
      return;
    }
    const loadStartOtp = () => {
      void fetchLatestTripOtpForOrder(token, orderId, 'DRIVER_HIRE_TRIP_OTP')
        .then(setTripOtp)
        .catch(() => setTripOtp(null));
    };
    loadStartOtp();
    const t = window.setInterval(loadStartOtp, 5000);
    return () => window.clearInterval(t);
  }, [session?.accessToken, orderId, order?.status]);

  useEffect(() => {
    const token = session?.accessToken;
    if (!token || !orderId || !order || order.status !== 'TRIP_IN_PROGRESS') {
      setTripEndOtp(null);
      return;
    }
    const loadEndOtp = () => {
      void fetchLatestTripOtpForOrder(token, orderId, 'DRIVER_HIRE_TRIP_COMPLETE_OTP')
        .then(setTripEndOtp)
        .catch(() => setTripEndOtp(null));
    };
    loadEndOtp();
    const t = window.setInterval(loadEndOtp, 5000);
    return () => window.clearInterval(t);
  }, [session?.accessToken, orderId, order?.status]);

  const loadMoreDrivers = async () => {
    if (!session?.accessToken || !townId || !order?.tripStartAt) return;
    const ring = order.driverHireSearchRingKm ?? 5;
    const max = order.driverHireSearchMaxRadiusKm ?? 50;
    const current = order.searchRadiusKm ?? ring;
    const widened = Math.min(max, current + ring);
    const result = await fetchAvailableDrivers(session.accessToken, townId, order.tripStartAt, {
      searchRadiusKm: widened,
      latitude: order.searchLatitude ?? undefined,
      longitude: order.searchLongitude ?? undefined,
    });
    setDrivers(result.drivers);
  };

  useEffect(() => {
    if (inviteOpen) void loadMoreDrivers();
  }, [inviteOpen]);

  const submitMore = async () => {
    if (!session?.accessToken || !orderId || picked.size === 0) return;
    setBusy(true);
    try {
      const ring = order?.driverHireSearchRingKm ?? 5;
      const max = order?.driverHireSearchMaxRadiusKm ?? 50;
      const current = order?.searchRadiusKm ?? ring;
      const widened = Math.min(max, current + ring);
      const o = await inviteMoreDrivers(session.accessToken, orderId, [...picked], {
        searchRadiusKm: widened,
      });
      setOrder(o);
      setInviteOpen(false);
      setPicked(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not invite more drivers');
    } finally {
      setBusy(false);
    }
  };

  const refund = async () => {
    if (!session?.accessToken || !orderId) return;
    setBusy(true);
    try {
      const o = await refundDriverHireBooking(session.accessToken, orderId);
      setOrder(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Refund failed');
    } finally {
      setBusy(false);
    }
  };

  const completePayment = async () => {
    if (!session?.accessToken || !orderId || !order) return;
    setBusy(true);
    setError(null);
    try {
      const payInfo = await retryDriverHirePayment(session.accessToken, orderId);
      const checkout = payInfo.checkout;
      if (!checkout?.gatewayOrderId || !checkout.keyId) {
        throw new Error('Online payment is not configured. Try again later.');
      }
      const paid = await openRazorpayCheckout(
        {
          keyId: checkout.keyId,
          gatewayOrderId: checkout.gatewayOrderId,
          amountPaise:
            checkout.amountPaise ??
            Math.round((order.onlineAmountDue ?? order.platformFeeAmount) * 100),
          currency: checkout.currency ?? 'INR',
          name: checkout.name ?? 'KoyaKart',
          description: checkout.description ?? `Driver hire ${order.orderNumber}`,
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
      let refreshed = await fetchDriverHireOrder(session.accessToken, orderId);
      if (refreshed.status === 'AWAITING_PAYMENT') {
        refreshed = await syncDriverHirePayment(session.accessToken, orderId);
      }
      setOrder(refreshed);
    } catch (e) {
      if (!(e instanceof CheckoutDismissedError)) {
        setError(e instanceof Error ? e.message : 'Payment failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const syncPayment = async () => {
    if (!session?.accessToken || !orderId) return;
    setBusy(true);
    setError(null);
    try {
      setOrder(await syncDriverHirePayment(session.accessToken, orderId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm payment');
    } finally {
      setBusy(false);
    }
  };

  const showRateCard =
    order?.status === 'COMPLETED' &&
    !!order.assignedDriverUserId &&
    (order.canRateDriver || order.myRatingStars);

  const submitDriverRating = () => {
    if (!session?.accessToken || !order || ratingStars < 1) return;
    setBusy(true);
    void rateDriverHireBooking(session.accessToken, order.id, {
      stars: ratingStars,
      comment: ratingComment.trim() || undefined,
    })
      .then(setOrder)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not save rating'))
      .finally(() => setBusy(false));
  };

  const ratingSection =
    showRateCard && order ? (
      <DriverHireRatingSection
        order={order}
        busy={busy}
        ratingStars={ratingStars}
        ratingComment={ratingComment}
        onStarsChange={setRatingStars}
        onCommentChange={setRatingComment}
        onSubmit={submitDriverRating}
      />
    ) : null;

  return (
    <PortalShell hideTitle showDeliveryBanner={false} showStickyCart={false}>
      <div style={customerRoleStrip} role="status">
        <span style={customerRolePill}>Customer app</span>
        <span style={customerRoleHint}>You booked the driver — show OTP codes from this screen only.</span>
      </div>
      {error ? <p style={{ color: '#b91c1c', fontSize: '0.8rem' }}>{error}</p> : null}
      {!order ? (
        <LoadingBlock variant="buyer-order" label="Loading your driver booking…" />
      ) : (
        <OrderStatusCard
          order={order}
          tripOtp={tripOtp}
          tripEndOtp={tripEndOtp}
          busy={busy}
          ratingSection={ratingSection}
          onRefund={() => void refund()}
          onCompletePayment={() => void completePayment()}
          onSyncPayment={() => void syncPayment()}
        />
      )}

      {inviteOpen && order ? (
        <InviteMoreSheet
          round={order.acceptanceRound}
          limit={order.acceptanceRoundLimit}
          order={order}
          drivers={drivers}
          picked={picked}
          onToggle={(id) =>
            setPicked((prev) => {
              const n = new Set(prev);
              if (n.has(id)) n.delete(id);
              else n.add(id);
              return n;
            })
          }
          onClose={() => setInviteOpen(false)}
          onSubmit={() => void submitMore()}
          busy={busy}
        />
      ) : null}
    </PortalShell>
  );
}

const YELLOW = '#FFD100';

const customerRoleStrip: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '0.35rem 0.5rem',
  marginBottom: '0.5rem',
  padding: '0.38rem 0.5rem',
  borderRadius: 12,
  background: 'color-mix(in srgb, #2563eb 10%, var(--bg-elevated))',
  border: '1px solid color-mix(in srgb, #2563eb 28%, var(--border))',
};

const customerRolePill: CSSProperties = {
  fontSize: '0.58rem',
  fontWeight: 900,
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  padding: '0.2rem 0.42rem',
  borderRadius: 999,
  background: 'color-mix(in srgb, #2563eb 18%, var(--bg-elevated))',
  color: '#1d4ed8',
  border: '1px solid color-mix(in srgb, #2563eb 35%, transparent)',
  flexShrink: 0,
};

const customerRoleHint: CSSProperties = {
  fontSize: '0.68rem',
  fontWeight: 650,
  color: '#1e40af',
  lineHeight: 1.35,
  minWidth: 0,
};

function formatRupee(amount?: number | null): string {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: n % 1 === 0 ? 0 : 2 })}`;
}

const driverRatingCard: CSSProperties = {
  marginTop: '0.15rem',
  padding: '0.55rem 0.6rem',
  borderRadius: 14,
  border: '1px solid color-mix(in srgb, #e11d48 22%, var(--border))',
  background: 'color-mix(in srgb, #fff1f2 45%, var(--bg-elevated))',
  display: 'grid',
  gap: '0.4rem',
};

function DriverHireRatingSection({
  order,
  busy,
  ratingStars,
  ratingComment,
  onStarsChange,
  onCommentChange,
  onSubmit,
}: {
  order: DriverHireOrder;
  busy: boolean;
  ratingStars: number;
  ratingComment: string;
  onStarsChange: (n: number) => void;
  onCommentChange: (v: string) => void;
  onSubmit: () => void;
}) {
  const driverName = order.assignedDriver?.displayName;
  return (
    <article style={driverRatingCard}>
      <p style={{ margin: 0, fontSize: '0.82rem', fontWeight: 800 }}>
        {order.myRatingStars ? 'Your driver rating' : `Rate your driver${driverName ? ` · ${maskBuyerDriverName(driverName)}` : ''}`}
      </p>
      {!order.myRatingStars ? (
        <p style={{ margin: 0, fontSize: '0.72rem', lineHeight: 1.4, color: 'var(--text-muted)' }}>
          Trip is done. Tap liquid hearts — 1 is low, 5 is excellent.
        </p>
      ) : null}
      {order.myRatingStars ? (
        <>
          <StarRating value={order.myRatingStars} readOnly size="md" label={`You gave ${order.myRatingStars} hearts`} />
          {order.myRatingComment ? (
            <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)' }}>&ldquo;{order.myRatingComment}&rdquo;</p>
          ) : null}
        </>
      ) : (
        <>
          <StarRating value={ratingStars} onChange={onStarsChange} size="md" label="Tap hearts" />
          <textarea
            value={ratingComment}
            onChange={(e) => onCommentChange(e.target.value)}
            placeholder="Optional comment for the driver"
            maxLength={400}
            rows={2}
            style={{ width: '100%', fontSize: '0.78rem', borderRadius: 10, border: '1px solid var(--border)', padding: '0.4rem' }}
          />
          <button
            type="button"
            disabled={busy || ratingStars < 1}
            onClick={onSubmit}
            style={{ padding: '0.5rem', borderRadius: 12, border: 'none', fontWeight: 800, background: '#FFD100', cursor: 'pointer' }}
          >
            {busy ? 'Saving…' : 'Submit rating'}
          </button>
        </>
      )}
    </article>
  );
}

function OrderStatusCard({
  order,
  tripOtp,
  tripEndOtp,
  ratingSection,
  onRefund,
  onCompletePayment,
  onSyncPayment,
  busy,
}: {
  order: DriverHireOrder;
  tripOtp: string | null;
  tripEndOtp: string | null;
  ratingSection?: ReactNode;
  onRefund: () => void;
  onCompletePayment: () => void;
  onSyncPayment: () => void;
  busy: boolean;
}) {
  const needsPayment = order.status === 'AWAITING_PAYMENT' || order.paymentStatus === 'PENDING';
  const canRefund =
    !order.refundCredited &&
    !order.assignedDriverUserId &&
    order.paymentStatus === 'PAID' &&
    (order.acceptanceExhausted || order.canInviteMoreDrivers);
  const schedule = formatDriverHireTripSchedule(order);

  return (
    <div
      style={{
        display: 'grid',
        gap: '0.5rem',
        padding: '0.65rem',
        borderRadius: 18,
        background: 'var(--bg-muted)',
        border: '1px solid var(--border)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'flex-start' }}>
        <div>
          <p style={{ margin: 0, fontSize: '0.62rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
            Booking
          </p>
          <p style={{ margin: '0.15rem 0 0', fontSize: '1rem', fontWeight: 800, letterSpacing: '-0.02em' }}>{order.orderNumber}</p>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.76rem', fontWeight: 700, color: 'var(--text)' }}>
            <span style={{ color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', fontSize: '0.58rem' }}>
              Trip status:{' '}
            </span>
            {order.statusLabel}
          </p>
        </div>
        <span
          style={{
            fontSize: '0.68rem',
            fontWeight: 800,
            padding: '0.28rem 0.5rem',
            borderRadius: 999,
            background: order.status === 'COMPLETED' ? 'color-mix(in srgb, #22c55e 22%, #fff)' : YELLOW,
            color: order.status === 'COMPLETED' ? '#15803d' : '#111',
          }}
        >
          {order.statusLabel}
        </span>
      </div>

      {order.status === 'COMPLETED' &&
      order.estimatedFareAmount != null &&
      order.estimatedFareAmount > 0 ? (
        <div
          style={{
            padding: '0.45rem 0.5rem',
            borderRadius: 12,
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            display: 'grid',
            gap: '0.22rem',
            fontSize: '0.76rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
            <span style={{ fontWeight: 700, color: 'var(--text-muted)' }}>Est. driver fare</span>
            <span style={{ fontWeight: 900 }}>{formatRupee(order.estimatedFareAmount)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
            <span style={{ fontWeight: 700, color: 'var(--text-muted)' }}>KoyaKart booking fee (paid)</span>
            <span style={{ fontWeight: 800 }}>{formatRupee(order.platformFeeAmount)}</span>
          </div>
          <p style={{ margin: '0.15rem 0 0', fontSize: '0.68rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
            Fare is indicative from the driver&apos;s rates and your schedule. Pay the driver directly as agreed.
          </p>
        </div>
      ) : null}

      <div
        style={{
          padding: '0.45rem 0.5rem',
          borderRadius: 14,
          background: 'var(--bg-elevated)',
          fontSize: '0.82rem',
          lineHeight: 1.4,
          display: 'grid',
          gap: 6,
        }}
      >
        <span style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>
          {order.tripTypeLabel ?? tripTypeLabel(normalizeTripType(order.tripType))}
        </span>
        <span style={{ fontWeight: 700 }}>{resolveRouteDisplay(order)}</span>
        <div style={{ display: 'grid', gap: 4, marginTop: 2 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'baseline' }}>
            <span style={{ fontSize: '0.58rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
              Start
            </span>
            <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>{schedule.start}</span>
          </div>
          {schedule.end ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'baseline' }}>
              <span style={{ fontSize: '0.58rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                End
              </span>
              <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>{schedule.end}</span>
            </div>
          ) : null}
        </div>
      </div>

      {order.status === 'TRIP_IN_PROGRESS' ? (
        <article
          style={{
            padding: '0.55rem 0.6rem',
            borderRadius: 14,
            background: 'color-mix(in srgb, #f59e0b 12%, var(--bg-elevated))',
            border: '1px solid color-mix(in srgb, #f59e0b 30%, var(--border))',
            display: 'grid',
            gap: '0.35rem',
          }}
        >
          <p style={{ margin: 0, fontSize: '0.78rem', fontWeight: 800 }}>Your end-trip OTP (give to driver)</p>
          <p style={{ margin: 0, fontSize: '0.72rem', lineHeight: 1.4, color: 'var(--text-muted)' }}>
            Same as start: you show this code; the driver enters it in the driver app.
          </p>
          {tripEndOtp ? (
            <p
              style={{
                margin: 0,
                fontSize: '1.35rem',
                fontWeight: 900,
                letterSpacing: '0.22em',
                fontVariantNumeric: 'tabular-nums',
                textAlign: 'center',
                padding: '0.35rem',
              }}
            >
              {tripEndOtp}
            </p>
          ) : (
            <p style={{ margin: 0, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'center' }}>
              Waiting for driver to request end OTP…
            </p>
          )}
        </article>
      ) : null}

      {order.status === 'COMPLETED' ? (
        <p
          style={{
            margin: 0,
            padding: '0.5rem',
            borderRadius: 12,
            background: 'color-mix(in srgb, #22c55e 12%, var(--bg-elevated))',
            border: '1px solid color-mix(in srgb, #22c55e 28%, transparent)',
            fontSize: '0.8rem',
            fontWeight: 800,
            color: '#15803d',
            textAlign: 'center',
          }}
        >
          Trip status: Completed — thank you for riding with Koyakart
        </p>
      ) : null}

      {ratingSection}

      {order.status === 'DRIVER_NO_SHOW' ? (
        <article
          style={{
            padding: '0.55rem 0.6rem',
            borderRadius: 14,
            background: 'color-mix(in srgb, #ffebee 55%, var(--bg-elevated))',
            border: '1px solid color-mix(in srgb, #e57373 40%, var(--border))',
          }}
        >
          <p style={{ margin: 0, fontSize: '0.85rem', fontWeight: 800, lineHeight: 1.45 }}>
            The assigned driver did not arrive or start the trip. Town support will follow up — your booking fee is
            unchanged on the app; contact hub if you need a refund or another driver.
          </p>
        </article>
      ) : null}

      {order.status === 'DRIVER_ASSIGNED' ? (
        <article
          style={{
            padding: '0.55rem 0.6rem',
            borderRadius: 14,
            background: 'color-mix(in srgb, var(--accent) 10%, var(--bg-elevated))',
            border: '1px solid color-mix(in srgb, var(--accent) 28%, var(--border))',
            display: 'grid',
            gap: '0.35rem',
          }}
        >
          <p style={{ margin: 0, fontSize: '0.78rem', fontWeight: 800 }}>Your trip start OTP (give to driver)</p>
          <p style={{ margin: 0, fontSize: '0.72rem', lineHeight: 1.4, color: 'var(--text-muted)' }}>
            Read this code aloud — the driver types it in their driver app, not here.
          </p>
          {tripOtp ? (
            <p
              style={{
                margin: 0,
                fontSize: '1.35rem',
                fontWeight: 900,
                letterSpacing: '0.22em',
                fontVariantNumeric: 'tabular-nums',
                textAlign: 'center',
                padding: '0.35rem',
              }}
            >
              {tripOtp}
            </p>
          ) : (
            <p style={{ margin: 0, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'center' }}>
              Driver has not requested OTP yet — ask them to tap &quot;Send trip OTP&quot; in the driver app.
            </p>
          )}
        </article>
      ) : null}

      {needsPayment ? (
        <article
          style={{
            padding: '0.55rem',
            borderRadius: 14,
            background: 'color-mix(in srgb, #FFD100 18%, var(--bg-elevated))',
            border: '1px solid color-mix(in srgb, #FFD100 45%, var(--border))',
            display: 'grid',
            gap: '0.45rem',
          }}
        >
          <p style={{ margin: 0, fontSize: '0.82rem', fontWeight: 800 }}>Complete payment</p>
          <p style={{ margin: 0, fontSize: '0.74rem', lineHeight: 1.45, color: 'var(--text-muted)' }}>
            {Number(order.walletAppliedAmount ?? 0) > 0 ? (
              <>
                Booking fee {formatRupee(order.platformFeeAmount)} — {formatRupee(order.walletAppliedAmount)} already
                from wallet. Pay {formatRupee(order.onlineAmountDue ?? order.platformFeeAmount)} online to alert drivers.
              </>
            ) : (
              <>Pay the {formatRupee(order.platformFeeAmount)} booking fee so selected drivers get alerted.</>
            )}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={onCompletePayment}
            style={{
              padding: '0.65rem',
              borderRadius: 14,
              border: 'none',
              fontWeight: 800,
              background: YELLOW,
              color: '#111',
              cursor: 'pointer',
            }}
          >
            {busy ? 'Opening payment…' : Number(order.walletAppliedAmount ?? 0) > 0 ? 'Pay again' : 'Pay booking fee'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onSyncPayment}
            style={{
              padding: '0.5rem',
              borderRadius: 12,
              border: '1px solid var(--border)',
              fontWeight: 700,
              fontSize: '0.74rem',
              background: 'var(--bg-elevated)',
              cursor: 'pointer',
            }}
          >
            Sync status — alert drivers
          </button>
          <p style={{ margin: 0, fontSize: '0.68rem', lineHeight: 1.35, color: 'var(--text-muted)', fontWeight: 600 }}>
            Sync checks Razorpay if you already paid. If UPI failed after wallet was used, tap Pay again — wallet is credited back automatically.
          </p>
        </article>
      ) : null}

      {order.acceptanceSecondsRemaining > 0 ? (
        <p style={{ margin: 0, fontSize: '0.78rem', fontWeight: 600, color: '#0369a1' }}>
          Finding a driver… {order.acceptanceSecondsRemaining}s left (round {order.acceptanceRound}/{order.acceptanceRoundLimit})
        </p>
      ) : null}

      {order.assignedDriver ? (
        <div
          style={{
            padding: '0.5rem',
            borderRadius: 14,
            background: 'color-mix(in srgb, #22c55e 12%, var(--bg-elevated))',
            border: '1px solid color-mix(in srgb, #22c55e 35%, transparent)',
            display: 'grid',
            gap: '0.35rem',
          }}
        >
          <p style={{ margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)' }}>Your driver</p>
          <p style={{ margin: 0, fontWeight: 800, fontSize: '0.92rem' }}>
            {order.assignedDriver.displayName} · ★ {order.assignedDriver.displayRating.toFixed(1)}
          </p>
          <dl
            style={{
              margin: 0,
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.28rem 0.45rem',
              fontSize: '0.72rem',
            }}
          >
            <div>
              <dt style={{ margin: 0, fontSize: '0.58rem', fontWeight: 750, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                Phone
              </dt>
              <dd style={{ margin: '0.06rem 0 0', fontWeight: 800 }}>
                {order.assignedDriver.phone ? (
                  <a href={`tel:${order.assignedDriver.phone}`} style={{ color: 'var(--accent)' }}>
                    {order.assignedDriver.phone}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt style={{ margin: 0, fontSize: '0.58rem', fontWeight: 750, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                Aadhaar (last 4)
              </dt>
              <dd style={{ margin: '0.06rem 0 0', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                {order.assignedDriver.aadhaarLast4 ? `···· ${order.assignedDriver.aadhaarLast4}` : '—'}
              </dd>
            </div>
            <div>
              <dt style={{ margin: 0, fontSize: '0.58rem', fontWeight: 750, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                Driving licence (last 4)
              </dt>
              <dd style={{ margin: '0.06rem 0 0', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                {order.assignedDriver.drivingLicenseLast4 ? `···· ${order.assignedDriver.drivingLicenseLast4}` : '—'}
              </dd>
            </div>
          </dl>
        </div>
      ) : null}

      {order.acceptanceExhausted && !order.assignedDriverUserId ? (
        <p style={{ fontSize: '0.78rem', color: '#92400e', margin: 0, lineHeight: 1.45 }}>
          No driver accepted after {order.acceptanceRoundLimit} rounds. Try again later or refund the booking fee to your wallet.
        </p>
      ) : null}

      {canRefund ? (
        <button
          type="button"
          disabled={busy}
          onClick={onRefund}
          style={{
            padding: '0.65rem',
            borderRadius: 14,
            border: 'none',
            fontWeight: 800,
            background: YELLOW,
            color: '#111',
            cursor: 'pointer',
          }}
        >
          Refund booking fee to wallet
        </button>
      ) : null}
    </div>
  );
}

function inviteFareOpts(order: DriverHireOrder): DriverHireFareEstimateOpts {
  const hireEnd = order.tripEndAt ?? order.returnAt ?? '';
  if (!hireEnd) return {};
  const tripDate = order.tripStartAt.slice(0, 10);
  const returnDate = hireEnd.slice(0, 10);
  const overnightNights = hireOvernightNights(tripDate, returnDate);
  return { halting: overnightNights > 0, overnightNights };
}

function InviteMoreSheet(props: {
  round: number;
  limit: number;
  order: DriverHireOrder;
  drivers: DriverCard[];
  picked: Set<string>;
  onToggle: (id: string) => void;
  onClose: () => void;
  onSubmit: () => void;
  busy: boolean;
}) {
  const tripStartIso = props.order.tripStartAt;
  const returnEndIso = props.order.tripEndAt ?? props.order.returnAt ?? '';
  const fareOpts = inviteFareOpts(props.order);
  const showTripEst = Boolean(tripStartIso && returnEndIso);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') props.onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [props.onClose]);

  return createPortal(
    <div style={inviteSheetStyles.backdrop} role="presentation" onClick={props.onClose}>
      <div
        style={inviteSheetStyles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-more-drivers-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div style={inviteSheetStyles.handle} aria-hidden />
        <h3 id="invite-more-drivers-title" style={inviteSheetStyles.title}>
          Ping more drivers
        </h3>
        <p style={inviteSheetStyles.sub}>
          Round {props.round}/{props.limit} ended. Compare rates, then alert the drivers you want.
        </p>
        <div style={inviteSheetStyles.list}>
          {props.drivers.length === 0 ? (
            <LoadingBlock variant="compact-list" label="Loading drivers nearby…" />
          ) : (
            props.drivers.map((d) => {
              const on = props.picked.has(d.userId);
              const maskedName = maskBuyerDriverName(d.displayName);
              const rates = driverRateRows(d);
              const est =
                showTripEst && tripStartIso && returnEndIso
                  ? estimateDriverHireFare(d, tripStartIso, returnEndIso, fareOpts)
                  : null;
              return (
                <button
                  key={d.userId}
                  type="button"
                  onClick={() => props.onToggle(d.userId)}
                  style={{
                    ...inviteSheetStyles.driverCard,
                    border: on ? `1.5px solid ${YELLOW}` : '1px solid var(--border)',
                    background: on
                      ? `color-mix(in srgb, ${YELLOW} 11%, var(--bg-elevated))`
                      : 'var(--bg-muted)',
                  }}
                >
                  <div style={inviteSheetStyles.driverHead}>
                    <div style={inviteSheetStyles.driverIdentity}>
                      <span style={inviteSheetStyles.driverName}>{maskedName}</span>
                      <span style={inviteSheetStyles.driverRating}>★ {d.displayRating.toFixed(1)}</span>
                    </div>
                    <div style={inviteSheetStyles.driverHeadRight}>
                      {est != null && est > 0 ? (
                        <span style={inviteSheetStyles.estPill} title="Indicative fare for your trip">
                          Est. {moneyInr(est)}
                        </span>
                      ) : null}
                      <span
                        style={{
                          ...inviteSheetStyles.driverPick,
                          ...(on ? inviteSheetStyles.driverPickOn : null),
                        }}
                        aria-hidden
                      >
                        {on ? '✓' : ''}
                      </span>
                    </div>
                  </div>
                  {rates.length > 0 ? (
                    <div style={inviteSheetStyles.rateGrid} aria-label={`Rate card for ${maskedName}`}>
                      {rates.map((row) => (
                        <div
                          key={row.key}
                          style={{
                            ...inviteSheetStyles.rateCell,
                            ...(on ? inviteSheetStyles.rateCellOn : null),
                          }}
                          title={row.label}
                        >
                          <span style={inviteSheetStyles.rateLabel}>{row.shortLabel}</span>
                          <span style={inviteSheetStyles.rateAmt}>{moneyInrOrDash(row.amount)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={inviteSheetStyles.noRates}>Rates not published yet</p>
                  )}
                </button>
              );
            })
          )}
        </div>
        <div style={inviteSheetStyles.actions}>
          <button type="button" onClick={props.onClose} style={inviteSheetStyles.laterBtn}>
            Later
          </button>
          <button
            type="button"
            disabled={props.busy || props.picked.size === 0}
            onClick={props.onSubmit}
            style={inviteSheetStyles.alertBtn}
          >
            Alert selected
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const inviteSheetStyles: Record<string, CSSProperties> = {
  backdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 100,
    background: 'rgba(15, 23, 42, 0.55)',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: 'var(--shell-max)',
    margin: '0 auto',
    background: 'var(--bg-elevated)',
    borderRadius: '18px 18px 0 0',
    padding:
      '0.35rem var(--shell-pad) calc(env(safe-area-inset-bottom, 0px) + 0.85rem)',
    boxShadow: '0 -8px 32px rgba(16, 24, 40, 0.14)',
    maxHeight: 'min(85dvh, 640px)',
    display: 'grid',
    gridTemplateRows: 'auto auto 1fr auto',
    gap: '0.55rem',
    boxSizing: 'border-box',
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 999,
    background: 'color-mix(in srgb, var(--border) 90%, transparent)',
    margin: '0.1rem auto 0',
  },
  title: { margin: 0, fontSize: '1rem', fontWeight: 800 },
  sub: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.45 },
  list: {
    minHeight: 0,
    overflow: 'auto',
    display: 'grid',
    gap: '0.35rem',
    alignContent: 'start',
  },
  empty: { margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' },
  driverCard: {
    display: 'grid',
    gap: '0.45rem',
    padding: '0.55rem 0.6rem',
    borderRadius: 14,
    textAlign: 'left',
    cursor: 'pointer',
    font: 'inherit',
    width: '100%',
  },
  driverHead: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '0.5rem',
  },
  driverIdentity: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: '0.35rem',
    minWidth: 0,
  },
  driverName: { fontWeight: 800, fontSize: '0.9rem', letterSpacing: '-0.01em' },
  driverRating: {
    fontSize: '0.78rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
  },
  driverHeadRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
    flexShrink: 0,
  },
  estPill: {
    padding: '0.2rem 0.45rem',
    borderRadius: 999,
    background: 'color-mix(in srgb, #0f766e 12%, var(--bg-elevated))',
    color: '#0f766e',
    fontSize: '0.68rem',
    fontWeight: 800,
    whiteSpace: 'nowrap',
    fontVariantNumeric: 'tabular-nums',
  },
  driverPick: {
    display: 'grid',
    placeItems: 'center',
    width: 22,
    height: 22,
    borderRadius: 8,
    border: '1.5px solid var(--border)',
    fontSize: '0.72rem',
    fontWeight: 900,
    color: 'transparent',
    background: 'var(--bg-elevated)',
  },
  driverPickOn: {
    borderColor: YELLOW,
    background: YELLOW,
    color: '#111',
  },
  rateGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: '0.32rem',
  },
  rateCell: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '2.55rem',
    padding: '0.28rem 0.22rem',
    borderRadius: 10,
    background: 'color-mix(in srgb, var(--bg-elevated) 88%, var(--bg-muted))',
    border: '1px solid color-mix(in srgb, var(--border) 70%, transparent)',
  },
  rateCellOn: {
    borderColor: `color-mix(in srgb, ${YELLOW} 35%, var(--border))`,
    background: `color-mix(in srgb, ${YELLOW} 7%, var(--bg-elevated))`,
  },
  rateLabel: {
    fontSize: '0.58rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
    lineHeight: 1.1,
    textAlign: 'center',
  },
  rateAmt: {
    marginTop: '0.12rem',
    fontSize: '0.8rem',
    fontWeight: 800,
    fontVariantNumeric: 'tabular-nums',
    lineHeight: 1.1,
  },
  noRates: { margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)' },
  actions: { display: 'flex', gap: 8, paddingTop: '0.15rem' },
  laterBtn: {
    flex: 1,
    padding: '0.7rem',
    borderRadius: 12,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    fontWeight: 700,
    cursor: 'pointer',
  },
  alertBtn: {
    flex: 2,
    padding: '0.7rem',
    borderRadius: 12,
    border: 'none',
    fontWeight: 800,
    background: YELLOW,
    color: '#111',
    cursor: 'pointer',
  },
};