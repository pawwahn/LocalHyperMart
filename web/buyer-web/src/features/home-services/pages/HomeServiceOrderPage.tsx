import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { useBuyerAlerts } from '@/features/shop/hooks/useBuyerAlerts';
import {
  fetchHomeServiceOrder,
  rateHomeServiceBooking,
  realertHomeServiceHelpers,
  refundHomeServiceNoTechnicianWallet,
  requestHomeServiceCompleteOtp,
  requestHomeServiceStartOtp,
  retryHomeServicePayment,
  syncHomeServicePayment,
  type HomeServiceOrder,
} from '../api/homeServicesApi';
import { CheckoutDismissedError, openGatewayCheckout } from '@/features/shop/lib/gatewayCheckout';
import { confirmOnlinePaymentResilient } from '@/features/shop/api/shopApi';
import { StarRating } from '@/features/shop/components/StarRating';
import { fetchLatestHomeServiceVisitOtp } from '../lib/homeServiceVisitOtpFromAlerts';
import { jobPhoto } from './homeServiceImages';
import { HomeServicePriceBreakup } from './HomeServicePriceBreakup';
import './homeServicesUi.css';
import { LoadingBlock } from '@/shared/ui';

function money(n: number) {
  return `₹${Number(n || 0).toFixed(0)}`;
}

const whenFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

function slotText(order: HomeServiceOrder) {
  if (!order.slotStart) return null;
  const start = new Date(order.slotStart);
  const end = order.slotEnd ? new Date(order.slotEnd) : null;
  const day = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(start);
  const time = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
  return end ? `${day} · ${time.format(start)} – ${time.format(end)}` : `${day} · ${time.format(start)}`;
}

function cancelMoneyText(order: HomeServiceOrder) {
  const collected = Number(order.amountCollected || 0);
  const quoted = Number(order.buyerPayable ?? 0);
  const method = (order.paymentMethod || '').toUpperCase();
  const pay = (order.paymentStatus || '').toUpperCase();
  const walletNoTech =
    order.noTechnicianRefundCredited ||
    (order.noTechnicianRefundToWallet &&
      (order.cancelReason || '').toLowerCase().includes('wallet'));
  if (method === 'COD') {
    return collected > 0
      ? `Cash ₹${collected.toFixed(0)} was collected. Ask the hub about that amount.`
      : 'Cash on delivery. Nothing was collected, so there is nothing to refund.';
  }
  if (pay === 'REFUNDED' && walletNoTech) {
    const amount = collected > 0 ? collected : quoted;
    return `₹${amount.toFixed(0)} was credited to your KoyaKart wallet (no technician accepted).`;
  }
  if (pay === 'REFUNDED') {
    const amount = collected > 0 ? collected : quoted;
    return `₹${amount.toFixed(0)} is being refunded to the original payment method.`;
  }
  if (pay === 'PAID' || pay === 'PARTIALLY_PAID' || collected > 0) {
    return `₹${(collected > 0 ? collected : quoted).toFixed(0)} was collected. Refund is not recorded yet.`;
  }
  return 'Online payment was not completed. Nothing was charged, so there is nothing to refund and wallet is unchanged.';
}

