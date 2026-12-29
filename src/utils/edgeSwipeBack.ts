// Swipe from the left edge to go back (right edge in right-to-left languages), as in an iOS
// navigation stack. A glass chevron follows the finger; once released far or fast enough, the top
// layer of the back stack goes back. With nothing registered, the topmost full-screen modal is closed
// as a tap on its backdrop would close it.
import { useEffect, useRef } from 'react';
import { EDGE_WIDTH, hasBack, pushBack, runBack, swipeCommits } from './backStack';
import { nativeTabBar } from './nativeTabBar';

/** Registers what "back" means for a layer while it is active. */
export function useBackHandler(active: boolean, handler: () => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    return pushBack(() => ref.current());
  }, [active]);
}

/** The backdrop of the topmost full-screen modal under the edge, if any. */
function modalBackdropAt(x: number): HTMLElement | null {
  let el = document.elementFromPoint(x, window.innerHeight / 2) as HTMLElement | null;
  while (el && el !== document.body) {
    const cs = getComputedStyle(el);
    if (cs.position === 'fixed') {
      const r = el.getBoundingClientRect();
      const z = Number.parseInt(cs.zIndex, 10);
      if (r.width >= window.innerWidth - 1 && r.height >= window.innerHeight - 1 && z >= 30) return el;
    }
    el = el.parentElement;
  }
  return null;
}

export function installEdgeSwipeBack(): () => void {
  let start: { x: number; y: number; t: number; rtl: boolean } | null = null;
  let horizontal = false;
  let indicator: HTMLDivElement | null = null;

  const show = (dx: number, rtl: boolean) => {
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.className = 'k-edgeback';
      indicator.setAttribute('aria-hidden', 'true');
      indicator.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
      document.body.appendChild(indicator);
    }
    const travel = Math.min(dx, 110) * 0.55;
    indicator.classList.toggle('is-rtl', rtl);
    indicator.classList.toggle('is-armed', dx >= 80);
    indicator.style.opacity = String(Math.min(1, dx / 70));
    indicator.style.transform = `translate3d(${rtl ? -travel : travel}px, -50%, 0)`;
  };
  const hide = () => {
    const el = indicator;
    indicator = null;
    if (!el) return;
    el.style.opacity = '0';
    window.setTimeout(() => el.remove(), 180);
  };

  const onStart = (e: TouchEvent) => {
    start = null;
    horizontal = false;
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const rtl = document.documentElement.dir === 'rtl';
    const fromEdge = rtl ? window.innerWidth - t.clientX : t.clientX;
    if (fromEdge > EDGE_WIDTH) return;
    if (!hasBack() && !modalBackdropAt(rtl ? window.innerWidth - 4 : 4)) return;
    start = { x: t.clientX, y: t.clientY, t: performance.now(), rtl };
  };
  const onMove = (e: TouchEvent) => {
    if (!start) return;
    const t = e.touches[0];
    const dx = (start.rtl ? -1 : 1) * (t.clientX - start.x);
    const dy = t.clientY - start.y;
    if (!horizontal) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > dx) {
        start = null;
        return;
      }
      if (dx < 8) return;
      horizontal = true;
    }
    // The page must not scroll sideways or bounce while the finger pulls the chevron
    if (e.cancelable) e.preventDefault();
    show(Math.max(0, dx), start.rtl);
  };
  const onEnd = (e: TouchEvent) => {
    const s = start;
    start = null;
    if (!s || !horizontal) {
      hide();
      return;
    }
    const t = e.changedTouches[0];
    const swipe = {
      dx: (s.rtl ? -1 : 1) * (t.clientX - s.x),
      dy: t.clientY - s.y,
      ms: performance.now() - s.t,
    };
    hide();
    if (!swipeCommits(swipe)) return;
    void nativeTabBar.haptic('light');
    if (runBack()) return;
    modalBackdropAt(s.rtl ? window.innerWidth - 4 : 4)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  };
  const onCancel = () => {
    start = null;
    hide();
  };

  document.addEventListener('touchstart', onStart, { passive: true, capture: true });
  document.addEventListener('touchmove', onMove, { passive: false, capture: true });
  document.addEventListener('touchend', onEnd, { capture: true });
  document.addEventListener('touchcancel', onCancel, { capture: true });
  return () => {
    document.removeEventListener('touchstart', onStart, { capture: true });
    document.removeEventListener('touchmove', onMove, { capture: true });
    document.removeEventListener('touchend', onEnd, { capture: true });
    document.removeEventListener('touchcancel', onCancel, { capture: true });
    hide();
  };
}
