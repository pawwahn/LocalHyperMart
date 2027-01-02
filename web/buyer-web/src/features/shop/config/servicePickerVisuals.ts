import type { ShopServiceBanner } from './shopServiceBanners';

export type ServicePickerVisual = {
  cardBg: string;
  buttonBg: string;
  iconSize: number;
};

const DEFAULT: ServicePickerVisual = {
  cardBg: 'color-mix(in srgb, var(--accent) 8%, #fff)',
  buttonBg: 'var(--accent)',
  iconSize: 56,
};

/** Pastel cards + solid CTAs — matches Services picker modal mock. */
export const SERVICE_PICKER_VISUALS: Record<ShopServiceBanner['id'], ServicePickerVisual> = {
  grocery: {
    cardBg: '#EAF7EC',
    buttonBg: '#009111',
    iconSize: 58,
  },
  glam: {
    cardBg: '#FCE8F2',
    buttonBg: '#DB2777',
    iconSize: 58,
  },
  laundry: {
    cardBg: '#E8F4FF',
    buttonBg: '#0EA5E9',
    iconSize: 58,
  },
  diagnostics: {
    cardBg: '#E6FAF7',
    buttonBg: '#0D9488',
    iconSize: 58,
  },
  'home-services': {
    cardBg: '#FFF0E3',
    buttonBg: '#EA580C',
    iconSize: 58,
  },
  food: {
    cardBg: '#FFF1E8',
    buttonBg: '#EA580C',
    iconSize: 58,
  },
  'driver-hire': {
    cardBg: '#EEF2FF',
    buttonBg: '#2563EB',
    iconSize: 58,
  },
};

export function visualForService(id: ShopServiceBanner['id']): ServicePickerVisual {
  return SERVICE_PICKER_VISUALS[id] ?? DEFAULT;
}