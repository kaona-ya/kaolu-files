/** How the arrival of a scan is shown on a phone. */
export interface ScanEffect {
  on: boolean;
  effect: 'bloom' | 'classic';
  light: 'prism' | 'theme';
}

const KEY = 'kaona:scan-effect';
const USUAL: ScanEffect = { on: true, effect: 'bloom', light: 'prism' };

export function readScanEffect(): ScanEffect {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      on: saved.on !== false,
      effect: saved.effect === 'classic' ? 'classic' : USUAL.effect,
      light: saved.light === 'theme' ? 'theme' : USUAL.light,
    };
  } catch {
    return { ...USUAL };
  }
}

export function saveScanEffect(next: ScanEffect): void {
  localStorage.setItem(KEY, JSON.stringify(next));
}
