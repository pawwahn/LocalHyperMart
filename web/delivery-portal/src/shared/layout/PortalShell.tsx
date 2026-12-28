import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrandMark } from '@hlm-brand';
import { isNativeApp } from '@hlm-native';
import { HeaderIconButton, ThemePicker } from '@hlm-theme';
import { switchPortalRole } from '@/features/auth/api/authApi';
import { homePathForRole } from '@/features/auth/lib/portalRoles';
import {
  SWITCH_ROLE_LABEL,
  handoffPayloadFromSession,
  portalForSwitchRole,
  sessionHandoffUrl,
  switchableRoles,
  type SwitchableRole,
} from '../../../../shared/auth/sessionHandoff';
import { useAuth } from '@/shared/auth/AuthContext';
import type { PortalRole } from '@/shared/auth/session';
import { useIsMobile } from '@/shared/hooks/useIsMobile';
import { resolveTownDisplayName } from '@/features/towns/api/townsApi';

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onRefresh?: () => void;
  /** Navigate back to home or parent screen (shows ← in header). */
  backTo?: string;
  backLabel?: string;
  /** Fixed bottom tab bar (Desk / Reports, agent tabs, etc.) */
  footerNav?: ReactNode;
  /** Tighter header for ride/ops screens (agent). */
  dense?: boolean;
};

/** Short place for one-line mobile chrome (drop long state suffix). */
function shortPlace(place: string | null | undefined): string | null {
  if (!place) return null;
  const cleaned = place.replace(/,\s*Andhra Pradesh$/i, '').trim();
  return cleaned || place;
}

