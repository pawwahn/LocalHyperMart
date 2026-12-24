import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { clearConsumedHandoff, consumeHandoffFromWindow } from '../../../../../shared/auth/sessionHandoff';
import { useAuth } from '@/shared/auth/AuthContext';
import type { PortalRole } from '@/shared/auth/session';
import { buildDeliverySession, portalRoleOptions, type LoginApiResponse } from '../api/authApi';
import { homePathForRole } from '../lib/portalRoles';

function asPortalRole(value: string | undefined, roles: string[]): PortalRole | null {
  const options = portalRoleOptions(roles);
  if (value && options.includes(value as PortalRole)) return value as PortalRole;
  return options[0] ?? null;
}

/** Same-login jump from the shopper app (or another hat) without re-typing the password. */
export function SessionHandoffPage() {
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const payload = consumeHandoffFromWindow();
    if (!payload) {
      setError('This role switch link expired. Sign in again.');
      return;
    }
    const role = asPortalRole(payload.portalRole, payload.roles);
    if (!role) {
      setError('This login has no hub, agent, driver, or technician role.');
      return;
    }
    const data: LoginApiResponse = {
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
      expiresIn: payload.expiresIn,
      userId: payload.userId,
      roles: payload.roles,
    };
    let cancelled = false;
    void buildDeliverySession(data, payload.phone, role)
      .then((session) => {
        if (cancelled) return;
        clearConsumedHandoff();
        setSession(session);
        navigate(homePathForRole(role), { replace: true });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not open this role.');
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, setSession]);

  if (!error) {
    return (
      <p style={styles.msg} role="status">
        Opening desk…
      </p>
    );
  }

  return (
    <div style={styles.wrap}>
      <p style={styles.msg}>{error}</p>
      <Link to="/login" style={styles.link}>
        Login
      </Link>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  wrap: { padding: '1.2rem 1rem', display: 'grid', gap: '0.6rem', justifyItems: 'start' },
  msg: { margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem', fontWeight: 600 },
  link: { color: 'var(--accent)', fontWeight: 800, textDecoration: 'none' },
};
