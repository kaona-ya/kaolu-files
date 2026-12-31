import type React from 'react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

interface PageProps {
  title: string;
  note?: string;
  /** Controls on the right of the title. */
  end?: ReactNode;
  back?: { label: string; onClick: () => void };
  /** Panel on the right: options that scroll, then what the page will do and its button. */
  aside?: ReactNode;
  foot?: ReactNode;
  /** The middle fills the height and scrolls by itself. */
  fill?: boolean;
  testId?: string;
  children: ReactNode;
}

/** One page of the window: title, middle, and an optional panel on the right. */
export function DeskPage({ title, note, end, back, aside, foot, fill, testId, children }: PageProps) {
  return (
    <div className={`desk-page${aside || foot ? ' has-aside' : ''}`} data-testid={testId}>
      <main className="ku-main desk-page__main">
      <header className="desk-page__hd">
        {back && (
          <button type="button" className="ku-btn ku-btn--icon desk-back" aria-label={back.label} data-ku-tip={back.label} onClick={back.onClick}>
            <ArrowLeft size={16} className="rtl-flip" />
          </button>
        )}
        <div className="desk-page__t">
          <h1>{title}</h1>
          {note && <p>{note}</p>}
        </div>
        {end && <div className="desk-page__end">{end}</div>}
      </header>
      <div className={`desk-page__col${fill ? ' is-fill' : ''}`}>{children}</div>
      </main>
      {(aside || foot) && (
        <aside className="ku-aside desk-page__aside">
          <div className="desk-page__in">{aside}</div>
          {foot && <div className="desk-page__ft">{foot}</div>}
        </aside>
      )}
    </div>
  );
}

interface SegProps<T extends string> {
  label: string;
  value: T;
  options: Array<{ id: T; label: string; icon?: ReactNode }>;
  onChange: (id: T) => void;
}

/** Sliding choice between a few values. */
export function Seg<T extends string>({ label, value, options, onChange }: SegProps<T>) {
  const root = useRef<HTMLDivElement>(null);
  const at = options.findIndex((o) => o.id === value);
  const words = options.map((o) => o.label).join();
  // Equal parts when the words fit, wider ones for long words: the highlight follows the button.
  useLayoutEffect(() => {
    const el = root.current;
    const button = el?.querySelectorAll<HTMLElement>(':scope > button')[at];
    if (!el || !button) return;
    const place = () => {
      el.style.setProperty('--x', `${button.offsetLeft}px`);
      el.style.setProperty('--w', `${button.offsetWidth}px`);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(button);
    return () => watch.disconnect();
  }, [at, words]);
  return (
    <div ref={root} className="desk-seg" role="radiogroup" aria-label={label}>
      {at >= 0 && <i aria-hidden="true" />}
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          aria-label={o.icon ? o.label : undefined}
          data-ku-tip={o.icon ? o.label : undefined}
          onClick={() => onChange(o.id)}
        >
          {o.icon ?? o.label}
        </button>
      ))}
    </div>
  );
}

/** One line of a panel: text on the left, control on the right. */
export function Line({ label, note, children }: { label: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="desk-line">
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      {children}
    </div>
  );
}

/** What the page will do: label and value, one per line. */
export function Facts({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="desk-facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
