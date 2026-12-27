import { apiRequest } from '@/shared/api/http';

export type GeoAddressHit = {
  latitude: number;
  longitude: number;
  label: string;
  areaOnly?: boolean;
};

/** Short label for the input (first part of Nominatim display name). */
export function shortGeoLabel(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return '';
  const first = trimmed.split(',')[0]?.trim();
  return first && first.length >= 2 ? first : trimmed.slice(0, 80);
}

export async function searchGeoAddresses(token: string, q: string, limit = 5): Promise<GeoAddressHit[]> {
  const query = q.trim();
  if (query.length < 3) return [];
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  const data = await apiRequest<{ items?: GeoAddressHit[] }>(`/api/v1/geo/search?${params}`, {
    token,
    timeoutMs: 15_000,
  });
  return data?.items ?? [];
}

export async function geocodeGeoAddress(token: string, q: string): Promise<GeoAddressHit> {
  const params = new URLSearchParams({ q: q.trim() });
  return apiRequest<GeoAddressHit>(`/api/v1/geo/geocode?${params}`, { token, timeoutMs: 20_000 });
}