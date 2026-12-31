import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import type { DeskIcon } from './deskModel';

export interface DeskMenuItem {
  id: string;
  label: string;
  icon: DeskIcon;
  run: () => void;
  /** Greyed out. */
  off?: boolean;
  /** Ticked. */
  on?: boolean;
  /** Opens another menu in place of this one. */
  keep?: boolean;
}

/** Small glass menu at a point of the window, kept inside it. */
export function DeskMenu({ x, y, items, onClose }: { x: number; y: number; items: DeskMenuItem[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const pad = 10;
    const left = document.documentElement.dir === 'rtl' ? x - el.offsetWidth : x;
    setAt({
      left: Math.max(pad, Math.min(left, window.innerWidth - el.offsetWidth - pad)),
      top: Math.max(pad, Math.min(y, window.innerHeight - el.offsetHeight - pad)),
    });
  }, [x, y, items]);

  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    box.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close.current();
        before?.focus({ preventScroll: true });
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const all = [...(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
        const i = all.indexOf(document.activeElement as HTMLElement);
        all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('blur', outside);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', outside);
    };
  }, []);

  return createPortal(
    <div ref={box} role="menu" className="desk-float desk-menu" style={at ?? { left: 0, top: 0, visibility: 'hidden' }} onContextMenu={(e) => e.preventDefault()}>
      {items.map(({ id, label, icon: Icon, run, off, on, keep }) => (
        <button
          key={id}
          type="button"
          role="menuitem"
          disabled={off}
          onClick={() => {
            if (!keep) close.current();
            run();
          }}
        >
          <Icon size={15} strokeWidth={1.7} />
          <span>{label}</span>
          {on && <Check size={14} />}
        </button>
      ))}
    </div>,
    document.body
  );
}
