/**
 * App-default home-services catalog seed (PRD town bands).
 * Town / platform JSON may override prices and enabled flags.
 */

export type HomeServiceCategoryCode = string;

export type HomeServicePricingKind = 'FIXED' | 'VISIT_THEN_QUOTE';

export type HomeServiceSubJob = {
  code: string;
  name: string;
  pricingKind: HomeServicePricingKind;
  /** App-default customer price or visit fee (₹). */
  defaultPrice: number;
  durationMinutes: number;
  /** Suggested app-default enabled (usually false until town staffed). */
  defaultEnabled: boolean;
};

export type HomeServiceCategory = {
  code: HomeServiceCategoryCode;
  name: string;
  skillCode: string;
  subJobs: HomeServiceSubJob[];
};

export const HOME_SERVICE_CATALOG: HomeServiceCategory[] = [
  {
    code: 'INSTA_ASSIST',
    name: 'InstaAssist',
    skillCode: 'INSTA_ASSIST',
    subJobs: [
      { code: 'INSTA_45', name: 'InstaAssist 45 min', pricingKind: 'FIXED', defaultPrice: 99, durationMinutes: 45, defaultEnabled: false },
      { code: 'INSTA_60', name: 'InstaAssist 60 min', pricingKind: 'FIXED', defaultPrice: 129, durationMinutes: 60, defaultEnabled: false },
      { code: 'INSTA_90', name: 'InstaAssist 90 min', pricingKind: 'FIXED', defaultPrice: 179, durationMinutes: 90, defaultEnabled: false },
      { code: 'INSTA_120', name: 'InstaAssist 2 hours', pricingKind: 'FIXED', defaultPrice: 229, durationMinutes: 120, defaultEnabled: false },
      { code: 'INSTA_360', name: 'InstaAssist 6 hours', pricingKind: 'FIXED', defaultPrice: 599, durationMinutes: 360, defaultEnabled: false },
      { code: 'INSTA_480', name: 'InstaAssist 8 hours', pricingKind: 'FIXED', defaultPrice: 749, durationMinutes: 480, defaultEnabled: false },
      { code: 'INSTA_600', name: 'InstaAssist 10 hours', pricingKind: 'FIXED', defaultPrice: 899, durationMinutes: 600, defaultEnabled: false },
      { code: 'PARCEL_WORK', name: 'Parcel work', pricingKind: 'FIXED', defaultPrice: 149, durationMinutes: 60, defaultEnabled: false },
      { code: 'SHOP_STAFF', name: 'Shop staff', pricingKind: 'FIXED', defaultPrice: 499, durationMinutes: 240, defaultEnabled: false },
    ],
  },
  {
    code: 'AC',
    name: 'AC service & repair',
    skillCode: 'AC',
    subJobs: [
      { code: 'AC_FOAM_JET_1', name: 'Foam-jet service (1 AC)', pricingKind: 'FIXED', defaultPrice: 449, durationMinutes: 60, defaultEnabled: false },
      { code: 'AC_FOAM_JET_2', name: 'Foam-jet service (2 ACs)', pricingKind: 'FIXED', defaultPrice: 849, durationMinutes: 120, defaultEnabled: false },
      { code: 'AC_SERVICE_LITE', name: 'AC service lite', pricingKind: 'FIXED', defaultPrice: 349, durationMinutes: 45, defaultEnabled: false },
      { code: 'AC_CHECKUP', name: 'AC check-up / repair visit', pricingKind: 'VISIT_THEN_QUOTE', defaultPrice: 199, durationMinutes: 60, defaultEnabled: false },
      { code: 'AC_GAS_REFILL', name: 'Gas refill & check-up', pricingKind: 'FIXED', defaultPrice: 2499, durationMinutes: 90, defaultEnabled: false },
      { code: 'AC_INSTALL', name: 'AC installation', pricingKind: 'FIXED', defaultPrice: 999, durationMinutes: 120, defaultEnabled: false },
      { code: 'AC_UNINSTALL', name: 'AC uninstallation', pricingKind: 'FIXED', defaultPrice: 599, durationMinutes: 60, defaultEnabled: false },
    ],
  },
  {
    code: 'REFRIGERATOR',
    name: 'Refrigerator',
    skillCode: 'REFRIGERATOR',
    subJobs: [
      { code: 'FRIDGE_CHECKUP', name: 'Refrigerator check-up', pricingKind: 'VISIT_THEN_QUOTE', defaultPrice: 179, durationMinutes: 60, defaultEnabled: false },
      { code: 'FRIDGE_INSTALL', name: 'Refrigerator installation', pricingKind: 'FIXED', defaultPrice: 399, durationMinutes: 60, defaultEnabled: false },
    ],
  },
  {
    code: 'WASHING_MACHINE',
    name: 'Washing machine',
    skillCode: 'WASHING_MACHINE',
    subJobs: [
      { code: 'WM_CHECKUP', name: 'Washing machine check-up', pricingKind: 'VISIT_THEN_QUOTE', defaultPrice: 179, durationMinutes: 60, defaultEnabled: false },
      { code: 'WM_JET', name: 'Washing machine jet service', pricingKind: 'FIXED', defaultPrice: 799, durationMinutes: 90, defaultEnabled: false },
      { code: 'WM_INSTALL', name: 'Washing machine installation', pricingKind: 'FIXED', defaultPrice: 349, durationMinutes: 60, defaultEnabled: false },
      { code: 'WM_UNINSTALL', name: 'Washing machine uninstallation', pricingKind: 'FIXED', defaultPrice: 299, durationMinutes: 45, defaultEnabled: false },
    ],
  },
  {
    code: 'TV',
    name: 'TV',
    skillCode: 'TV',
    subJobs: [
      { code: 'TV_CHECKUP', name: 'TV check-up', pricingKind: 'VISIT_THEN_QUOTE', defaultPrice: 199, durationMinutes: 60, defaultEnabled: false },
      { code: 'TV_INSTALL', name: 'TV installation', pricingKind: 'FIXED', defaultPrice: 349, durationMinutes: 60, defaultEnabled: false },
      { code: 'TV_UNINSTALL', name: 'TV uninstallation', pricingKind: 'FIXED', defaultPrice: 299, durationMinutes: 45, defaultEnabled: false },
    ],
  },
];

export function findHomeServiceSubJob(code: string): HomeServiceSubJob | undefined {
  for (const category of HOME_SERVICE_CATALOG) {
    const hit = category.subJobs.find((job) => job.code === code);
    if (hit) return hit;
  }
  return undefined;
}

export function findHomeServiceCategory(code: HomeServiceCategoryCode): HomeServiceCategory | undefined {
  return HOME_SERVICE_CATALOG.find((category) => category.code === code);
}
