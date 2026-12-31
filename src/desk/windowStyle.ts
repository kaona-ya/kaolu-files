import type { WindowStyle } from '../../vendor/kaolu-ui/1.0.1/kaolu-ui';

const KEY = 'kaona:desk:window';

/** Window style kept on this computer; without one the kit takes its own default. */
export function readWindowStyle(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function applyWindowStyle(id: WindowStyle): void {
  window.KaoluUI.setWindowStyle(id);
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Preference only.
  }
}
