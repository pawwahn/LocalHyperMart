/** Allow only positive decimal input (max 2 fractional digits). */
export function sanitizeExperienceInput(raw: string): string {
  let s = raw.replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  if (dot >= 0) {
    s = `${s.slice(0, dot + 1)}${s.slice(dot + 1).replace(/\./g, '')}`;
    const [intPart, dec = ''] = s.split('.');
    s = `${intPart}.${dec.slice(0, 2)}`;
  }
  if (s.startsWith('.')) s = `0${s}`;
  return s;
}

export function parsePositiveExperience(raw: string): { value: number } | { error: string } {
  const t = raw.trim();
  if (!t) return { value: 0 };
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) {
    return { error: 'Enter a positive number (e.g. 8.5).' };
  }
  return { value: Math.round(n * 100) / 100 };
}

export function experienceYearsToForm(value: number | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return '';
  return value % 1 === 0 ? String(value) : String(Math.round(value * 100) / 100);
}

export function formatExperienceYearsShort(value: number | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return '—';
  const label = value % 1 === 0 ? String(value) : value.toFixed(1).replace(/\.0$/, '');
  return `${label}y`;
}