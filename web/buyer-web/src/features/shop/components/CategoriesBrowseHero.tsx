type Props = {
  etaLabel: string;
  categoryCount: number;
  aisleCount: number;
};

export function CategoriesBrowseHero({ etaLabel, categoryCount, aisleCount }: Props) {
  const countLine =
    categoryCount > 0
      ? `${categoryCount} categories in ${aisleCount} aisles`
      : 'Pick a town to see your local catalog';

  return (
    <section className="hlm-cat-browse-hero" aria-label="Shop by category">
      <div className="hlm-cat-browse-hero-inner">
        <p className="hlm-cat-browse-kicker">Quick delivery</p>
        <h1 className="hlm-cat-browse-title">Shop by category</h1>
        <p className="hlm-cat-browse-meta">
          {countLine} · {etaLabel || 'Delivered fast'}
        </p>
      </div>
      <div className="hlm-cat-browse-floats" aria-hidden>
        <span className="hlm-cat-browse-float">🥬 Fresh</span>
        <span className="hlm-cat-browse-float">🍿 Snacks</span>
        <span className="hlm-cat-browse-float">✨ Care</span>
      </div>
    </section>
  );
}