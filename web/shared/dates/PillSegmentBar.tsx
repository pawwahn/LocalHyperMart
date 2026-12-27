import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import './PillSegmentBar.css';

export type PillSegmentOption<T extends string> = { id: T; label: string };

export type PillSegmentBarProps<T extends string> = {
  value: T;
  options: PillSegmentOption<T>[];
  onChange: (id: T) => void;
  ariaLabel?: string;
  dense?: boolean;
  /** Stretch buttons evenly (toolbar tabs). */
  fill?: boolean;
  className?: string;
  style?: CSSProperties;
  disabled?: boolean;
  /** Use with `buttonRole="tab"` for settings-style tab strips. */
  segmentRole?: 'group' | 'tablist';
  buttonRole?: 'button' | 'tab';
};

type Glide = { left: number; width: number; ready: boolean };

export function PillSegmentBar<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  dense = false,
  fill = false,
  className,
  style,
  disabled = false,
  segmentRole = 'group',
  buttonRole = 'button',
}: PillSegmentBarProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef(new Map<T, HTMLButtonElement>());
  const [glide, setGlide] = useState<Glide>({ left: 0, width: 0, ready: false });

  const measure = useCallback(() => {
    const track = trackRef.current;
    const btn = btnRefs.current.get(value);
    if (!track || !btn) {
      setGlide((g) => (g.ready ? { ...g, ready: false } : g));
      return;
    }
    const tr = track.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    setGlide({ left: br.left - tr.left + track.scrollLeft, width: br.width, ready: true });
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, options.length]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(track);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const rootClass = [
    'hlm-pill-segment',
    dense ? 'hlm-pill-segment--dense' : '',
    fill ? 'hlm-pill-segment--fill' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={trackRef} className={rootClass} style={style} role={segmentRole} aria-label={ariaLabel}>
      <span
        className="hlm-pill-segment-glide"
        aria-hidden
        style={{
          transform: `translateX(${glide.left}px)`,
          width: glide.width,
          opacity: glide.ready ? 1 : 0,
        }}
      />
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role={buttonRole}
          className="hlm-pill-segment-btn"
          ref={(el) => {
            if (el) btnRefs.current.set(o.id, el);
            else btnRefs.current.delete(o.id);
          }}
          aria-pressed={buttonRole === 'button' ? value === o.id : undefined}
          aria-selected={buttonRole === 'tab' ? value === o.id : undefined}
          disabled={disabled}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}