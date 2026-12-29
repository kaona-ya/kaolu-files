// La seule entrée pour montrer ou lire une page hors de l'éditeur : les zones caviardées y sont
// toujours peintes, et le texte qu'elles touchent n'en sort pas. Dans l'éditeur, la zone reste
// modifiable : lui seul dessine la page brute.
import type * as pdfjsLib from 'pdfjs-dist';
import type { LoadedSourceDoc, MagicEnhancementConfig, PageAnnotation, PageDescriptor } from '../types/pdf';
import { cancelCanvasRender, opaqueRedactionColor, paintRedactions, renderPageToCanvas } from './pdfEngine';
import { deskewMargin, redactionsOf, viewRectToPage, type NormalizedRect } from './redactedPages';

type TextContent = Awaited<ReturnType<pdfjsLib.PDFPageProxy['getTextContent']>>;
type TextItem = Extract<TextContent['items'][number], { str: string }>;

const latest = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

/**
 * Dessine la page telle qu'elle se montre, zones comprises.
 * `annotations` : toutes celles du document, ou `[]` pour un document produit ou étranger.
 * `whole` : la page entière, sans son recadrage ni son cadre.
 */
export async function renderShownPage(
  sourceDoc: LoadedSourceDoc,
  page: PageDescriptor,
  annotations: PageAnnotation[],
  canvas: HTMLCanvasElement,
  scale: number,
  useDevicePixelRatio = true,
  magic?: MagicEnhancementConfig,
  { whole = false }: { whole?: boolean } = {}
): Promise<{ width: number; height: number }> {
  const staging = document.createElement('canvas');
  const previous = latest.get(canvas);
  latest.set(canvas, staging);
  if (previous) await cancelCanvasRender(previous);
  const zones = redactionsOf(annotations, page.id);
  const target = whole ? { ...page, cropBox: undefined, pageDecor: undefined } : page;
  if (zones.length === 0) return renderPageToCanvas(sourceDoc, target, canvas, scale, useDevicePixelRatio, magic);

  // pdf.js dessine peu à peu : la page n'arrive à l'écran qu'une fois ses zones peintes.
  await cancelCanvasRender(canvas);
  const size = await renderPageToCanvas(sourceDoc, target, staging, scale, useDevicePixelRatio, magic);
  paintRedactions(staging, zones, (scale * staging.width) / Math.max(1, size.width), whole ? (a) => viewRectToPage(a, page) : undefined);
  if (latest.get(canvas) !== staging) return size;
  canvas.width = staging.width;
  canvas.height = staging.height;
  canvas.style.width = `${size.width}px`;
  canvas.style.height = `${size.height}px`;
  canvas.getContext('2d')!.drawImage(staging, 0, 0);
  staging.width = 0;
  return size;
}

/** Les annotations d'une page à empiler sur son image : les zones en dernier, pleines et opaques. */
export function stackedAnnotations(annotations: PageAnnotation[]): PageAnnotation[] {
  const shown = annotations.filter((a) => !a.isTemporary);
  return [
    ...shown.filter((a) => a.type !== 'redact'),
    ...shown
      .filter((a) => a.type === 'redact')
      .map((a) => ({ ...a, opacity: 1, backgroundColor: opaqueRedactionColor(a.backgroundColor) })),
  ];
}

type Point = [number, number];