/** All-caps legal names from KYC → title case for the header. */
function formatPersonName(raw: string): string {
  const t = raw.trim();
  if (!t) return t;
  if (t === t.toUpperCase() && /[A-Z]/.test(t)) {
    return t
      .toLowerCase()
      .replace(/(^|[\s'-])(\w)/g, (_, sep, ch: string) => `${sep}${ch.toUpperCase()}`);
  }
  return t;
}

export function PortalShell({
  title,
  subtitle,
  children,
  onRefresh,
  backTo,
  backLabel = 'Back',
  footerNav,
  dense = false,
}: Props) {
  const { session, setSession, logout } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [townName, setTownName] = useState<string | null>(session?.townName ?? null);
  const roleLabel =
    session?.portalRole === 'DELIVERY_AGENT'
      ? 'Agent'
      : session?.portalRole === 'HUB_ADMIN'
        ? 'Hub admin'
        : session?.portalRole === 'HIRE_DRIVER'
          ? 'Hire driver'
          : session?.portalRole === 'SERVICE_TECHNICIAN'
            ? 'Technician'
            : 'Delivery';

  const townId = session?.townId;
  const sessionTownName = session?.townName;

  useEffect(() => {
    if (sessionTownName) {
      setTownName(sessionTownName);
      return;
    }
    if (!townId) return;
    let cancelled = false;
    void resolveTownDisplayName(townId)
      .then((name) => {
        if (cancelled || !name) return;
        setTownName(name);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [townId, sessionTownName]);

  const placeLabel = townName || session?.hubName || null;
  const placeShort = shortPlace(placeLabel);
  const phone = session?.phone ?? '—';
  const agentName = session?.agentName?.trim();
  const personName = agentName ? formatPersonName(agentName) : null;
  const isAgent = session?.portalRole === 'DELIVERY_AGENT';
  const isHireDriver = session?.portalRole === 'HIRE_DRIVER';

  const titleNorm = title.trim().toLowerCase();
  const nameAlreadyInTitle =
    Boolean(personName) && titleNorm === personName!.toLowerCase();

  const showPersonInMeta = (isAgent || isHireDriver) && personName && !nameAlreadyInTitle;
  const identityParts = [showPersonInMeta ? personName : null, placeLabel, phone].filter(Boolean);
  const identityTitle = identityParts.join(' · ');

  const identityText = identityTitle.toLowerCase();
  const subtitleTrimmed = subtitle?.trim() || '';
  const showSubtitle =
    Boolean(subtitleTrimmed) &&
    subtitleTrimmed.toLowerCase() !== (session?.hubName ?? '').toLowerCase() &&
    subtitleTrimmed.toLowerCase() !== (townName ?? '').toLowerCase() &&
    !identityText.includes(subtitleTrimmed.toLowerCase());

  // Phone: always use compact sticky app bar (saves a lot of vertical space).
  const compactMobile = isMobile;

  const hats = session ? switchableRoles(session.roles) : [];
  const switchHats = isNativeApp()
    ? hats.filter(
        (h) =>
          h === 'HUB_ADMIN' ||
          h === 'DELIVERY_AGENT' ||
          h === 'HIRE_DRIVER' ||
          h === 'SERVICE_TECHNICIAN',
      )
    : hats;
  const roleSwitch =
    session && switchHats.length > 1 ? (
      <PortalRoleSwitch
        value={session.portalRole}
        options={switchHats}
        onChange={(role) => {
          if (role === session.portalRole) return;
          if (
            role === 'HUB_ADMIN' ||
            role === 'DELIVERY_AGENT' ||
            role === 'HIRE_DRIVER' ||
            role === 'SERVICE_TECHNICIAN'
          ) {
            void switchPortalRole(session, role).then((next) => {
              setSession(next);
              navigate(homePathForRole(role), { replace: true });
            });
            return;
          }
          window.location.assign(
            sessionHandoffUrl(
              portalForSwitchRole(role),
              handoffPayloadFromSession(session),
              window.location,
            ),
          );
        }}
      />
    ) : null;

  return (
    <div
      style={{
        ...styles.page,
        ...(compactMobile
          ? styles.pageDenseMobile
          : dense
            ? styles.pageDense
            : null),
        paddingBottom: footerNav
          ? 'calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px) + 1.25rem)'
          : '2rem',
        maxWidth: isMobile ? '100%' : 'var(--shell-max)',
      }}
    >
      {compactMobile ? (
        <header style={styles.appBar}>
          <div style={styles.appBarTop}>
            {backTo ? (
              <HeaderIconButton label={backLabel} onClick={() => navigate(backTo)}>
                ←
              </HeaderIconButton>
            ) : null}
            <div style={styles.appBarTitleBlock}>
              <BrandMark variant="compact" fallbackName="KoyaKart" />
              <h1 style={styles.appBarTitle}>{nameAlreadyInTitle && personName ? personName : title}</h1>
            </div>
            <div style={styles.appBarActions}>
              {roleSwitch}
              <ThemePicker />
              {onRefresh ? (
                <HeaderIconButton label="Refresh" onClick={onRefresh}>
                  ↻
                </HeaderIconButton>
              ) : null}
              {!backTo ? (
                <HeaderIconButton label="Privacy and account" onClick={() => navigate('/account')}>
                  ⓘ
                </HeaderIconButton>
              ) : null}
              <HeaderIconButton label="Sign out" onClick={logout}>
                ⎋
              </HeaderIconButton>
            </div>
          </div>
          <p style={styles.appBarMeta} title={identityTitle}>
            {showPersonInMeta ? (
              <span style={styles.identityRoleMobile}>{personName}</span>
            ) : (
              <span style={styles.identityRoleMobile}>{roleLabel}</span>
            )}
            {placeShort ? <span> · {placeShort}</span> : null}
            <span> · {phone}</span>
          </p>
          {showSubtitle ? (
            <p style={styles.appBarFlow} title={subtitleTrimmed}>
              {subtitleTrimmed}
            </p>
          ) : null}
        </header>
      ) : (
        <header style={dense ? styles.headerDense : styles.header}>
          <div style={styles.headerText}>
            {backTo ? (
              <button type="button" style={styles.backLink} onClick={() => navigate(backTo)}>
                ← {backLabel}
              </button>
            ) : null}
            <BrandMark variant="compact" subtitle="Delivery" fallbackName="KoyaKart" />
            <h1 style={dense ? styles.titleDense : styles.title}>
              {nameAlreadyInTitle && personName ? personName : title}
            </h1>
            <p style={dense ? styles.identityMeta : styles.sub} title={identityTitle}>
              {showPersonInMeta ? (
                <span style={dense ? styles.identityRoleDense : styles.identityRole}>{personName}</span>
              ) : (
                <span style={dense ? styles.identityRoleDense : styles.identityRole}>{roleLabel}</span>
              )}
              {placeLabel ? <span style={styles.identitySep}>·</span> : null}
              {placeLabel ? <span>{placeShort || placeLabel}</span> : null}
              <span style={styles.identitySep}>·</span>
              <span style={styles.identityPhone}>{phone}</span>
            </p>
            {showSubtitle ? (
              <p style={dense ? styles.flowChip : styles.context} title={subtitleTrimmed}>
                {subtitleTrimmed}
              </p>
            ) : null}
          </div>
          <div style={styles.actions}>
            {roleSwitch}
            <ThemePicker />
            {onRefresh ? (
              <HeaderIconButton label="Refresh" onClick={onRefresh}>
                ↻
              </HeaderIconButton>
            ) : null}
            {!backTo ? (
              <HeaderIconButton label="Privacy and account" onClick={() => navigate('/account')}>
                ⓘ
              </HeaderIconButton>
            ) : null}
            <HeaderIconButton label="Sign out" onClick={logout}>
              ⎋
            </HeaderIconButton>
          </div>
        </header>
      )}
      <main style={compactMobile || dense ? styles.mainDense : styles.main}>{children}</main>
      {footerNav}
    </div>
  );
}

function PortalRoleSwitch({
  value,
  options,
  onChange,
}: {
  value: PortalRole;
  options: SwitchableRole[];
  onChange: (role: SwitchableRole) => void;
}) {
  return (
    <select
      aria-label="Switch role"
      title="Switch role"
      value={value}
      onChange={(e) => onChange(e.target.value as SwitchableRole)}
      style={styles.roleSwitch}
    >
      {options.map((r) => (
        <option key={r} value={r}>
          {SWITCH_ROLE_LABEL[r]}
        </option>
      ))}
    </select>
  );
}

const styles: Record<string, CSSProperties> = {
  backLink: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.25rem',
    margin: '0 0 0.35rem',
    padding: 0,
    border: 'none',
    background: 'transparent',
    color: 'var(--accent)',
    fontSize: '0.82rem',
    fontWeight: 750,
    cursor: 'pointer',
    font: 'inherit',
  },
  roleSwitch: {
    maxWidth: '7.5rem',
    padding: '0.35rem 0.45rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    fontSize: '0.72rem',
    fontWeight: 700,
    color: 'var(--text)',
  },
  page: {
    width: '100%',
    maxWidth: '100%',
    margin: '0 auto',
    padding: '0.75rem clamp(0.45rem, 1.2vw, 0.85rem) 0',
    display: 'grid',
    gap: '0.85rem',
    minHeight: '100dvh',
    alignContent: 'start',
  },
  pageDense: {
    padding: '0.65rem 0.75rem 0',
    gap: '0.55rem',
  },
  pageDenseMobile: {
    paddingTop: 0,
    paddingRight: 0,
    paddingLeft: 0,
    gap: 0,
  },
  appBar: {
    position: 'sticky',
    top: 0,
    zIndex: 40,
    background: 'var(--bg-elevated)',
    borderBottom: '1px solid var(--border)',
    padding: '0.45rem 0.75rem 0.55rem',
    paddingTop: 'max(0.45rem, env(safe-area-inset-top, 0px))',
    display: 'grid',
    gap: '0.2rem',
    boxShadow: '0 1px 0 rgba(15, 23, 42, 0.03)',
  },
  appBarTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
  },
  appBarTitleBlock: {
    minWidth: 0,
    flex: 1,
  },
  appBarBrand: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '0.65rem',
    fontWeight: 800,
    color: 'var(--brand, var(--accent, #009111))',
    letterSpacing: '0.02em',
    lineHeight: 1.1,
  },
  appBarTitle: {
    margin: '0.05rem 0 0',
    fontFamily: 'var(--font-display)',
    fontSize: '1.2rem',
    fontWeight: 800,
    letterSpacing: '-0.02em',
    lineHeight: 1.15,
  },
  appBarActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.2rem',
    flexShrink: 0,
  },
  appBarMeta: {
    margin: 0,
    color: 'var(--text-muted)',
    fontSize: '0.72rem',
    fontWeight: 650,
    lineHeight: 1.25,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  appBarFlow: {
    margin: '0.15rem 0 0',
    color: 'var(--text-muted)',
    fontSize: '0.68rem',
    fontWeight: 650,
    lineHeight: 1.25,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '0.75rem',
    flexWrap: 'wrap',
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-xl)',
    padding: '0.85rem 1rem',
    boxShadow: 'var(--shadow-card)',
    position: 'relative',
    zIndex: 30,
    overflow: 'visible',
  },
  headerMobile: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '0.65rem',
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 16,
    padding: '0.75rem 0.85rem',
    boxShadow: 'var(--shadow-card)',
    position: 'sticky',
    top: 0,
    zIndex: 30,
    overflow: 'visible',
  },
  headerDense: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '0.5rem',
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 14,
    padding: '0.55rem 0.7rem',
    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
    position: 'relative',
    zIndex: 30,
  },
  headerText: { minWidth: 0, flex: 1 },
  brand: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '0.82rem',
    fontWeight: 800,
    color: 'var(--accent)',
  },
  brandDense: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '0.7rem',
    fontWeight: 800,
    color: 'var(--accent)',
    letterSpacing: '0.01em',
  },
  title: {
    margin: '0.15rem 0 0',
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(1.35rem, 3vw, 1.7rem)',
    fontWeight: 800,
    letterSpacing: '-0.02em',
    lineHeight: 1.15,
  },
  titleMobile: {
    margin: '0.1rem 0 0',
    fontFamily: 'var(--font-display)',
    fontSize: '1.28rem',
    fontWeight: 800,
    letterSpacing: '-0.02em',
    lineHeight: 1.15,
  },
  titleDense: {
    margin: '0.05rem 0 0',
    fontFamily: 'var(--font-display)',
    fontSize: '1.15rem',
    fontWeight: 800,
    letterSpacing: '-0.02em',
    lineHeight: 1.15,
  },
  sub: { margin: '0.2rem 0 0', color: 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 600 },
  subDense: {
    margin: '0.1rem 0 0',
    color: 'var(--text-muted)',
    fontSize: '0.72rem',
    fontWeight: 600,
    lineHeight: 1.25,
  },
  identityMeta: {
    margin: '0.28rem 0 0',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.2rem 0.35rem',
    color: 'var(--text-muted)',
    fontSize: '0.78rem',
    fontWeight: 600,
    lineHeight: 1.3,
  },
  identitySep: { color: 'var(--border)', fontWeight: 500, userSelect: 'none' },
  identityPhone: { fontVariantNumeric: 'tabular-nums', letterSpacing: '0.02em' },
  identityRole: {
    color: 'var(--accent)',
    fontWeight: 800,
    fontSize: '0.94rem',
    letterSpacing: '-0.01em',
  },
  identityRoleDense: {
    color: 'var(--accent)',
    fontWeight: 800,
    fontSize: '0.82rem',
    letterSpacing: '-0.01em',
  },
  identityRoleMobile: {
    color: 'var(--accent)',
    fontWeight: 800,
    fontSize: '0.8rem',
    letterSpacing: '-0.01em',
  },
  context: { margin: '0.1rem 0 0', color: 'var(--text-muted)', fontSize: '0.78rem' },
  flowChip: {
    margin: '0.35rem 0 0',
    display: 'inline-block',
    maxWidth: '100%',
    padding: '0.28rem 0.55rem',
    borderRadius: 8,
    background: 'color-mix(in srgb, var(--accent) 10%, transparent)',
    color: 'var(--text)',
    fontSize: '0.68rem',
    fontWeight: 700,
    lineHeight: 1.3,
    letterSpacing: '0.01em',
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
    flexShrink: 0,
    alignSelf: 'flex-start',
  },
  main: {
    display: 'grid',
    gap: '0.75rem',
    width: '100%',
    minWidth: 0,
    alignContent: 'start',
    alignItems: 'stretch',
  },
  mainDense: {
    display: 'grid',
    gap: '0.55rem',
    width: '100%',
    minWidth: 0,
    alignContent: 'start',
    alignItems: 'stretch',
    padding: '0.65rem 0.75rem 0',
  },
};
