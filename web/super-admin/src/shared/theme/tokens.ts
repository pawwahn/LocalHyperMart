/** App admin portal — warm ivory (60%), deep teal (30%), coral orange accent (10%). */
export const tokens = {
  color: {
    bg: '#FAF7F2',
    bgElevated: '#FFFCF8',
    bgMuted: '#F3EDE4',
    bgTint: '#E6F0EF',
    border: '#E8E0D6',
    text: '#1A2E2C',
    textMuted: '#5A6866',
    textInverse: '#FFFCF8',
    accent: '#0B5C56',
    accentHover: '#084842',
    accentSoft: '#D4E8E6',
    highlight: '#E64A19',
    highlightHover: '#D84315',
    highlightSoft: '#FFCCBC',
    danger: '#DC3545',
    dangerSoft: '#FDE8EA',
    warning: '#D97706',
    warningSoft: '#FEF3C7',
    info: '#0B5C56',
    success: '#0B5C56',
    successSoft: '#D4E8E6',
  },
  font: {
    display: '"Outfit", "DM Sans", system-ui, sans-serif',
    body: '"DM Sans", system-ui, sans-serif',
  },
  space: {
    xs: '0.25rem',
    sm: '0.5rem',
    md: '0.75rem',
    lg: '1rem',
    xl: '1.25rem',
    xxl: '1.5rem',
    xxxl: '2rem',
  },
  radius: {
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '20px',
    full: '999px',
  },
  shadow: {
    card: '0 2px 8px rgba(26, 46, 44, 0.06)',
    elevated: '0 8px 24px rgba(11, 92, 86, 0.14)',
    soft: '0 14px 40px rgba(26, 46, 44, 0.08)',
  },
  motion: {
    fast: '120ms ease',
    normal: '180ms ease',
  },
} as const;

export type Tokens = typeof tokens;