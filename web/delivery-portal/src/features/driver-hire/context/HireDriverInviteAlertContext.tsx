import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { fetchInvites, type DriverHireTrip } from '../api/driverHireDriverApi';
import { normalizeTripType, resolveRouteDisplay, tripTypeLabel } from '../lib/driverHireTripType';
import { DriverHireInviteDialog } from '../components/DriverHireInviteDialog';
import {
  ensureNotificationPermission,
  notifyAgentAssignment,
  startAssignmentAlertLoop,
  stopAssignmentAlertLoop,
  subscribeAssignmentAlertAudio,
  unlockAssignmentAlertAudio,
} from '@/features/agent/lib/assignmentAlertSound';

const POLL_MS = 8_000;

type HireDriverInviteAlertValue = {
  inviteAlertVersion: number;
  soundReady: boolean;
  enableSound: () => Promise<boolean>;
  /** Stop alert/dialog for an invite handled on the home screen (accept or decline). */
  dismissInvite: (orderId: string) => void;
};

const HireDriverInviteAlertContext = createContext<HireDriverInviteAlertValue | null>(null);

export function useHireDriverInviteAlert(): HireDriverInviteAlertValue {
  const ctx = useContext(HireDriverInviteAlertContext);
  if (!ctx) {
    return {
      inviteAlertVersion: 0,
      soundReady: false,
      enableSound: async () => false,
      dismissInvite: () => {},
    };
  }
  return ctx;
}

export function HireDriverInviteAlertProvider({ children }: { children: ReactNode }) {
  const { session, isAuthenticated } = useAuth();
  const isDriver = isAuthenticated && session?.portalRole === 'HIRE_DRIVER';
  const [inviteAlertVersion, setInviteAlertVersion] = useState(0);
  const [soundReady, setSoundReady] = useState(false);
  const [dialogTrip, setDialogTrip] = useState<DriverHireTrip | null>(null);
  const queue = useRef<DriverHireTrip[]>([]);
  const knownIds = useRef<Set<string>>(new Set());
  const seeded = useRef(false);

  const enableSound = useCallback(async () => {
    const ok = await unlockAssignmentAlertAudio();
    if (ok && dialogTrip) {
      startAssignmentAlertLoop(`New driver hire. ${dialogTrip.orderNumber}`);
    }
    return ok;
  }, [dialogTrip]);

  const showNext = useCallback(() => {
    const next = queue.current.shift() ?? null;
    setDialogTrip(next);
    if (next) {
      startAssignmentAlertLoop(`New driver hire request. ${next.orderNumber}`);
    } else {
      stopAssignmentAlertLoop();
    }
  }, []);

  const acknowledge = useCallback(() => {
    stopAssignmentAlertLoop();
    if (queue.current.length > 0) {
      showNext();
    } else {
      setDialogTrip(null);
    }
  }, [showNext]);

  const dismissInvite = useCallback(
    (orderId: string) => {
      queue.current = queue.current.filter((t) => t.id !== orderId);
      if (dialogTrip?.id !== orderId) return;
      stopAssignmentAlertLoop();
      if (queue.current.length > 0) {
        showNext();
      } else {
        setDialogTrip(null);
      }
    },
    [dialogTrip, showNext],
  );

  const fireNewInvites = useCallback(
    (rows: DriverHireTrip[]) => {
      if (rows.length === 0) return;
      setInviteAlertVersion((v) => v + 1);
      for (const row of rows) {
        const type = normalizeTripType(row.tripType);
        const prefix = type === 'ONE_WAY' ? `${tripTypeLabel(type)} — ` : '';
        notifyAgentAssignment(
          'KoyaKart — Hire driver',
          `${prefix}${row.orderNumber}: ${resolveRouteDisplay(row)}`,
        );
      }
      void ensureNotificationPermission();
      queue.current.push(...rows);
      if (!dialogTrip) {
        showNext();
      }
    },
    [dialogTrip, showNext],
  );

  useEffect(() => subscribeAssignmentAlertAudio(setSoundReady), []);

  useEffect(() => {
    if (!isDriver) {
      stopAssignmentAlertLoop();
      setDialogTrip(null);
      queue.current = [];
      knownIds.current = new Set();
      seeded.current = false;
    }
  }, [isDriver]);

  useEffect(() => {
    if (!isDriver || soundReady) return;
    const unlock = () => void unlockAssignmentAlertAudio();
    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('touchstart', unlock, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('touchstart', unlock);
    };
  }, [isDriver, soundReady]);

  useEffect(() => {
    if (!isDriver || !session?.accessToken) return;
    let cancelled = false;

    async function poll() {
      if (cancelled) return;
      try {
        const list = await fetchInvites(session!.accessToken);
        if (cancelled) return;
        const ids = new Set(list.map((r) => r.id));
        if (!seeded.current) {
          knownIds.current = ids;
          seeded.current = true;
          return;
        }
        const newcomers = list.filter((r) => !knownIds.current.has(r.id));
        knownIds.current = ids;
        if (newcomers.length > 0) {
          fireNewInvites(newcomers);
        }
      } catch {
        /* ignore transient errors */
      }
    }

    void poll();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isDriver, session?.accessToken, fireNewInvites]);

  const value: HireDriverInviteAlertValue = {
    inviteAlertVersion,
    soundReady,
    enableSound,
    dismissInvite,
  };

  return (
    <HireDriverInviteAlertContext.Provider value={value}>
      {children}
      <DriverHireInviteDialog
        open={dialogTrip != null}
        orderNumber={dialogTrip?.orderNumber ?? ''}
        routeHint={dialogTrip ? resolveRouteDisplay(dialogTrip) : undefined}
        oneSideTrip={dialogTrip ? normalizeTripType(dialogTrip.tripType) === 'ONE_WAY' : false}
        tripTypeLabel={
          dialogTrip
            ? dialogTrip.tripTypeLabel ?? tripTypeLabel(normalizeTripType(dialogTrip.tripType))
            : undefined
        }
        soundReady={soundReady}
        onEnableSound={() => void enableSound()}
        onAcknowledge={acknowledge}
      />
    </HireDriverInviteAlertContext.Provider>
  );
}