export function HomeServiceOrderPage() {
  const { orderId = '' } = useParams();
  const { markOrderSeen } = useBuyerAlerts();
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [order, setOrder] = useState<HomeServiceOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showBreakup, setShowBreakup] = useState(false);
  const [startOtp, setStartOtp] = useState<string | null>(null);
  const [endOtp, setEndOtp] = useState<string | null>(null);
  const [ratingStars, setRatingStars] = useState(0);
  const [ratingComment, setRatingComment] = useState('');

  const refresh = useCallback(async () => {
    if (!token || !orderId) return;
    const o = await fetchHomeServiceOrder(token, orderId);
    setOrder(o);
  }, [token, orderId]);

  useEffect(() => {
    if (orderId) markOrderSeen(orderId);
  }, [orderId, markOrderSeen]);

  useEffect(() => {
    let cancelled = false;
    void refresh()
      .then(() => {
        if (cancelled) return;
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load booking');
      });
    const timer = window.setInterval(() => {
      void refresh().catch(() => undefined);
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (!token || !orderId || !order) return;
    const status = (order.status || '').toUpperCase();
    if (status !== 'ASSIGNED' && status !== 'EN_ROUTE') {
      setStartOtp(null);
      return;
    }
    const load = () => {
      void fetchLatestHomeServiceVisitOtp(token, orderId, 'HOME_SERVICE_VISIT_START_OTP')
        .then(setStartOtp)
        .catch(() => setStartOtp(null));
    };
    load();
    const t = window.setInterval(load, 5000);
    return () => window.clearInterval(t);
  }, [token, orderId, order?.status, order?.startOtpRequested]);

  useEffect(() => {
    if (!token || !orderId || !order) return;
    const status = (order.status || '').toUpperCase();
    if (status !== 'IN_PROGRESS' && status !== 'STARTED') {
      setEndOtp(null);
      return;
    }
    const load = () => {
      void fetchLatestHomeServiceVisitOtp(token, orderId, 'HOME_SERVICE_VISIT_END_OTP')
        .then(setEndOtp)
        .catch(() => setEndOtp(null));
    };
    load();
    const t = window.setInterval(load, 5000);
    return () => window.clearInterval(t);
  }, [token, orderId, order?.status, order?.completeOtpRequested]);

  async function syncPay() {
    if (!token || !orderId) return;
    setBusy(true);
    setError(null);
    try {
      const o = await syncHomeServicePayment(token, orderId);
      setOrder(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Payment sync failed');
    } finally {
      setBusy(false);
    }
  }

  async function retryPay() {
    if (!token || !orderId) return;
    setBusy(true);
    setError(null);
    try {
      const payment = await retryHomeServicePayment(token, orderId);
      const checkout = payment?.checkout;
      if (!checkout?.gatewayOrderId) {
        throw new Error('Could not start payment');
      }
      const paid = await openGatewayCheckout(checkout);
      await confirmOnlinePaymentResilient(token, {
        gateway: 'RAZORPAY',
        gatewayOrderId: checkout.gatewayOrderId,
        razorpayOrderId: paid.razorpayOrderId,
        razorpayPaymentId: paid.razorpayPaymentId,
        razorpaySignature: paid.razorpaySignature,
      });
      setOrder(await syncHomeServicePayment(token, orderId));
    } catch (e) {
      if (!(e instanceof CheckoutDismissedError)) {
        setError(e instanceof Error ? e.message : 'Payment failed');
      }
    } finally {
      setBusy(false);
    }
  }

  async function askStartOtp() {
    if (!token || !orderId) return;
    setBusy(true);
    setError(null);
    try {
      const o = await requestHomeServiceStartOtp(token, orderId);
      setOrder(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not request start code');
    } finally {
      setBusy(false);
    }
  }

  async function askEndOtp() {
    if (!token || !orderId) return;
    setBusy(true);
    setError(null);
    try {
      const o = await requestHomeServiceCompleteOtp(token, orderId);
      setOrder(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not request end code');
    } finally {
      setBusy(false);
    }
  }

  async function submitRating() {
    if (!token || !order || ratingStars < 1) return;
    setBusy(true);
    setError(null);
    try {
      const o = await rateHomeServiceBooking(token, order.id, {
        stars: ratingStars,
        comment: ratingComment.trim() || undefined,
      });
      setOrder(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save rating');
    } finally {
      setBusy(false);
    }
  }

  async function realertHelpers() {
    if (!token || !orderId) return;
    setBusy(true);
    setError(null);
    try {
      const o = await realertHomeServiceHelpers(token, orderId);
      setOrder(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not alert helpers');
    } finally {
      setBusy(false);
    }
  }

  async function refundNoTechnicianWallet() {
    if (!token || !orderId) return;
    setBusy(true);
    setError(null);
    try {
      const o = await refundHomeServiceNoTechnicianWallet(token, orderId);
      setOrder(o);
      window.dispatchEvent(new Event('hlm:wallet-invalidate'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not refund to wallet');
    } finally {
      setBusy(false);
    }
  }

  const status = (order?.status || '').toUpperCase();
  const showHelper =
    order?.technicianDisplayName &&
    status !== 'CANCELLED' &&
    status !== 'SEARCHING' &&
    status !== 'AWAITING_PAYMENT';

  const proLabel = order?.categoryCode === 'INSTA_ASSIST' ? 'helper' : 'technician';
  const showHelperAvg =
    (order?.technicianRatingCount ?? 0) > 0 && order?.technicianDisplayRating != null;
  const showRateCard =
    status === 'COMPLETED' && (order?.myRatingStars || order?.canRateBooking);

  return (
    <PortalShell hideTitle showDeliveryBanner={false} showStickyCart={false}>
      <div className="hlm-hs hlm-hs-order">
        {!order ? (
          <LoadingBlock variant="service-booking" label="Loading your visit details…" />
        ) : (
          <header className="hlm-hs-banner">
            <img src={`${jobPhoto(order.subJobCode || '', order.categoryCode)}?v=4`} alt={order.subJobName || 'Service booking'} />
            <div className="hlm-hs-banner-copy">
              <p className="hlm-hs-kicker">Koya Home booking</p>
              <h1>{order.subJobName || 'Service booking'}</h1>
              <p>{order.orderNumber}</p>
            </div>
          </header>
        )}
        <Link to="/services" className="hlm-hs-back">
          ← Book another service
        </Link>
        {error ? <p className="hlm-hs-error">{error}</p> : null}
        {order ? (
          <section className="hlm-hs-panel">
            <div className="hlm-hs-summary no-thumb">
              <span>
                <strong>{order.subJobName}</strong>
                <em className="hlm-hs-muted">{order.addressText}</em>
                {order.buyerWorkNote ? (
                  <em className="hlm-hs-muted">Your note: {order.buyerWorkNote}</em>
                ) : null}
              </span>
              <span className="hlm-hs-status">{order.statusLabel}</span>
            </div>
            {status === 'SEARCHING' ? (
              <div className="hlm-hs-searching">
                {order.searchExhausted ? (
                  <p className="hlm-hs-muted">
                    No {proLabel} accepted after {5} alert rounds.
                    {order.noTechnicianRefundToWallet
                      ? order.noTechnicianRefundCredited
                        ? ' Your payment was credited to your wallet.'
                        : ' You can credit your payment to your KoyaKart wallet below.'
                      : ' Town support may still assign someone — call your hub if the visit is soon.'}
                  </p>
                ) : (
                  <p className="hlm-hs-muted">
                    We ping online helpers who are free for your visit day. If nobody accepts, alert them again — after{' '}
                    {5} rounds we follow your wallet refund terms from checkout.
                  </p>
                )}
                {!order.searchExhausted ? (
                  <button
                    type="button"
                    className="hlm-hs-rate"
                    disabled={busy || order.canRealertHelpers === false}
                    onClick={() => void realertHelpers()}
                  >
                    {busy
                      ? 'Alerting…'
                      : order.canRealertHelpers === false
                        ? 'Wait before alerting again'
                        : 'Alert helpers again'}
                  </button>
                ) : null}
                {order.canRefundNoTechnicianToWallet ? (
                  <button
                    type="button"
                    className="hlm-hs-rate"
                    disabled={busy}
                    onClick={() => void refundNoTechnicianWallet()}
                  >
                    {busy ? 'Crediting wallet…' : 'Credit payment to wallet'}
                  </button>
                ) : null}
              </div>
            ) : null}
            {showHelper ? (
              <div className="hlm-hs-tech">
                <p>
                  <strong>{proLabel === 'helper' ? 'Helper' : 'Technician'}</strong> · {order.technicianDisplayName}
                  {showHelperAvg ? (
                    <>
                      {' · '}
                      <span className="hlm-hs-tech-rating">
                        ★ {Number(order.technicianDisplayRating).toFixed(1)}
                      </span>
                    </>
                  ) : null}
                  {order.technicianPhone ? (
                    <>
                      {' · '}
                      <a href={`tel:${order.technicianPhone}`}>{order.technicianPhone}</a>
                    </>
                  ) : null}
                </p>
              </div>
            ) : null}
            {order.timeline && order.timeline.length > 0 ? (
              <ul className="hlm-hs-timeline">
                {order.timeline.map((row) => (
                  <li key={`${row.code}-${row.at}`}>
                    <span>{row.label}</span>
                    <time dateTime={row.at}>{whenFmt.format(new Date(row.at))}</time>
                  </li>
                ))}
              </ul>
            ) : null}
            {slotText(order) ? <p className="hlm-hs-note">{slotText(order)}</p> : null}
            {order.status === 'CANCELLED' ? (
              <div className="hlm-hs-cancel">
                <p>
                  <strong>Reason</strong>
                  {' · '}
                  {order.cancelReason?.trim() || 'Cancelled'}
                  {order.cancelledAt ? ` · ${whenFmt.format(new Date(order.cancelledAt))}` : ''}
                </p>
                <p>{cancelMoneyText(order)}</p>
              </div>
            ) : (
              <p className="hlm-hs-note">
                {order.paymentMethod} · {order.paymentStatus}
                {order.visitCashAtDoor && Number(order.cashDueAtVisit || 0) > 0
                  ? ` · Pay ${money(Number(order.cashDueAtVisit))} cash to your helper at the visit`
                  : ''}
              </p>
            )}
            {(status === 'ASSIGNED' || status === 'EN_ROUTE') && (
              <VisitOtpPanel
                title="Start visit code"
                hint="Tap when your helper is at the door. Only you see the 4-digit code — read it aloud so they can type it in the helper app."
                otp={startOtp}
                busy={busy}
                onRequest={() => void askStartOtp()}
                requested={Boolean(order.startOtpRequested)}
              />
            )}
            {(status === 'IN_PROGRESS' || status === 'STARTED') && (
              <VisitOtpPanel
                title="End visit code"
                hint="Tap when work is finished. Only you see the code — read it aloud so your helper can close the job in their app."
                otp={endOtp}
                busy={busy}
                onRequest={() => void askEndOtp()}
                requested={Boolean(order.completeOtpRequested)}
              />
            )}
            <p className="hlm-hs-note">
              {order.status === 'CANCELLED' ? 'Quoted' : 'Payable'} {money(order.buyerPayable ?? 0)}
              {' · '}
              <button
                type="button"
                className="hlm-hs-breakup-link"
                aria-expanded={showBreakup}
                onClick={() => setShowBreakup((open) => !open)}
              >
                Breakup
              </button>
            </p>
            {showBreakup ? (
              <HomeServicePriceBreakup
                visit={Number(order.visitOrFixedAmount || 0)}
                visitLabel={order.pricingKind === 'VISIT_THEN_QUOTE' ? 'Visit fee' : 'Service'}
                platformFee={Number(order.platformFeeAmount || 0)}
                bookingFee={Number(order.bookingFeeAmount || 0)}
                commission={Number(order.buyerCommissionAmount || 0)}
                commissionPercent={Number(order.buyerCommissionPercent || 0)}
                codFee={Number(order.codFee || 0)}
                total={Number(order.buyerPayable ?? 0)}
                helperLabourCommission={order.visitCashAtDoor ? Number(order.labourCommissionAmount || 0) : 0}
                helperLabourCommissionPercent={order.visitCashAtDoor ? Number(order.labourCommissionPercent || 0) : 0}
                cashAtVisit={order.visitCashAtDoor ? Number(order.cashDueAtVisit || 0) : 0}
                payOnlineNow={
                  order.visitCashAtDoor
                    ? Number(order.platformFeeAmount || 0) +
                      Number(order.bookingFeeAmount || 0) +
                      Number(order.buyerCommissionAmount || 0) +
                      Number(order.labourCommissionAmount || 0)
                    : undefined
                }
              />
            ) : null}
            {(order.status === 'AWAITING_PAYMENT' || order.status === 'BALANCE_DUE') ? (
              <div className="hlm-hs-pay-actions">
                <p className="hlm-hs-muted hlm-hs-pay-hint">
                  Payment failed or closed? Tap <strong>Pay again</strong>. Already paid on UPI? Tap{' '}
                  <strong>Sync status</strong> (wallet used earlier is restored if the online payment failed).
                </p>
                <div className="hlm-hs-pay-btns">
                  <button type="button" className="hlm-hs-pay-primary" disabled={busy} onClick={() => void retryPay()}>
                    {busy ? 'Please wait…' : 'Pay again'}
                  </button>
                  <button type="button" className="hlm-hs-rate" disabled={busy} onClick={() => void syncPay()}>
                    {busy ? 'Checking…' : 'Sync status'}
                  </button>
                </div>
              </div>
            ) : null}
            {showRateCard ? (
              <div className="hlm-hs-rating">
                <p>
                  <strong>{order.myRatingStars ? 'Your rating' : `Rate your ${proLabel}`}</strong>
                </p>
                {order.myRatingStars ? (
                  <>
                    <StarRating
                      value={order.myRatingStars}
                      readOnly
                      size="md"
                      label={`You gave ${order.myRatingStars} hearts`}
                    />
                    {order.myRatingComment ? (
                      <p className="hlm-hs-muted hlm-hs-rating-comment">&ldquo;{order.myRatingComment}&rdquo;</p>
                    ) : null}
                  </>
                ) : (
                  <>
                    <StarRating
                      value={ratingStars}
                      onChange={setRatingStars}
                      size="md"
                      label={`Rate the ${proLabel}`}
                    />
                    <label className="hlm-hs-rating-label">
                      Comment (optional)
                      <textarea
                        maxLength={400}
                        rows={2}
                        value={ratingComment}
                        onChange={(e) => setRatingComment(e.target.value)}
                        placeholder="How was the visit?"
                      />
                    </label>
                    <button
                      type="button"
                      className="hlm-hs-rate"
                      disabled={busy || ratingStars < 1}
                      onClick={() => void submitRating()}
                    >
                      {busy ? 'Saving…' : 'Submit rating'}
                    </button>
                  </>
                )}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </PortalShell>
  );
}

function VisitOtpPanel({
  title,
  hint,
  otp,
  busy,
  onRequest,
  requested,
}: {
  title: string;
  hint: string;
  otp: string | null;
  busy: boolean;
  onRequest: () => void;
  requested: boolean;
}) {
  return (
    <div className="hlm-hs-otp">
      <p>
        <strong>{title}</strong>
      </p>
      <p className="hlm-hs-muted">{hint}</p>
      {otp ? (
        <p className="hlm-hs-otp-code" aria-label="Visit code">
          {otp}
        </p>
      ) : requested ? (
        <p className="hlm-hs-muted">Code sent — check alerts if it is not shown yet.</p>
      ) : (
        <button type="button" className="hlm-hs-rate" disabled={busy} onClick={onRequest}>
          {busy ? 'Please wait…' : 'Show the code'}
        </button>
      )}
      {otp ? (
        <button type="button" className="hlm-hs-breakup-link" disabled={busy} onClick={onRequest}>
          New code
        </button>
      ) : null}
    </div>
  );
}