/**
 * Pure helpers (no DOM, no pdf.js) shared by the exports that must honor redactions.
 */
import type { PageAnnotation, PageDescriptor } from '../types/pdf';

export function flattenAnnotations(
  annotations: PageAnnotation[] | Record<string, PageAnnotation[]>
): PageAnnotation[] {
  return Array.isArray(annotations) ? annotations : Object.values(annotations).flat();
}

export function workspaceHasRedactions(
  annotations: PageAnnotation[] | Record<string, PageAnnotation[]>,
  pages?: PageDescriptor[]
): boolean {
  const pageIds = pages ? new Set(pages.map((p) => p.id)) : null;
  return (
    flattenAnnotations(annotations).some((a) => a.type === 'redact' && !a.isTemporary && (!pageIds || pageIds.has(a.pageId))) ||
    Boolean(pages?.some((p) => p.replaces?.zones.length))
  );
}

/** Vrai si une zone caviardée touche cette annotation. */
export function touchedByRedaction(a: PageAnnotation, annotations: PageAnnotation[]): boolean {
  const meets = (from: number, size: number, start: number, length: number) =>
    Math.max(from, from + size) >= Math.min(start, start + length) && Math.min(from, from + size) <= Math.max(start, start + length);
  return annotations.some(
    (z) =>
      z.type === 'redact' && !z.isTemporary && z.pageId === a.pageId && z.id !== a.id &&
      meets(a.x, a.width, z.x, z.width) && meets(a.y, a.height, z.y, z.height)
  );
}

/** Part de la largeur qu'occupe la page dans son cadre décoratif. */
export function decorScale(page: Pick<PageDescriptor, 'pageDecor'>): number {
  const decor = page.pageDecor;
  if (!decor || !(decor.contentScale < 0.998 || (decor.backdropStyle && decor.backdropStyle !== 'none'))) return 1;
  return Math.max(0.7, Math.min(1, decor.contentScale || 1));
}

/** A text item in page-normalized coordinates (0..1, origin top-left). */
export interface NormalizedTextBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

type PatchLike = Pick<PageAnnotation, 'type' | 'x' | 'y' | 'width' | 'height' | 'isNativeTextEdit'>;

/**
 * True when a text item must be left out of a text export because a patch covers it.
 * A pdf.js text item is often a whole line: any contact with a redaction drops it, so a name
 * redacted mid-line never reaches the export. Whiteouts, magic eraser and native edits
 * keep the former rule (more than 40 % of the item's width covered).
 */
export function textItemCoveredByPatch(item: NormalizedTextBox, a: PatchLike): boolean {
  if (!a.isNativeTextEdit && a.type !== 'redact' && a.type !== 'whiteout' && a.type !== 'magic-eraser') {
    return false;
  }
  const yClose = item.y + item.height * 0.5 >= a.y - 0.008 && item.y <= a.y + a.height + 0.008;
  const overlapX = Math.min(item.x + item.width, a.x + a.width) - Math.max(item.x, a.x);
  if (a.type === 'redact') return yClose && overlapX > 0;
  return yClose && overlapX > item.width * 0.4;
}
