import { useId, useRef, type CSSProperties, type ChangeEvent, type KeyboardEvent } from 'react';

const STYLE_ID = 'hlm-picker-time-styles';

const PICKER_TIME_CSS = `
.hlm-picker-time-wrap {
  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
  color-scheme: light;
  cursor: pointer;
}
.hlm-picker-time-input {
  position: relative;
  width: 100%;
  box-sizing: border-box;
  cursor: pointer;
  caret-color: transparent;
  user-select: none;
  -webkit-user-select: none;
  color-scheme: light;
}
.hlm-picker-time-input:disabled {
  cursor: not-allowed;
  opacity: 0.65;
}
.hlm-picker-time-input::-webkit-datetime-edit,
.hlm-picker-time-input::-webkit-datetime-edit-fields-wrapper,
.hlm-picker-time-input::-webkit-datetime-edit-text,
.hlm-picker-time-input::-webkit-datetime-edit-hour-field,
.hlm-picker-time-input::-webkit-datetime-edit-minute-field,
.hlm-picker-time-input::-webkit-datetime-edit-ampm-field {
  pointer-events: none;
  user-select: none;
}
.hlm-picker-time-input::-webkit-calendar-picker-indicator {
  opacity: 0;
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  cursor: pointer;
  z-index: 1;
}
.hlm-picker-time-input:disabled::-webkit-calendar-picker-indicator {
  cursor: not-allowed;
}
.hlm-picker-time-hit {
  position: absolute;
  inset: 0;
  z-index: 2;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  border-radius: inherit;
}
.hlm-picker-time-hit:disabled {
  cursor: not-allowed;
}
.hlm-picker-time-icon {
  position: absolute;
  right: 0.35rem;
  top: 50%;
  transform: translateY(-50%);
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  pointer-events: none;
  color: var(--text-muted, #64748b);
}
.hlm-picker-time-wrap:focus-within .hlm-picker-time-icon {
  color: var(--accent, #009111);
}
.hlm-picker-time-wrap--typeable {
  cursor: text;
}
.hlm-picker-time-wrap--typeable .hlm-picker-time-input {
  cursor: text;
  caret-color: auto;
  user-select: text;
  -webkit-user-select: text;
}
.hlm-picker-time-wrap--typeable .hlm-picker-time-input::-webkit-datetime-edit,
.hlm-picker-time-wrap--typeable .hlm-picker-time-input::-webkit-datetime-edit-fields-wrapper,
.hlm-picker-time-wrap--typeable .hlm-picker-time-input::-webkit-datetime-edit-text,
.hlm-picker-time-wrap--typeable .hlm-picker-time-input::-webkit-datetime-edit-hour-field,
.hlm-picker-time-wrap--typeable .hlm-picker-time-input::-webkit-datetime-edit-minute-field,
.hlm-picker-time-wrap--typeable .hlm-picker-time-input::-webkit-datetime-edit-ampm-field {
  pointer-events: auto;
  user-select: text;
}
.hlm-picker-time-wrap--typeable .hlm-picker-time-input::-webkit-calendar-picker-indicator {
  display: none;
}
.hlm-picker-time-icon-btn {
  position: absolute;
  right: 0.2rem;
  top: 50%;
  transform: translateY(-50%);
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.15rem;
  height: 2.15rem;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
  color: var(--text-muted, #64748b);
}
.hlm-picker-time-icon-btn:hover {
  color: var(--accent, #009111);
  background: color-mix(in srgb, var(--accent, #009111) 8%, transparent);
}
.hlm-picker-time-wrap--typeable:focus-within .hlm-picker-time-icon-btn {
  color: var(--accent, #009111);
}
`;

function injectPickerTimeStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = PICKER_TIME_CSS;
  document.head.appendChild(style);
}

