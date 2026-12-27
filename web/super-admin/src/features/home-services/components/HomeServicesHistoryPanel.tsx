import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/shared/api/http';
import { Button } from '@/shared/ui';
import { listTowns, type TownVm } from '@/features/towns/api/townsApi';
import {
  formatAuditActor,
  formatAuditChangeLines,
  formatAuditWhen,
  listAdminAudit,
  parseAuditChangeLine,
  type AdminAuditEntry,
} from '@/shared/audit/adminAuditApi';
import './HomeServicesHistoryPanel.css';

type HistoryKind = 'catalog' | 'settings' | 'technicians';

type HistoryScope = {
  townId: string;
  starterOnly: boolean;
};

type HistoryRow = {
  id: string;
  when: string;
  service: string;
  oldValue: string;
  newValue: string;
  updatedBy: string;
};

const PAGE_SIZE = 25;

function shortTown(name: string) {
  return name.replace(/\s*\(.*\)\s*$/, '').replace(/,\s*Andhra Pradesh$/i, '').trim() || name;
}

function townPlace(town: TownVm) {
  return [town.state, town.townCode].filter(Boolean).join(' · ');
}

function actorRoleLabel(role?: string | null) {
  const value = (role || '').toUpperCase();
  if (value === 'HUB_ADMIN') return 'Town Hub Admin';
  if (value === 'SUPER_ADMIN' || value === 'ADMIN') return 'App admin';
  return '';
}

function technicianActor(entry: AdminAuditEntry) {
  const name = formatAuditActor(entry);
  const role = actorRoleLabel(entry.actorRole);
  if (!role) return name;
  if (name.toLowerCase() === role.toLowerCase()) return role;
  return `${name} · ${role}`;
}

