import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
  /** Buyer app uses larger touch targets on primary actions. */
  touchSafe?: boolean;
  children: ReactNode;
};

const sizeStyles: Record<Size, CSSProperties> = {
  sm: { padding: '0.45rem 0.75rem', fontSize: '0.85rem' },
  md: { padding: '0.65rem 1rem', fontSize: '0.95rem' },
  lg: { padding: '0.85rem 1.25rem', fontSize: '1rem' },
};

const variantStyles: Record<Variant, CSSProperties> = {
  primary: {
    background: 'var(--hlm-primary-btn-bg, var(--highlight, var(--accent)))',
    color: 'var(--hlm-primary-btn-fg, var(--text-inverse))',
    border: 'none',
  },
  secondary: {
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
  },
  ghost: {
    background: 'transparent',
    color: 'var(--text)',
    border: '1px solid var(--border)',
  },
  danger: {
    background: 'var(--danger-soft)',
    color: 'var(--danger)',
    border: '1px solid transparent',
  },
};

function liftClass(variant: Variant): string {
  return `hlm-shadow-lift hlm-shadow-lift--${variant}`;
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth,
  touchSafe = false,
  children,
  style,
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  const classes = [liftClass(variant), className].filter(Boolean).join(' ');
  const touchMin = touchSafe ? { minHeight: 'var(--touch-min, 44px)' } : undefined;

  return (
    <button
      type={type}
      className={classes}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.4rem',
        borderRadius: 'var(--radius-md)',
        fontWeight: touchSafe ? 600 : 700,
        cursor: 'pointer',
        ...sizeStyles[size],
        ...touchMin,
        ...variantStyles[variant],
        width: fullWidth ? '100%' : undefined,
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
}