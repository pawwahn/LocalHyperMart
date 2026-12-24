export type ShopServiceBanner = {
  id: 'grocery' | 'glam' | 'laundry' | 'diagnostics' | 'food' | 'driver-hire' | 'home-services';
  to: string;
  title: string;
  hint: string;
  cta: string;
  ariaLabel: string;
  accent: string;
};

export function buildShopServiceBanners(opts: {
  groceryEnabled?: boolean;
  beautyEnabled: boolean;
  laundryEnabled: boolean;
  diagnosticsEnabled?: boolean;
  homeServicesEnabled?: boolean;
  foodDeliveryEnabled?: boolean;
  driverHireEnabled?: boolean;
}): ShopServiceBanner[] {
  const banners: ShopServiceBanner[] = [];
  if (opts.beautyEnabled) {
    banners.push({
      id: 'glam',
      to: '/beauty',
      title: 'Koya Glam',
      hint: 'Makeup artists near you · home or studio',
      cta: 'Book',
      ariaLabel: 'Book makeup and beauty',
      accent: '#BE185D',
    });
  }
  if (opts.laundryEnabled) {
    banners.push({
      id: 'laundry',
      to: '/laundry',
      title: 'Koya Laundry',
      hint: 'Wash and iron · pickup in your town',
      cta: 'Book',
      ariaLabel: 'Book laundry pickup and delivery',
      accent: '#009111',
    });
  }
  if (opts.diagnosticsEnabled) {
    banners.push({
      id: 'diagnostics',
      to: '/diagnostics',
      title: 'Koya Diagnostics',
      hint: 'Home sample collection · trusted local labs',
      cta: 'Book',
      ariaLabel: 'Book diagnostics home collection',
      accent: '#0D9488',
    });
  }
  if (opts.homeServicesEnabled) {
    banners.push({
      id: 'home-services',
      to: '/services',
      title: 'Home services',
      hint: 'AC, fridge, WM, TV & InstaAssist at home',
      cta: 'Book',
      ariaLabel: 'Book home services',
      accent: '#B45309',
    });
  }
  if (opts.foodDeliveryEnabled) {
    banners.push({
      id: 'food',
      to: '/food',
      title: 'Koya Food',
      hint: 'Order from local hotels · one restaurant per cart',
      cta: 'Order',
      ariaLabel: 'Order food delivery from local hotels',
      accent: '#EA580C',
    });
  }
  if (opts.driverHireEnabled) {
    banners.push({
      id: 'driver-hire',
      to: '/driver-hire',
      title: 'Hire a driver',
      hint: 'Chauffeur on your schedule · compare driver rates',
      cta: 'Book',
      ariaLabel: 'Hire a driver',
      accent: '#0284C7',
    });
  }
  const showGrocery = opts.groceryEnabled !== false;
  if (showGrocery) {
    banners.unshift({
      id: 'grocery',
      to: '/shop',
      title: 'Koya Grocery',
      hint: 'Quick delivery · everyday essentials in your town',
      cta: 'Shop',
      ariaLabel: 'Shop grocery and essentials',
      accent: '#009111',
    });
  }
  return banners;
}