function snapshotText(snap: Record<string, unknown> | null | undefined, key: string) {
  const value = snap?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function isTownHomeServiceSetting(label: string) {
  return /^(home services|instaassist)\b/i.test(label.trim());
}

function splitTownSettingLine(line: string) {
  const matched = line.match(/^(.*?)\s+(—|On|Off|₹[\d.,]+|[\d.]+%?)\s*→\s*(.+)$/);
  if (!matched) return null;
  return { label: matched[1].trim(), before: matched[2].trim(), after: matched[3].trim() };
}

function resolveTownLabel(raw: string, townNames: Record<string, string>) {
  const trimmed = raw.trim();
  if (townNames[trimmed]) return shortTown(townNames[trimmed]);
  return trimmed;
}

function flattenTechnicians(
  entries: AdminAuditEntry[],
  townNames: Record<string, string>,
  hideTown: boolean,
): HistoryRow[] {
  const out: HistoryRow[] = [];
  for (const entry of entries) {
    const town = entry.townId ? shortTown(townNames[entry.townId] || 'Town') : '';
    const name =
      snapshotText(entry.afterSnapshot, 'displayName') ||
      snapshotText(entry.beforeSnapshot, 'displayName') ||
      (entry.changeSummary || 'Technician').replace(/^(Approved|Rejected|Updated)\s+/i, '');
    const action = (entry.action || '').toUpperCase();
    const lines = formatAuditChangeLines(entry, town || null).filter((line) => !/^By:\s/i.test(line));
    if (action === 'UPDATE_TECHNICIAN' && lines.length) {
      const who = technicianActor(entry);
      const when = formatAuditWhen(entry.createdAt);
      lines.forEach((line, index) => {
        if (/^Town:\s+/i.test(line)) {
          const matched = line.match(/^Town:\s+(.+?)\s*→\s*(.+)$/);
          if (matched) {
            out.push({
              id: `${entry.id}-${index}`,
              when,
              service: [hideTown ? '' : town, name, 'Town'].filter(Boolean).join(' · '),
              oldValue: resolveTownLabel(matched[1], townNames),
              newValue: resolveTownLabel(matched[2], townNames),
              updatedBy: who,
            });
            return;
          }
        }
        const parsed = parseAuditChangeLine(line);
        out.push({
          id: `${entry.id}-${index}`,
          when,
          service: [hideTown ? '' : town, name, parsed.kind === 'field' ? parsed.label : line].filter(Boolean).join(' · '),
          oldValue: parsed.kind === 'field' ? parsed.before : '—',
          newValue: parsed.kind === 'field' ? parsed.after : '—',
          updatedBy: who,
        });
      });
      continue;
    }
    const before = snapshotText(entry.beforeSnapshot, 'approvalStatus') || 'PENDING';
    const after = snapshotText(entry.afterSnapshot, 'approvalStatus') || '';
    const reason = snapshotText(entry.afterSnapshot, 'rejectionReason');
    const title = (entry.changeSummary || '').toLowerCase().startsWith('rejected') ? 'Rejected' : 'Approved';
    out.push({
      id: entry.id,
      when: formatAuditWhen(entry.createdAt),
      service: [hideTown ? '' : town, name, title].filter(Boolean).join(' · '),
      oldValue: before.charAt(0) + before.slice(1).toLowerCase(),
      newValue:
        reason && after.toUpperCase() === 'REJECTED'
          ? `Rejected · ${reason}`
          : after
            ? after.charAt(0) + after.slice(1).toLowerCase()
            : title,
      updatedBy: technicianActor(entry),
    });
  }
  return out;
}

function flatten(
  entries: AdminAuditEntry[],
  townNames: Record<string, string>,
  kind: HistoryKind,
  hideTown: boolean,
  townSettingsOnly: boolean,
): HistoryRow[] {
  if (kind === 'technicians') return flattenTechnicians(entries, townNames, hideTown);
  const out: HistoryRow[] = [];
  for (const entry of entries) {
    const town = entry.townId ? shortTown(townNames[entry.townId] || 'Town') : '';
    const lines = formatAuditChangeLines(entry, town || null);
    const who = formatAuditActor(entry);
    const when = formatAuditWhen(entry.createdAt);
    lines.forEach((line, index) => {
      if (/^Town:\s+/i.test(line)) return;
      const townLine = townSettingsOnly ? splitTownSettingLine(line) : null;
      const parsed = townLine ? null : parseAuditChangeLine(line);
      const serviceBase = townLine ? townLine.label : parsed?.kind === 'field' ? parsed.label : line;
      if (townSettingsOnly && !isTownHomeServiceSetting(serviceBase)) return;
      out.push({
        id: `${entry.id}-${index}`,
        when,
        service: !hideTown && town ? `${town} · ${serviceBase}` : serviceBase,
        oldValue: townLine ? townLine.before : parsed?.kind === 'field' ? parsed.before : '—',
        newValue: townLine ? townLine.after : parsed?.kind === 'field' ? parsed.after : '—',
        updatedBy: who,
      });
    });
  }
  return out;
}

export function HomeServicesHistoryPanel({
  token,
  townId,
  starterOnly,
  onScopeChange,
}: {
  token: string;
  townId: string;
  starterOnly: boolean;
  onScopeChange: (scope: HistoryScope) => void;
}) {
  const [kind, setKind] = useState<HistoryKind>('catalog');
  const [entries, setEntries] = useState<AdminAuditEntry[]>([]);
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [townNames, setTownNames] = useState<Record<string, string>>({});
  const [townQuery, setTownQuery] = useState('');
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qDraft, setQDraft] = useState('');
  const [q, setQ] = useState('');

  const townSettingsOnly = kind === 'settings' && Boolean(townId);
  const hideTown = Boolean(townId) || starterOnly;

  useEffect(() => {
    const t = window.setTimeout(() => setQ(qDraft.trim()), 300);
    return () => window.clearTimeout(t);
  }, [qDraft]);

  useEffect(() => {
    setPage(0);
  }, [kind, q, townId, starterOnly]);

  useEffect(() => {
    if (!token) return;
    void listTowns(token)
      .then((rows) => {
        setTowns(rows);
        const next: Record<string, string> = {};
        for (const town of rows) next[town.id] = town.displayName;
        setTownNames(next);
      })
      .catch(() => {
        setTowns([]);
        setTownNames({});
      });
  }, [token]);

  const matchingTowns = useMemo(() => {
    const needle = townQuery.trim().toLowerCase();
    if (!needle) return towns;
    return towns.filter((town) =>
      `${town.displayName} ${town.townCode} ${town.state ?? ''} ${town.stateCode}`.toLowerCase().includes(needle),
    );
  }, [towns, townQuery]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const screen = townSettingsOnly
        ? 'town-settings'
        : kind === 'catalog'
          ? 'home-services'
          : kind === 'settings'
            ? 'home-services-settings'
            : 'home-services-technicians';
      const data = await listAdminAudit(token, screen, {
        page,
        size: PAGE_SIZE,
        q: q || undefined,
        townId: townId || undefined,
        starterOnly: !townId && starterOnly && kind !== 'technicians' ? true : undefined,
        homeServicesOnly: townSettingsOnly ? true : undefined,
      });
      setEntries(data.items);
      setTotal(data.totalElements);
      setTotalPages(Math.max(data.totalPages, 1));
    } catch (err) {
      setEntries([]);
      setTotal(0);
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load history');
    } finally {
      setLoading(false);
    }
  }, [token, kind, page, q, townId, starterOnly, townSettingsOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(
    () => flatten(entries, townNames, kind, hideTown, townSettingsOnly),
    [entries, townNames, kind, hideTown, townSettingsOnly],
  );
  const from = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min((page + 1) * PAGE_SIZE, total);
  const selectedTown = towns.find((town) => town.id === townId) ?? null;
  const scopeLabel = townId
    ? shortTown(selectedTown?.displayName || 'This town')
    : starterOnly
      ? 'Starter prices'
      : 'All towns';

  return (
    <section className="hs-hist">
      <div className="hs-hist-layout">
        <aside className="hs-hist-rail" aria-label="Towns">
          <div className="hs-hist-rail-head">
            <div className="hs-hist-rail-title">
              <strong>Towns</strong>
              <span>
                {matchingTowns.length} of {towns.length}
              </span>
            </div>
            <input
              className="hs-hist-search"
              value={townQuery}
              onChange={(e) => setTownQuery(e.target.value)}
              placeholder="Search town, code, state"
              aria-label="Search towns"
            />
          </div>
          <div className="hs-hist-towns">
            <button
              type="button"
              className="hs-hist-town"
              aria-current={!townId && !starterOnly ? 'true' : undefined}
              onClick={() => onScopeChange({ townId: '', starterOnly: false })}
            >
              <b>All towns</b>
              <span>Starter and every town</span>
            </button>
            <button
              type="button"
              className="hs-hist-town"
              aria-current={!townId && starterOnly ? 'true' : undefined}
              onClick={() => onScopeChange({ townId: '', starterOnly: true })}
            >
              <b>Starter prices</b>
              <span>App defaults only</span>
            </button>
            {matchingTowns.length === 0 ? <p className="hs-hist-empty inset">No town matches.</p> : null}
            {matchingTowns.map((town) => (
              <button
                key={town.id}
                type="button"
                className="hs-hist-town"
                aria-current={town.id === townId ? 'true' : undefined}
                onClick={() => onScopeChange({ townId: town.id, starterOnly: false })}
              >
                <b>{shortTown(town.displayName)}</b>
                <span>{townPlace(town) || town.displayName}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="hs-hist-main">
          <div className="hs-hist-head">
            <div className="hs-hist-kinds" role="tablist" aria-label="History type">
              <button
                type="button"
                role="tab"
                className="hs-hist-kind"
                aria-selected={kind === 'catalog'}
                onClick={() => setKind('catalog')}
              >
                Catalog
              </button>
              <button
                type="button"
                role="tab"
                className="hs-hist-kind"
                aria-selected={kind === 'settings'}
                onClick={() => setKind('settings')}
              >
                Settings
              </button>
              <button
                type="button"
                role="tab"
                className="hs-hist-kind"
                aria-selected={kind === 'technicians'}
                onClick={() => setKind('technicians')}
              >
                Technicians
              </button>
            </div>
            <input
              className="hs-hist-search"
              value={qDraft}
              onChange={(e) => setQDraft(e.target.value)}
              placeholder={kind === 'technicians' ? 'Search technician' : 'Search service or value'}
              aria-label="Search history"
            />
          </div>
          <div className="hs-hist-pager">
            <span>
              {scopeLabel}
              {' · '}
              {loading ? 'Loading…' : `${from.toLocaleString('en-IN')}–${to.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')}`}
            </span>
            {totalPages > 1 ? (
              <>
                <Button size="sm" variant="ghost" disabled={page <= 0 || loading} onClick={() => setPage((p) => p - 1)}>
                  Prev
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={page + 1 >= totalPages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </>
            ) : null}
          </div>
          {error ? <p className="hs-hist-error">{error}</p> : null}
          {!loading && !error && rows.length === 0 ? (
            <p className="hs-hist-empty">
              {kind === 'technicians'
                ? townId
                  ? 'No technician approvals for this town yet.'
                  : 'No technician approvals yet. Approve or reject an application to create the first row.'
                : townId
                  ? 'No changes for this town yet. Save a town rate or town setting to create the first row.'
                  : starterOnly
                    ? 'No starter changes yet. Save a starter price or app setting to create the first row.'
                    : 'No changes yet. Save a catalog rate or a setting to create the first row.'}
            </p>
          ) : (
            <>
              <div className="hs-hist-wrap hs-hist-desktop">
                <table className="hs-hist-table">
                  <thead>
                    <tr>
                      <th>Date & Time</th>
                      <th>Service</th>
                      <th>Old Value</th>
                      <th>New Value</th>
                      <th>Update by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id}>
                        <td className="hs-hist-when">{row.when}</td>
                        <td>{row.service}</td>
                        <td className="hs-hist-old">{row.oldValue}</td>
                        <td className="hs-hist-new">{row.newValue}</td>
                        <td>{row.updatedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="hs-hist-cards">
                {rows.map((row) => (
                  <article key={row.id} className="hs-hist-card">
                    <div className="hs-hist-card-top">
                      <span className="hs-hist-when">{row.when}</span>
                      <span>{row.updatedBy}</span>
                    </div>
                    <strong>{row.service}</strong>
                    <div className="hs-hist-card-vals">
                      <span>
                        <small>Old Value</small>
                        <span className="hs-hist-old">{row.oldValue}</span>
                      </span>
                      <span>
                        <small>New Value</small>
                        <span className="hs-hist-new">{row.newValue}</span>
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
