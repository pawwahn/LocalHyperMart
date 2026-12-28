import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError } from '@/shared/api/http';
import { Banner, Button, Card, TextField } from '@/shared/ui';
import { homePathForRole } from '@/features/auth/lib/portalRoles';
import { deleteMyAccount } from '../api/privacyApi';

export function AccountPrivacyPage() {
  const { session, logout } = useAuth();
  const homeTo = session?.portalRole ? homePathForRole(session.portalRole) : '/';
  const [password, setPassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onDelete() {
    if (!session?.accessToken || !confirmDelete) return;
    if (!password) {
      setError('Enter your password to delete the account');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteMyAccount(session.accessToken, password);
      logout();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not delete account');
      setBusy(false);
    }
  }

  return (
    <PortalShell title="Privacy & account" backTo={homeTo} backLabel="Back to home">
      <Card padding="sm" elevated style={styles.card}>
        <p style={styles.hint}>
          Deleting disables login and clears your name, phone, and email on the account. Trip and payout records stay
          for tax and settlement. See the <Link to="/legal/privacy">privacy policy</Link>.
        </p>
        {error ? <Banner tone="danger">{error}</Banner> : null}
        <div style={styles.row}>
          <TextField
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            style={styles.input}
          />
          <label style={styles.check}>
            <input type="checkbox" checked={confirmDelete} onChange={(e) => setConfirmDelete(e.target.checked)} />
            <span>I understand this cannot be undone</span>
          </label>
        </div>
        <Button size="sm" disabled={busy || !confirmDelete} onClick={() => void onDelete()}>
          {busy ? 'Deleting…' : 'Delete account'}
        </Button>
      </Card>
    </PortalShell>
  );
}

const styles: Record<string, CSSProperties> = {
  card: { display: 'grid', gap: '0.5rem', maxWidth: 520 },
  hint: { margin: 0, color: 'var(--text-muted)', fontSize: '0.78rem', lineHeight: 1.35 },
  row: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.5rem', alignItems: 'end' },
  input: { padding: '0.45rem 0.65rem', fontSize: '0.9rem' },
  check: { display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', fontWeight: 650, minHeight: 44 },
};
