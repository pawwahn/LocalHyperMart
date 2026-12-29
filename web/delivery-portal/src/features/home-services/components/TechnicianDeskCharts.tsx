type Segment = { label: string; value: number; color: string };

export function InviteOutcomeDonut({
  segments,
  size = 112,
}: {
  segments: Segment[];
  size?: number;
}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = size / 2 - 10;
  const cx = size / 2;
  const cy = size / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const arcs =
    total <= 0
      ? [{ dash: c, gap: 0, color: '#e8ecf2', offset: 0 }]
      : segments
          .filter((s) => s.value > 0)
          .map((s) => {
            const frac = s.value / total;
            const dash = frac * c;
            const item = { dash, gap: c - dash, color: s.color, offset };
            offset += dash;
            return item;
          });

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#e8ecf2" strokeWidth={14} />
      {arcs.map((a, i) => (
        <circle
          key={i}
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={a.color}
          strokeWidth={14}
          strokeDasharray={`${a.dash} ${a.gap}`}
          strokeDashoffset={-a.offset + c * 0.25}
          strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      ))}
      <text x={cx} y={cy - 4} textAnchor="middle" fill="#1a2332" fontSize="17" fontWeight="700">
        {total}
      </text>
      <text x={cx} y={cy + 12} textAnchor="middle" fill="#5c6b7f" fontSize="9" fontWeight="600">
        invites
      </text>
    </svg>
  );
}

export function AcceptRateRing({ percent, size = 88 }: { percent: number; size?: number }) {
  const p = Math.max(0, Math.min(100, percent));
  const r = size / 2 - 8;
  const cx = size / 2;
  const cy = size / 2;
  const c = 2 * Math.PI * r;
  const filled = (p / 100) * c;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#e8ecf2" strokeWidth={9} />
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke="url(#td-gold)"
        strokeWidth={9}
        strokeDasharray={`${filled} ${c - filled}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${cx} ${cy})`}
      />
      <defs>
        <linearGradient id="td-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f0d78c" />
          <stop offset="100%" stopColor="#c9a44a" />
        </linearGradient>
      </defs>
      <text x={cx} y={cy + 5} textAnchor="middle" fill="#1a2332" fontSize="16" fontWeight="800">
        {p}%
      </text>
    </svg>
  );
}

export function MetricBars({ rows }: { rows: { label: string; value: number; color: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="td-bars">
      {rows.map((row) => (
        <div key={row.label} className="td-bar-row">
          <span className="td-bar-label">{row.label}</span>
          <span className="td-bar-track">
            <span
              className="td-bar-fill"
              style={{ width: `${(row.value / max) * 100}%`, background: row.color }}
            />
          </span>
          <span className="td-bar-num">{row.value}</span>
        </div>
      ))}
    </div>
  );
}

export function EarningsCompareBar({
  month,
  lifetime,
}: {
  month: number;
  lifetime: number;
}) {
  const max = Math.max(month, lifetime, 1);
  return (
    <div className="td-earn-bars">
      <div className="td-earn-bar">
        <span>This month</span>
        <div className="td-earn-track">
          <div className="td-earn-fill td-earn-fill--month" style={{ width: `${(month / max) * 100}%` }} />
        </div>
      </div>
      <div className="td-earn-bar">
        <span>Lifetime</span>
        <div className="td-earn-track">
          <div className="td-earn-fill td-earn-fill--life" style={{ width: `${(lifetime / max) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}