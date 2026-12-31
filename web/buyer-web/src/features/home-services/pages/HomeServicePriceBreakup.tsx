import { InstaAssistUpiPaymentBreakdown } from './InstaAssistUpiPaymentBreakdown';

function money(n: number) {
  return `₹${Number(n || 0).toFixed(0)}`;
}

export function HomeServicePriceBreakup({
  visit,
  visitLabel = 'Service',
  platformFee,
  bookingFee,
  commission,
  commissionPercent,
  codFee,
  total,
  helperLabourCommission,
  helperLabourCommissionPercent,
  cashAtVisit,
  payOnlineNow,
  splitPayCompact,
}: {
  visit: number;
  visitLabel?: string;
  platformFee: number;
  bookingFee?: number;
  commission: number;
  commissionPercent?: number;
  codFee: number;
  total: number;
  /** InstaAssist split: helper commission collected online from buyer (pass-through to KoyaKart). */
  helperLabourCommission?: number;
  helperLabourCommissionPercent?: number;
  /** InstaAssist split pay: helper labour net in cash at visit. */
  cashAtVisit?: number;
  payOnlineNow?: number;
  splitPayCompact?: boolean;
}) {
  const splitUpi =
    (cashAtVisit ?? 0) > 0 && payOnlineNow != null && (helperLabourCommission ?? 0) >= 0;
  if (splitUpi && payOnlineNow != null) {
    return (
      <InstaAssistUpiPaymentBreakdown
        serviceAmount={visit}
        platformFee={platformFee}
        bookingFee={bookingFee ?? 0}
        buyerCommission={commission}
        buyerCommissionPercent={commissionPercent ?? 0}
        helperLabourCommission={helperLabourCommission ?? 0}
        helperLabourCommissionPercent={helperLabourCommissionPercent ?? 0}
        cashToHelper={cashAtVisit ?? 0}
        payOnlineNow={payOnlineNow}
        total={total}
        compact={splitPayCompact}
      />
    );
  }

  const commissionLabel =
    commissionPercent && commissionPercent > 0 ? `Commission (${Number(commissionPercent)}%)` : 'Commission';
  return (
    <div className="hlm-hs-breakup" aria-label="Price breakup">
      <div className="hlm-hs-breakup-line">
        <span>{visitLabel}</span>
        <span>{money(visit)}</span>
      </div>
      {platformFee > 0 ? (
        <div className="hlm-hs-breakup-line">
          <span>Platform fee</span>
          <span>{money(platformFee)}</span>
        </div>
      ) : null}
      {(bookingFee ?? 0) > 0 ? (
        <div className="hlm-hs-breakup-line">
          <span>Booking fee</span>
          <span>{money(bookingFee ?? 0)}</span>
        </div>
      ) : null}
      {commission > 0 ? (
        <div className="hlm-hs-breakup-line">
          <span>{commissionLabel}</span>
          <span>{money(commission)}</span>
        </div>
      ) : null}
      {codFee > 0 ? (
        <div className="hlm-hs-breakup-line">
          <span>COD charge</span>
          <span>{money(codFee)}</span>
        </div>
      ) : null}
      <div className="hlm-hs-breakup-line total">
        <span>Total</span>
        <span>{money(total)}</span>
      </div>
    </div>
  );
}
