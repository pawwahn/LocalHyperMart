import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Banner, Button, ConfirmDialog, LoadingBlock } from '@/shared/ui';
import {
  getTownConfig,
  listTowns,
  listTownsByIds,
  saveTownCatalogFeesAndCommissions,
  type TownVm,
} from '@/features/towns/api/townsApi';
import {
  addHomeServiceCategory,
  addHomeServiceJob,
  addHomeServiceOption,
  addHomeServiceRateLine,
  deleteHomeServiceRow,
  getHomeServicesCatalog,
  getPlatformHomeServicesSettings,
  saveHomeServicesCatalog,
  type CatalogPriceItem,
  type HomeServiceCatalogCategory,
  type HomeServiceCatalogJob,
  type HomeServiceCatalogResponse,
} from '../api/homeServicesApi';
import './CatalogAdminPanel.css';

type Props = {
  token: string;
  townId: string;
  onTownIdChange: (townId: string) => void;
};

type Draft = {
  price: string;
  enabled: boolean;
  inherit: boolean;
  appPrice: number;
  kind: string;
  townOwned: boolean;
};

function money(n: number) {
  return `₹${Number(n || 0).toFixed(0)}`;
}

function shortTown(name: string) {
  return name.replace(/\s*\(.*\)\s*$/, '').replace(/,\s*Andhra Pradesh$/i, '').trim() || name;
}

function townPlace(town: TownVm) {
  return [town.state, town.townCode].filter(Boolean).join(' · ');
}

function jobPrice(job: HomeServiceCatalogJob) {
  return Number(job.defaultPrice ?? 0);
}

const PILOT_TOWN_ID = 'a1111111-1111-4111-8111-111111111111';

