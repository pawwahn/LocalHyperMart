import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { ApiError } from '@/shared/api/http';
import { Button, Card, LoadingBlock } from '@/shared/ui';
import {
  formatAuditActor,
  formatAuditChange,
  formatAuditChangeLines,
  formatAuditHeadline,
  formatAuditWhen,
  listAdminAudit,
  parseAuditChangeLine,
  type AdminAuditEntry,
} from './adminAuditApi';

export type HistoryTab = { id: string; label: string; screen: string };

const PAGE_SIZE = 25;

type DateRange = '7d' | '30d' | 'all';

type Props = {
  token: string;
  screen?: string;
  screens?: string[];
  tabs?: HistoryTab[];
  townId?: string;
  townNames?: Record<string, string>;
  title?: string;
  refreshTick?: number;
  tall?: boolean;
  /** Use most of the viewport for the table (catalog history tab). */
  fullPage?: boolean;
  requireTown?: boolean;
  searchPlaceholder?: string;
  embedded?: boolean;
  emptyHint?: string;
  /** Keep only these audit actions (e.g. VENDOR_PAYOUT). */
  actions?: string[];
  /** Keep rows whose summary starts with one of these (case-insensitive). */
  prefixes?: string[];
  /** Hide title row; parent supplies the heading. */
  compact?: boolean;
  /** Let the parent pane scroll (no nested table max-height). */
  inlineScroll?: boolean;
  /** When using tabs, select this tab on mount. */
  defaultTabId?: string;
};

function screenKeys(screen?: string, screens?: string[], tabs?: HistoryTab[]): string[] {
  if (tabs?.length) return tabs.map((t) => t.screen);
  const keys = screens?.length ? screens : screen ? [screen] : [];
  return [...new Set(keys.filter(Boolean))];
}

