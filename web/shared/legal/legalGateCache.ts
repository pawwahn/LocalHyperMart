import { fetchPublicLegal } from './legalApi';
import { fetchLegalUserProfile, needsLegalAcceptance, type LegalUserProfile } from './legalUserApi';

export type LegalGateSnapshot = {
  token: string;
  profile: LegalUserProfile;
  currentLegalVersion: number;
};

let memoryCache: LegalGateSnapshot | null = null;
let warmInflight: { token: string; promise: Promise<LegalGateSnapshot | null> } | null = null;

export function clearLegalGateCache() {
  memoryCache = null;
}

export function peekLegalGateCache(token: string): LegalGateSnapshot | null {
  if (!token.trim() || !memoryCache || memoryCache.token !== token) {
    return null;
  }
  return memoryCache;
}

export function legalGateAllowsApp(token: string): boolean {
  const snap = peekLegalGateCache(token);
  if (!snap) return false;
  return !needsLegalAcceptance(snap.profile, snap.currentLegalVersion);
}

export async function warmLegalGate(token: string): Promise<LegalGateSnapshot | null> {
  if (!token.trim()) return null;
  if (warmInflight?.token === token) {
    return warmInflight.promise;
  }
  const promise = (async () => {
    try {
      const [pub, profile] = await Promise.all([fetchPublicLegal(), fetchLegalUserProfile(token)]);
      const currentLegalVersion = pub.legalVersion > 0 ? pub.legalVersion : 1;
      const snap: LegalGateSnapshot = { token, profile, currentLegalVersion };
      memoryCache = snap;
      return snap;
    } catch {
      return peekLegalGateCache(token);
    }
  })();
  warmInflight = { token, promise };
  try {
    return await promise;
  } finally {
    if (warmInflight?.promise === promise) {
      warmInflight = null;
    }
  }
}

export function rememberLegalGate(token: string, profile: LegalUserProfile, currentLegalVersion: number) {
  if (!token.trim()) return;
  memoryCache = {
    token,
    profile,
    currentLegalVersion: currentLegalVersion > 0 ? currentLegalVersion : 1,
  };
}