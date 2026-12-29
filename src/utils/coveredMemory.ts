// Le texte qu'une zone couvre au moment où elle est posée. Il reste en mémoire, hors du document et
// de la session, et l'export vérifie qu'il est toujours sous la zone.
import type * as pdfjsLib from 'pdfjs-dist';
import type { LoadedSourceDoc, PageAnnotation, PageDescriptor, PagePoint } from '../types/pdf';
import { getPdfjsProxy } from './pdfEngine';
import { frameOf, originToTurned, spotOf } from './pagePlacement';
import { RedactionCheckError, type NormalizedRect } from './redactedPages';
import { placedWords } from './shownPages';

/** Un mot → le nombre de ses lettres cachées, pour chaque endroit où la zone le touche. */
type HiddenWords = Map<string, number[]>;

const remembered = new Map<string, HiddenWords>();

/** Part d'une lettre à couvrir pour la dire cachée : au relevé, puis au contrôle (un peu moins, pour les arrondis). */
const HIDDEN = 0.25;
const STILL_HIDDEN = 0.15;

/** Une zone déplacée à la main a une nouvelle attache, donc un nouveau relevé ; annuler retrouve l'ancien. */
const keyOf = (zone: PageAnnotation) => {
  const { sourceDocId, sourcePageIndex, corners } = zone.anchor ?? {};
  return corners ? JSON.stringify([zone.id, sourceDocId, sourcePageIndex, corners]) : null;
};

/** Part du rectangle que recouvre une forme convexe, même penchée. */
export function coveredShare(box: NormalizedRect, shape: PagePoint[]): number {
  const area = box.width * box.height;
  if (!(area > 0)) return 0;
  const edges: Array<(p: PagePoint) => number> = [
    (p) => p.x - box.x,
    (p) => box.x + box.width - p.x,
    (p) => p.y - box.y,
    (p) => box.y + box.height - p.y,
  ];
  let kept = shape;
  for (const inside of edges) {
    kept = kept.flatMap((p, i) => {
      const q = kept[(i + 1) % kept.length];
      const [a, b] = [inside(p), inside(q)];
      const cut = a >= 0 !== b >= 0 ? [{ x: p.x + ((q.x - p.x) * a) / (a - b), y: p.y + ((q.y - p.y) * a) / (a - b) }] : [];
      return a >= 0 ? [p, ...cut] : cut;
    });
  }
  const twice = kept.reduce((sum, p, i) => {
    const q = kept[(i + 1) % kept.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0);
  return Math.abs(twice) / 2 / area;
}

type PlacedWord = Awaited<ReturnType<typeof placedWords>>[number];

/** Nombre de lettres cachées, avec la plus prudente des deux façons de placer les lettres. */
const hiddenLetters = (word: PlacedWord, shapes: PagePoint[][], share: number) =>
  Math.max(...word.letters.map((boxes) => boxes.filter((box) => shapes.some((s) => coveredShare(box, s) >= share)).length));

function hiddenWords(words: PlacedWord[], shapes: PagePoint[][], share: number): HiddenWords {
  const found: HiddenWords = new Map();
  for (const word of words) {
    const count = hiddenLetters(word, shapes, share);
    if (count > 0) found.set(word.text, [...(found.get(word.text) ?? []), count]);
  }
  for (const counts of found.values()) counts.sort((a, b) => b - a);
  return found;
}

/** Relève le texte sous chaque zone qui n'a pas encore son relevé, là où elle a été posée. */
export async function rememberCoveredText(workspace: {
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  annotations: PageAnnotation[];
}): Promise<void> {
  for (const zone of workspace.annotations) {
    const key = zone.type === 'redact' && !zone.isTemporary ? keyOf(zone) : null;
    if (!key || remembered.has(key)) continue;
    const page = workspace.pages.find((p) => p.id === zone.pageId);
    const source = workspace.sourceDocs.find((d) => d.id === page?.sourceDocId);
    if (!page || !source) continue;
    const pdfPage = await (await getPdfjsProxy(source)).getPage(page.sourcePageIndex + 1);
    const spot = zone.anchor!.corners.map((p) => originToTurned(p, page));
    remembered.set(key, hiddenWords(await placedWords(pdfPage, page), [spot], HIDDEN));
  }
}

/**
 * Contrôle avant de produire : chaque mot relevé sous une zone est encore caché, lettre pour lettre, et
 * un cadre élargi ne montre pas la suite d'un mot que la zone couvrait.
 */
export async function assertStillCovered(
  pdfPage: pdfjsLib.PDFPageProxy,
  page: PageDescriptor,
  zones: PageAnnotation[]
): Promise<void> {
  const words = await placedWords(pdfPage, page);
  const shownSize = pdfPage.getViewport({ scale: 1 });
  const now = { ...page, shownSize: { width: shownSize.width, height: shownSize.height } };
  const turned = (points: PagePoint[]) => points.map((p) => originToTurned(p, page));
  const shapes = zones.map((zone) => turned(spotOf(zone, now)));
  const found = hiddenWords(words, shapes, STILL_HIDDEN);
  const frame = frameOf(now);
  zones.forEach((zone, index) => {
    const key = keyOf(zone);
    for (const [word, counts] of (key && remembered.get(key)) || []) {
      const left = found.get(word) ?? [];
      if (counts.some((count, i) => (left[i] ?? 0) < count)) {
        throw new RedactionCheckError('text recorded under an area is no longer covered', 'moved', zone.id);
      }
    }
    if (!zone.anchor?.frame) return;
    const before = turned(zone.anchor.frame);
    const shown = (box: NormalizedRect) => !frame || coveredShare(box, turned(frame)) >= 0.5;
    for (const word of words) {
      if (hiddenLetters(word, [shapes[index]], HIDDEN) === 0) continue;
      const revealed = word.letters.some((boxes) =>
        boxes.some((box) => coveredShare(box, before) < HIDDEN && shown(box) && shapes.every((s) => coveredShare(box, s) < HIDDEN))
      );
      if (revealed) throw new RedactionCheckError('the page now shows the rest of a covered word', 'cut', zone.id);
    }
  });
}
