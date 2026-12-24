import { describe, expect, it } from 'vitest';
import {
  displayAccountPhone,
  encodeSessionHandoff,
  readHandoffFromHash,
  sessionHandoffUrl,
  siblingPortalOrigin,
  switchableRoles,
} from '../../../../../shared/auth/sessionHandoff';

describe('sessionHandoff', () => {
  it('lists shop + hub when the account holds both', () => {
    expect(switchableRoles(['BUYER', 'HUB_ADMIN'])).toEqual(['BUYER', 'HUB_ADMIN']);
  });

  it('collapses admin hats to one Admin option', () => {
    expect(switchableRoles(['BUYER', 'SUPER_ADMIN', 'APP_ADMIN_WRITE'])).toEqual(['BUYER', 'SUPER_ADMIN']);
  });

  it('maps local ports and hosted prefixes', () => {
    expect(
      siblingPortalOrigin('delivery', {
        protocol: 'http:',
        hostname: 'localhost',
        origin: 'http://localhost:5175',
      }),
    ).toBe('http://localhost:5174');
    expect(
      siblingPortalOrigin('delivery', {
        protocol: 'https:',
        hostname: 'qa.koyakart.com',
        origin: 'https://qa.koyakart.com',
      }),
    ).toBe('https://qa.koyakart.com/hub');
  });

  it('round-trips tokens in the hash and strips +91', () => {
    const payload = {
      accessToken: 'tok',
      refreshToken: 'ref',
      expiresIn: 3600,
      userId: 'u1',
      roles: ['BUYER', 'HUB_ADMIN'],
      phone: '9876511111',
      portalRole: 'HUB_ADMIN',
    };
    const url = sessionHandoffUrl('delivery', payload, {
      protocol: 'http:',
      hostname: 'localhost',
      origin: 'http://localhost:5175',
    });
    expect(url.startsWith('http://localhost:5174/handoff#h=')).toBe(true);
    const hash = url.slice(url.indexOf('#'));
    expect(readHandoffFromHash(hash)).toEqual(payload);
    expect(decodeSessionRoundtrip(payload.phone)).toBe('9876511111');
    expect(displayAccountPhone('+91 98765 11111')).toBe('9876511111');
  });
});

function decodeSessionRoundtrip(phone: string): string {
  const encoded = encodeSessionHandoff({
    accessToken: 'a',
    refreshToken: 'b',
    expiresIn: 1,
    userId: 'u',
    roles: [],
    phone,
  });
  return readHandoffFromHash(`#h=${encoded}`)?.phone ?? '';
}
