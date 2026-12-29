// Native tab bar of the iPhone app (KaonaTabBarPlugin): UIKit draws the Liquid Glass capsule over the
// web view. Everywhere else every call is a no-op and isAvailable() answers false.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NativeBarItem {
  id: string;
  title: string;
  symbol: string;
  disabled?: boolean;
  destructive?: boolean;
}

interface KaonaTabBarNativePlugin {
  isAvailable(): Promise<{ available: boolean }>;
  configure(options: {
    items: NativeBarItem[];
    accent?: string;
    /** One-shot buttons (selection toolbar): a tap does not move the selected capsule. */
    actions?: boolean;
  }): Promise<{ available: boolean }>;
  haptic(options: { style: 'light' | 'medium' | 'selection' }): Promise<void>;
  shareFiles(options: { files: Array<{ name: string; data: string }> }): Promise<{ completed: boolean }>;
  update(options: { visible?: boolean; selected?: string }): Promise<void>;
  addListener(eventName: 'select', listener: (data: { id: string }) => void): Promise<PluginListenerHandle>;
}

const KaonaTabBarNative = registerPlugin<KaonaTabBarNativePlugin>('KaonaTabBar');

const onIos = (): boolean =>
  Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('KaonaTabBar');

let availability: Promise<boolean> | null = null;

export const nativeTabBar = {
  isAvailable(): Promise<boolean> {
    if (!onIos()) return Promise.resolve(false);
    availability ??= KaonaTabBarNative.isAvailable()
      .then((r) => Boolean(r?.available))
      .catch(() => false);
    return availability;
  },
  async configure(items: NativeBarItem[], accent: string, actions = false): Promise<void> {
    if (!onIos()) return;
    await KaonaTabBarNative.configure({ items, accent, actions }).catch(() => undefined);
  },
  /** A tap of the Taptic Engine (iPhone); nothing elsewhere. */
  haptic(style: 'light' | 'medium' | 'selection' = 'light'): void {
    if (!onIos()) return;
    void KaonaTabBarNative.haptic({ style }).catch(() => undefined);
  },
  /** True when the app can open the iOS share sheet with files (any iOS version). */
  canShareFiles(): boolean {
    return onIos();
  },
  /** Offers the files in the iOS share sheet; resolves false when cancelled or unavailable. */
  async shareFiles(files: Array<{ name: string; bytes: Uint8Array }>): Promise<boolean> {
    if (!onIos() || files.length === 0) return false;
    const payload = files.map((f) => ({ name: f.name, data: bytesToBase64(f.bytes) }));
    try {
      const r = await KaonaTabBarNative.shareFiles({ files: payload });
      return Boolean(r?.completed);
    } catch {
      return false;
    }
  },
  async update(options: { visible?: boolean; selected?: string }): Promise<void> {
    if (!onIos()) return;
    await KaonaTabBarNative.update(options).catch(() => undefined);
  },
  onSelect(listener: (id: string) => void): () => void {
    if (!onIos()) return () => undefined;
    let handle: PluginListenerHandle | null = null;
    let removed = false;
    void KaonaTabBarNative.addListener('select', (d) => listener(d.id)).then((h) => {
      if (removed) void h.remove();
      else handle = h;
    });
    return () => {
      removed = true;
      void handle?.remove();
    };
  },
};

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(out);
}

/**
 * True when the element is the topmost thing at three points across its middle, that is when no
 * modal, sheet or overlay of the page lies over it. Elements with opacity 0 are still hit-tested.
 */
export function isUncovered(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  const y = r.top + r.height / 2;
  for (const f of [0.18, 0.5, 0.82]) {
    const hit = document.elementFromPoint(r.left + r.width * f, y);
    if (!hit || !el.contains(hit)) return false;
  }
  return true;
}

/**
 * Calls back with isUncovered(el) whenever it may have changed: DOM changes, scrolling, resizing,
 * the app coming back to the front. Only changes are reported. Returns the function that stops it.
 */
export function watchCoverage(el: HTMLElement, onChange: (uncovered: boolean) => void): () => void {
  let last: boolean | null = null;
  let frame = 0;
  const check = () => {
    frame = 0;
    const now = isUncovered(el);
    if (now !== last) {
      last = now;
      onChange(now);
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(check);
  };
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, true);
  document.addEventListener('visibilitychange', schedule);
  // Transitions end without a DOM change: one late check after each burst
  const late = window.setInterval(schedule, 700);
  schedule();
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', schedule);
    window.removeEventListener('scroll', schedule, true);
    document.removeEventListener('visibilitychange', schedule);
    window.clearInterval(late);
    if (frame) cancelAnimationFrame(frame);
  };
}
