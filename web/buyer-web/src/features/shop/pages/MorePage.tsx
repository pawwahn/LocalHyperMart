import type { CSSProperties } from 'react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ThemePicker } from '@hlm-theme';
import { displayAccountPhone } from '../../../../../shared/auth/sessionHandoff';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { useShop } from '../hooks/useShop';
import { useBuyerAlerts } from '../hooks/useBuyerAlerts';

export function MorePage() {
  const { session, logout } = useAuth();
  const { cart } = useShop();
  const { unreadCount } = useBuyerAlerts();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const signOutPhone = displayAccountPhone(session?.phone);
  const signOutLabel = signOutPhone ? `Sign out (${signOutPhone})` : 'Sign out';

  const rows = useMemo(() => {
    const links = [
      { key: 'orders', to: '/orders' as const, label: 'Orders', hint: 'All service orders' },
      { key: 'addresses', to: '/addresses' as const, label: 'Saved addresses', hint: 'Edit or delete delivery addresses' },
      {
        key: 'alerts',
        to: '/alerts' as const,
        label: unreadCount > 0 ? `Alerts (${unreadCount} new)` : 'Alerts',
        hint: 'Order updates — all services',
      },
      { key: 'wallet', to: '/wallet' as const, label: 'Wallet', hint: 'Store credit' },
      { key: 'spend', to: '/spend' as const, label: 'My spend', hint: 'Orders, COD vs online, monthly total' },
      { key: 'membership', to: '/membership' as const, label: 'Free delivery plans', hint: '3 / 6 / 12 months · buy here' },
      { key: 'invite', to: '/invite' as const, label: 'Invite friends', hint: 'Share code · earn wallet on deliveries' },
      { key: 'legal', to: '/legal/terms' as const, label: 'Terms & policies', hint: 'Wallet, membership, claims, refunds' },
      { key: 'privacy', to: '/privacy' as const, label: 'Privacy & data', hint: 'Marketing, delete account, open source' },
    ];
    return links;
  }, [unreadCount]);

  return (
    <PortalShell
      title="More"
      showDeliveryBanner={false}
      cartCount={cart?.itemCount ?? 0}
      cartTotalLabel={cart?.payableLabel}
    >
      <div className="hlm-more-list">
        {rows.map((row) => (
          <Link key={row.key} to={row.to} className="hlm-more-row">
            <span>
              <strong className="hlm-more-row__title">{row.label}</strong>
              <span className="hlm-more-row__hint">{row.hint}</span>
            </span>
            <span className="hlm-more-row__chev" aria-hidden>
              ›
            </span>
          </Link>
        ))}
        <div className="hlm-more-row" style={styles.themeRow}>
          <span>
            <strong className="hlm-more-row__title">Theme</strong>
            <span className="hlm-more-row__hint">Dark / light & color</span>
          </span>
          <ThemePicker compact />
        </div>
        {session ? (
          <button
            type="button"
            style={styles.signOut}
            disabled={signingOut}
            onClick={() => {
              setSigningOut(true);
              logout();
              navigate('/shop');
            }}
          >
            {signOutLabel}
          </button>
        ) : (
          <Link to="/login" style={styles.login}>
            Login
          </Link>
        )}
      </div>
    </PortalShell>
  );
}

const styles: Record<string, CSSProperties> = {
  themeRow: { cursor: 'default' },
  signOut: {
    marginTop: '0.35rem',
    minHeight: 44,
    border: 'none',
    borderRadius: 14,
    background: 'var(--bg-muted)',
    color: 'var(--text)',
    fontWeight: 800,
    cursor: 'pointer',
  },
  login: {
    marginTop: '0.35rem',
    minHeight: 44,
    display: 'grid',
    placeItems: 'center',
    borderRadius: 14,
    background: 'var(--accent)',
    color: '#fff',
    fontWeight: 800,
    textDecoration: 'none',
  },
};
