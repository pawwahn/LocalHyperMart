import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './OriginAwareMenu.css';

export type OriginAwareMenuItem = {
  id: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  tone?: 'default' | 'danger';
};

export type OriginAwareMenuProps = {
  triggerLabel?: string;
  triggerIcon?: ReactNode;
  items: OriginAwareMenuItem[];
  disabled?: boolean;
  align?: 'start' | 'end';
  ariaLabel?: string;
};

type Pos = { top: number; left: number; ready: boolean };

const MENU_GAP = 6;

export function OriginAwareMenu({
  triggerLabel = 'Actions',
  triggerIcon,
  items,
  disabled = false,
  align = 'end',
  ariaLabel = 'Row actions',
}: OriginAwareMenuProps) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const [pos, setPos] = useState<Pos>({ top: 0, left: 0, ready: false });

  function close() {
    setOpen(false);
    setPos((p) => ({ ...p, ready: false }));
  }

  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;

    const place = () => {
      const t = trigger.getBoundingClientRect();
      const m = menu.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 8;

      let top = t.bottom + MENU_GAP;
      if (top + m.height > vh - margin && t.top - MENU_GAP - m.height >= margin) {
        top = t.top - MENU_GAP - m.height;
      } else if (top + m.height > vh - margin) {
        top = Math.max(margin, vh - margin - m.height);
      }

      let left = align === 'end' ? t.right - m.width : t.left;
      if (left + m.width > vw - margin) left = vw - margin - m.width;
      if (left < margin) left = margin;

      setPos({ top, left, ready: true });
    };

    place();
    const ro = new ResizeObserver(place);
    ro.observe(menu);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [open, align, items.length]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const nothingToDo = items.length === 0;

  return (
    <div className="hlm-origin-menu-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="hlm-origin-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled || nothingToDo}
        onClick={() => setOpen((v) => !v)}
      >
        {triggerIcon ?? null}
        <span>{triggerLabel}</span>
        <span aria-hidden>▾</span>
      </button>
      {open
        ? createPortal(
            <>
              <div className="hlm-origin-menu-backdrop" aria-hidden onClick={close} />
              <ul
                ref={menuRef}
                id={menuId}
                className="hlm-origin-menu"
                role="menu"
                aria-label={ariaLabel}
                style={{
                  top: pos.top,
                  left: pos.left,
                  visibility: pos.ready ? 'visible' : 'hidden',
                }}
              >
                {items.map((item) => (
                  <li key={item.id} role="none">
                    <button
                      type="button"
                      role="menuitem"
                      className={[
                        'hlm-origin-menu-item',
                        item.tone === 'danger' ? 'hlm-origin-menu-item--danger' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      disabled={item.disabled}
                      onClick={() => {
                        close();
                        item.onSelect();
                      }}
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}