export function CatalogAdminPanel({ token, townId, onTownIdChange }: Props) {
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [selectedTown, setSelectedTown] = useState<TownVm | null>(null);
  const [townQuery, setTownQuery] = useState('');
  const [categoryCode, setCategoryCode] = useState('');
  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState<HomeServiceCatalogCategory[]>([]);
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [savedSnap, setSavedSnap] = useState('');
  const [loading, setLoading] = useState(true);
  const [townsLoading, setTownsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState('');
  const [newJobName, setNewJobName] = useState('');
  const [newJobHours, setNewJobHours] = useState('2');
  const [newJobPrice, setNewJobPrice] = useState('');
  const [newTaskName, setNewTaskName] = useState<Record<string, string>>({});
  const [newTaskPrice, setNewTaskPrice] = useState<Record<string, string>>({});
  const [newRateName, setNewRateName] = useState<Record<string, string>>({});
  const [newRatePrice, setNewRatePrice] = useState<Record<string, string>>({});
  const [newRateKind, setNewRateKind] = useState<Record<string, 'LABOUR' | 'PARTS'>>({});
  const [confirmAsk, setConfirmAsk] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    danger: boolean;
    run: () => void;
  } | null>(null);
  const autoTownPicked = useRef(false);
  const [appBookingFee, setAppBookingFee] = useState('0');
  const [townBookingFee, setTownBookingFee] = useState('0');
  const [instaBuyerPct, setInstaBuyerPct] = useState('0');
  const [instaHelperPct, setInstaHelperPct] = useState('15');
  const [appInstaBuyerPct, setAppInstaBuyerPct] = useState('0');
  const [appInstaHelperPct, setAppInstaHelperPct] = useState('15');
  const [appLabourPct, setAppLabourPct] = useState('15');
  const [townLabourPct, setTownLabourPct] = useState('15');
  const [feesBusy, setFeesBusy] = useState(false);

  function applyCatalog(data: HomeServiceCatalogResponse) {
    const cats = data.categories ?? [];
    const nextDraft = buildDraft(cats, Boolean(townId));
    setCategories(cats);
    setCategoryCode((current) => (cats.some((cat) => cat.code === current) ? current : cats[0]?.code || ''));
    setDraft(nextDraft);
    setSavedSnap(snapshot(nextDraft));
  }

  useEffect(() => {
    if (!token) return;
    setTownsLoading(true);
    void listTowns(token)
      .then((rows) => {
        setTowns(rows);
        if (townId) {
          autoTownPicked.current = true;
          return;
        }
        if (!autoTownPicked.current && rows.length > 0) {
          autoTownPicked.current = true;
          const pilot = rows.find((town) => town.id === PILOT_TOWN_ID) ?? rows[0];
          onTownIdChange(pilot.id);
        }
      })
      .catch(() => setTowns([]))
      .finally(() => setTownsLoading(false));
  }, [token, townId, onTownIdChange]);

  useEffect(() => {
    if (!townId) {
      setSelectedTown(null);
      return;
    }
    const known = towns.find((town) => town.id === townId);
    if (known) {
      setSelectedTown(known);
      return;
    }
    if (!token) return;
    let cancelled = false;
    void listTownsByIds(token, [townId]).then((rows) => {
      if (!cancelled) setSelectedTown(rows[0] ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [token, townId, towns]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void getHomeServicesCatalog(token, townId || undefined)
      .then((data) => {
        if (cancelled) return;
        applyCatalog(data);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load catalog');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, townId]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void getPlatformHomeServicesSettings(token)
      .then((s) => {
        if (cancelled || !s) return;
        setAppBookingFee(String(s.servicesBookingFeeFlat ?? 0));
        setAppInstaBuyerPct(String(s.instaAssistBuyerCommissionPercent ?? 0));
        setAppInstaHelperPct(String(s.instaAssistLabourCommissionPercent ?? 15));
        setAppLabourPct(String(s.labourCommissionPercent ?? 15));
        if (!townId) {
          setInstaBuyerPct(String(s.instaAssistBuyerCommissionPercent ?? 0));
          setInstaHelperPct(String(s.instaAssistLabourCommissionPercent ?? 15));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token, townId]);

  useEffect(() => {
    if (!token || !townId) return;
    let cancelled = false;
    void getTownConfig(token, townId)
      .then((cfg) => {
        if (cancelled) return;
        setTownBookingFee(String(cfg.homeServicesBookingFeeFlat ?? appBookingFee));
        setTownLabourPct(String(cfg.homeServicesLabourCommissionPercent ?? appLabourPct));
        setInstaBuyerPct(String(cfg.instaAssistBuyerCommissionPercent ?? appInstaBuyerPct));
        setInstaHelperPct(String(cfg.instaAssistLabourCommissionPercent ?? appInstaHelperPct));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token, townId, appBookingFee, appLabourPct, appInstaBuyerPct, appInstaHelperPct]);

  const dirty = snapshot(draft) !== savedSnap;

  const matchingTowns = useMemo(() => {
    const q = townQuery.trim().toLowerCase();
    const rows = towns.filter((town) => {
      if (!q) return true;
      return `${town.displayName} ${town.townCode} ${town.state ?? ''} ${town.stateCode}`.toLowerCase().includes(q);
    });
    return rows;
  }, [towns, townQuery]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categories
      .filter((c) => !categoryCode || c.code === categoryCode)
      .map((category) => ({
        ...category,
        subJobs: category.subJobs
          .map((job) => {
            if (!q) return job;
            const jobHit = `${job.name} ${job.code}`.toLowerCase().includes(q);
            const options = (job.options ?? []).filter((o) => jobHit || `${o.name} ${o.code}`.toLowerCase().includes(q));
            const rateCard = (job.rateCard ?? []).filter((r) => jobHit || `${r.name} ${r.code}`.toLowerCase().includes(q));
            if (!jobHit && options.length === 0 && rateCard.length === 0) return null;
            return { ...job, options, rateCard };
          })
          .filter((job): job is HomeServiceCatalogJob => job != null),
      }))
      .filter((c) => c.subJobs.length > 0 || (!q && (!categoryCode || c.code === categoryCode)));
  }, [categories, categoryCode, query]);

  const townOwned = useMemo(
    () => Object.values(draft).some((row) => row.kind !== 'CATEGORY' && row.townOwned && !row.inherit),
    [draft],
  );

  function patch(code: string, next: Partial<Draft>) {
    setDraft((prev) => ({ ...prev, [code]: { ...prev[code], ...next } }));
  }

  function applyScope(nextTownId: string) {
    autoTownPicked.current = true;
    setNotice(null);
    onTownIdChange(nextTownId);
  }

  function selectScope(nextTownId: string) {
    if (nextTownId === townId) return;
    if (!dirty) {
      applyScope(nextTownId);
      return;
    }
    setConfirmAsk({
      title: 'Leave without saving?',
      description: townId
        ? 'This town has unsaved rate changes.'
        : 'Starter prices have unsaved rate changes.',
      confirmLabel: 'Leave',
      danger: false,
      run: () => applyScope(nextTownId),
    });
  }

  function askIfDirty(title: string, description: string, run: () => void) {
    if (!dirty) {
      run();
      return;
    }
    setConfirmAsk({
      title,
      description,
      confirmLabel: 'Continue',
      danger: false,
      run,
    });
  }

  async function save() {
    if (!token) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const items: CatalogPriceItem[] = Object.entries(draft).map(([code, row]) => {
        const price = Number(row.price);
        if (!Number.isFinite(price) || price < 0) {
          throw new Error(`Enter a price of 0 or more for ${code}`);
        }
        return {
          code,
          price,
          enabled: row.enabled,
          inherit: Boolean(townId) && row.inherit,
        };
      });
      const saved = await saveHomeServicesCatalog(token, items, townId || undefined);
      applyCatalog(saved);
      setNotice(
        townId
          ? `${selectedTown ? shortTown(selectedTown.displayName) : 'Town'} rates saved. Other towns are unchanged.`
          : 'Starter prices saved. Towns that already have their own rates keep those rates.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  async function saveTownFees() {
    if (!token || !townId) return;
    const fee = Number(townBookingFee);
    const labour = Number(townLabourPct);
    const booker = Number(instaBuyerPct);
    const helper = Number(instaHelperPct);
    if (!Number.isFinite(fee) || fee < 0) {
      setError('Booking fee must be ₹0 or more');
      return;
    }
    if (!Number.isFinite(labour) || labour < 0 || labour > 100) {
      setError('Labour commission % must be 0 to 100');
      return;
    }
    if (
      !Number.isFinite(booker) ||
      booker < 0 ||
      booker > 100 ||
      !Number.isFinite(helper) ||
      helper < 0 ||
      helper > 100
    ) {
      setError('InstaAssist booker and helper % must be 0 to 100');
      return;
    }
    setFeesBusy(true);
    setError(null);
    setNotice(null);
    try {
      await saveTownCatalogFeesAndCommissions(token, townId, {
        bookingFeeFlat: fee,
        labourCommissionPercent: labour,
        instaBookerPercent: booker,
        instaHelperPercent: helper,
      });
      setNotice('Town fees and commission saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save fees');
    } finally {
      setFeesBusy(false);
    }
  }

  function copyAppRates() {
    setDraft((prev) => {
      const next = { ...prev };
      for (const [code, row] of Object.entries(prev)) {
        if (row.kind === 'CATEGORY') continue;
        next[code] = { ...row, price: String(row.appPrice), inherit: false, townOwned: true };
      }
      return next;
    });
    setNotice('Starter prices copied into this town. Save to keep them as this town’s rates.');
  }

  async function addCategory() {
    if (!token || townId) return;
    if (dirty) {
      askIfDirty('Discard unsaved rates?', 'Adding a category discards the unsaved rate edits.', () => {
        void addCategoryNow();
      });
      return;
    }
    await addCategoryNow();
  }

  async function addCategoryNow() {
    if (!token || townId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const name = newCategory.trim();
      const saved = await addHomeServiceCategory(token, name);
      applyCatalog(saved);
      const created = (saved.categories ?? []).find((category) => category.name === name);
      if (created) setCategoryCode(created.code);
      setNewCategory('');
      setNotice('Category added. Add a service under it, then set town rates.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add category');
    } finally {
      setBusy(false);
    }
  }

  async function addJob(categoryCode: string) {
    if (!token || townId) return;
    if (dirty) {
      askIfDirty('Discard unsaved rates?', 'Adding a service discards the unsaved rate edits.', () => {
        void addJobNow(categoryCode);
      });
      return;
    }
    await addJobNow(categoryCode);
  }

  async function addJobNow(categoryCode: string) {
    if (!token || townId) return;
    const hours = Number(newJobHours);
    const price = Number(newJobPrice);
    if (!categoryCode) {
      setError('Choose a category, then add the service');
      return;
    }
    if (!newJobName.trim() || !Number.isFinite(hours) || hours <= 0 || !Number.isFinite(price) || price < 0) {
      setError('Enter a service name, hours, and price');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await addHomeServiceJob(token, {
        categoryCode,
        name: newJobName.trim(),
        price,
        durationMinutes: Math.round(hours * 60),
      });
      applyCatalog(saved);
      setCategoryCode(categoryCode);
      setNewJobName('');
      setNewJobPrice('');
      setNotice('Service added. Set each town’s rate if this town should charge differently.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add service');
    } finally {
      setBusy(false);
    }
  }

  async function addTask(jobCode: string) {
    if (!token || townId) return;
    if (dirty) {
      askIfDirty('Discard unsaved rates?', 'Adding a task discards the unsaved rate edits.', () => {
        void addTaskNow(jobCode);
      });
      return;
    }
    await addTaskNow(jobCode);
  }

  async function addTaskNow(jobCode: string) {
    if (!token || townId) return;
    const name = (newTaskName[jobCode] ?? '').trim();
    const price = Number(newTaskPrice[jobCode] ?? '0');
    if (!name || !Number.isFinite(price) || price < 0) {
      setError('Enter a task name and price');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await addHomeServiceOption(token, jobCode, name, price);
      applyCatalog(saved);
      setNewTaskName((prev) => ({ ...prev, [jobCode]: '' }));
      setNewTaskPrice((prev) => ({ ...prev, [jobCode]: '' }));
      setNotice('Task added to this service.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add task');
    } finally {
      setBusy(false);
    }
  }

  async function addRateLine(jobCode: string) {
    if (!token || townId) return;
    if (dirty) {
      askIfDirty('Discard unsaved rates?', 'Adding a rate line discards the unsaved rate edits.', () => {
        void addRateLineNow(jobCode);
      });
      return;
    }
    await addRateLineNow(jobCode);
  }

  async function addRateLineNow(jobCode: string) {
    if (!token || townId) return;
    const name = (newRateName[jobCode] ?? '').trim();
    const price = Number(newRatePrice[jobCode] ?? '0');
    const kind = newRateKind[jobCode] ?? 'LABOUR';
    if (!name || !Number.isFinite(price) || price < 0) {
      setError('Enter a rate line name and price');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await addHomeServiceRateLine(token, jobCode, name, price, kind);
      applyCatalog(saved);
      setNewRateName((prev) => ({ ...prev, [jobCode]: '' }));
      setNewRatePrice((prev) => ({ ...prev, [jobCode]: '' }));
      setNotice('Rate line added to this service.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add rate line');
    } finally {
      setBusy(false);
    }
  }

  function deleteRow(code: string, title: string, kind: string) {
    if (!token || townId) return;
    const extra =
      kind === 'category'
        ? 'Services under it are removed too. '
        : kind === 'service'
          ? 'Tasks under it are removed too. '
          : '';
    const unsaved = dirty ? ' Unsaved rate edits will be discarded.' : '';
    setConfirmAsk({
      title: `Delete ${title}?`,
      description: `${extra}This removes it for every town.${unsaved}`,
      confirmLabel: 'Delete',
      danger: true,
      run: () => {
        void deleteRowNow(code, title);
      },
    });
  }

  async function deleteRowNow(code: string, title: string) {
    if (!token || townId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await deleteHomeServiceRow(token, code);
      applyCatalog(saved);
      setNotice(`${title} deleted.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete row');
    } finally {
      setBusy(false);
    }
  }

  const townLabel = selectedTown ? shortTown(selectedTown.displayName) : townId ? 'This town' : 'Starter prices';
  const addCategoryCode = categoryCode;

  return (
    <div className="hs-cat">
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}
      <div className="hs-cat-modes" role="group" aria-label="Rate scope">
        <button
          type="button"
          className="hs-cat-mode"
          aria-pressed={Boolean(townId)}
          onClick={() => {
            if (townId) return;
            const fallback = selectedTown?.id || towns.find((town) => town.id === PILOT_TOWN_ID)?.id || towns[0]?.id;
            if (fallback) selectScope(fallback);
          }}
        >
          Town rates
        </button>
        <button type="button" className="hs-cat-mode" aria-pressed={!townId} onClick={() => selectScope('')}>
          Starter prices
        </button>
      </div>

      <div className="hs-cat-layout">
        <aside className="hs-cat-rail" aria-label="Towns">
          <div className="hs-cat-rail-head">
            <div className="hs-cat-rail-title">
              <strong>Towns</strong>
              <span>
                {townsLoading ? 'Loading…' : `${matchingTowns.length} of ${towns.length}`}
              </span>
            </div>
            <input
              className="hs-cat-search"
              value={townQuery}
              onChange={(e) => setTownQuery(e.target.value)}
              placeholder="Search town, code, state"
              aria-label="Search towns"
            />
          </div>
          <div className="hs-cat-towns">
            {matchingTowns.length === 0 ? <p className="hs-cat-empty">No town matches.</p> : null}
            {matchingTowns.map((town) => {
              const current = town.id === townId;
              return (
                <button
                  key={town.id}
                  type="button"
                  className="hs-cat-town"
                  aria-current={current ? 'true' : undefined}
                  onClick={() => selectScope(town.id)}
                >
                  <span>
                    <b>{shortTown(town.displayName)}</b>
                    <span>
                      {townPlace(town) || town.displayName}
                      {town.status !== 'ENABLED' ? ' · off' : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="hs-cat-main">
          <div className="hs-cat-context">
            <div>
              <h2>{townLabel}</h2>
              <p>
                {townId
                  ? `${selectedTown ? townPlace(selectedTown) || selectedTown.displayName : 'Selected town'}. Buyers in this town book at these rates.`
                  : 'Starter prices fill a town until that town saves its own rates. Add or delete any row here.'}
              </p>
            </div>
            <div className="hs-cat-actions">
              {townId ? (
                <span className={townOwned ? 'hs-cat-badge own' : 'hs-cat-badge starter'}>
                  {townOwned ? 'Own rates' : 'Using starter'}
                </span>
              ) : (
                <span className="hs-cat-badge starter">Starter</span>
              )}
              {dirty ? <span className="hs-cat-badge dirty">Unsaved</span> : null}
              {townId ? (
                <Button variant="secondary" disabled={busy || loading} onClick={copyAppRates}>
                  Copy starter
                </Button>
              ) : null}
              <Button disabled={busy || loading} onClick={() => void save()}>
                {busy ? 'Saving…' : townId ? 'Save town rates' : 'Save starter prices'}
              </Button>
            </div>
          </div>

          {townId ? (
            <section className="hs-cat-fees">
              <div className="hs-cat-fees-head">
                <strong>Fees and commission</strong>
                <small>Town overrides · app booking ₹{appBookingFee} · labour {appLabourPct}%</small>
              </div>
              <p className="hs-cat-fees-sub">Technician work (repair)</p>
              <div className="hs-cat-fees-row">
                <label>
                  Booking fee ₹
                  <input
                    inputMode="decimal"
                    value={townBookingFee}
                    onChange={(e) => setTownBookingFee(e.target.value)}
                    aria-label="Town booking fee for repair"
                  />
                </label>
                <label>
                  Labour commission %
                  <input
                    inputMode="decimal"
                    value={townLabourPct}
                    onChange={(e) => setTownLabourPct(e.target.value)}
                    title={`App default ${appLabourPct}% (Home Services → Settings)`}
                    aria-label="Town labour commission percent for technician repair"
                  />
                </label>
              </div>
              <p className="hs-cat-fees-sub">InstaAssist</p>
              <div className="hs-cat-fees-row">
                <label>
                  Booker %
                  <input
                    inputMode="decimal"
                    value={instaBuyerPct}
                    onChange={(e) => setInstaBuyerPct(e.target.value)}
                    aria-label="InstaAssist booker percent"
                  />
                </label>
                <label>
                  Helper %
                  <input
                    inputMode="decimal"
                    value={instaHelperPct}
                    onChange={(e) => setInstaHelperPct(e.target.value)}
                    aria-label="InstaAssist helper percent"
                  />
                </label>
              </div>
              <div className="hs-cat-fees-foot">
                <Button variant="secondary" disabled={feesBusy || loading} onClick={() => void saveTownFees()}>
                  {feesBusy ? 'Saving…' : 'Save fees'}
                </Button>
              </div>
            </section>
          ) : null}

          <div className="hs-cat-tools">
            <div className="hs-cat-cats" role="group" aria-label="Category">
              <button
                type="button"
                className="hs-cat-cat"
                aria-pressed={!categoryCode}
                onClick={() => setCategoryCode('')}
              >
                All
              </button>
              {categories.map((category) => (
                <button
                  key={category.code}
                  type="button"
                  className="hs-cat-cat"
                  aria-pressed={categoryCode === category.code}
                  onClick={() => setCategoryCode(category.code)}
                >
                  {category.name}
                </button>
              ))}
            </div>
            <input
              className="hs-cat-find"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find job, issue, rate card"
              aria-label="Find job or option"
            />
          </div>
          {townId ? (
            <p className="hs-cat-empty">Add or delete rows under Starter prices. This town can then set its own rate.</p>
          ) : (
            <div className="hs-cat-add">
              <input
                className="hs-cat-search"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="New category, e.g. Event help"
                aria-label="New category name"
              />
              <Button variant="secondary" disabled={busy || loading || !newCategory.trim()} onClick={() => void addCategory()}>
                Add category
              </Button>
              <input
                className="hs-cat-search"
                value={newJobName}
                onChange={(e) => setNewJobName(e.target.value)}
                placeholder="New service, e.g. Parcel work"
                aria-label="New service name"
              />
              <input
                className="hs-cat-price"
                inputMode="decimal"
                value={newJobHours}
                onChange={(e) => setNewJobHours(e.target.value)}
                aria-label="New service hours"
                placeholder="Hours"
              />
              <input
                className="hs-cat-price"
                inputMode="decimal"
                value={newJobPrice}
                onChange={(e) => setNewJobPrice(e.target.value)}
                aria-label="New service price"
                placeholder="₹"
              />
              <Button
                disabled={busy || loading || !addCategoryCode || !newJobName.trim()}
                onClick={() => void addJob(addCategoryCode)}
              >
                Add service
              </Button>
            </div>
          )}

          {loading ? <LoadingBlock variant="panel" /> : null}
          {!loading && visible.length === 0 ? <p className="hs-cat-empty">No job matches this search.</p> : null}
          {visible.map((category) => (
            <section key={category.code} className="hs-cat-section">
              <div className="hs-cat-cathead">
                <div>
                  <strong>{category.name}</strong>
                  <span>
                    {category.subJobs.length} service{category.subJobs.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="hs-cat-cathead-actions">
                  <label className="hs-cat-check">
                    <input
                      type="checkbox"
                      checked={draft[category.code]?.enabled ?? category.enabled}
                      onChange={(e) => patch(category.code, { enabled: e.target.checked })}
                    />
                    On in {townId ? 'this town' : 'starter'}
                  </label>
                  {!townId ? (
                    <button
                      type="button"
                      className="hs-cat-delete"
                      disabled={busy || loading}
                      onClick={() => void deleteRow(category.code, category.name, 'category')}
                    >
                      Delete
                    </button>
                  ) : null}
                </div>
              </div>
              {category.subJobs.length === 0 ? (
                <p className="hs-cat-empty inset">No service yet. Add one above.</p>
              ) : null}
              <PackedJobGrid jobs={category.subJobs}>
                {(job) => {
                  const nestedCount = (job.options ?? []).length + (job.rateCard ?? []).length;
                  const showDelete = !townId;
                  return (
                    <>
                      <PriceRow
                        title={job.name}
                        meta={`${job.pricingKind === 'VISIT_THEN_QUOTE' ? 'Visit then quote' : 'Fixed'} · starts ${money(job.startsAt ?? jobPrice(job))}`}
                        code={job.code}
                        draft={draft[job.code]}
                        townMode={Boolean(townId)}
                        onPatch={patch}
                        onDelete={townId ? undefined : () => void deleteRow(job.code, job.name, 'service')}
                        busy={busy || loading}
                        job
                      />
                      {nestedCount > 0 ? (
                        <div className={`hs-cat-cols${showDelete ? ' with-delete' : ''}`} aria-hidden="true">
                          <span>Item</span>
                          <span>On</span>
                          <span>Price</span>
                          {showDelete ? <span> </span> : null}
                        </div>
                      ) : null}
                      {(job.options ?? []).map((option) => (
                        <PriceRow
                          key={option.code}
                          title={option.name}
                          meta={`${option.groupLabel} · ${option.priceMode === 'REPLACE' ? 'sets visit price' : 'adds to price'}`}
                          code={option.code}
                          draft={draft[option.code]}
                          townMode={Boolean(townId)}
                          onPatch={patch}
                          onDelete={townId ? undefined : () => void deleteRow(option.code, option.name, 'task')}
                          busy={busy || loading}
                          nested
                        />
                      ))}
                      {(job.rateCard ?? []).map((line) => (
                        <PriceRow
                          key={line.code}
                          title={line.name}
                          meta={`Rate card · ${line.kind === 'PARTS' ? 'Parts' : 'Labour'}`}
                          code={line.code}
                          draft={draft[line.code]}
                          townMode={Boolean(townId)}
                          onPatch={patch}
                          onDelete={townId ? undefined : () => void deleteRow(line.code, line.name, 'rate')}
                          busy={busy || loading}
                          nested
                        />
                      ))}
                      {!townId ? (
                        <div className="hs-cat-add nested">
                          <input
                            className="hs-cat-search"
                            value={newTaskName[job.code] ?? ''}
                            onChange={(e) => setNewTaskName((prev) => ({ ...prev, [job.code]: e.target.value }))}
                            placeholder="Add task, e.g. Parcel drop"
                            aria-label={`Add task to ${job.name}`}
                          />
                          <input
                            className="hs-cat-price"
                            inputMode="decimal"
                            value={newTaskPrice[job.code] ?? ''}
                            onChange={(e) => setNewTaskPrice((prev) => ({ ...prev, [job.code]: e.target.value }))}
                            placeholder="₹"
                            aria-label={`Task price for ${job.name}`}
                          />
                          <Button
                            variant="secondary"
                            disabled={busy || loading || !(newTaskName[job.code] ?? '').trim()}
                            onClick={() => void addTask(job.code)}
                          >
                            Add task
                          </Button>
                          {job.pricingKind === 'VISIT_THEN_QUOTE' || (job.rateCard ?? []).length > 0 ? (
                            <>
                              <input
                                className="hs-cat-search"
                                value={newRateName[job.code] ?? ''}
                                onChange={(e) => setNewRateName((prev) => ({ ...prev, [job.code]: e.target.value }))}
                                placeholder="Add rate line, e.g. Fan motor"
                                aria-label={`Add rate line to ${job.name}`}
                              />
                              <select
                                className="hs-cat-kind"
                                value={newRateKind[job.code] ?? 'LABOUR'}
                                onChange={(e) =>
                                  setNewRateKind((prev) => ({
                                    ...prev,
                                    [job.code]: e.target.value === 'PARTS' ? 'PARTS' : 'LABOUR',
                                  }))
                                }
                                aria-label={`Rate line kind for ${job.name}`}
                              >
                                <option value="LABOUR">Labour</option>
                                <option value="PARTS">Parts</option>
                              </select>
                              <input
                                className="hs-cat-price"
                                inputMode="decimal"
                                value={newRatePrice[job.code] ?? ''}
                                onChange={(e) => setNewRatePrice((prev) => ({ ...prev, [job.code]: e.target.value }))}
                                placeholder="₹"
                                aria-label={`Rate line price for ${job.name}`}
                              />
                              <Button
                                variant="secondary"
                                disabled={busy || loading || !(newRateName[job.code] ?? '').trim()}
                                onClick={() => void addRateLine(job.code)}
                              >
                                Add rate
                              </Button>
                            </>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  );
                }}
              </PackedJobGrid>
            </section>
          ))}
        </section>
      </div>
      <ConfirmDialog
        open={Boolean(confirmAsk)}
        title={confirmAsk?.title ?? ''}
        description={confirmAsk?.description ?? ''}
        confirmLabel={confirmAsk?.confirmLabel}
        danger={confirmAsk?.danger ?? true}
        busy={busy}
        onConfirm={() => {
          const next = confirmAsk;
          setConfirmAsk(null);
          next?.run();
        }}
        onClose={() => {
          if (!busy) setConfirmAsk(null);
        }}
      />
    </div>
  );
}

const PACK_ROW = 4;

type JobPlace = { col: number; row: number; span: number };

function samePlace(a: Record<string, JobPlace>, b: Record<string, JobPlace>) {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => {
    const left = a[key];
    const right = b[key];
    return Boolean(right) && left.col === right.col && left.row === right.row && left.span === right.span;
  });
}

function PackedJobGrid({
  jobs,
  children,
}: {
  jobs: HomeServiceCatalogJob[];
  children: (job: HomeServiceCatalogJob) => ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 900px)').matches : false,
  );
  const [place, setPlace] = useState<Record<string, JobPlace>>({});
  const jobKey = jobs.map((job) => job.code).join('|');

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const pack = () => {
      if (narrow) {
        setPlace((prev) => (Object.keys(prev).length === 0 ? prev : {}));
        return;
      }
      const cards = [...root.querySelectorAll<HTMLElement>(':scope > .hs-cat-job')];
      if (cards.length !== jobs.length || cards.some((card) => card.offsetHeight === 0)) return;
      const gap = 0.45 * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
      const colH = [1, 1];
      const next: Record<string, JobPlace> = {};
      jobs.forEach((job, index) => {
        const col = colH[0] <= colH[1] ? 0 : 1;
        const span = Math.max(1, Math.ceil((cards[index].offsetHeight + gap) / PACK_ROW));
        next[job.code] = { col: col + 1, row: colH[col], span };
        colH[col] += span;
      });
      setPlace((prev) => (samePlace(prev, next) ? prev : next));
    };

    pack();
    const observer = new ResizeObserver(pack);
    observer.observe(root);
    root.querySelectorAll(':scope > .hs-cat-job').forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [jobKey, jobs, narrow]);

  const packed = !narrow && jobs.length > 0 && jobs.every((job) => place[job.code]);

  return (
    <div ref={rootRef} className={`hs-cat-jobs${narrow ? ' is-single' : ''}${packed ? ' is-packed' : ''}`}>
      {jobs.map((job) => {
        const slot = packed ? place[job.code] : undefined;
        return (
          <div
            key={job.code}
            className="hs-cat-job"
            style={
              slot
                ? { gridColumn: slot.col, gridRow: `${slot.row} / span ${slot.span}` }
                : undefined
            }
          >
            {children(job)}
          </div>
        );
      })}
    </div>
  );
}

function PriceRow({
  title,
  meta,
  code,
  draft,
  townMode,
  onPatch,
  onDelete,
  busy,
  nested,
  job,
}: {
  title: string;
  meta: string;
  code: string;
  draft?: Draft;
  townMode: boolean;
  onPatch: (code: string, next: Partial<Draft>) => void;
  onDelete?: () => void;
  busy?: boolean;
  nested?: boolean;
  job?: boolean;
}) {
  if (!draft) return null;
  const custom = townMode && !draft.inherit && Number(draft.price) !== draft.appPrice;
  return (
    <div className={`hs-cat-row${nested ? ' nested' : ''}${job ? ' job' : ''}${onDelete ? ' with-delete' : ''}`}>
      <div className="hs-cat-cell name">
        <div className="hs-cat-title">{title}</div>
        <div className="hs-cat-meta">
          {meta}
          {townMode && (draft.inherit || Number(draft.price) !== draft.appPrice)
            ? ` · starter ${money(draft.appPrice)}`
            : ''}
        </div>
      </div>
      <label className="hs-cat-cell on hs-cat-check">
        <input
          type="checkbox"
          checked={draft.enabled}
          onChange={(e) => onPatch(code, { enabled: e.target.checked })}
        />
        On
      </label>
      <div className="hs-cat-cell price hs-cat-pricewrap">
        <input
          className="hs-cat-price"
          inputMode="decimal"
          disabled={townMode && draft.inherit}
          value={draft.price}
          onChange={(e) => onPatch(code, { price: e.target.value, inherit: false, townOwned: true })}
          aria-label={`${title} price`}
        />
        {townMode && (draft.inherit || custom) ? (
          <button
            type="button"
            className="hs-cat-starter"
            onClick={() =>
              onPatch(code, {
                inherit: !draft.inherit,
                price: draft.inherit ? draft.price : String(draft.appPrice),
                townOwned: draft.inherit,
              })
            }
          >
            {draft.inherit ? 'Set town price' : 'Use starter'}
          </button>
        ) : null}
      </div>
      {onDelete ? (
        <div className="hs-cat-cell act">
          <button type="button" className="hs-cat-delete" disabled={busy} onClick={onDelete}>
            Delete
          </button>
        </div>
      ) : null}
    </div>
  );
}

function snapshot(draft: Record<string, Draft>) {
  return JSON.stringify(
    Object.keys(draft)
      .sort()
      .map((code) => {
        const row = draft[code];
        return [code, row.price, row.enabled, row.inherit];
      }),
  );
}

function buildDraft(categories: HomeServiceCatalogCategory[], townMode: boolean): Record<string, Draft> {
  const out: Record<string, Draft> = {};
  for (const category of categories) {
    out[category.code] = {
      price: '0',
      enabled: category.enabled !== false,
      inherit: false,
      appPrice: 0,
      kind: 'CATEGORY',
      townOwned: false,
    };
    for (const job of category.subJobs) {
      const app = Number(job.appPrice ?? job.defaultPrice ?? 0);
      out[job.code] = priceDraft(job.defaultPrice, job.townPrice, app, job.enabled, townMode, 'JOB', job.priceSource);
      for (const option of job.options ?? []) {
        const optionApp = Number(option.appPrice ?? option.price ?? 0);
        out[option.code] = priceDraft(
          option.price,
          option.townPrice,
          optionApp,
          option.enabled,
          townMode,
          'OPTION',
          option.priceSource,
        );
      }
      for (const line of job.rateCard ?? []) {
        const lineApp = Number(line.appPrice ?? line.price ?? 0);
        out[line.code] = priceDraft(line.price, line.townPrice, lineApp, line.enabled, townMode, 'RATE', line.priceSource);
      }
    }
  }
  return out;
}

function priceDraft(
  price: number | undefined,
  townPrice: number | null | undefined,
  appPrice: number,
  enabled: boolean,
  townMode: boolean,
  kind: string,
  priceSource?: string,
): Draft {
  const owned = townMode && (townPrice != null || priceSource === 'TOWN_OVERRIDE');
  return {
    price: String(townMode && townPrice != null ? townPrice : price ?? 0),
    enabled: enabled !== false,
    inherit: false,
    appPrice,
    kind,
    townOwned: owned,
  };
}
