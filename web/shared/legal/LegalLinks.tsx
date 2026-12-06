import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { legalDocPath } from './legalDocPath';

type Props = {
  compact?: boolean;
  /** Preserve return URL when opening policy pages (e.g. `/login`). */
  backTo?: string;
  onLinkClick?: () => void;
};

export function LegalLinks({ compact, backTo, onLinkClick }: Props) {
  return (
    <div style={compact ? styles.compact : styles.row}>
      <Link to={legalDocPath('terms', backTo)} style={styles.link} onClick={onLinkClick}>
        Terms
      </Link>
      <Link to={legalDocPath('privacy', backTo)} style={styles.link} onClick={onLinkClick}>
        Privacy
      </Link>
      <Link to={legalDocPath('refund', backTo)} style={styles.link} onClick={onLinkClick}>
        Refund
      </Link>
      <Link
        to={backTo ? `/legal/oss?back=${encodeURIComponent(backTo)}` : '/legal/oss'}
        style={styles.link}
        onClick={onLinkClick}
      >
        Open source
      </Link>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  row: { display: 'flex', flexWrap: 'wrap', gap: '0.65rem', fontSize: '0.82rem' },
  compact: { display: 'inline-flex', flexWrap: 'wrap', gap: '0.55rem', fontSize: '0.82rem' },
  link: { color: 'var(--text-muted)', fontWeight: 600, textDecoration: 'underline' },
};
