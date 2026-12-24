function money(n: number) {
  return `₹${Number(n || 0).toFixed(0)}`;
}

export function HomeServicePriceBreakup({
  visit,
  visitLabel = 'Service',
  platformFee,
  commission,
  commissionPercent,
  codFee,
  total,
}: {
  visit: number;
  visitLabel?: string;
  platformFee: number;
  commission: number;
  commissionPercent?: number;
  codFee: number;
  total: number;
}) {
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
