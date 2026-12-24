import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { clearConsumedHandoff, consumeHandoffFromWindow } from '../../../../../shared/auth/sessionHandoff';
import { useAuth } from '@/shared/auth/AuthContext';
import { completeAdminSession } from '../api/authApi';

/** Same-login jump from shopper/hub without re-typing the password. */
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
    let cancelled = false;
    void completeAdminSession(payload, payload.phone)
      .then((session) => {
        if (cancelled) return;
        clearConsumedHandoff();
        setSession(session);
        navigate('/dashboard', { replace: true });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not open admin.');
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, setSession]);

  if (!error) {
    return (
      <p style={styles.msg} role="status">
        Opening admin…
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
