import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { AccentChoice, WheelItem, WindowStyle } from '../../vendor/kaolu-ui/1.0.1/kaolu-ui';
import type { AppLanguageCode } from '../i18n/translations';
import { KaonaToggle } from '../utils/kaonaKit';
import { LanguageFlag } from './LanguageFlag';

/**
 * React around the shared kit (vendor/kaolu-ui): each part is created once in its host and keeps its
 * own DOM; later changes go through its set/update functions. React renders no child in the hosts.
 */
const kit = () => window.KaoluUI;

/** Always the last function given, without creating the part again. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

interface WheelProps {
  items: WheelItem[];
  value: string;
  label: string;
  /** Called while the wheel turns, and with the first value again on Escape. */
  onTick?: (id: string) => void;
  onChange: (id: string) => void;
  /** Drawn once, hidden: item id -> picture to clone in the wheel. */
  art?: ReactNode;
}

/** Compact wheel: one line at rest, five lines around the chosen one while it is open. */
export function KuWheel({ items, value, label, onTick, onChange, art }: WheelProps) {
  const host = useRef<HTMLSpanElement>(null);
  const pictures = useRef<HTMLSpanElement>(null);
  const part = useRef<ReturnType<typeof window.KaoluUI.wheel> | null>(null);
  const calls = useLatest({ onTick, onChange });
  const itemsKey = JSON.stringify(items);

  const withArt = (list: WheelItem[]) =>
    list.map((it) => {
      const drawn = pictures.current?.querySelector(`[data-art='${it.id}']`)?.firstElementChild;
      return drawn ? { ...it, art: drawn.cloneNode(true) } : it;
    });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const wheel = kit().wheel(el, {
      items: withArt(JSON.parse(itemsKey) as WheelItem[]),
      value,
      label,
      bounds: el.closest<HTMLElement>('.desk-page__col'),
      onTick: (id) => calls.current.onTick?.(id),
      onChange: (id) => calls.current.onChange(id),
    });
    part.current = wheel;
    return () => {
      wheel.destroy();
      part.current = null;
      el.replaceChildren();
    };
    // Created once; the effects below pass the later values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const wheel = part.current;
    if (!wheel) return;
    wheel.label(label);
    if (!wheel.isOpen) wheel.update(withArt(JSON.parse(itemsKey) as WheelItem[]), value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, label, value]);

  return (
    <>
      <span ref={pictures} hidden>
        {art}
      </span>
      <span ref={host} className='ku-wheel-slot' />
    </>
  );
}

/** The flags of the language wheel. */
export function FlagArt({ ids }: { ids: string[] }) {
  return (
    <>
      {ids.map((id) => (
        <span key={id} data-art={id}>
          <LanguageFlag code={id as AppLanguageCode} />
        </span>
      ))}
    </>
  );
}

interface WindowStyleProps {
  value: string | undefined;
  label: string;
  labels: Record<WindowStyle, [name: string, note: string]>;
  onChange: (id: WindowStyle) => void;
}

export function KuWindowStyle({ value, label, labels, onChange }: WindowStyleProps) {
  const host = useRef<HTMLDivElement>(null);
  const part = useRef<ReturnType<typeof window.KaoluUI.windowStyle> | null>(null);
  const change = useLatest(onChange);
  const labelsKey = JSON.stringify([label, labels]);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const [l, names] = JSON.parse(labelsKey) as [string, WindowStyleProps['labels']];
    const choice = kit().windowStyle(el, { value, label: l, labels: names, onChange: (id) => change.current(id) });
    part.current = choice;
    return () => {
      choice.destroy();
      el.replaceChildren();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labelsKey]);
  useEffect(() => part.current?.set(value), [value]);
  return <div ref={host} />;
}

interface AccentsProps {
  value: string;
  label: string;
  choices: AccentChoice[];
  names: Record<string, string>;
  onInput: (hex: string) => void;
  onChange: (hex: string) => void;
}

export function KuAccents({ value, label, choices, names, onInput, onChange }: AccentsProps) {
  const host = useRef<HTMLDivElement>(null);
  const part = useRef<ReturnType<typeof window.KaoluUI.accents> | null>(null);
  const calls = useLatest({ onInput, onChange });
  const namesKey = JSON.stringify([label, names]);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const [l, all] = JSON.parse(namesKey) as [string, Record<string, string>];
    const row = kit().accents(el, {
      value,
      label: l,
      choices,
      names: all,
      onInput: (hex) => calls.current.onInput(hex),
      onChange: (hex) => calls.current.onChange(hex),
    });
    part.current = row;
    return () => {
      row.destroy();
      el.replaceChildren();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namesKey]);
  useEffect(() => part.current?.set(value), [value]);
  return <div ref={host} />;
}

// ── Settings: section title, card, line, folded lines ──

export function SetTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <h2 className='ku-set__title'>
      <Icon size={15} strokeWidth={1.8} />
      <span>{children}</span>
    </h2>
  );
}

interface RowProps {
  title: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
  /** The control goes below the text, on the whole width. */
  stack?: boolean;
  /** The control stays beside the text in a narrow window. */
  keep?: boolean;
  id?: string;
}

export function SetRow({ title, note, children, stack, keep, id }: RowProps) {
  return (
    <div className={`ku-set__row${stack ? ' ku-set__row--stack' : ''}${keep ? ' ku-set__row--keep' : ''}`} data-setting={id}>
      <div className='ku-set__text'>
        <b>{title}</b>
        {note && <small>{note}</small>}
      </div>
      {children !== undefined && <div className='ku-set__end'>{children}</div>}
    </div>
  );
}

export function SetFold({ title, note, children, id }: { title: ReactNode; note?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <details className='ku-fold' data-setting={id}>
      <summary>
        <span className='ku-set__text'>
          <b>{title}</b>
          {note && <small>{note}</small>}
        </span>
      </summary>
      <div className='ku-fold__in'>{children}</div>
    </details>
  );
}

/** On/off switch of a line. */
export function SetSwitch({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return <KaonaToggle checked={value} onChange={onChange} label={label} disabled={disabled} />;
}

interface RangeProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (value: number) => void;
}

export function SetRange({ label, value, min, max, step = 1, unit, onChange }: RangeProps) {
  return (
    <span className='ku-range'>
      <input type='range' min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
      <output>
        {value} {unit}
      </output>
    </span>
  );
}
