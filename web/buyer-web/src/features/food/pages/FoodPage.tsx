import { LoadingBlock } from '@/shared/ui';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useTown } from '@/shared/town/TownContext';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError } from '@/shared/api/http';
import { fetchFoodHotels, type FoodHotelCard } from '../api/foodApi';
import { FoodHotelGallery } from '../components/FoodHotelGallery';
import { FoodDesiMasthead, FoodDesiThemeStyles } from '../components/FoodDesiMasthead';
import { FOOD_DESI_SHELL_PROPS } from '../lib/foodDesiTheme';

export function FoodPage() {
  const { foodDeliveryEnabled, foodDeliveryReady, townId, townLabel, hasTown } = useTown();
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [hotels, setHotels] = useState<FoodHotelCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !hasTown || !foodDeliveryEnabled) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchFoodHotels(token, townId)
      .then((rows) => {
        if (!cancelled) setHotels(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load hotels');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, townId, hasTown, foodDeliveryEnabled]);

  if (foodDeliveryReady && !foodDeliveryEnabled) {
    return (
      <PortalShell title="Food" subtitle={townLabel} showStickyCart={false} {...FOOD_DESI_SHELL_PROPS}>
        <FoodDesiThemeStyles />
        <div className="hlm-desi-food-wrap">
          <FoodDesiMasthead townLabel={townLabel} />
          <p className="hlm-desi-muted">
            Food delivery is not available in {townLabel || 'this town'} yet.
          </p>
          <Link to="/shop">Back to services</Link>
        </div>
      </PortalShell>
    );
  }

  return (
    <PortalShell
      title="Food"
      subtitle={townLabel || 'Hotels near you'}
      showStickyCart
      {...FOOD_DESI_SHELL_PROPS}
    >
      <FoodDesiThemeStyles />
      <div className="hlm-desi-food-wrap">
        <FoodDesiMasthead townLabel={townLabel} />

        {!token ? (
          <p className="hlm-desi-muted">
            <Link to="/login">Sign in</Link> to order from local hotels.
          </p>
        ) : null}
        {error ? <p className="hlm-desi-error">{error}</p> : null}
        {loading ? <LoadingBlock variant="panel" /> : null}
        {!loading && token && hotels.length === 0 ? (
          <p className="hlm-desi-muted">No hotels are live in {townLabel} yet.</p>
        ) : null}

        <div className="hlm-desi-grid">
          {hotels.map((h) => (
            <Link key={h.vendorId} to={`/food/${h.vendorId}`} className="hlm-desi-card-link">
              <FoodHotelGallery
                variant="card"
                title={h.shopName || h.businessName}
                subtitle={h.cuisines || h.tagline}
                photos={h.hotelPhotos ?? []}
                pureVeg={h.pureVeg}
                offerLabel={h.offerLabel}
              />
              <HotelMeta card={h} />
            </Link>
          ))}
        </div>
      </div>
    </PortalShell>
  );
}

function HotelMeta({ card }: { card: FoodHotelCard }) {
  return (
    <div className="hlm-desi-meta">
      <MetaRow>
        {card.ratingCount > 0 ? (
          <span style={{ fontWeight: 700, color: 'var(--text)' }}>
            {card.ratingScore.toFixed(1)}★ ({card.ratingCount})
          </span>
        ) : null}
        {card.priceForOne != null ? <span>₹{card.priceForOne} for one</span> : null}
        {card.opensAtLabel ? <span>{card.opensAtLabel}</span> : null}
      </MetaRow>
    </div>
  );
}

function MetaRow({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem 0.6rem' }}>
      {children}
    </div>
  );
}