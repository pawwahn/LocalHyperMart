import type { HomeServiceTechnicianStats } from '../lib/homeServiceTechnicianStats';
import {
  AcceptRateRing,
  EarningsCompareBar,
  InviteOutcomeDonut,
  MetricBars,
} from './TechnicianDeskCharts';

function money(n: number) {
  return `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;
}

export function HomeServiceTechnicianMetrics({ stats }: { stats: HomeServiceTechnicianStats }) {
  const donutSegments = [
    { label: 'Accepted', value: stats.invitesAccepted, color: '#1a9d62' },
    { label: 'Open', value: stats.invitesPending, color: '#1d8a8a' },
    { label: 'Declined', value: stats.invitesDeclined, color: '#c45c42' },
    { label: 'Ignored', value: stats.invitesIgnored, color: '#94a3b8' },
    { label: 'Missed', value: stats.invitesMissed, color: '#6b5cce' },
  ];

  const barRows = [
    { label: 'Received', value: stats.invitesReceived, color: '#94a3b8' },
    { label: 'Accepted', value: stats.invitesAccepted, color: '#1a9d62' },
    { label: 'Declined', value: stats.invitesDeclined, color: '#c45c42' },
    { label: 'Ignored', value: stats.invitesIgnored, color: '#cbd5e1' },
    { label: 'Missed', value: stats.invitesMissed, color: '#6b5cce' },
  ];

  const acceptPct =
    stats.invitesReceived > 0 ? stats.inviteAcceptRatePercent : stats.invitesAccepted > 0 ? 100 : 0;

  return (
    <section className="td-dash" aria-label="Performance overview">
      <div className="td-dash-head">
        <div>
          <h2 className="td-dash-title">Performance</h2>
          <p className="td-dash-sub">Net pay and invite behaviour — updated when you refresh</p>
        </div>
        <span className="td-live">
          <i aria-hidden /> Live
        </span>
      </div>

      <div className="td-dash-grid">
        <div className="td-card td-card--hero">
          <div className="td-money">{money(stats.earningsThisMonth)}</div>
          <p className="td-money-cap">Earned this month</p>
          <EarningsCompareBar month={stats.earningsThisMonth} lifetime={stats.earningsLifetime} />
          <p className="td-dash-sub" style={{ marginTop: '0.45rem' }}>
            Lifetime {money(stats.earningsLifetime)} after commission
          </p>
        </div>

        <div className="td-card">
          <p className="td-card-title">Invite mix</p>
          <div className="td-donut-wrap">
            <InviteOutcomeDonut segments={donutSegments} />
            <div className="td-legend">
              {donutSegments
                .filter((s) => s.value > 0)
                .map((s) => (
                  <span key={s.label}>
                    <i style={{ background: s.color }} /> {s.label}
                  </span>
                ))}
              {donutSegments.every((s) => s.value === 0) ? <span>No invites yet</span> : null}
            </div>
          </div>
        </div>
      </div>

      <div className="td-card">
        <p className="td-card-title">Invite pipeline</p>
        <MetricBars rows={barRows} />
      </div>

      <div className="td-dash-grid">
        <div className="td-card td-split">
          <div>
            <p className="td-card-title">Accept rate</p>
            <p className="td-dash-sub">Share of alerts you took</p>
          </div>
          <AcceptRateRing percent={acceptPct} />
        </div>
        <div className="td-card">
          <p className="td-card-title">Jobs</p>
          <div className="td-kpi-row">
            <div className="td-kpi">
              <strong>{stats.jobsCompleted}</strong>
              <span>Completed</span>
            </div>
            <div className="td-kpi">
              <strong>{stats.jobsActive}</strong>
              <span>Active now</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}