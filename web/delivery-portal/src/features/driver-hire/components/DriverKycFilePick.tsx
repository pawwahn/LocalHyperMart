import type { CSSProperties } from 'react';

type Props = {
  label: string;
  hint: string;
  file: File | null;
  onPick: (f: File | null) => void;
  idPrefix?: string;
};

export function DriverKycFilePick({ label, hint, file, onPick, idPrefix = 'kyc' }: Props) {
  const id = `${idPrefix}-${label.replace(/\s+/g, '-').toLowerCase()}`;
  return (
    <label style={styles.fileZone} htmlFor={id}>
      <div style={styles.fileHead}>
        <strong style={styles.fileTitle}>{label}</strong>
        <span style={styles.fileHint}>{hint}</span>
      </div>
      <span style={{ ...styles.fileAction, ...(file ? styles.fileActionOn : null) }}>
        {file ? file.name : 'Tap to add photo'}
      </span>
      <input
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        style={styles.fileInput}
        onChange={(e) => onPick(e.target.files?.[0] ?? null)}
      />
    </label>
  );
}

const styles: Record<string, CSSProperties> = {
  fileZone: {
    display: 'grid',
    gap: '0.35rem',
    padding: '0.65rem 0.75rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    cursor: 'pointer',
    minHeight: 'var(--touch-min)',
    boxSizing: 'border-box',
  },
  fileHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' },
  fileTitle: { fontSize: '0.88rem', fontWeight: 800 },
  fileHint: { fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 },
  fileAction: { fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)' },
  fileActionOn: { color: 'var(--accent-hover)', wordBreak: 'break-all' },
  fileInput: { display: 'none' },
};