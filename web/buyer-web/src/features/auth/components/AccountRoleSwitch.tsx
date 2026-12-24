import { useEffect, useState, type CSSProperties } from 'react';
import { isNativeApp } from '@hlm-native';
import { SWITCH_ROLE_LABEL, switchableRoles, type SwitchableRole } from '../../../../../shared/auth/sessionHandoff';
import { useAuth } from '@/shared/auth/AuthContext';
import { fetchMyProfile } from '../api/userApi';
import { navigateToSwitchRole, sameRoleList } from '../lib/accountRoles';

type Props = {
  /** Shop home header — short labels, no extra chrome. */
  compact?: boolean;
};

export function AccountRoleSwitch({ compact = false }: Props) {
  const { session, setSession } = useAuth();
  const [roles, setRoles] = useState<string[]>(session?.roles ?? []);

  const token = session?.accessToken;
  useEffect(() => {
    if (!token || !session) {
      setRoles([]);
      return;
    }
    setRoles(session.roles ?? []);
    let cancelled = false;
    void fetchMyProfile(token)
      .then((profile) => {
        if (cancelled) return;
        const nextRoles = profile.roles ?? [];
        setRoles(nextRoles);
        const nextPhone = profile.phone?.trim();
        const rolesChanged = !sameRoleList(session.roles ?? [], nextRoles);
        const phoneChanged = Boolean(nextPhone && nextPhone !== session.phone);
        if (rolesChanged || phoneChanged) {
          setSession({
            ...session,
            roles: nextRoles,
            phone: nextPhone || session.phone,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Refresh hats when the login token changes, not on every session patch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, setSession]);

  if (!session || isNativeApp()) return null;
  const hats = switchableRoles(roles);
  const options = hats.includes('BUYER') ? hats : (['BUYER', ...hats] as SwitchableRole[]);
  if (options.length < 2) return null;

  return (
    <select
      aria-label="Switch role"
      title="Switch role"
      value="BUYER"
      onChange={(e) => {
        const next = e.target.value as SwitchableRole;
        e.target.value = 'BUYER';
        if (next === 'BUYER') return;
        navigateToSwitchRole(session, next);
      }}
      style={compact ? styles.compact : styles.select}
    >
      {options.map((role) => (
        <option key={role} value={role}>
          {SWITCH_ROLE_LABEL[role]}
        </option>
      ))}
    </select>
  );
}

const styles: Record<string, CSSProperties> = {
  compact: {
    maxWidth: '5.4rem',
    height: 32,
    padding: '0 0.3rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg-muted)',
    color: 'var(--text)',
    fontSize: '0.66rem',
    fontWeight: 800,
    letterSpacing: '-0.01em',
    cursor: 'pointer',
    flexShrink: 0,
  },
  select: {
    maxWidth: '7.5rem',
    height: 36,
    padding: '0 0.45rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '0.72rem',
    fontWeight: 700,
    cursor: 'pointer',
  },
};
