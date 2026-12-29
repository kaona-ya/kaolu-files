// La place exacte de chaque lettre d'une page : les avances que suit pdf.js pour la dessiner
// (largeurs de la police, espacements, déplacements), pas une estimation.
import * as pdfjsLib from 'pdfjs-dist';
import type { PageDescriptor, PagePoint } from '../types/pdf';
import { originToView } from './pagePlacement';
import type { NormalizedRect } from './redactedPages';

/** Un passage de texte rendu par pdf.js. */
export interface PdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  fontName?: string;
}

/** Un caractère d'une ligne : son passage, et son rang dans `str`. */
export interface LetterOf {
  item: PdfTextItem;
  at: number;
}

type Point = [number, number];
/** Une lettre dessinée, de son départ à la suivante, dans le repère de la page. */
interface DrawnLetter {
  text: string;
  start: Point;
  end: Point;
}

/** Ce qui ne s'écrit pas : pdf.js peut l'ajouter ou l'enlever du texte. */
const UNSEEN = /[\s\p{Cf}]/gu;
const seen = (text: string) => pdfjsLib.normalizeUnicode(text).replace(UNSEEN, '');

type Glyph = number | { unicode: string; width: number; isSpace: boolean };
type LoadedFont = { fontMatrix?: number[]; vertical?: boolean };

/** Refait le chemin du texte de la page, dans l'ordre du dessin. */
async function drawnLetters(pdfPage: pdfjsLib.PDFPageProxy): Promise<DrawnLetter[]> {
  const { OPS, Util } = pdfjsLib;
  const { fnArray, argsArray } = await pdfPage.getOperatorList({ annotationMode: pdfjsLib.AnnotationMode.DISABLE });
  const fonts = new Map<string, LoadedFont>();
  const useFont = async (name: string) => {
    if (!fonts.has(name)) fonts.set(name, await new Promise((resolve) => pdfPage.commonObjs.get(name, resolve)));
  };
  let state = {
    page: [1, 0, 0, 1, 0, 0], text: [1, 0, 0, 1, 0, 0],
    x: 0, y: 0, lineX: 0, lineY: 0, leading: 0, rise: 0,
    letterGap: 0, wordGap: 0, stretch: 1, font: '', size: 0, side: 1,
  };
  const kept: Array<typeof state> = [];
  const letters: DrawnLetter[] = [];
  const setFont = async (name: string, size: number) => {
    await useFont(name);
    state = { ...state, font: name, size: Math.abs(size), side: size < 0 ? -1 : 1 };
  };
  const move = (dx: number, dy: number) => {
    const [lineX, lineY] = [state.lineX + dx, state.lineY + dy];
    state = { ...state, lineX, lineY, x: lineX, y: lineY };
  };
  const show = (glyphs: Glyph[]) => {
    const { size, side, stretch, letterGap, wordGap } = state;
    const font = fonts.get(state.font);
    const matrix = Util.transform(state.page, state.text);
    const along = stretch * side;
    const at = (x: number) => Util.applyTransform([x, state.y + state.rise], matrix) as Point;
    let x = state.x;
    for (const glyph of glyphs) {
      if (typeof glyph === 'number') {
        x -= ((glyph * size) / 1000) * along;
        continue;
      }
      const wide = glyph.width * size * (font?.fontMatrix?.[0] ?? 0.001);
      const text = seen(glyph.unicode);
      if (text) letters.push({ text, start: at(x), end: at(x + wide * along) });
      x += (wide + (letterGap + (glyph.isSpace ? wordGap : 0)) * side) * along;
    }
    state = { ...state, x };
  };

  for (let i = 0; i < fnArray.length; i++) {
    const args = argsArray[i];
    switch (fnArray[i]) {
      case OPS.save:
        kept.push(state);
        break;
      case OPS.paintFormXObjectBegin:
        kept.push(state);
        if (args[0]) state = { ...state, page: Util.transform(state.page, args[0]) };
        break;
      case OPS.restore:
      case OPS.paintFormXObjectEnd:
        state = kept.pop() ?? state;
        break;
      case OPS.transform:
        state = { ...state, page: Util.transform(state.page, args) };
        break;
      case OPS.beginText:
        state = { ...state, text: [1, 0, 0, 1, 0, 0], x: 0, y: 0, lineX: 0, lineY: 0 };
        break;
      case OPS.setTextMatrix:
        state = { ...state, text: [...args], x: 0, y: 0, lineX: 0, lineY: 0 };
        break;
      case OPS.moveText:
        move(args[0], args[1]);
        break;
      case OPS.setLeadingMoveText:
        state = { ...state, leading: args[1] };
        move(args[0], args[1]);
        break;
      case OPS.setLeading:
        state = { ...state, leading: -args[0] };
        break;
      case OPS.nextLine:
        move(0, state.leading);
        break;
      case OPS.setCharSpacing:
        state = { ...state, letterGap: args[0] };
        break;
      case OPS.setWordSpacing:
        state = { ...state, wordGap: args[0] };
        break;
      case OPS.setHScale:
        state = { ...state, stretch: args[0] / 100 };
        break;
      case OPS.setTextRise:
        state = { ...state, rise: args[0] };
        break;
      case OPS.setFont:
        await setFont(args[0], args[1]);
        break;
      case OPS.setGState:
        for (const [key, value] of args[0]) if (key === 'Font') await setFont(value[0], value[1]);
        break;
      case OPS.showText:
        show(args[0]);
        break;
    }
  }
  return letters;
}

