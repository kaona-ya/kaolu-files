// Le cadre d'un texte posé sur une page, d'après la police avec laquelle il sera écrit dans le PDF.
import type { PageAnnotation, PageDescriptor } from '../types/pdf';
import { wrapText, type Measure } from './fitText';
import { viewSize } from './pagePlacement';

type TextStyle = Pick<PageAnnotation, 'fontFamily' | 'fontStyle' | 'fontWeight'>;

/** La police d'un texte posé, à l'écran comme dans le PDF. */
export function annotationFont(ann: TextStyle, size: number): string {
  const family =
    ann.fontFamily === 'Courier'
      ? "'JetBrains Mono', Courier, monospace"
      : ann.fontFamily === 'Times'
      ? "Georgia, 'Times New Roman', serif"
      : ann.fontFamily === 'Playfair'
      ? "'Playfair Display', Georgia, serif"
      : ann.fontFamily === 'Signature'
      ? "'Great Vibes', 'Dancing Script', cursive"
      : "'Inter', Helvetica, Arial, sans-serif";
  return `${ann.fontStyle === 'italic' ? 'italic ' : ''}${ann.fontWeight === 'bold' ? '700' : '500'} ${size}px ${family}`;
}

/** Charge la police qui porte les lettres de `text` : un dessin sur un canvas ne l'attend pas. */
export async function loadFontFor(font: string, text: string): Promise<void> {
  await document.fonts?.load(font, text).catch(() => []);
}

/** Marge de chaque côté du texte, en points, et le bord des lettres qui dépasse de leur largeur. */
export const TEXT_PAD = 4;
const EDGE = 3;

/** Le texte, coupé en lignes s'il est plus large que `maxWidth`, et la place qu'il prend sur la page (parts de 0 à 1). */
export function textBox(
  text: string,
  page: { width: number; height: number },
  style: { fontSize: number; lineHeight?: number; maxWidth: number },
  measure: Measure
): { text: string; width: number; height: number } {
  const around = TEXT_PAD * 2 + EDGE;
  const lines = wrapText(text, style.maxWidth * page.width - around, style.fontSize, measure);
  const widest = Math.max(...lines.map((line) => measure(line, style.fontSize)));
  return {
    text: lines.join('\n'),
    width: Math.min(style.maxWidth, (widest + around) / page.width),
    height: (lines.length * style.fontSize * (style.lineHeight ?? 1.24) + around) / page.height,
  };
}

/** `textBox` avec les vraies polices, chargées avant de mesurer. */
export async function measuredTextBox(
  text: string,
  page: PageDescriptor,
  style: TextStyle & { fontSize: number; lineHeight?: number; maxWidth: number }
): Promise<{ text: string; width: number; height: number }> {
  await loadFontFor(annotationFont(style, style.fontSize), text);
  const ctx = document.createElement('canvas').getContext('2d')!;
  return textBox(text, viewSize(page), style, (line, size) => {
    ctx.font = annotationFont(style, size);
    return ctx.measureText(line).width;
  });
}
