import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { clearConsumedHandoff, consumeHandoffFromWindow } from '../../../../../shared/auth/sessionHandoff';
import { useAuth } from '@/shared/auth/AuthContext';
import { loadTownPreference } from '@/shared/town/townPreference';

/** Accepts a same-login jump from hub/vendor/admin without typing the password again. */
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
    const townId = loadTownPreference()?.townId ?? '';
    setSession({
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
      expiresIn: payload.expiresIn,
      userId: payload.userId,
      roles: payload.roles,
      phone: payload.phone,
      townId,
    });
    navigate('/shop', { replace: true });
    const t = window.setTimeout(() => clearConsumedHandoff(), 1500);
    return () => window.clearTimeout(t);
  }, [navigate, setSession]);

  if (!error) {
    return (
      <p style={styles.msg} role="status">
        Opening shop…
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
