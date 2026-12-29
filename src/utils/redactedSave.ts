import type { PageAnnotation } from '../types/pdf';

export function hasRedactions(annotations: Array<Pick<PageAnnotation, 'type' | 'isTemporary'>>): boolean {
  return annotations.some((a) => a.type === 'redact' && !a.isTemporary);
}

/** Le nom que l'appli donne à une copie caviardée : « (caviardé) », « (redacted 2) ». */
const COPY_WORD = /\((?:caviardé|redacted)(?: (\d+))?\)/iu;

/** Le mot suffit, où qu'il soit : chaque système ajoute le sien à une copie (« (1) », « - Copie », « copy 2 », « のコピー »). */
export const isRedactedName = (path: string): boolean => COPY_WORD.test((path.split(/[\\/]/).pop() ?? '').normalize('NFC'));

/** « facture.pdf » → « facture (caviardé).pdf » : l'original garde son nom. */
export function redactedFileName(originPath: string, language: string): string {
  const base = (originPath.split(/[\\/]/).pop() || 'document').replace(/\.[^.]+$/, '');
  if (isRedactedName(base)) return `${base}.pdf`;
  return `${base} (${language === 'fr' ? 'caviardé' : 'redacted'}).pdf`;
}

/** Un nom différent de celui du fichier : « facture (caviardé).pdf » → « facture (caviardé 2).pdf », ou « facture (2).pdf » sans zone. */
export function otherFileName(path: string, redacted: boolean, language: string): string {
  const base = (path.split(/[\\/]/).pop() || 'document').replace(/\.[^.]+$/, '').normalize('NFC');
  const copy = COPY_WORD.exec(base);
  const [, name, count] = copy
    ? ['', base.slice(0, copy.index).trim() || 'document', copy[1]]
    : /^(.*?)(?: \((\d+)\))?$/u.exec(base) ?? ['', base, undefined];
  const word = redacted ? (language === 'fr' ? 'caviardé ' : 'redacted ') : '';
  return `${name} (${word}${Number(count ?? 1) + 1}).pdf`;
}