function rangeFrom(range: DateRange): string | undefined {
  if (range === 'all') return undefined;
  const days = range === '7d' ? 7 : 30;
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

export function LastChangeStrip({
  token,
  screen,
  townId,
  refreshTick = 0,
  onSeeAll,
}: {
  token: string;
  screen: string;
  townId?: string;
  refreshTick?: number;
  onSeeAll: () => void;
}) {
  const [row, setRow] = useState<AdminAuditEntry | null>(null);
  const [total, setTotal] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void listAdminAudit(token, screen, { townId, page: 0, size: 1 })
      .then((data) => {
        if (cancelled) return;
        setRow(data.items[0] ?? null);
        setTotal(data.totalElements);
      })
      .catch(() => {
        if (!cancelled) {
          setRow(null);
          setTotal(0);
        }
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token, screen, townId, refreshTick]);

  return (
    <button type="button" style={styles.strip} onClick={onSeeAll}>
      <span style={styles.stripLabel}>Last change</span>
      <span style={styles.stripBody}>
        {!ready
          ? 'Loading…'
          : row
            ? `${formatAuditWhen(row.createdAt)} · ${formatAuditActor(row)} · ${formatAuditChange(row)}`
            : 'None yet — save to create the first row'}
      </span>
      <span style={styles.stripLink}>{total > 1 ? `All ${total.toLocaleString('en-IN')}` : 'All changes'}</span>
    </button>
  );
}

export function AdminHistoryPanel({
  token,
  screen,
  screens,
  tabs,
  townId,
  townNames,
  title = 'Change history',
  refreshTick = 0,
  tall = false,
  fullPage = false,
  requireTown = false,
  embedded = false,
  emptyHint,
  searchPlaceholder,
  actions,
  prefixes,
  compact = false,
  inlineScroll = false,
  defaultTabId,
}: Props) {
  const [rows, setRows] = useState<AdminAuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tabId, setTabId] = useState(() => {
    if (!tabs?.length) return '';
    if (defaultTabId && tabs.some((t) => t.id === defaultTabId)) return defaultTabId;
    return tabs[0].id;
  });
  const [page, setPage] = useState(0);
  const [pageDraft, setPageDraft] = useState('1');
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [range, setRange] = useState<DateRange>('all');
  const [qDraft, setQDraft] = useState('');
  const [q, setQ] = useState('');
  const allKeys = screenKeys(screen, screens, tabs).join('|');
  const activeScreen = tabs?.length ? (tabs.find((t) => t.id === tabId) ?? tabs[0]).screen : allKeys.split('|')[0];
  const actionKey = (actions ?? []).join(',');
  const prefixKey = (prefixes ?? []).join(',');

  useEffect(() => {
    const t = window.setTimeout(() => setQ(qDraft.trim()), 350);
    return () => window.clearTimeout(t);
  }, [qDraft]);

  useEffect(() => {
    setPage(0);
    setPageDraft('1');
  }, [activeScreen, townId, refreshTick, range, q, actionKey, prefixKey]);

  const load = useCallback(async () => {
    if (!token || !activeScreen) return;
    if (requireTown && !townId) {
      setRows([]);
      setTotal(0);
      setTotalPages(1);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await listAdminAudit(token, activeScreen, {
        townId,
        page,
        size: PAGE_SIZE,
        from: rangeFrom(range),
        q: q || undefined,
        actions: actionKey ? actionKey.split(',') : undefined,
        prefixes: prefixKey ? prefixKey.split(',') : undefined,
      });
      setRows(data.items);
      setTotal(data.totalElements);
      setTotalPages(Math.max(data.totalPages, 1));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError('Session expired — log in again, then reopen this page.');
      } else if (err instanceof ApiError && /missing or invalid jwt/i.test(err.message)) {
        setError('Session expired — log in again, then reopen this page.');
      } else {
        setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load history');
      }
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [token, activeScreen, townId, requireTown, page, range, q, actionKey, prefixKey]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const from = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min((page + 1) * PAGE_SIZE, total);

  function goToPage(raw: number) {
    const next = Math.min(Math.max(raw, 0), Math.max(totalPages - 1, 0));
    setPage(next);
    setPageDraft(String(next + 1));
  }

  const pager = !requireTown && (total > 0 || loading) ? (
    <div style={styles.pager}>
      <span style={styles.pageMeta}>
        {loading ? '…' : `${from.toLocaleString('en-IN')}–${to.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')}`}
      </span>
      {totalPages > 1 ? (
        <>
          <Button size="sm" variant="ghost" disabled={page <= 0 || loading} onClick={() => goToPage(0)}>
            First
          </Button>
          <Button size="sm" variant="ghost" disabled={page <= 0 || loading} onClick={() => goToPage(page - 1)}>
            Prev
          </Button>
          <label style={styles.pageJump}>
            Page
            <input
              style={styles.pageInput}
              inputMode="numeric"
              value={pageDraft}
              aria-label="Page number"
              onChange={(e) => setPageDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') goToPage(Math.max(1, Number(pageDraft) || 1) - 1);
              }}
              onBlur={() => goToPage(Math.max(1, Number(pageDraft) || 1) - 1)}
            />
            of {totalPages.toLocaleString('en-IN')}
          </label>
          <Button
            size="sm"
            variant="ghost"
            disabled={page + 1 >= totalPages || loading}
            onClick={() => goToPage(page + 1)}
          >
            Next
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={page + 1 >= totalPages || loading}
            onClick={() => goToPage(totalPages - 1)}
          >
            Last
          </Button>
        </>
      ) : null}
    </div>
  ) : null;

  const wrapStyle =
    fullPage ? styles.wrapFullPage : inlineScroll ? styles.wrapInline : tall || embedded ? styles.wrapFill : styles.wrap;

  const body = (
    <>
      {!compact ? (
        <div style={styles.headRow}>
          <h2 style={embedded ? styles.titleEmbed : styles.title}>
            {title} <span style={styles.count}>{loading ? '…' : total.toLocaleString('en-IN')}</span>
          </h2>
          {tabs?.length ? (
            <div style={styles.tabs}>
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  style={t.id === (tabId || tabs[0].id) ? styles.tabActive : styles.tab}
                  onClick={() => setTabId(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : tabs?.length ? (
        <div style={styles.compactTabsRow}>
          <div style={styles.tabs} role="tablist" aria-label="History category">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={t.id === (tabId || tabs[0].id)}
                style={t.id === (tabId || tabs[0].id) ? styles.tabActive : styles.tab}
                onClick={() => setTabId(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span style={styles.count}>{loading ? '…' : `${total.toLocaleString('en-IN')} rows`}</span>
        </div>
      ) : null}
      {!requireTown ? (
        <div style={compact ? styles.filtersCompact : styles.filters}>
          {!compact ? (
            <input
              style={styles.search}
              value={qDraft}
              onChange={(e) => setQDraft(e.target.value)}
              placeholder={searchPlaceholder ?? 'Search field name (e.g. referral, delivery)…'}
              aria-label="Search history"
            />
          ) : null}
          <div style={styles.tabs} role="group" aria-label="Date range">
            {(
              [
                ['7d', '7 days'],
                ['30d', '30 days'],
                ['all', 'All'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                style={range === id ? styles.tabActive : styles.tab}
                onClick={() => setRange(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {pager}
      {total >= 100 && !compact ? (
        <p style={styles.hint}>
          {total.toLocaleString('en-IN')} rows stay in the database. This screen loads 25 at a time — use date or
          search, never scroll a full dump.
        </p>
      ) : null}
      {error ? <p style={styles.error}>{error}</p> : null}
      {requireTown && !townId ? (
        <p style={styles.muted}>
          {emptyHint || 'Search a town above to see its settings, pay, and enable/disable history.'}
        </p>
      ) : loading ? (
        <LoadingBlock variant="panel" />
      ) : rows.length === 0 ? (
        <p style={styles.muted}>
          {emptyHint
            ? emptyHint
            : embedded
              ? 'No changes in this range. Save to create the first audit row.'
              : 'No changes in this filter yet.'}
        </p>
      ) : (
        <div style={wrapStyle}>
          <table style={fullPage ? styles.tableFull : styles.table}>
            <colgroup>
              <col style={{ width: fullPage ? '11rem' : '9rem' }} />
              <col style={{ width: fullPage ? '10rem' : '8rem' }} />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th style={styles.th}>When</th>
                <th style={styles.th}>Who</th>
                <th style={styles.th}>What changed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const townLabel = row.townId ? townNames?.[row.townId] : undefined;
                const lines = formatAuditChangeLines(row, townLabel);
                const headline = formatAuditHeadline(row, lines);
                return (
                  <tr key={row.id}>
                    <td style={styles.tdMuted}>{formatAuditWhen(row.createdAt)}</td>
                    <td style={styles.tdMuted}>{formatAuditActor(row)}</td>
                    <td style={styles.td}>
                      {lines.length === 0 ? (
                        '—'
                      ) : (
                        <>
                          {headline ? <div style={styles.changeHeadline}>{headline}</div> : null}
                          <ul style={styles.changeList}>
                            {lines.map((line, i) => {
                              const parsed = parseAuditChangeLine(line);
                              if (parsed.kind === 'field') {
                                return (
                                  <li key={i} style={styles.changeRow}>
                                    <span style={styles.changeLabel}>{parsed.label}</span>
                                    <span style={styles.changeValues}>
                                      <span style={styles.changePair}>
                                        <span style={styles.changeTag}>Old</span>
                                        <span style={styles.changeBefore}>{parsed.before}</span>
                                      </span>
                                      <span style={styles.changePair}>
                                        <span style={styles.changeTag}>New</span>
                                        <span style={styles.changeAfter}>{parsed.after}</span>
                                      </span>
                                    </span>
                                  </li>
                                );
                              }
                              return (
                                <li key={i} style={styles.changeTextOnly}>
                                  {parsed.text}
                                </li>
                              );
                            })}
                          </ul>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div style={compact ? styles.embedCompact : styles.embed}>{body}</div>;
  }
  return (
    <Card padding="sm" style={fullPage ? styles.cardFullPage : styles.card}>
      {body}
    </Card>
  );
}

const styles: Record<string, CSSProperties> = {
  card: { display: 'grid', gap: '0.4rem' },
  cardFullPage: {
    display: 'grid',
    gap: '0.45rem',
    flex: 1,
    gridTemplateRows: 'auto auto auto minmax(0, 1fr)',
    minHeight: 'calc(100vh - 10.5rem)',
  },
  embed: { display: 'grid', gap: '0.4rem', minHeight: 0, alignContent: 'start' },
  embedCompact: { display: 'grid', gap: '0.45rem', minHeight: 0 },
  compactTabsRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
  },
  filtersCompact: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: '0.35rem',
  },
  headRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.4rem',
  },
  title: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '0.92rem',
    fontWeight: 800,
  },
  titleEmbed: {
    margin: 0,
    fontSize: '0.92rem',
    fontWeight: 800,
  },
  count: { color: 'var(--text-muted)', fontWeight: 650, fontSize: '0.8rem' },
  muted: { margin: 0, color: 'var(--text-muted)', fontSize: '0.8rem' },
  hint: { margin: 0, color: 'var(--text-muted)', fontSize: '0.72rem', fontWeight: 650 },
  error: { margin: 0, color: '#b91c1c', fontSize: '0.78rem', fontWeight: 650 },
  filters: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.4rem',
  },
  search: {
    flex: '1 1 180px',
    minWidth: 0,
    boxSizing: 'border-box',
    padding: '0.35rem 0.55rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '0.8rem',
    fontWeight: 650,
  },
  tabs: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 4,
    width: 'fit-content',
    padding: 3,
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--bg)',
  },
  tab: {
    appearance: 'none',
    border: 'none',
    background: 'transparent',
    color: 'var(--text-muted)',
    fontWeight: 700,
    fontSize: '0.78rem',
    padding: '0.28rem 0.6rem',
    borderRadius: 6,
    cursor: 'pointer',
  },
  tabActive: {
    appearance: 'none',
    border: 'none',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontWeight: 800,
    fontSize: '0.78rem',
    padding: '0.28rem 0.6rem',
    borderRadius: 6,
    cursor: 'pointer',
    boxShadow: 'var(--shadow-card)',
  },
  wrap: {
    overflowX: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    maxHeight: '16rem',
    overflowY: 'auto',
  },
  wrapFill: {
    overflowX: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    maxHeight: 'min(58vh, 28rem)',
    overflowY: 'auto',
  },
  wrapInline: {
    overflowX: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
  },
  wrapFullPage: {
    overflow: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    minHeight: 0,
    height: '100%',
    maxHeight: 'none',
  },
  table: { width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: '0.78rem' },
  tableFull: {
    width: '100%',
    borderCollapse: 'separate',
    borderSpacing: 0,
    fontSize: '0.82rem',
  },
  th: {
    position: 'sticky',
    top: 0,
    background: 'var(--bg-muted)',
    padding: '0.32rem 0.45rem',
    textAlign: 'left',
    fontWeight: 700,
    color: 'var(--text-muted)',
    zIndex: 1,
    borderBottom: '1px solid var(--border)',
    fontSize: '0.66rem',
    textTransform: 'uppercase',
  },
  td: { padding: '0.32rem 0.45rem', borderBottom: '1px solid var(--border)', verticalAlign: 'top' },
  changeList: {
    margin: 0,
    padding: 0,
    listStyle: 'none',
    display: 'grid',
    gap: '0.35rem',
    lineHeight: 1.35,
  },
  changeRow: {
    display: 'grid',
    gap: '0.12rem',
    padding: '0.28rem 0.4rem',
    borderRadius: 8,
    background: 'color-mix(in srgb, var(--accent) 5%, var(--bg-elevated))',
    border: '1px solid color-mix(in srgb, var(--accent) 12%, var(--border))',
  },
  changeLabel: {
    fontSize: '0.68rem',
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: 'var(--text-muted)',
  },
  changeHeadline: {
    fontSize: '0.8rem',
    fontWeight: 800,
    marginBottom: '0.28rem',
  },
  changeValues: {
    display: 'grid',
    gap: '0.12rem',
  },
  changePair: {
    display: 'grid',
    gridTemplateColumns: '2.2rem minmax(0, 1fr)',
    alignItems: 'baseline',
    columnGap: '0.35rem',
    fontSize: '0.78rem',
  },
  changeTag: {
    fontSize: '0.62rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  },
  changeBefore: {
    color: 'var(--text-muted)',
    fontWeight: 650,
    textDecoration: 'line-through',
    textDecorationColor: 'color-mix(in srgb, var(--text-muted) 55%, transparent)',
    overflowWrap: 'anywhere',
  },
  changeAfter: { color: 'var(--text)', fontWeight: 800, overflowWrap: 'anywhere' },
  changeTextOnly: { fontSize: '0.8rem', fontWeight: 600 },
  tdMuted: {
    padding: '0.32rem 0.45rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    verticalAlign: 'top',
    whiteSpace: 'nowrap',
  },
  pager: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.35rem',
  },
  pageMeta: { marginRight: 'auto', color: 'var(--text-muted)', fontSize: '0.75rem', fontWeight: 650 },
  pageJump: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    color: 'var(--text-muted)',
    fontSize: '0.75rem',
    fontWeight: 650,
  },
  pageInput: {
    width: 44,
    boxSizing: 'border-box',
    padding: '0.18rem 0.3rem',
    borderRadius: 6,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '0.75rem',
    fontWeight: 700,
    textAlign: 'center',
  },
  strip: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    alignItems: 'center',
    gap: '0.45rem',
    width: '100%',
    textAlign: 'left',
    border: '1px solid var(--border)',
    borderRadius: 10,
    background: 'var(--bg)',
    padding: '0.4rem 0.55rem',
    cursor: 'pointer',
    minHeight: 40,
  },
  stripLabel: {
    fontSize: '0.66rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
    whiteSpace: 'nowrap',
  },
  stripBody: {
    fontSize: '0.78rem',
    fontWeight: 650,
    color: 'var(--text)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    minWidth: 0,
  },
  stripLink: {
    fontSize: '0.75rem',
    fontWeight: 800,
    color: 'var(--accent-hover, var(--accent))',
    whiteSpace: 'nowrap',
  },
};
