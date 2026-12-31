import React, { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft } from 'lucide-react';

/** Where a tool is drawn as a page, and the title it takes there. Without a title, its page already has one. */
export interface DeskPagePlace {
  host: HTMLElement;
  title?: string;
  note?: string;
  back?: { label: string; onClick: () => void };
}

/**
 * On a computer, a tool opens as a page of the window: `DialogOverlay` and `FileToolFrame` draw it in this
 * place, beside the sidebar, instead of over everything. Without a place (phone, tablet), or inside such a
 * page, it is a window.
 */
const DeskPageContext = createContext<DeskPagePlace | null>(null);

export const useDeskPage = () => useContext(DeskPageContext);

export const AsPage: React.FC<{ place: DeskPagePlace | null; children: React.ReactNode }> = ({ place, children }) => (
  <DeskPageContext.Provider value={place}>{children}</DeskPageContext.Provider>
);

/** The page shown, when leaving it could lose something; `ask` puts the question, then goes on. */
interface PageGuard {
  atRisk: () => boolean;
  ask: (then: () => void) => void;
}
const guards: PageGuard[] = [];

export function guardPage(guard: PageGuard): () => void {
  guards.push(guard);
  return () => {
    const i = guards.indexOf(guard);
    if (i >= 0) guards.splice(i, 1);
  };
}

/** Goes elsewhere in the window, after the question of the page shown when it holds unfinished work. */
export function leavePage(then: () => void): void {
  const guard = guards[guards.length - 1];
  if (guard?.atRisk()) guard.ask(then);
  else then();
}

/**
 * The page has its own title and is left from the sidebar: the title and the cross of the tool's window are
 * put aside, its other controls stay, and an empty head disappears.
 */
function putHeadAside(root: HTMLElement): void {
  const cross = root.querySelector<HTMLElement>('[data-dialog-close]');
  const card = root.querySelector<HTMLElement>('.desk-tool__in')?.firstElementChild;
  if (!cross || !card?.contains(cross)) return;
  let head: HTMLElement = cross;
  while (head.parentElement && head.parentElement !== card) head = head.parentElement;
  const hide = (el: Element | null | undefined) => el?.setAttribute('data-tool-hidden', '');
  hide(cross);
  const controls = 'button, input, select, label, [role="radiogroup"]';
  const heading = head.querySelector('h2, h3');
  if (heading) {
    let block: Element = heading;
    while (block.parentElement && block.parentElement !== head && !block.parentElement.contains(cross) && !block.parentElement.querySelector(controls)) {
      block = block.parentElement;
    }
    hide(block);
  } else {
    for (const el of [...head.children]) if (el.matches('svg, .font-semibold')) hide(el);
  }
  const left = [...head.querySelectorAll(controls)].some((el) => !el.closest('[data-tool-hidden]'));
  const text = [...head.children].some((el) => !el.matches('[data-tool-hidden]') && !el.contains(cross) && el.textContent?.trim());
  if (!left && !text) hide(head);
}

/** A tool drawn as a page. What it opens in turn is a window again. */
export const ToolPage = React.forwardRef<HTMLElement, { place: DeskPagePlace; label?: string; children: React.ReactNode }>(({ place, label, children }, outer) => {
  const own = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (own.current) putHeadAside(own.current);
  });
  return createPortal(
    <section
      ref={(el) => {
        own.current = el;
        if (typeof outer === 'function') outer(el);
        else if (outer) outer.current = el;
      }}
      className={`desk-tool${place.title ? ' ku-main' : ''}`}
      aria-label={place.title ?? label}
    >
      {place.title && (
        <header className="desk-tool__bar">
          {place.back && (
            <button type="button" className="ku-btn ku-btn--icon desk-back" aria-label={place.back.label} data-ku-tip={place.back.label} onClick={place.back.onClick}>
              <ArrowLeft size={16} className="rtl-flip" />
            </button>
          )}
          <div>
            <h1>{place.title}</h1>
            {place.note && <p>{place.note}</p>}
          </div>
        </header>
      )}
      <AsPage place={null}>
        <div className="desk-tool__in">{children}</div>
      </AsPage>
    </section>,
    place.host
  );
});
ToolPage.displayName = 'ToolPage';

interface FrameProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

/** Around a tool that works on files: a page on a computer, otherwise its window over the rest. */
export const FileToolFrame: React.FC<FrameProps> = ({ children, ...rest }) => {
  const place = useDeskPage();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!place) box.current?.focus({ preventScroll: true });
  }, [place]);
  if (place) {
    return (
      <ToolPage place={place} label={rest['aria-label']}>
        {children}
      </ToolPage>
    );
  }
  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-center justify-center p-6 outline-none" {...rest}>
      {children}
    </div>,
    document.body
  );
};
