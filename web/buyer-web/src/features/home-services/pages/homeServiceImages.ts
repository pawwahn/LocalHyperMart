const BASE = '/home-services';

const CATEGORY_PHOTOS: Record<string, string> = {
  INSTA_ASSIST: `${BASE}/art-cat-insta.jpg`,
  AC: `${BASE}/art-cat-ac.jpg`,
  REFRIGERATOR: `${BASE}/art-cat-fridge.jpg`,
  WASHING_MACHINE: `${BASE}/art-cat-wm.jpg`,
  TV: `${BASE}/art-cat-tv.jpg`,
};

const JOB_PHOTOS: Record<string, string> = {
  INSTA_45: `${BASE}/art-job-insta-45.jpg`,
  INSTA_60: `${BASE}/art-job-insta-60.jpg`,
  INSTA_90: `${BASE}/art-job-insta-90.jpg`,
  INSTA_120: `${BASE}/art-job-insta-120.jpg`,
  INSTA_360: `${BASE}/art-job-insta-360.jpg`,
  INSTA_480: `${BASE}/art-job-insta-480.jpg`,
  INSTA_600: `${BASE}/art-job-insta-600.jpg`,
  PARCEL_WORK: `${BASE}/art-job-parcel.jpg`,
  SHOP_STAFF: `${BASE}/art-job-shop.jpg`,
  AC_FOAM_JET_1: `${BASE}/art-job-ac-foam1.jpg`,
  AC_FOAM_JET_2: `${BASE}/art-job-ac-foam2.jpg`,
  AC_SERVICE_LITE: `${BASE}/art-job-ac-lite.jpg`,
  AC_CHECKUP: `${BASE}/art-job-ac-checkup.jpg`,
  AC_GAS_REFILL: `${BASE}/art-job-ac-gas.jpg`,
  AC_INSTALL: `${BASE}/art-job-ac-install.jpg`,
  AC_UNINSTALL: `${BASE}/art-job-ac-uninstall.jpg`,
  FRIDGE_CHECKUP: `${BASE}/art-job-fridge-checkup.jpg`,
  FRIDGE_INSTALL: `${BASE}/art-job-fridge-install.jpg`,
  WM_CHECKUP: `${BASE}/art-job-wm-checkup.jpg`,
  WM_JET: `${BASE}/art-job-wm-jet.jpg`,
  WM_INSTALL: `${BASE}/art-job-wm-install.jpg`,
  WM_UNINSTALL: `${BASE}/art-job-wm-uninstall.jpg`,
  TV_CHECKUP: `${BASE}/art-job-tv-checkup.jpg`,
  TV_INSTALL: `${BASE}/art-job-tv-install.jpg`,
  TV_UNINSTALL: `${BASE}/art-job-tv-uninstall.jpg`,
};

export const HERO_PHOTO = `${BASE}/art-hero.jpg`;
export const HOW_SEE_PHOTO = `${BASE}/art-how-see.jpg`;
export const HOW_WINDOW_PHOTO = `${BASE}/art-how-window.jpg`;
export const HOW_PAY_PHOTO = `${BASE}/art-how-pay.jpg`;

export function categoryPhoto(code: string) {
  return CATEGORY_PHOTOS[code] ?? HERO_PHOTO;
}

export function jobPhoto(jobCode: string, categoryCode?: string) {
  return JOB_PHOTOS[jobCode] ?? categoryPhoto(categoryCode ?? '');
}

