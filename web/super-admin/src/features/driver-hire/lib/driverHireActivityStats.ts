export type DriverHireActivityStats = {
  invitesReceived: number;
  invitesAccepted: number;
  invitesRejected: number;
  invitesMissed: number;
  invitesPending: number;
  tripsCompleted: number;
  tripsActive: number;
  tripsNoShow: number;
  inviteAcceptRatePercent: number;
};

export function emptyDriverHireActivityStats(): DriverHireActivityStats {
  return {
    invitesReceived: 0,
    invitesAccepted: 0,
    invitesRejected: 0,
    invitesMissed: 0,
    invitesPending: 0,
    tripsCompleted: 0,
    tripsActive: 0,
    tripsNoShow: 0,
    inviteAcceptRatePercent: 0,
  };
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function parseDriverHireActivityStats(raw: unknown): DriverHireActivityStats {
  if (!raw || typeof raw !== 'object') return emptyDriverHireActivityStats();
  const bag = raw as Record<string, unknown>;
  return {
    invitesReceived: num(bag.invitesReceived ?? bag.invites_received),
    invitesAccepted: num(bag.invitesAccepted ?? bag.invites_accepted),
    invitesRejected: num(bag.invitesRejected ?? bag.invites_rejected),
    invitesMissed: num(bag.invitesMissed ?? bag.invites_missed),
    invitesPending: num(bag.invitesPending ?? bag.invites_pending),
    tripsCompleted: num(bag.tripsCompleted ?? bag.trips_completed),
    tripsActive: num(bag.tripsActive ?? bag.trips_active),
    tripsNoShow: num(bag.tripsNoShow ?? bag.trips_no_show),
    inviteAcceptRatePercent: num(bag.inviteAcceptRatePercent ?? bag.invite_accept_rate_percent),
  };
}