export type AddressReturnState = {
  returnTo?: string;
};

export function addressesNavTarget(returnTo: string) {
  return { pathname: '/addresses' as const, state: { returnTo } satisfies AddressReturnState };
}

export function resolveAddressReturn(returnTo: string | undefined | null, fallback = '/cart') {
  const trimmed = returnTo?.trim();
  if (trimmed && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return fallback;
}

export function addressReturnButtonLabel(returnTo: string) {
  if (returnTo === '/cart' || returnTo.startsWith('/cart?')) return 'Back to basket';
  if (returnTo.startsWith('/services')) return 'Back to booking';
  if (returnTo.startsWith('/laundry')) return 'Back to laundry';
  if (returnTo.startsWith('/beauty')) return 'Back to booking';
  if (returnTo.startsWith('/diagnostics')) return 'Back to booking';
  return 'Back';
}