import { FOOD_DESI_SKIN } from '../lib/foodDesiTheme';

type Props = {
  townLabel: string;
};

export function FoodDesiThemeStyles() {
  return <style>{FOOD_DESI_SKIN}</style>;
}

export function FoodDesiMasthead({ townLabel }: Props) {
  const place = townLabel?.trim() || 'your town';
  return (
    <section className="hlm-desi-masthead" aria-label="Food in your town">
      <div className="hlm-desi-masthead-band" aria-hidden />
      <div className="hlm-desi-masthead-body">
        <span className="hlm-desi-kicker">Food delivery</span>
        <h2>My Hometown Restaurants</h2>
        <p>
          Order from hotels and eateries in {place}.
        </p>
        <div className="hlm-desi-chips">
          <span>Live menus</span>
          <span>Hometown hotels</span>
          <span>Home delivery</span>
        </div>
      </div>
    </section>
  );
}