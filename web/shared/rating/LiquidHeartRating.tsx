import { useId, type CSSProperties } from 'react';
import './liquidHeartRating.css';

export type LiquidHeartRatingProps = {
  value: number;
  onChange?: (hearts: number) => void;
  size?: 'sm' | 'md';
  readOnly?: boolean;
  label?: string;
};

const SIZES = { sm: 22, md: 28 } as const;

/** Interactive or read-only 1–5 heart control with a soft liquid fill. */
export function LiquidHeartRating({
  value,
  onChange,
  size = 'md',
  readOnly,
  label,
}: LiquidHeartRatingProps) {
  const uid = useId().replace(/:/g, '');
  const liquidId = `hlm-heart-liquid-${uid}`;
  const shineId = `hlm-heart-shine-${uid}`;
  const px = SIZES[size];
  const hearts = [1, 2, 3, 4, 5] as const;

  return (
    <div
      className="hlm-liquid-hearts"
      role={readOnly ? 'img' : 'group'}
      aria-label={label ?? `${value} of 5 hearts`}
    >
      <svg width={0} height={0} aria-hidden style={{ position: 'absolute' }}>
        <defs>
          <linearGradient id={liquidId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FF5C7A" />
            <stop offset="45%" stopColor="#FF3D6B" />
            <stop offset="100%" stopColor="#E91E63" />
          </linearGradient>
          <linearGradient id={shineId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
      {hearts.map((heart) => {
        const filled = heart <= value;
        const itemClass = `hlm-liquid-hearts__item${filled ? ' is-filled' : ''}`;

        if (readOnly || !onChange) {
          return (
            <span key={heart} className={itemClass} style={heartWrapStyle(px)}>
              <HeartGlyph px={px} liquidId={liquidId} shineId={shineId} />
            </span>
          );
        }

        return (
          <button
            key={heart}
            type="button"
            className="hlm-liquid-hearts__btn"
            aria-label={`${heart} heart${heart === 1 ? '' : 's'}`}
            aria-pressed={filled}
            onClick={() => onChange(heart)}
          >
            <span className={itemClass}>
              <HeartGlyph px={px} liquidId={liquidId} shineId={shineId} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

function HeartGlyph({ px, liquidId, shineId }: { px: number; liquidId: string; shineId: string }) {
  return (
    <svg
      className="hlm-liquid-hearts__svg"
      width={px}
      height={px}
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path
        className="hlm-liquid-hearts__outline"
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
      />
      <path
        className="hlm-liquid-hearts__fill"
        fill={`url(#${liquidId})`}
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
      />
      <path
        className="hlm-liquid-hearts__shine"
        fill={`url(#${shineId})`}
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
      />
    </svg>
  );
}

const heartWrapStyle = (px: number): CSSProperties => ({
  display: 'inline-flex',
  minWidth: px + 6,
  minHeight: px + 10,
  alignItems: 'center',
  justifyContent: 'center',
});