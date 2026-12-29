// Ce que montrent les champs de formulaire et les zones de texte d'une page : dessinés par-dessus elle,
// ils ne font pas partie de son texte.
import type * as pdfjsLib from 'pdfjs-dist';
import type { PageDescriptor } from '../types/pdf';
import { shownPdfRect } from './letterPlaces';
import type { NormalizedRect } from './redactedPages';
import { typedValuesOf } from './typedFormValues';

export interface AnnotationText {
  lines: string[];
  /** Le nom du champ : il dit souvent ce qu'on y écrit. */
  label: string;
  /** Toute l'annotation, là où elle se voit. */
  box: NormalizedRect;
}

interface PdfjsAnnotation {
  subtype?: string;
  annotationFlags?: number;
  rect?: number[];
  fieldType?: string;
  fieldName?: string;
  alternativeText?: string;
  fieldValue?: unknown;
  contentsObj?: { str?: string };
  textContent?: string[];
}

const HIDDEN = 2 | 32; // Hidden, NoView

const linesOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value])
    .flatMap((part) => (typeof part === 'string' ? part.split(/\r\n?|\n/) : []))
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

/** Les textes visibles d'une page qui viennent de ses annotations, saisie en cours comprise. */
export async function shownAnnotationTexts(pdfPage: pdfjsLib.PDFPageProxy, page: PageDescriptor): Promise<AnnotationText[]> {
  const typed = new Map(typedValuesOf([{ id: page.sourceDocId }])[page.sourceDocId] ?? []);
  const annotations = (await pdfPage.getAnnotations()) as PdfjsAnnotation[];
  return annotations.flatMap((annotation) => {
    const { subtype, annotationFlags = 0, rect, fieldType, fieldName = '', alternativeText = '' } = annotation;
    if ((annotationFlags & HIDDEN) !== 0 || !rect || rect.length < 4) return [];
    const isField = subtype === 'Widget' && (fieldType === 'Tx' || fieldType === 'Ch');
    if (!isField && subtype !== 'FreeText') return [];
    // Ce que l'annotation dessine, et la valeur qu'elle garde : l'une peut différer de l'autre.
    const values = isField ? [typed.get(fieldName) ?? annotation.fieldValue] : [annotation.textContent, annotation.contentsObj?.str];
    const texts = values.map(linesOf).filter((lines) => lines.length > 0);
    const box = shownPdfRect(pdfPage, page, rect);
    if (box.x >= 1 || box.y >= 1 || box.x + box.width <= 0 || box.y + box.height <= 0) return [];
    const same = texts.length === 2 && texts[0].join(' ') === texts[1].join(' ');
    return (same ? texts.slice(0, 1) : texts).map((lines) => ({ lines, label: isField ? `${fieldName} ${alternativeText}` : '', box }));
  });
}
