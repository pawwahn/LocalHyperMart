/** Skeleton grid for /shop home feed (no spinner). */
export function ShopHomeSkeleton() {
  return (
    <div className="hlm-shop-home-feed" aria-hidden>
      <div className="hlm-skeleton" style={{ height: '9rem', borderRadius: 20 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.45rem' }}>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="hlm-skeleton" style={{ aspectRatio: '1', borderRadius: 14 }} />
        ))}
      </div>
      <div className="hlm-shop-home-rail-card">
        <div className="hlm-skeleton" style={{ height: '1rem', width: '40%', marginBottom: '0.5rem' }} />
        <div style={{ display: 'flex', gap: '0.45rem', overflow: 'hidden' }}>
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="hlm-skeleton" style={{ width: 108, height: 148, flexShrink: 0, borderRadius: 14 }} />
          ))}
        </div>
      </div>
    </div>
  );
}