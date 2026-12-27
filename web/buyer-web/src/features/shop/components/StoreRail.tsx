import { useRef } from 'react';
import type { CatalogItemView } from '../api/shopApi';
import { ProductCard } from './ProductCard';

type Props = {
  title: string;
  items: CatalogItemView[];
  etaLabel?: string | null;
  quantityFor: (listingId: string) => number;
  busyKey: string | null;
  onOpen: (item: CatalogItemView) => void;
  onIncrease: (listingId: string) => void;
  onDecrease: (listingId: string) => void;
  onSeeAll?: () => void;
};

const RAIL_CSS = `
  .hlm-store-rail {
    display: grid;
    gap: 0.4rem;
    min-width: 0;
  }
  .hlm-store-rail-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-width: 0;
  }
  .hlm-store-rail-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.02rem;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: var(--text);
    min-width: 0;
  }
  .hlm-store-rail-see-all {
    border: none;
    background: transparent;
    color: var(--accent);
    font-weight: 800;
    font-size: 0.78rem;
    padding: 0.2rem 0;
    cursor: pointer;
    flex-shrink: 0;
  }
  .store-rail-viewport {
    overflow-x: auto;
    overflow-y: hidden;
    margin: 0 -0.15rem;
    padding: 0.1rem 0.15rem 0.2rem;
    scrollbar-width: none;
    scroll-snap-type: x mandatory;
  }
  .store-rail-viewport::-webkit-scrollbar { display: none; }
  .store-rail-track {
    display: flex;
    gap: 0.55rem;
    width: max-content;
  }
  .store-rail-card {
    width: 142px;
    flex: 0 0 142px;
    scroll-snap-align: start;
    display: flex;
    align-items: stretch;
  }
`;

/** Horizontal merchandising row: title, See all, photo cards. */
export function StoreRail({
  title,
  items,
  etaLabel,
  quantityFor,
  busyKey,
  onOpen,
  onIncrease,
  onDecrease,
  onSeeAll,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  if (items.length === 0) return null;

  return (
    <section className="hlm-store-rail" aria-label={title}>
      <style>{RAIL_CSS}</style>
      <div className="hlm-store-rail-head">
        <h2 className="hlm-store-rail-title">{title}</h2>
        {onSeeAll ? (
          <button type="button" className="hlm-store-rail-see-all" onClick={onSeeAll}>
            See all
          </button>
        ) : null}
      </div>
      <div ref={viewportRef} className="store-rail-viewport">
        <div className="store-rail-track">
          {items.map((item) => (
            <div key={item.listingId} className="store-rail-card">
              <ProductCard
                layout="store"
                name={item.name}
                shopName={item.shopName}
                unit={item.unit}
                priceLabel={item.priceLabel}
                mrpLabel={item.mrpLabel}
                discountPercent={item.discountPercent}
                specialOfferActive={item.specialOfferActive}
                imageUrl={item.imageUrl}
                etaLabel={etaLabel}
                quantity={quantityFor(item.listingId)}
                busy={busyKey === item.listingId}
                outOfStock={item.outOfStock}
                onOpen={() => onOpen(item)}
                onIncrease={() => onIncrease(item.listingId)}
                onDecrease={() => onDecrease(item.listingId)}
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