export function openTimePicker(input: HTMLInputElement | null | undefined): void {
  if (!input || input.disabled) return;

  const run = () => {
    if (typeof input.showPicker === 'function') {
      try {
        input.showPicker();
        return true;
      } catch {
        /* ignore */
      }
    }
    return false;
  };

  if (run()) return;

  const hadReadOnly = input.readOnly;
  input.readOnly = false;
  if (run()) {
    input.readOnly = hadReadOnly;
    return;
  }
  input.readOnly = hadReadOnly;

  input.focus({ preventScroll: true });
  input.click();
}

export type PickerTimeFieldProps = {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  step?: number;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  'aria-label'?: string;
  wrapClassName?: string;
  className?: string;
  style?: CSSProperties;
  showIcon?: boolean;
  /** When true, users can type in the native time field; icon still opens the clock picker. */
  allowTyping?: boolean;
};

export function PickerTimeField({
  value,
  onChange,
  min,
  max,
  step,
  disabled,
  required,
  id,
  'aria-label': ariaLabel,
  wrapClassName,
  className,
  style,
  showIcon = true,
  allowTyping = false,
}: PickerTimeFieldProps) {
  injectPickerTimeStyles();
  const autoId = useId();
  const inputId = id ?? autoId;
  const inputRef = useRef<HTMLInputElement>(null);

  function openPicker() {
    openTimePicker(inputRef.current);
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    onChange(e.target.value);
    const el = e.currentTarget;
    requestAnimationFrame(() => {
      el.blur();
    });
  }

  function blockTextEntry(e: KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;
    if (e.key === 'Tab') return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
      return;
    }
    e.preventDefault();
  }

  const wrapClass = ['hlm-picker-time-wrap', allowTyping ? 'hlm-picker-time-wrap--typeable' : '', wrapClassName]
    .filter(Boolean)
    .join(' ');
  const inputClass = ['hlm-picker-time-field', 'hlm-picker-time-input', className].filter(Boolean).join(' ');
  const padRight = showIcon ? { paddingRight: '2.35rem' } : null;

  const clockIcon = (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );

  return (
    <div className={wrapClass} role="group" aria-label={ariaLabel}>
      <input
        ref={inputRef}
        id={inputId}
        type="time"
        tabIndex={allowTyping ? (disabled ? -1 : 0) : -1}
        className={inputClass}
        style={{ ...defaultInputStyle, ...padRight, ...style, position: 'relative' }}
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        required={required}
        onChange={handleChange}
        onKeyDown={allowTyping ? undefined : blockTextEntry}
        onMouseDown={allowTyping ? undefined : (e) => e.preventDefault()}
        onFocus={allowTyping ? undefined : (e) => e.currentTarget.blur()}
      />
      {allowTyping ? (
        showIcon ? (
          <button
            type="button"
            className="hlm-picker-time-icon-btn"
            disabled={disabled}
            tabIndex={-1}
            aria-label={ariaLabel ? `${ariaLabel} — open clock` : 'Open clock picker'}
            onClick={() => openPicker()}
          >
            {clockIcon}
          </button>
        ) : null
      ) : (
        <>
          <button
            type="button"
            className="hlm-picker-time-hit"
            disabled={disabled}
            tabIndex={disabled ? -1 : 0}
            aria-label={ariaLabel ?? 'Choose time'}
            aria-haspopup="dialog"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => openPicker()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openPicker();
              }
            }}
          />
          {showIcon ? (
            <span className="hlm-picker-time-icon" aria-hidden>
              {clockIcon}
            </span>
          ) : null}
        </>
      )}
    </div>
  );
}

const defaultInputStyle: CSSProperties = {
  border: '1px solid var(--border, #e2e8f0)',
  borderRadius: 8,
  padding: '0.4rem 0.5rem',
  fontSize: '0.82rem',
  fontWeight: 600,
  fontFamily: 'inherit',
  minHeight: 40,
  color: 'var(--text, #0f172a)',
  background: 'var(--bg, #fff)',
};