export function optionPhoto(option: { code: string; name: string; group: string }, jobCode?: string, categoryCode?: string) {
  const key = `${option.code} ${option.name} ${option.group}`.toUpperCase();
  if (key.includes('SERVING') || key.includes('CATER')) return `${BASE}/art-opt-serving.jpg`;
  if (
    key.includes('BE_A_STAFF') ||
    key.includes('STAFF_AT_SHOP') ||
    (key.includes('STAFF') && (key.includes('SHOP') || key.includes('OFFICE')))
  ) {
    return `${BASE}/art-opt-shop-staff.jpg`;
  }
  if (key.includes('KITCHEN')) return `${BASE}/art-opt-kitchen.jpg`;
  if (key.includes('PACK') && !key.includes('PARCEL')) return `${BASE}/art-opt-pack.jpg`;
  if (key.includes('TIDY') || (key.includes('CLEAN') && option.group === 'TASK')) return `${BASE}/art-opt-tidy.jpg`;
  if (key.includes('QUEUE')) return `${BASE}/art-opt-queue.jpg`;
  if (key.includes('PICKUP')) return `${BASE}/art-opt-pickup.jpg`;
  if (key.includes('DROP')) return `${BASE}/art-opt-drop.jpg`;
  if (key.includes('STOCK')) return `${BASE}/art-opt-stock.jpg`;
  if (key.includes('COUNTER')) return `${BASE}/art-opt-counter.jpg`;
  if (key.includes('BILLING')) return `${BASE}/art-opt-billing.jpg`;
  if (key.includes('WINDOW')) return `${BASE}/art-opt-window.jpg`;
  if (key.includes('SPLIT')) return `${BASE}/art-opt-split.jpg`;
  if (key.includes('SIDE')) return `${BASE}/art-opt-fr-side.jpg`;
  if (key.includes('DOUBLE')) return `${BASE}/art-opt-fr-double.jpg`;
  if (key.includes('SINGLE')) return `${BASE}/art-opt-fr-single.jpg`;
  if (key.includes('FRONT')) return `${BASE}/art-opt-wm-front.jpg`;
  if (key.includes('TOP')) return `${BASE}/art-opt-wm-top.jpg`;
  if (key.includes('SEMI')) return `${BASE}/art-opt-wm-semi.jpg`;
  if (key.includes('WALL')) return `${BASE}/art-opt-tv-wall.jpg`;
  if (key.includes('TABLE')) return `${BASE}/art-opt-tv-table.jpg`;
  if (key.includes('OLED')) return `${BASE}/art-opt-tv-oled.jpg`;
  if (key.includes('LCD')) return `${BASE}/art-opt-tv-lcd.jpg`;
  if (key.includes('LED') && option.group === 'TV_PANEL') return `${BASE}/art-opt-tv-led.jpg`;
  if (key.includes('65') || key.includes('56')) return `${BASE}/art-opt-tv-65.jpg`;
  if (key.includes('55') || key.includes('44')) return `${BASE}/art-opt-tv-55.jpg`;
  if (key.includes('43') || key.includes('33')) return `${BASE}/art-opt-tv-43.jpg`;
  if (key.includes('32')) return `${BASE}/art-opt-tv-32.jpg`;
  if (categoryCode === 'AC' || jobCode?.startsWith('AC_')) {
    if (key.includes('COOLING')) return `${BASE}/art-opt-ac-cooling.jpg`;
    if (key.includes('POWER')) return `${BASE}/art-opt-ac-power.jpg`;
    if (key.includes('NOISE') || key.includes('SMELL')) return `${BASE}/art-opt-ac-noise.jpg`;
    if (key.includes('LEAK')) return `${BASE}/art-opt-ac-leak.jpg`;
    if (key.includes('UNKNOWN')) return `${BASE}/art-opt-ac-unknown.jpg`;
  }
  if (categoryCode === 'REFRIGERATOR' || jobCode?.startsWith('FRIDGE_')) {
    if (key.includes('COOLING')) return `${BASE}/art-opt-fr-cooling.jpg`;
    if (key.includes('NOISE')) return `${BASE}/art-opt-fr-noise.jpg`;
    if (key.includes('LEAK')) return `${BASE}/art-opt-fr-leak.jpg`;
    if (key.includes('ICE')) return `${BASE}/art-opt-fr-ice.jpg`;
    if (key.includes('UNKNOWN')) return `${BASE}/art-opt-fr-unknown.jpg`;
  }
  if (categoryCode === 'WASHING_MACHINE' || jobCode?.startsWith('WM_')) {
    if (key.includes('LEAK')) return `${BASE}/art-opt-wm-leak.jpg`;
    if (key.includes('DISPLAY')) return `${BASE}/art-opt-wm-display.jpg`;
    if (key.includes('DRAIN')) return `${BASE}/art-opt-wm-drain.jpg`;
    if (key.includes('SPIN')) return `${BASE}/art-opt-wm-spin.jpg`;
    if (key.includes('NOISE')) return `${BASE}/art-opt-wm-noise.jpg`;
    if (key.includes('POWER')) return `${BASE}/art-opt-wm-power.jpg`;
    if (key.includes('UNKNOWN')) return `${BASE}/art-opt-wm-unknown.jpg`;
  }
  if (categoryCode === 'TV' || jobCode?.startsWith('TV_')) {
    if (key.includes('DISPLAY')) return `${BASE}/art-opt-tv-display.jpg`;
    if (key.includes('SOUND')) return `${BASE}/art-opt-tv-sound.jpg`;
    if (key.includes('LINES')) return `${BASE}/art-opt-tv-lines.jpg`;
    if (key.includes('POWER')) return `${BASE}/art-opt-tv-power.jpg`;
    if (key.includes('UNKNOWN')) return `${BASE}/art-opt-tv-unknown.jpg`;
  }
  return jobPhoto(jobCode ?? '', categoryCode);
}

export function jobHint(jobCode: string) {
  if (jobCode.startsWith('INSTA_')) return 'Helper for home work';
  if (jobCode === 'PARCEL_WORK') return 'Pickup, drop or queue';
  if (jobCode === 'SHOP_STAFF') return 'Help in your shop';
  if (jobCode.includes('FOAM') || jobCode.includes('LITE')) return 'AC cleaning';
  if (jobCode.includes('GAS')) return 'Gas refill';
  if (jobCode.includes('UNINSTALL')) return 'Remove the unit';
  if (jobCode.includes('INSTALL')) return 'Fit the unit';
  if (jobCode.includes('JET')) return 'Deep clean';
  if (jobCode.includes('CHECKUP')) return 'Check and repair';
  return 'Town technician';
}
