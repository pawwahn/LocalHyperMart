import type { CSSProperties } from 'react';
import { LoadingBlock } from '@/shared/ui';
import type { AgentDto } from '../api/hubApi';
import { assignableCount, type VendorBulkGroup } from '../lib/hubBulkAssignModel';

type Props = {
  agents: AgentDto[];
  vendorGroups: VendorBulkGroup[];
  openPickupByAgent: Map<string, number>;
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string) => void;
  onAssignVendor: (group: VendorBulkGroup) => void;
  agentLabel: (agentId?: string | null) => string;
  loading: boolean;
  busy: boolean;
  isMobile: boolean;
  onSelectAgentReminder?: () => void;
};

export function HubBulkAssignPanel({
  agents,
  vendorGroups,
  openPickupByAgent,
  selectedAgentId,
  onSelectAgent,
  onAssignVendor,
  agentLabel,
  loading,
  busy,
  isMobile,
  onSelectAgentReminder,
}: Props) {
  const activeAgents = agents.filter((a) => a.status === 'ACTIVE');

  return (
    <section style={isMobile ? styles.wrapMobile : styles.wrap} aria-label="Assign by shop">
      <header style={styles.header}>
        <h2 style={isMobile ? styles.h2Mobile : styles.h2}>Assign by shop</h2>
        <p style={styles.lead}>
          Tap an <strong>agent</strong>, then tap a <strong>shop</strong>. All ready bags at that
          shop go to that agent.
        </p>
        {selectedAgentId ? (
          <p style={styles.selectedChip}>
            Selected: <strong>{agentLabel(selectedAgentId)}</strong>
          </p>
        ) : (
          <p style={styles.selectedChipMuted}>Step 1 — pick an agent in the first column.</p>
        )}
      </header>

      <div style={isMobile ? styles.gridMobile : styles.grid}>
        <div style={styles.col}>
          <p style={styles.colTitle}>Agents</p>
          {loading && activeAgents.length === 0 ? (
            <LoadingBlock variant="panel" />
          ) : activeAgents.length === 0 ? (
            <p style={styles.muted}>No active agents.</p>
          ) : (
            <ul style={styles.list}>
              {activeAgents.map((a) => {
                const selected = selectedAgentId === a.agentId;
                const open = openPickupByAgent.get(a.agentId) ?? 0;
                return (
                  <li key={a.agentId}>
                    <button
                      type="button"
                      disabled={busy}
                      style={{
                        ...styles.agentBtn,
                        ...(selected ? styles.agentBtnActive : null),
                      }}
                      onClick={() => onSelectAgent(a.agentId)}
                    >
                      <span style={styles.agentName}>{a.name}</span>
                      <span style={styles.agentMeta}>{a.phone}</span>
                      <span style={styles.agentBadge}>{open} on trip</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div style={styles.col}>
          <p style={styles.colTitle}>Shops — ready bags</p>
          {loading && vendorGroups.length === 0 ? (
            <LoadingBlock variant="panel" />
          ) : vendorGroups.length === 0 ? (
            <p style={styles.muted}>No shop has ready bags right now.</p>
          ) : (
            <ul style={styles.vendorList}>
              {vendorGroups.map((g) => {
                const ready = assignableCount(g);
                const total = g.lines.length;
                const canAssign = ready > 0 && Boolean(selectedAgentId) && !busy;
                return (
                  <li key={g.vendorId} style={styles.vendorBlock}>
                    <button
                      type="button"
                      disabled={busy || ready === 0}
                      style={{
                        ...styles.vendorHead,
                        ...(canAssign ? styles.vendorHeadGo : null),
                        opacity: ready === 0 ? 0.72 : 1,
                      }}
                      onClick={() => {
                        if (!selectedAgentId) {
                          onSelectAgentReminder?.();
                          return;
                        }
                        if (ready === 0) return;
                        onAssignVendor(g);
                      }}
                    >
                      <span style={styles.vendorName}>{g.shopName}</span>
                      <span style={styles.vendorCount}>
                        {ready > 0
                          ? `${ready} to assign · ${total} ready`
                          : `${total} ready — all assigned`}
                      </span>
                    </button>
                    <ul style={styles.subList}>
                      {g.lines.map((line) => (
                        <li
                          key={line.subOrderId}
                          style={{
                            ...styles.subLine,
                            ...(line.assignable ? styles.subAssignable : styles.subSkip),
                          }}
                        >
                          <span>{line.orderNumber}</span>
                          <span style={styles.subNum}>{line.subOrderNumber}</span>
                          {!line.assignable ? (
                            <span style={styles.subTag}>assigned</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div style={styles.col}>
          <p style={styles.colTitle}>Open shop trips</p>
          <p style={styles.colHelp}>Bags assigned to shop — agent not back at hub yet.</p>
          {activeAgents.length === 0 ? (
            <p style={styles.muted}>—</p>
          ) : (
            <ul style={styles.weightList}>
              {activeAgents.map((a) => {
                const n = openPickupByAgent.get(a.agentId) ?? 0;
                const selected = selectedAgentId === a.agentId;
                return (
                  <li
                    key={a.agentId}
                    style={{
                      ...styles.weightRow,
                      ...(selected ? styles.weightRowActive : null),
                    }}
                  >
                    <span style={styles.weightName}>{a.name}</span>
                    <span style={styles.weightValue}>{n}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

const styles: Record<string, CSSProperties> = {
  wrap: {
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-lg)',
    background: 'var(--bg-elevated)',
    padding: '1rem 1.1rem',
  },
  wrapMobile: {
    border: '1px solid var(--border)',
    borderRadius: 10,
    background: 'var(--bg-elevated)',
    padding: '0.65rem 0.55rem',
  },
  header: { marginBottom: '0.85rem' },
  h2: { margin: '0 0 0.35rem', fontSize: '1.15rem', fontWeight: 800 },
  h2Mobile: { margin: '0 0 0.25rem', fontSize: '0.95rem', fontWeight: 800 },
  lead: { margin: '0 0 0.45rem', color: 'var(--text-muted)', fontSize: '0.85rem', lineHeight: 1.4 },
  selectedChip: {
    margin: 0,
    display: 'inline-block',
    padding: '0.25rem 0.55rem',
    borderRadius: 999,
    background: 'rgba(129, 199, 132, 0.2)',
    color: 'var(--success)',
    fontSize: '0.82rem',
    fontWeight: 700,
  },
  selectedChipMuted: {
    margin: 0,
    fontSize: '0.82rem',
    color: 'var(--text-muted)',
    fontWeight: 650,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'minmax(140px, 0.9fr) minmax(200px, 1.4fr) minmax(120px, 0.7fr)',
    gap: '0.75rem',
    alignItems: 'start',
  },
  gridMobile: {
    display: 'grid',
    gridTemplateColumns: '1fr',
    gap: '0.85rem',
  },
  col: {
    border: '1px solid var(--border)',
    borderRadius: 10,
    padding: '0.55rem 0.5rem',
    background: 'var(--bg)',
    minHeight: 120,
  },
  colTitle: {
    margin: '0 0 0.45rem',
    fontWeight: 800,
    fontSize: '0.78rem',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: 'var(--text-muted)',
  },
  colHelp: {
    margin: '0 0 0.5rem',
    fontSize: '0.72rem',
    color: 'var(--text-muted)',
    lineHeight: 1.3,
  },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.35rem' },
  agentBtn: {
    width: '100%',
    textAlign: 'left',
    border: '1.5px solid var(--border)',
    borderRadius: 8,
    padding: '0.45rem 0.5rem',
    background: 'var(--bg-elevated)',
    cursor: 'pointer',
    display: 'grid',
    gap: '0.1rem',
    minHeight: 'var(--touch-min)',
  },
  agentBtnActive: {
    borderColor: 'rgba(129, 199, 132, 0.85)',
    background: 'rgba(129, 199, 132, 0.12)',
    boxShadow: '0 0 0 1px rgba(129, 199, 132, 0.35)',
  },
  agentName: { fontWeight: 800, fontSize: '0.88rem' },
  agentMeta: { fontSize: '0.75rem', color: 'var(--text-muted)' },
  agentBadge: {
    fontSize: '0.7rem',
    fontWeight: 700,
    color: 'var(--accent)',
    marginTop: '0.15rem',
  },
  vendorList: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.5rem' },
  vendorBlock: {
    border: '1px solid var(--border)',
    borderRadius: 8,
    overflow: 'hidden',
    background: 'var(--bg-elevated)',
  },
  vendorHead: {
    width: '100%',
    textAlign: 'left',
    border: 'none',
    borderBottom: '1px solid var(--border)',
    padding: '0.5rem 0.55rem',
    background: 'var(--bg-muted)',
    cursor: 'pointer',
    display: 'grid',
    gap: '0.15rem',
    minHeight: 'var(--touch-min)',
  },
  vendorHeadGo: {
    background: 'rgba(129, 199, 132, 0.1)',
  },
  vendorName: { fontWeight: 800, fontSize: '0.9rem' },
  vendorCount: { fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 650 },
  subList: {
    listStyle: 'none',
    margin: 0,
    padding: '0.35rem 0.5rem 0.45rem',
    display: 'grid',
    gap: '0.25rem',
  },
  subLine: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.35rem',
    fontSize: '0.78rem',
    padding: '0.2rem 0.25rem',
    borderRadius: 6,
  },
  subAssignable: { background: 'rgba(129, 199, 132, 0.08)' },
  subSkip: { opacity: 0.75 },
  subNum: { color: 'var(--text-muted)', fontWeight: 650 },
  subTag: {
    fontSize: '0.68rem',
    fontWeight: 800,
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
    marginLeft: 'auto',
  },
  weightList: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.3rem' },
  weightRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    padding: '0.35rem 0.45rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
  },
  weightRowActive: {
    borderColor: 'rgba(129, 199, 132, 0.85)',
    background: 'rgba(129, 199, 132, 0.1)',
  },
  weightName: { fontWeight: 700, fontSize: '0.85rem', minWidth: 0 },
  weightValue: {
    fontFamily: 'var(--font-display)',
    fontWeight: 800,
    fontSize: '1.15rem',
    lineHeight: 1,
    color: 'var(--accent)',
  },
  muted: { margin: 0, color: 'var(--text-muted)', fontSize: '0.85rem' },
};