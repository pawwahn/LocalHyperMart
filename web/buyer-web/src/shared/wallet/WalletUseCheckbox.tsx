type Props = {
  balance: number;
  checked: boolean;
  onChange: (checked: boolean) => void;
  creditTowardDue: number;
  className?: string;
  money: (n: number) => string;
};

/** Default-on wallet apply when balance &gt; 0 (parent owns state). */
export function WalletUseCheckbox({
  balance,
  checked,
  onChange,
  creditTowardDue,
  className,
  money,
}: Props) {
  if (balance <= 0) {
    return null;
  }
  return (
    <label className={className} style={{ display: 'flex', gap: '0.45rem', alignItems: 'flex-start', fontSize: '0.78rem', fontWeight: 650, cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: '0.15rem' }} />
      <span>
        Use wallet balance <strong>{money(balance)}</strong>
        {checked && creditTowardDue > 0 ? ` (−${money(creditTowardDue)} on this payment)` : ''}
      </span>
    </label>
  );
}