/** Où un point du texte (`along` dans le sens de lecture, `up` vers le haut) tombe sur la page affichée. */
function placeOf(pdfPage: pdfjsLib.PDFPageProxy, page: PageDescriptor, item: TextItem, vertical: boolean) {
  const viewport = pdfPage.getViewport({ scale: 1, rotation: ((((pdfPage.rotate || 0) + (page.rotation || 0)) % 360) + 360) % 360 });
  const [a, b, c, d, e, f] = viewport.transform;
  const [ia, ib, ic, id, ie, iff] = item.transform as number[];
  const unit = Math.hypot(a, b) || 1;
  const along: Point = [a * ia + c * ib, b * ia + d * ib];
  const up: Point = [a * ic + c * id, b * ic + d * id];
  const origin: Point = [a * ie + c * iff + e, b * ie + d * iff + f];
  const size = Math.hypot(...up) || 1;
  const length = (vertical ? item.height : item.width) * unit;
  const dir = (vertical ? up : along).map((v) => (v / (Math.hypot(...(vertical ? up : along)) || 1)) * (vertical ? -1 : 1)) as Point;
  const side = (vertical ? along : up).map((v) => v / (Math.hypot(...(vertical ? along : up)) || 1)) as Point;
  const [low, high] = vertical ? [-0.5, 0.5] : [-0.22, 0.9];
  /** Le rectangle du texte entre deux fractions de sa longueur. */
  const box = (from: number, to: number): NormalizedRect => {
    const corners = [from, to].flatMap((t) =>
      [low, high].map((h): Point => [
        (origin[0] + dir[0] * length * t + side[0] * size * h) / viewport.width,
        (origin[1] + dir[1] * length * t + side[1] * size * h) / viewport.height,
      ])
    );
    const xs = corners.map((p) => p[0]);
    const ys = corners.map((p) => p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  };
  return { origin, dir, length, size, box };
}

/** Vrai si une zone cache une part visible de ce rectangle, et pas seulement son bord. */
function isCovered(box: NormalizedRect, zones: NormalizedRect[], margin: number): boolean {
  const overlap = (start: number, size: number, from: number, length: number) =>
    Math.min(start + size, Math.max(from, from + length)) - Math.max(start, Math.min(from, from + length)) + margin >
    Math.min(size, Math.abs(length)) * 0.1;
  return zones.some((z) => overlap(box.x, box.width, z.x, z.width) && overlap(box.y, box.height, z.y, z.height));
}

const isText = (item: TextContent['items'][number]): item is TextItem => 'str' in item && Array.isArray(item.transform);

/** Largeur habituelle d'un caractère, en part de la taille du texte. */
function usualWidth(char: string): number {
  if (/[ijl.,;:'’|!·…]/u.test(char)) return char === '…' ? 1 : 0.25;
  if (/[\sftrI()[\]/\\\-]/u.test(char)) return 0.32;
  if (/[mwMW@%—]/u.test(char)) return 0.87;
  return /\p{Lu}/u.test(char) ? 0.69 : 0.54;
}

/**
 * Les mots de `item` que touchent les zones. Le PDF ne donne pas la place de chaque lettre : elle est
 * estimée de deux façons (lettres de même largeur, puis largeurs habituelles) et le mot est retiré
 * si l'une des deux le place sous une zone. `slack`, en lettres, est la marge prise de chaque côté.
 */
function coveredWords(item: TextItem, place: ReturnType<typeof placeOf>, zones: NormalizedRect[], margin: number, slack: number) {
  const count = item.str.length;
  const starts = [0];
  for (const char of item.str.split('')) starts.push(starts[starts.length - 1] + usualWidth(char));
  const total = starts[count];
  return [...item.str.matchAll(/\S+/gu)].filter((word) => {
    const end = word.index + word[0].length;
    const spans = [[word.index / count, end / count], [starts[word.index] / total, starts[end] / total]];
    return spans.some(([from, to]) =>
      isCovered(place.box(Math.max(0, from - slack / count), Math.min(1, to + slack / count)), zones, margin)
    );
  });
}

/** Chaque mot de la page, avec le rectangle de ses lettres placées des deux façons. */
export async function placedWords(
  pdfPage: pdfjsLib.PDFPageProxy,
  page: PageDescriptor
): Promise<Array<{ text: string; letters: NormalizedRect[][] }>> {
  const content = await pdfPage.getTextContent();
  return content.items.flatMap((item) => {
    if (!isText(item) || !item.str.trim()) return [];
    const place = placeOf(pdfPage, page, item, Boolean(content.styles[item.fontName]?.vertical));
    const count = item.str.length;
    const starts = [0];
    for (const char of item.str.split('')) starts.push(starts[starts.length - 1] + usualWidth(char));
    const total = starts[count];
    return [...item.str.matchAll(/\S+/gu)].map((word) => {
      const at = Array.from({ length: word[0].length }, (_, i) => word.index + i);
      return {
        text: word[0],
        letters: [at.map((i) => place.box(i / count, (i + 1) / count)), at.map((i) => place.box(starts[i] / total, starts[i + 1] / total))],
      };
    });
  });
}

/**
 * Le texte de la page, sans les mots que touche une zone caviardée. Des espaces les remplacent : le
 * reste de la ligne garde sa place.
 */
export async function shownTextContent(
  pdfPage: pdfjsLib.PDFPageProxy,
  page: PageDescriptor,
  annotations: PageAnnotation[]
): Promise<TextContent> {
  const content = await pdfPage.getTextContent();
  const zones = redactionsOf(annotations, page.id).map((a) => viewRectToPage(a, page));
  if (zones.length === 0) return content;
  const margin = deskewMargin(page);
  return {
    ...content,
    items: content.items.flatMap((item) => {
      if (!isText(item) || !item.str.trim()) return [item];
      const place = placeOf(pdfPage, page, item, Boolean(content.styles[item.fontName]?.vertical));
      if (!isCovered(place.box(0, 1), zones, margin)) return [item];
      let str = item.str;
      for (const word of coveredWords(item, place, zones, margin, 0.5 + item.str.length * 0.02)) {
        str = str.slice(0, word.index) + ' '.repeat(word[0].length) + str.slice(word.index + word[0].length);
      }
      return str.trim() ? [{ ...item, str }] : [];
    }),
  };
}

/** Les mots de la page que recouvrent ces zones, regroupés par passage. */
export async function coveredPageText(
  pdfPage: pdfjsLib.PDFPageProxy,
  page: PageDescriptor,
  redactions: PageAnnotation[]
): Promise<string[]> {
  const content = await pdfPage.getTextContent();
  const zones = redactions.map((a) => viewRectToPage(a, page));
  const margin = deskewMargin(page);
  const passages: string[] = [];
  let end: Point | null = null;
  for (const item of content.items) {
    if (!isText(item) || !item.str) continue;
    const place = placeOf(pdfPage, page, item, Boolean(content.styles[item.fontName]?.vertical));
    const count = item.str.length;
    let previous = -1;
    for (const word of coveredWords(item, place, zones, margin, 0.5)) {
      const last = word.index + word[0].length;
      const gap = end && word.index === 0 ? Math.hypot(place.origin[0] - end[0], place.origin[1] - end[1]) / place.size : Infinity;
      if (previous >= 0 && previous === word.index - 1) passages[passages.length - 1] += ` ${word[0]}`;
      else if (gap < 1) passages[passages.length - 1] += `${gap > 0.15 ? ' ' : ''}${word[0]}`;
      else passages.push(word[0]);
      previous = last;
    }
    end =
      previous === count
        ? [place.origin[0] + place.dir[0] * place.length, place.origin[1] + place.dir[1] * place.length]
        : null;
  }
  return passages;
}
