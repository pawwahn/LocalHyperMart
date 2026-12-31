function money(n: number) {
  return `₹${Number(n || 0).toFixed(0)}`;
}

export type InstaAssistUpiBreakdownProps = {
  serviceAmount: number;
  platformFee: number;
  bookingFee: number;
  buyerCommission: number;
  buyerCommissionPercent: number;
  helperLabourCommission: number;
  helperLabourCommissionPercent: number;
  cashToHelper: number;
  payOnlineNow: number;
  total: number;
  /** Shorter title for sticky dock */
  compact?: boolean;
};

/**
 * InstaAssist fixed visit + UPI: customer pays fees + helper commission online; helper net in cash at visit.
 */
export function InstaAssistUpiPaymentBreakdown({
  serviceAmount,
  platformFee,
  bookingFee,
  buyerCommission,
  buyerCommissionPercent,
  helperLabourCommission,
  cashToHelper,
  payOnlineNow,
  total,
  compact = false,
}: InstaAssistUpiBreakdownProps) {
  const buyerLabel =
    buyerCommissionPercent > 0 ? `InstaAssist booker (${buyerCommissionPercent}%)` : 'InstaAssist booker';
  const helperLabel = 'Helper Advance';

  return (
    <div
      className={compact ? 'hlm-hs-split-pay hlm-hs-split-pay--compact' : 'hlm-hs-split-pay'}
      role="group"
      aria-label="InstaAssist payment breakdown"
    >
      <p className="hlm-hs-split-pay-title">
        {compact ? 'Payment split' : 'How you pay for this InstaAssist visit'}
      </p>
      {!compact ? (
        <p className="hlm-hs-split-pay-lead">
          Service price is {money(serviceAmount)}. You pay KoyaKart and your helper in two steps — only the amount
          below opens in UPI / Razorpay.
        </p>
      ) : null}

      <section className="hlm-hs-split-pay-block hlm-hs-split-pay-block--upi" aria-label="Pay now online">
        <header className="hlm-hs-split-pay-block-head">
          <span>1 · Pay now (UPI)</span>
          <strong>{money(payOnlineNow)}</strong>
        </header>
        <ul className="hlm-hs-split-pay-lines">
          {platformFee > 0 ? (
            <li>
              <span>Platform fee</span>
              <span>{money(platformFee)}</span>
            </li>
          ) : null}
          {bookingFee > 0 ? (
            <li>
              <span>Booking fee</span>
              <span>{money(bookingFee)}</span>
            </li>
          ) : null}
          {buyerCommission > 0 ? (
            <li>
              <span>{buyerLabel}</span>
              <span>{money(buyerCommission)}</span>
            </li>
          ) : null}
          {helperLabourCommission > 0 ? (
            <li>
              <span>{helperLabel}</span>
              <span>{money(helperLabourCommission)}</span>
            </li>
          ) : null}
        </ul>
        <p className="hlm-hs-split-pay-note">Collected by KoyaKart through Razorpay when you tap pay.</p>
      </section>

      <section className="hlm-hs-split-pay-block hlm-hs-split-pay-block--cash" aria-label="Pay cash at visit">
        <header className="hlm-hs-split-pay-block-head">
          <span>2 · At the visit (cash to helper)</span>
          <strong>{money(cashToHelper)}</strong>
        </header>
        <p className="hlm-hs-split-pay-note">
          Pay your helper in cash when they arrive — their share after commission (not the full {money(serviceAmount)}{' '}
          service price).
        </p>
      </section>

      <div className="hlm-hs-split-pay-total">
        <span>Total for this booking</span>
        <span>{money(total)}</span>
      </div>
    </div>
  );
}