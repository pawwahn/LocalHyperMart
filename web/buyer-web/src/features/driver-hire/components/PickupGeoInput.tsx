import { useEffect, useId, useRef, useState } from 'react';
import {
  geocodeGeoAddress,
  searchGeoAddresses,
  shortGeoLabel,
  type GeoAddressHit,
} from '@/features/geo/geoApi';

type Props = {
  token: string;
  value: string;
  onChange: (next: string) => void;
  onAnchor: (hit: { lat: number; lng: number } | null, pinned: boolean) => void;
  placeholder?: string;
  inputClassName?: string;
};

export function PickupGeoInput({ token, value, onChange, onAnchor, placeholder, inputClassName }: Props) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState<GeoAddressHit[]>([]);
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
    if (q.length < 3 || (pinnedLabel && q === pinnedLabel)) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    const t = window.setTimeout(() => {
      setBusy(true);
      void searchGeoAddresses(token, q, 5)
        .then((items) => {
          setSuggestions(items);
          setOpen(items.length > 0);
          setHint(items.length === 0 ? 'No OSM matches — try adding town name' : null);
        })
        .catch(() => {
          setSuggestions([]);
          setHint('Address lookup busy — try again in a moment');
        })
        .finally(() => setBusy(false));
    }, 450);
    return () => window.clearTimeout(t);
  }, [token, value, pinnedLabel]);

  const applyHit = (hit: GeoAddressHit, display: string) => {
    skipSearch.current = true;
    setPinnedLabel(display);
    onChange(display);
    onAnchor({ lat: hit.latitude, lng: hit.longitude }, true);
    setSuggestions([]);
    setOpen(false);
    setHint('Pickup pinned on map for nearby drivers');
  };

  const onPick = (hit: GeoAddressHit) => {
    applyHit(hit, shortGeoLabel(hit.label));
  };

  const onBlur = () => {
    window.setTimeout(() => setOpen(false), 150);
    const q = value.trim();
    if (!token || q.length < 3 || (pinnedLabel && q === pinnedLabel)) return;
    setBusy(true);
    void geocodeGeoAddress(token, q)
      .then((hit) => {
        const display = shortGeoLabel(hit.label);
        applyHit(hit, display.length >= 2 ? display : q);
      })
      .catch(() => {
        setHint('Could not place this address — add area & town');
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

  return (
    <div ref={wrapRef} className="hlm-dh-geo-wrap">
      <input
        className={inputClassName}
        value={value}
        onChange={(e) => onInputChange(e.target.value)}
        onFocus={() => {
          if (suggestions.length > 0) setOpen(true);
        }}
        onBlur={onBlur}
        placeholder={placeholder}
        aria-label="Pickup location"
        autoComplete="street-address"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
      />
      {busy ? <span className="hlm-dh-geo-hint">Finding…</span> : null}
      {!busy && hint ? <span className="hlm-dh-geo-hint">{hint}</span> : null}
      {open && suggestions.length > 0 ? (
        <ul id={listId} className="hlm-dh-geo-suggest" role="listbox">
          {suggestions.map((hit) => (
            <li key={`${hit.latitude}-${hit.longitude}-${hit.label}`}>
              <button type="button" role="option" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(hit)}>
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