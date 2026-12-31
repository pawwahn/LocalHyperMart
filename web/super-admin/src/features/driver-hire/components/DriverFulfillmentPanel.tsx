import { useCallback, useEffect, useMemo, useState } from 'react';
import { Banner, Button, LoadingBlock } from '@/shared/ui';
import { listTowns, type TownVm } from '@/features/towns/api/townsApi';
import {
  DEFAULT_REPORT_DATE_PRESET,
  applyReportDatePreset,
  rangeForReportPreset,
  type ReportDatePreset,
} from '@hlm-dates/istReportPresets';
import { DateRangePresetBar } from '@hlm-dates/DateRangePresetBar';
import {
  fetchDriverHireFulfillmentMetrics,
  listHireDrivers,
  type DriverHireFulfillmentMetrics,
  type HireDriverProfile,
} from '../api/hireDriversApi';
import './DriverFulfillmentPanel.css';

type Props = { token: string };

function shortTown(name: string) {
  return name.replace(/\s*\(.*\)\s*$/, '').replace(/,\s*Andhra Pradesh$/i, '').trim() || name;
}

export function DriverFulfillmentPanel({ token }: Props) {
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [townId, setTownId] = useState('');
  const [drivers, setDrivers] = useState<HireDriverProfile[]>([]);
  const [metrics, setMetrics] = useState<DriverHireFulfillmentMetrics | null>(null);
  const initialRange = rangeForReportPreset(DEFAULT_REPORT_DATE_PRESET);
  const [preset, setPreset] = useState<ReportDatePreset>(DEFAULT_REPORT_DATE_PRESET);
  const [fromYmd, setFromYmd] = useState(initialRange.from);
  const [toYmd, setToYmd] = useState(initialRange.to);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const metricsByUser = useMemo(() => {
    const map = new Map<string, DriverHireFulfillmentMetrics['rows'][number]>();
    for (const row of metrics?.rows ?? []) {
      map.set(row.driverUserId, row);
    }
    return map;
  }, [metrics]);

  const load = useCallback(async () => {
    if (!token || !townId) return;
    setLoading(true);
    setError(null);
    try {
      const [driverRows, stats] = await Promise.all([
        listHireDrivers(token, townId),
        fetchDriverHireFulfillmentMetrics(token, { townId, from: fromYmd, to: toYmd }),
      ]);
      setDrivers(driverRows.filter((d) => d.approvalStatus === 'APPROVED'));
      setMetrics(stats);
    } catch (e) {
      setDrivers([]);
      setMetrics(null);
      setError(e instanceof Error ? e.message : 'Could not load driver fulfillment');
    } finally {
      setLoading(false);
    }
  }, [token, townId, fromYmd, toYmd]);

  useEffect(() => {
    if (!token) return;
    void listTowns(token)
      .then((list) => {
        setTowns(list);
        setTownId((prev) => prev || list[0]?.id || '');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load towns'));
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return drivers
      .filter((row) => {
        if (row.townId !== townId) return false;
        if (!q) return true;
        return `${row.displayName} ${row.phone ?? ''}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aCount = metricsByUser.get(a.userId)?.completedInRange ?? 0;
        const bCount = metricsByUser.get(b.userId)?.completedInRange ?? 0;
        return bCount - aCount || a.displayName.localeCompare(b.displayName);
      });
  }, [drivers, townId, query, metricsByUser]);

  const kpis = useMemo(() => {
    const accepting = drivers.filter((d) => d.onlineStatus).length;
    return {
      approved: drivers.length,
      accepting,
      trips: metrics?.summary.completedInRange ?? 0,
      active: metrics?.summary.driversWithTripsInRange ?? 0,
    };
  }, [drivers, metrics]);

  return (
    <div className="dh-fulfill">
      {error ? <Banner tone="danger">{error}</Banner> : null}

      <p className="dh-fulfill-hint">
        Completed <strong>Hire a driver</strong> trips per driver. Drivers turn availability on from the driver app —
        same desk toggle as technicians.
      </p>

      <div className="dh-fulfill-kpis">
        <div>
          <span>Approved drivers</span>
          <strong>{kpis.approved}</strong>
        </div>
        <div>
          <span>Online now</span>
          <strong>{kpis.accepting}</strong>
        </div>
        <div>
          <span>Trips (range)</span>
          <strong>{kpis.trips}</strong>
        </div>
        <div>
          <span>Drivers with trips</span>
          <strong>{kpis.active}</strong>
        </div>
      </div>

      <DateRangePresetBar
        preset={preset}
        from={fromYmd}
        to={toYmd}
        onPresetChange={(next: ReportDatePreset) => applyReportDatePreset(next, setPreset, setFromYmd, setToYmd)}
        onFromChange={setFromYmd}
        onToChange={setToYmd}
        ariaLabel="Completed trips date range"
        dense
      />

      <div className="dh-fulfill-toolbar">
        <label>
          Town
          <select value={townId} onChange={(e) => setTownId(e.target.value)}>
            {towns.map((t) => (
              <option key={t.id} value={t.id}>
                {shortTown(t.displayName)}
              </option>
            ))}
          </select>
        </label>
        <label className="grow">
          Search
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or mobile" />
        </label>
        <Button type="button" size="sm" variant="secondary" onClick={() => void load()}>
          Refresh
        </Button>
      </div>

      {loading ? <LoadingBlock variant="panel" /> : null}
      {!loading && visible.length === 0 ? <p className="dh-fulfill-hint">No approved drivers in this town.</p> : null}
      {!loading && visible.length > 0 ? (
        <div className="dh-fulfill-table-wrap">
          <table className="dh-fulfill-table">
            <thead>
              <tr>
                <th>Driver</th>
                <th>Mobile</th>
                <th>Desk</th>
                <th>Trips (range)</th>
                <th>All time</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const stats = metricsByUser.get(row.userId);
                return (
                  <tr key={row.id}>
                    <td>{row.displayName}</td>
                    <td>
                      {row.phone ? (
                        <a href={`tel:${row.phone}`} className="dh-fulfill-phone">
                          {row.phone}
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <span className={row.onlineStatus ? 'pill on' : 'pill off'}>
                        {row.onlineStatus ? 'Accepting trips' : 'Unavailable'}
                      </span>
                    </td>
                    <td className="num">{stats?.completedInRange ?? 0}</td>
                    <td className="num muted">{stats?.lifetimeCompleted ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}