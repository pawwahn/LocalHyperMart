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
import {
  categoryLabel,
  fetchTechInvites,
  payIfAccept,
  slotDateLabel,
  slotTimeLabel,
  type HomeServiceJob,
} from '../api/technicianApi';
import { TechnicianInviteDialog } from '../components/TechnicianInviteDialog';
import {
  ensureNotificationPermission,
  notifyAgentAssignment,
  startAssignmentAlertLoop,
  stopAssignmentAlertLoop,
  subscribeAssignmentAlertAudio,
  unlockAssignmentAlertAudio,
} from '@/features/agent/lib/assignmentAlertSound';

const POLL_MS = 8_000;

type Value = {
  inviteAlertVersion: number;
  soundReady: boolean;
  enableSound: () => Promise<boolean>;
};

const Ctx = createContext<Value | null>(null);

export function useTechnicianInviteAlert(): Value {
  return ctxValue(useContext(Ctx));
}

function ctxValue(ctx: Value | null): Value {
  return ctx ?? { inviteAlertVersion: 0, soundReady: false, enableSound: async () => false };
}

export function TechnicianInviteAlertProvider({ children }: { children: ReactNode }) {
  const { session, isAuthenticated } = useAuth();
  const isTech = isAuthenticated && session?.portalRole === 'SERVICE_TECHNICIAN';
  const [inviteAlertVersion, setInviteAlertVersion] = useState(0);
  const [soundReady, setSoundReady] = useState(false);
  const [dialogJob, setDialogJob] = useState<HomeServiceJob | null>(null);
  const queue = useRef<HomeServiceJob[]>([]);
  const knownIds = useRef<Set<string>>(new Set());
  const seeded = useRef(false);

  const enableSound = useCallback(async () => {
    const ok = await unlockAssignmentAlertAudio();
    if (ok && dialogJob) {
      startAssignmentAlertLoop(`New home service. ${dialogJob.orderNumber}`);
    }
    return ok;
  }, [dialogJob]);

  const showNext = useCallback(() => {
    const next = queue.current.shift() ?? null;
    setDialogJob(next);
    if (next) {
      startAssignmentAlertLoop(`New home-service job. ${next.orderNumber}`);
    } else {
      stopAssignmentAlertLoop();
    }
  }, []);

  const acknowledge = useCallback(() => {
    stopAssignmentAlertLoop();
    if (queue.current.length > 0) {
      showNext();
    } else {
      setDialogJob(null);
    }
  }, [showNext]);

  const fireNewInvites = useCallback(
    (rows: HomeServiceJob[]) => {
      if (rows.length === 0) return;
      setInviteAlertVersion((v) => v + 1);
      for (const row of rows) {
        const earn = row.inviteAcceptAllowed === false ? 'view only' : payIfAccept(row);
        notifyAgentAssignment(
          'KoyaKart — Home service',
          `${categoryLabel(row)} · ${row.subJobName} · ${slotDateLabel(row)} ${slotTimeLabel(row)} · ${earn}`,
        );
      }
      void ensureNotificationPermission();
      const actionable = rows.filter((row) => row.inviteAcceptAllowed !== false);
      queue.current.push(...actionable);
      if (!dialogJob && actionable.length > 0) {
        showNext();
      }
    },
    [dialogJob, showNext],
  );

  useEffect(() => subscribeAssignmentAlertAudio(setSoundReady), []);

  useEffect(() => {
    if (!isTech) {
      stopAssignmentAlertLoop();
      setDialogJob(null);
      queue.current = [];
      knownIds.current = new Set();
      seeded.current = false;
    }
  }, [isTech]);

  useEffect(() => {
    if (!isTech || soundReady) return;
    const unlock = () => void unlockAssignmentAlertAudio();
    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('touchstart', unlock, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('touchstart', unlock);
    };
  }, [isTech, soundReady]);

  useEffect(() => {
    if (!isTech || !session?.accessToken) return;
    let cancelled = false;

    async function poll() {
      if (cancelled) return;
      try {
        const list = await fetchTechInvites(session!.accessToken);
        if (cancelled) return;
        const ids = new Set(list.map((r) => r.id));
        if (!seeded.current) {
          knownIds.current = ids;
          seeded.current = true;
          if (list.length > 0) {
            fireNewInvites(list);
          }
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
  }, [isTech, session?.accessToken, fireNewInvites]);

  const value: Value = { inviteAlertVersion, soundReady, enableSound };

  return (
    <Ctx.Provider value={value}>
      {children}
      <TechnicianInviteDialog
        open={dialogJob != null}
        job={dialogJob}
        soundReady={soundReady}
        onEnableSound={() => void enableSound()}
        onAcknowledge={acknowledge}
      />
    </Ctx.Provider>
  );
}
