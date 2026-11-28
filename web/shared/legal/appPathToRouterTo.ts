import type { To } from 'react-router-dom';

/** Turns `/login?foo=bar` into a React Router `to` object (string-only paths break routing in some builds). */
export function appPathToRouterTo(path: string): To {
  const raw = path.trim();
  if (!raw) return '/';
  const q = raw.indexOf('?');
  if (q === -1) return raw;
  const hashAt = raw.indexOf('#', q);
  const pathname = raw.slice(0, q);
  const search = hashAt === -1 ? raw.slice(q) : raw.slice(q, hashAt);
  const to: To = { pathname, search };
  if (hashAt !== -1) to.hash = raw.slice(hashAt);
  return to;
}