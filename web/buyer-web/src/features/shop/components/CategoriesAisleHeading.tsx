import type { CSSProperties } from 'react';
import { themeForAisle } from '../lib/aisles';

type Props = {
  title: string;
  count: number;
};

export function CategoriesAisleHeading({ title, count }: Props) {
  const theme = themeForAisle(title);
  const style = {
    '--aisle-accent': theme.accent,
    '--aisle-glow': theme.glow,
  } as CSSProperties;

  return (
    <div className="hlm-cat-aisle-head" style={style}>
      <span className="hlm-cat-aisle-head-icon" aria-hidden>
        {theme.icon}
      </span>
      <div className="hlm-cat-aisle-head-copy">
        <h2 className="hlm-cat-aisle-head-title">{title}</h2>
        <p className="hlm-cat-aisle-head-tag">{theme.tagline}</p>
      </div>
      <span className="hlm-cat-aisle-head-count">{count}</span>
    </div>
  );
}