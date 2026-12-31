import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { usePlatformAdminAccess } from '@/shared/auth/usePlatformAdminAccess';
import { ConfigWriteBanner } from '@/shared/auth/ConfigWriteBanner';
import { ApiError } from '@/shared/api/http';
import { Banner, ConfirmDialog, LoadingBlock } from '@/shared/ui';
import { getPlatformSettings } from '@/features/settings/api/settingsApi';
import {
  getTown,
  updateTownStatus,
  type TownDetailDto,
  type TownVm,
} from '../api/townsApi';
import { TownSettingsDialog } from '../components/TownSettingsDialog';

function townVmFromDetail(detail: TownDetailDto): TownVm {
  return {
    id: detail.id,
    displayName: detail.displayName,
    townCode: detail.townCode,
    state: detail.state,
    stateCode: detail.stateCode,
    country: detail.country,
    countryCode: detail.countryCode,
    status: detail.status,
    acceptingOrders: detail.acceptingOrders,
  };
}

export function TownSettingsPage() {
  const { townId = '' } = useParams();
  const navigate = useNavigate();
  const { session } = useAuth();
  const { canWriteConfig } = usePlatformAdminAccess();
  const token = session?.accessToken ?? '';

  const [town, setTown] = useState<TownVm | null>(null);
  const [platformDeliveryFee, setPlatformDeliveryFee] = useState(40);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<{ town: TownVm; next: 'ENABLED' | 'DISABLED' } | null>(null);

  const reload = useCallback(async () => {
    if (!token || !townId) {
      setTown(null);
      setLoading(false);
      setError(!townId ? 'Missing town' : 'Sign in required');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [detail, platform] = await Promise.all([
        getTown(token, townId),
        getPlatformSettings(token).catch(() => null),
      ]);
      setTown(townVmFromDetail(detail));
      if (platform) setPlatformDeliveryFee(platform.deliveryFee);
    } catch (err) {
      setTown(null);
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to load town');
    } finally {
      setLoading(false);
    }
  }, [token, townId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function applyStatus(target: TownVm, next: 'ENABLED' | 'DISABLED') {
    setBusyId(target.id);
    setError(null);
    setNotice(null);
    try {
      const saved = await updateTownStatus(
        token,
        target.id,
        next,
        next === 'DISABLED' ? 'Paused by super admin' : 'Resumed by super admin',
      );
      setTown(townVmFromDetail(saved));
      setNotice(`${target.displayName} ${next === 'ENABLED' ? 'enabled' : 'disabled'}`);
      setPendingStatus(null);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setBusyId(null);
    }
  }

  function closeToTowns(message?: string) {
    navigate('/towns', message ? { state: { notice: message } } : undefined);
  }

  return (
    <PortalShell
      title="Town settings"
      subtitle={town?.displayName}
      onRefresh={() => void reload()}
    >
      <Link to="/towns" style={styles.back}>
        ← Towns
      </Link>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}
      <ConfigWriteBanner noun="town settings" />

      {loading && !town ? <LoadingBlock variant="panel" /> : null}

      {town && token ? (
        <TownSettingsDialog
          embedded
          town={town}
          token={token}
          platformDeliveryFee={platformDeliveryFee}
          readOnly={!canWriteConfig}
          onClose={() => closeToTowns()}
          onSaved={(message) => {
            setNotice(message);
            setError(null);
          }}
          onRequestTownStatus={(next) => setPendingStatus({ town, next })}
          onTownUpdated={(updated) => setTown(updated)}
          townStatusBusy={busyId === town.id}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingStatus)}
        title={
          pendingStatus?.next === 'ENABLED'
            ? `Enable ${pendingStatus.town.displayName}?`
            : `Disable ${pendingStatus?.town.displayName}?`
        }
        description={
          pendingStatus?.next === 'ENABLED'
            ? 'Buyers and vendors in this town can take orders again.'
            : 'Buyers and vendors in this town will stop until you enable it again.'
        }
        confirmLabel={pendingStatus?.next === 'ENABLED' ? 'Enable town' : 'Disable town'}
        cancelLabel="Cancel"
        danger={pendingStatus?.next === 'DISABLED'}
        busy={Boolean(busyId)}
        onConfirm={() => {
          if (pendingStatus) void applyStatus(pendingStatus.town, pendingStatus.next);
        }}
        onClose={() => {
          if (!busyId) setPendingStatus(null);
        }}
      />
    </PortalShell>
  );
}

const styles: Record<string, CSSProperties> = {
  back: {
    fontSize: '0.82rem',
    fontWeight: 700,
    color: 'var(--accent)',
    textDecoration: 'none',
    width: 'fit-content',
  },
  muted: { margin: 0, color: 'var(--text-muted)' },
};