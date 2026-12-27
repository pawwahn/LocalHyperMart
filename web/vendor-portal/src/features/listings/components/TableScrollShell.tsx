import type { CSSProperties, ReactNode } from 'react';

type Props = {
  label: string;
  children: ReactNode;
};

/** Wide listing tables: horizontal scroll only; page scrolls vertically. */
export function TableScrollShell({ label, children }: Props) {
  return (
    <div
      className="vp-table-scroll-x"
      style={styles.wrap}
      tabIndex={0}
      role="region"
      aria-label={label}
    >
      {children}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  wrap: {
    minWidth: 0,
    WebkitOverflowScrolling: 'touch',
    overscrollBehaviorX: 'contain',
    touchAction: 'pan-x',
  },
};
