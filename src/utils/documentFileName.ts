/** Ce qu'un nom de fichier garde d'un titre : lettres et chiffres de toutes les écritures, accents compris. */
const NOT_KEPT = /[^\p{L}\p{M}\p{N}_-]+/gu;
/** Un nom de fichier tient sur 255 octets ; une lettre russe en prend deux, une japonaise trois. */
const MAX_BYTES = 240;

const trimmed = (text: string) => text.replace(/^[-_]+|[-_]+$/g, '');

/** Le nom proposé pour un document, sans extension : « Relevé d’été » → « Relevé-d-été ». */
export function documentFileBase(title: string | undefined, fallback: string, separator: '-' | '_' = '-'): string {
  return trimmed((title ?? '').normalize('NFC').replace(NOT_KEPT, separator)) || fallback;
}

/**
 * Le même nom, assez court pour le disque ; la fin « (caviardé).pdf » reste entière.
 * À appeler après le retrait des valeurs recouvertes : une valeur coupée ne se reconnaît plus.
 */
export function shortFileName(name: string, maxBytes = MAX_BYTES): string {
  const size = (text: string) => new TextEncoder().encode(text).length;
  if (size(name) <= maxBytes) return name;
  const [, base, end] = /^(.*?)((?: \([^()]*\))?(?:\.[^.\s]+)?)$/su.exec(name) ?? ['', name, ''];
  let room = maxBytes - size(end);
  let kept = '';
  for (const letter of base) {
    room -= size(letter);
    if (room < 0) break;
    kept += letter;
  }
  return `${kept.replace(/[-_\s]+$/, '') || 'document'}${end}`;
}