const sizeOf = (item: PdfTextItem) => Math.hypot(item.transform![2], item.transform![3]) || 1;

/** Pour chaque passage, la lettre dessinée de chacun de ses caractères ; absent si elles ne se retrouvent pas. */
function matchLetters(items: PdfTextItem[], drawn: DrawnLetter[]): Map<PdfTextItem, DrawnLetter[]> {
  const matched = new Map<PdfTextItem, DrawnLetter[]>();
  let next = 0;
  for (const item of items) {
    const [text, transform] = [item.str ?? '', item.transform];
    const wanted = text.replace(UNSEEN, '');
    if (!wanted || !transform) continue;
    for (let first = next; first < drawn.length; first++) {
      const { start } = drawn[first];
      if (Math.hypot(start[0] - transform[4], start[1] - transform[5]) > sizeOf(item) * 0.2) continue;
      const letters: DrawnLetter[] = [];
      let last = first;
      let read = '';
      while (read.length < wanted.length && last < drawn.length) {
        const letter = drawn[last++];
        read += letter.text;
        for (let n = 0; n < letter.text.length; n++) letters.push(letter);
      }
      if (read !== wanted) continue;
      const byRank: DrawnLetter[] = [];
      for (let at = 0, n = 0; at < text.length; at++) if (text[at].replace(UNSEEN, '')) byRank[at] = letters[n++];
      matched.set(item, byRank);
      next = last;
      break;
    }
  }
  return matched;
}

/** Marge autour des lettres : une italique ou un accent sort un peu de sa case. */
const margin = (size: number, least: number) => Math.max(least, size * 0.1);

/** Le contour d'un morceau de passage, marge comprise, dans le repère de la page. */
function outline(item: PdfTextItem, start: Point, end: Point, vertical: boolean): Point[] {
  const [a, b, c, d] = item.transform!;
  const size = sizeOf(item);
  const unit = (x: number, y: number): Point => [x / (Math.hypot(x, y) || 1), y / (Math.hypot(x, y) || 1)];
  const [along, up] = [unit(a, b), unit(c, d)];
  const [before, across] = [margin(size, 2.1), margin(size, 2.7)];
  const [low, high] = vertical ? [0, 0] : [-0.28 * size - across, 0.88 * size + across];
  const corner = ([x, y]: Point, forward: number, height: number): Point => [
    x + along[0] * forward + up[0] * height,
    y + along[1] * forward + up[1] * height,
  ];
  if (vertical) {
    const half = size * 0.5 + across;
    return [corner(start, -half, before), corner(start, half, before), corner(end, -half, -before), corner(end, half, -before)];
  }
  return [corner(start, -before, low), corner(start, -before, high), corner(end, before, low), corner(end, before, high)];
}

/** Le passage entier, d'après l'origine et la longueur que donne pdf.js. */
function wholeItem(item: PdfTextItem, vertical: boolean): Point[] {
  const [a, b, c, d, x, y] = item.transform!;
  const [dx, dy, length] = vertical ? [-c, -d, item.height ?? 0] : [a, b, item.width ?? 0];
  const scale = length / (Math.hypot(dx, dy) || 1);
  return outline(item, [x, y], [x + dx * scale, y + dy * scale], vertical);
}

/** Le rectangle qui entoure ces points, sur la page telle qu'elle se voit : tournée, redressée, recadrée. */
function shownRect(pdfPage: pdfjsLib.PDFPageProxy, page: PageDescriptor, points: Point[]): NormalizedRect {
  const { transform, width, height } = pdfPage.getViewport({ scale: 1 });
  const shown = points.map((point): PagePoint => {
    const [x, y] = pdfjsLib.Util.applyTransform(point, transform);
    return originToView({ x: x / width, y: y / height }, page);
  });
  const [xs, ys] = [shown.map((p) => p.x), shown.map((p) => p.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Où se voit un rectangle écrit dans le PDF (celui d'une annotation) ; hors de 0..1, il est hors de la page. */
export const shownPdfRect = (pdfPage: pdfjsLib.PDFPageProxy, page: PageDescriptor, [x1, y1, x2, y2]: number[]): NormalizedRect =>
  shownRect(pdfPage, page, [[x1, y1], [x1, y2], [x2, y1], [x2, y2]]);

/** Où se voit un passage entier ; hors de 0..1, il est hors de la page. */
export const shownItemRect = (pdfPage: pdfjsLib.PDFPageProxy, page: PageDescriptor, item: PdfTextItem, vertical = false): NormalizedRect =>
  shownRect(pdfPage, page, wholeItem(item, vertical));

/**
 * Le rectangle qui couvre des caractères, là où ils se voient. Un passage dont les lettres ne se
 * retrouvent pas une à une (écriture de droite à gauche ou verticale) est couvert en entier.
 */
export async function letterCover(
  pdfPage: pdfjsLib.PDFPageProxy,
  page: PageDescriptor,
  items: PdfTextItem[],
  isVertical: (item: PdfTextItem) => boolean
): Promise<(letters: LetterOf[]) => NormalizedRect> {
  const drawn = await drawnLetters(pdfPage).catch((): DrawnLetter[] => []);
  pdfPage.cleanup();
  const matched = matchLetters(items, drawn);
  return (letters) =>
    shownRect(
      pdfPage,
      page,
      letters.flatMap(({ item, at }) => {
        if (!item.str![at].replace(UNSEEN, '')) return [];
        const letter = isVertical(item) ? undefined : matched.get(item)?.[at];
        return letter ? outline(item, letter.start, letter.end, false) : wholeItem(item, isVertical(item));
      })
    );
}
