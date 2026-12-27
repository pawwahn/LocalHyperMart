import { useEffect, useId, useRef, useState } from 'react';
import {
  geocodeGeoAddress,
  searchGeoAddresses,
  shortGeoLabel,
  type GeoAddressHit,
} from '@/features/geo/geoApi';
import type { TownVm } from '@/features/towns/api/townsApi';

type Props = {
  token: string;
  value: string;
  onChange: (next: string) => void;
  onAnchor: (hit: { lat: number; lng: number } | null, pinned: boolean) => void;
  enabledTowns?: TownVm[];
  placeholder?: string;
  inputClassName?: string;
  ariaLabel: string;
};

function matchTowns(towns: TownVm[], q: string, limit = 6): TownVm[] {
  const needle = q.trim().toLowerCase();
  if (needle.length < 2) return [];
  const out: TownVm[] = [];
  for (const t of towns) {
    const name = (t.displayName ?? '').toLowerCase();
    const code = (t.townCode ?? '').toLowerCase();
    if (name.includes(needle) || code.includes(needle)) {
      out.push(t);
      if (out.length >= limit) break;
    }
  }
  return out;
}

export function RouteGeoInput({
  token,
  value,
  onChange,
  onAnchor,
  enabledTowns = [],
  placeholder,
  inputClassName,
  ariaLabel,
}: Props) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState<GeoAddressHit[]>([]);
  const [townHits, setTownHits] = useState<TownVm[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [pinnedLabel, setPinnedLabel] = useState('');
  const skipSearch = useRef(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useEffect(() => {
    if (!token || skipSearch.current) {
      skipSearch.current = false;
      return;
    }
    const q = value.trim();
    const towns = matchTowns(enabledTowns, q);
    setTownHits(towns);
    if (q.length < 3 || (pinnedLabel && q === pinnedLabel)) {
      setSuggestions([]);
      setOpen(towns.length > 0);
      if (towns.length === 0 && q.length >= 3 && !pinnedLabel) {
        setHint('Type more or pick from suggestions');
      }
      return;
    }
    const t = window.setTimeout(() => {
      setBusy(true);
      void searchGeoAddresses(token, q, 5)
        .then((items) => {
          setSuggestions(items);
          setOpen(items.length > 0 || towns.length > 0);
          setHint(items.length === 0 && towns.length === 0 ? 'No matches — add area & state' : null);
        })
        .catch(() => {
          setSuggestions([]);
          setHint('Address lookup busy — try again in a moment');
        })
        .finally(() => setBusy(false));
    }, 450);
    return () => window.clearTimeout(t);
  }, [token, value, pinnedLabel, enabledTowns]);

  const applyCoords = (lat: number, lng: number, display: string) => {
    skipSearch.current = true;
    setPinnedLabel(display);
    onChange(display);
    onAnchor({ lat, lng }, true);
    setSuggestions([]);
    setTownHits([]);
    setOpen(false);
    setHint('Location pinned for this route');
  };

  const onPickOsm = (hit: GeoAddressHit) => {
    applyCoords(hit.latitude, hit.longitude, shortGeoLabel(hit.label));
  };

  const onPickTown = (town: TownVm) => {
    if (town.latitude == null || town.longitude == null) {
      setHint('This town has no map center yet — type a fuller address');
      return;
    }
    const short = town.displayName.split(',')[0]?.trim() || town.displayName;
    const label = town.stateCode ? `${short}, ${town.stateCode}` : short;
    applyCoords(town.latitude, town.longitude, label);
  };

  const onBlur = () => {
    window.setTimeout(() => setOpen(false), 150);
    const q = value.trim();
    if (!token || q.length < 3 || (pinnedLabel && q === pinnedLabel)) return;
    setBusy(true);
    void geocodeGeoAddress(token, q)
      .then((hit) => {
        const display = shortGeoLabel(hit.label);
        applyCoords(hit.latitude, hit.longitude, display.length >= 2 ? display : q);
      })
      .catch(() => {
        setHint('Could not place this — pick from the list or add town name');
        onAnchor(null, false);
      })
      .finally(() => setBusy(false));
  };

  const onInputChange = (next: string) => {
    onChange(next);
    if (pinnedLabel && next.trim() !== pinnedLabel) {
      setPinnedLabel('');
      setHint(null);
      onAnchor(null, false);
    }
  };

  const showList = open && (townHits.length > 0 || suggestions.length > 0);

  return (
    <div ref={wrapRef} className="hlm-dh-geo-wrap">
      <input
        className={inputClassName}
        value={value}
        onChange={(e) => onInputChange(e.target.value)}
        onFocus={() => {
          if (suggestions.length > 0 || townHits.length > 0) setOpen(true);
        }}
        onBlur={onBlur}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoComplete="street-address"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
      />
      {busy ? <span className="hlm-dh-geo-hint">Finding…</span> : null}
      {!busy && hint ? <span className="hlm-dh-geo-hint">{hint}</span> : null}
      {showList ? (
        <ul id={listId} className="hlm-dh-geo-suggest" role="listbox">
          {townHits.map((town) => (
            <li key={town.id}>
              <button
                type="button"
                role="option"
                className="hlm-dh-geo-suggest-town"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPickTown(town)}
              >
                {town.displayName.split(',')[0]}
                <span className="hlm-dh-geo-suggest-sub">
                  KoyaKart town · {town.stateCode}
                  {town.latitude != null ? '' : ' · no map pin'}
                </span>
              </button>
            </li>
          ))}
          {suggestions.map((hit) => (
            <li key={`${hit.latitude}-${hit.longitude}-${hit.label}`}>
              <button type="button" role="option" onMouseDown={(e) => e.preventDefault()} onClick={() => onPickOsm(hit)}>
                {shortGeoLabel(hit.label)}
                <span className="hlm-dh-geo-suggest-sub">{hit.label}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}