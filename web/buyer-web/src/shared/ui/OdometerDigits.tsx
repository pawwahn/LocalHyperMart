type Props = {
  value: number;
  className?: string;
};

/** Rolling digit tick when the value changes (cart counts, badges). */
export function OdometerDigits({ value, className }: Props) {
  const digits = String(Math.max(0, Math.floor(value)));
  return (
    <span className={['hlm-odo', className].filter(Boolean).join(' ')} aria-hidden>
      {digits.split('').map((digit, index) => (
        <span key={`${index}-${digit}-${value}`} className="hlm-odo-digit">
          {digit}
        </span>
      ))}
    </span>
  );
}