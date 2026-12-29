/**
 * Raccourcis de l'appli tels qu'ils se lisent sur le clavier de l'appareil. Les textes les écrivent
 * avec Ctrl ; l'appli répond à Ctrl et à ⌘, et un Mac montre ⌘S, ⇧⌘S.
 */
export const isMac = (): boolean =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');

const SYMBOLS: Record<string, string> = { Alt: '⌥', Shift: '⇧', Ctrl: '⌘', Strg: '⌘' };
const MAC_ORDER = ['Alt', 'Shift', 'Ctrl', 'Strg'];

/** Un texte qui cite des raccourcis : « Annuler (Ctrl+Z) » devient « Annuler (⌘Z) » sur un Mac. */
export function shortcutLabel(text: string, mac = isMac()): string {
  if (!mac || !/Ctrl|Strg/.test(text)) return text;
  return text.replace(/\b(?:(?:Ctrl|Strg|Shift|Alt)\s?\+\s?)+(?=\S)/g, (combo) => {
    if (!/Ctrl|Strg/.test(combo)) return combo;
    const mods = combo.match(/Ctrl|Strg|Shift|Alt/g)!;
    return MAC_ORDER.filter((m) => mods.includes(m)).map((m) => SYMBOLS[m]).join('');
  });
}

/** Un raccourci découpé en touches : « Ctrl+Shift+S » donne Ctrl, Shift, S, ou ⇧, ⌘, S sur un Mac. */
export function shortcutParts(value: string, mac = isMac()): string[] {
  const ordered = mac ? value.replace(/Ctrl(\s*\+\s*|\s+)Shift/g, 'Shift$1Ctrl') : value;
  const parts = ordered.split(/\s*\+\s*|\s+/).filter(Boolean);
  return mac ? parts.map((part) => SYMBOLS[part] ?? part) : parts;
}
