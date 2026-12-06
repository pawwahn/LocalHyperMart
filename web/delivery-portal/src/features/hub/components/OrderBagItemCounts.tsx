import type { CSSProperties } from 'react';
import type { BagItemCount } from '../lib/hubBagItemDisplay';
import { isHeavyBag } from '../lib/hubBagItemDisplay';

type Props = {
  bags: BagItemCount[];
  threshold: number;
  style?: CSSProperties;
};

export function OrderBagItemCounts({ bags, threshold, style }: Props) {
  if (!bags.length) return null;
  return (
    <span style={{ ...styles.line, ...style }}>
      {bags.map((b, i) => {
        const heavy = isHeavyBag(b.itemCount, threshold);
        return (
          <span key={b.bagIndex}>
            {i > 0 ? ' · ' : null}
            <span style={heavy ? styles.heavy : undefined} title={heavy ? 'May be heavy — many items' : undefined}>
              Bag {b.bagIndex}: {b.itemCount}
            </span>
          </span>
        );
      })}
    </span>
  );
}

const styles: Record<string, CSSProperties> = {
  line: {
    display: 'block',
    marginTop: '0.12rem',
    fontSize: '0.76rem',
    fontWeight: 650,
    color: 'var(--text-muted)',
    lineHeight: 1.35,
  },
  heavy: {
    color: '#e65100',
    fontWeight: 800,
    background: 'rgba(255, 183, 77, 0.25)',
    borderRadius: 4,
    padding: '0 0.2rem',
  },
};