export type HomeServiceTechnicianStats = {
  invitesReceived: number;
  invitesAccepted: number;
  invitesDeclined: number;
  invitesIgnored: number;
  invitesMissed: number;
  invitesPending: number;
  inviteAcceptRatePercent: number;
  jobsCompleted: number;
  jobsActive: number;
  earningsLifetime: number;
  earningsThisMonth: number;
};

export function emptyHomeServiceTechnicianStats(): HomeServiceTechnicianStats {
  return {
    invitesReceived: 0,
    invitesAccepted: 0,
    invitesDeclined: 0,
    invitesIgnored: 0,
    invitesMissed: 0,
    invitesPending: 0,
    inviteAcceptRatePercent: 0,
    jobsCompleted: 0,
    jobsActive: 0,
    earningsLifetime: 0,
    earningsThisMonth: 0,
  };
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function parseHomeServiceTechnicianStats(raw: unknown): HomeServiceTechnicianStats {
  if (!raw || typeof raw !== 'object') return emptyHomeServiceTechnicianStats();
  const bag = raw as Record<string, unknown>;
  return {
    invitesReceived: num(bag.invitesReceived ?? bag.invites_received),
    invitesAccepted: num(bag.invitesAccepted ?? bag.invites_accepted),
    invitesDeclined: num(bag.invitesDeclined ?? bag.invites_declined),
    invitesIgnored: num(bag.invitesIgnored ?? bag.invites_ignored),
    invitesMissed: num(bag.invitesMissed ?? bag.invites_missed),
    invitesPending: num(bag.invitesPending ?? bag.invites_pending),
    inviteAcceptRatePercent: num(bag.inviteAcceptRatePercent ?? bag.invite_accept_rate_percent),
    jobsCompleted: num(bag.jobsCompleted ?? bag.jobs_completed),
    jobsActive: num(bag.jobsActive ?? bag.jobs_active),
    earningsLifetime: num(bag.earningsLifetime ?? bag.earnings_lifetime),
    earningsThisMonth: num(bag.earningsThisMonth ?? bag.earnings_this_month),
  };
}