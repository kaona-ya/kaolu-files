// Où se trouve une annotation quand la page est tournée, redressée, recadrée ou encadrée.
// Une zone caviardée est rattachée à la page d'origine : sa place à l'écran s'en déduit.
import type { PageAnnotation, PageDescriptor, PagePoint } from '../types/pdf';
import { RedactionCheckError } from './redactedPages';
import { decorScale } from './redactionGeometry';

type Size = { width: number; height: number };

const turnsOf = (page: Pick<PageDescriptor, 'rotation'>) => ((Math.round((page.rotation || 0) / 90) % 4) + 4) % 4;
const angleOf = (page: Pick<PageDescriptor, 'deskewAngle'>) =>
  Math.abs(page.deskewAngle || 0) > 0.05 ? ((page.deskewAngle || 0) * Math.PI) / 180 : 0;

const turn = ({ x, y }: PagePoint, quarters: number): PagePoint => {
  if (quarters === 1) return { x: 1 - y, y: x };
  if (quarters === 2) return { x: 1 - x, y: 1 - y };
  if (quarters === 3) return { x: y, y: 1 - x };
  return { x, y };
};

/** Taille de la page entière, une fois tournée. */
function turnedSize(page: PageDescriptor): Size {
  const { width, height } = page.shownSize ?? page;
  return turnsOf(page) % 2 ? { width: height, height: width } : { width, height };
}

function lean({ x, y }: PagePoint, page: PageDescriptor, direction: 1 | -1): PagePoint {
  const angle = angleOf(page) * direction;
  if (!angle) return { x, y };
  const { width, height } = turnedSize(page);
  const dx = (x - 0.5) * width;
  const dy = (y - 0.5) * height;
  return {
    x: 0.5 + (dx * Math.cos(angle) - dy * Math.sin(angle)) / width,
    y: 0.5 + (dx * Math.sin(angle) + dy * Math.cos(angle)) / height,
  };
}

/** D'un point de la page d'origine à sa place sur la page affichée. */
export function originToView(point: PagePoint, page: PageDescriptor): PagePoint {
  let { x, y } = lean(turn(point, turnsOf(page)), page, 1);
  const crop = page.cropBox;
  if (crop) {
    x = (x - crop.x) / crop.width;
    y = (y - crop.y) / crop.height;
  }
  const s = decorScale(page);
  return { x: (1 - s) / 2 + x * s, y: (1 - s) / 2 + y * s };
}

/** L'inverse : d'un point de la page affichée à la page d'origine. */
export function viewToOrigin(point: PagePoint, page: PageDescriptor): PagePoint {
  const s = decorScale(page);
  let x = (point.x - (1 - s) / 2) / s;
  let y = (point.y - (1 - s) / 2) / s;
  const crop = page.cropBox;
  if (crop) {
    x = crop.x + x * crop.width;
    y = crop.y + y * crop.height;
  }
  return turn(lean({ x, y }, page, -1), (4 - turnsOf(page)) % 4);
}

type Rect = Pick<PageAnnotation, 'x' | 'y' | 'width' | 'height'>;
const rectOf = (a: Rect): [number, number, number, number] => [a.x, a.y, a.width, a.height];

const cornersOf = ({ x, y, width, height }: Rect): PagePoint[] => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
];

function boundsOf(points: PagePoint[]): Rect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** L'attache est à jour tant que personne n'a déplacé la zone à la main. */
const isPlaced = (a: PageAnnotation) =>
  Boolean(a.anchor) && rectOf(a).every((v, i) => Math.abs(v - a.anchor!.placed[i]) < 1e-9);

const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** Les coins du cadre de la page sur la page d'origine, si elle est recadrée. */
export const frameOf = (page: PageDescriptor): PagePoint[] | undefined =>
  page.cropBox && cornersOf(WHOLE).map((p) => viewToOrigin(p, { ...page, pageDecor: undefined }));

/** Les coins de l'annotation, là où elle se voit maintenant, sur la page d'origine. */
export const spotOf = (a: PageAnnotation, page: PageDescriptor): PagePoint[] => cornersOf(a).map((p) => viewToOrigin(p, page));

/** Un point de la page d'origine sur la page tournée, ni redressée ni recadrée. */
export const originToTurned = (point: PagePoint, page: PageDescriptor): PagePoint => turn(point, turnsOf(page));

/** L'endroit de la page d'origine que la zone doit couvrir (`meant`), ou celui qu'elle couvre là où on la voit (`shown`). */
export const coveredSpot = (a: PageAnnotation, page: PageDescriptor, which: 'meant' | 'shown'): PagePoint[] =>
  which === 'meant' && isPlaced(a) ? a.anchor!.corners : spotOf(a, page);

function anchorOf(a: PageAnnotation, page: PageDescriptor): NonNullable<PageAnnotation['anchor']> {
  if (isPlaced(a)) return a.anchor!;
  const frame = frameOf(page);
  return {
    sourceDocId: page.sourceDocId,
    sourcePageIndex: page.sourcePageIndex,
    corners: spotOf(a, page),
    placed: rectOf(a),
    ...(frame ? { frame } : {}),
  };
}

/**
 * La copie d'une annotation, à la même place sur l'écran. Elle n'emporte pas l'attache : la sienne se
 * calcule sur la page où elle arrive.
 */
export function copyAnnotation(a: PageAnnotation, id: string, pageId: string): PageAnnotation {
  const { anchor: _anchor, ...rest } = a;
  return { ...rest, id, pageId };
}

/** Rattache à leur page les zones nouvelles ou déplacées. Rend la même liste s'il n'y a rien à faire. */
export function anchorRedactions(annotations: PageAnnotation[], pages: PageDescriptor[]): PageAnnotation[] {
  if (!annotations.some((a) => a.type === 'redact' && !a.isTemporary && !isPlaced(a))) return annotations;
  const byId = new Map(pages.map((p) => [p.id, p]));
  let changed = false;
  const next = annotations.map((a) => {
    const page = a.type === 'redact' && !a.isTemporary && !isPlaced(a) ? byId.get(a.pageId) : undefined;
    if (!page || !rectOf(a).every(Number.isFinite)) return a;
    changed = true;
    return { ...a, anchor: anchorOf(a, page) };
  });
  return changed ? next : annotations;
}

// Ce qui se lit droit garde sa taille ; le reste couvre ou entoure un endroit de la page.
const KEEPS_SIZE = new Set<PageAnnotation['type']>([
  'text', 'date', 'signature', 'initials', 'checkmark', 'cross', 'stamp', 'image', 'sticky-note', 'callout',
]);

/** Taille de la page telle qu'on la voit, tournée et recadrée. */
export function viewSize(page: PageDescriptor): Size {
  const { width, height } = turnedSize(page);
  return { width: width * (page.cropBox?.width ?? 1), height: height * (page.cropBox?.height ?? 1) };
}

function follow(a: PageAnnotation, from: PageDescriptor, to: PageDescriptor): PageAnnotation {
  const move = (p: PagePoint) => originToView(viewToOrigin(p, from), to);
  const moved: PageAnnotation = { ...a };
  if (a.points) moved.points = a.points.map(move);
  if (a.startPoint) moved.startPoint = move(a.startPoint);
  if (a.endPoint) moved.endPoint = move(a.endPoint);
  if (KEEPS_SIZE.has(a.type) && !a.isNativeTextEdit) {
    const before = viewSize(from);
    const after = viewSize(to);
    const center = move({ x: a.x + a.width / 2, y: a.y + a.height / 2 });
    const width = (a.width * before.width) / after.width;
    const height = (a.height * before.height) / after.height;
    return { ...moved, x: center.x - width / 2, y: center.y - height / 2, width, height };
  }
  const anchor = anchorOf(a, from);
  // Un recadrage garde la zone telle quelle, agrandie ou non ; sinon elle repart de sa place d'origine.
  const rect = boundsOf(changesShape(from, to) ? anchor.corners.map((p) => originToView(p, to)) : cornersOf(a).map(move));
  return { ...moved, ...rect, anchor: { ...anchor, placed: rectOf(rect) } };
}

/** L'annotation telle qu'elle se pose sur la page ni redressée ni encadrée. */
export function onBarePage(a: PageAnnotation, page: PageDescriptor): PageAnnotation {
  if (!angleOf(page) && decorScale(page) === 1) return a;
  return follow(a, page, { ...page, deskewAngle: undefined, pageDecor: undefined });
}

const geometryOf = (page: PageDescriptor) => JSON.stringify([turnsOf(page), angleOf(page), page.cropBox ?? null, decorScale(page)]);

const overlaps = (a: Rect, b: Rect) => {
  const [p, q] = [boundsOf(cornersOf(a)), boundsOf(cornersOf(b))];
  return p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
};

/** Un recadrage laisse chacun à sa place ; une page tournée, redressée ou encadrée déplace ce qui reste droit. */
const changesShape = (from: PageDescriptor, to: PageDescriptor) =>
  turnsOf(from) !== turnsOf(to) || angleOf(from) !== angleOf(to) || decorScale(from) !== decorScale(to);

/** Toute la place que peut prendre une annotation déplacée : un texte remplacé garde ses lettres droites. */
function spaceOf(a: PageAnnotation, moved: PageAnnotation, from: PageDescriptor, to: PageDescriptor): Rect {
  if (!a.isNativeTextEdit) return moved;
  const [before, after] = [viewSize(from), viewSize(to)];
  const long = Math.max(a.width * before.width, a.height * before.height);
  return { x: moved.x, y: moved.y, width: Math.max(moved.width, long / after.width), height: Math.max(moved.height, long / after.height) };
}

/**
 * La seule façon de changer l'affichage d'une page déjà ouverte : `change` rend la page modifiée, et
 * tout ce qui est posé dessus suit. Un recadrage tourne avec la page.
 */
export function changePages(
  workspace: { pages: PageDescriptor[]; annotations: PageAnnotation[] },
  change: (page: PageDescriptor, index: number) => PageDescriptor
): { pages: PageDescriptor[]; annotations: PageAnnotation[] } {
  const moves = new Map<string, [PageDescriptor, PageDescriptor]>();
  const pages = workspace.pages.map((page, index) => {
    let next = change(page, index);
    if (next === page) return page;
    const quarters = (turnsOf(next) - turnsOf(page) + 4) % 4;
    if (quarters && next.cropBox && next.cropBox === page.cropBox) {
      next = { ...next, cropBox: boundsOf(cornersOf(next.cropBox).map((p) => turn(p, quarters))) };
    }
    if (geometryOf(next) !== geometryOf(page)) moves.set(page.id, [page, next]);
    return next;
  });
  if (moves.size === 0) return { pages, annotations: workspace.annotations };
  const moved = workspace.annotations.map((a) => {
    const move = moves.get(a.pageId);
    return move && rectOf(a).every(Number.isFinite) ? follow(a, ...move) : a;
  });
  return {
    pages,
    annotations: moved.map((zone, i) => {
      const move = moves.get(zone.pageId);
      if (!move || zone.type !== 'redact' || zone.isTemporary || !zone.anchor || !changesShape(...move)) return zone;
      const under = workspace.annotations.flatMap((a, k) =>
        a.type !== 'redact' && a.pageId === zone.pageId && (KEEPS_SIZE.has(a.type) || a.isNativeTextEdit) && overlaps(a, workspace.annotations[i]) ? [spaceOf(a, moved[k], ...move)] : []
      );
      if (under.length === 0) return zone;
      const rect = boundsOf([zone, ...under].flatMap(cornersOf));
      return { ...zone, ...rect, anchor: { ...zone.anchor, placed: rectOf(rect) } };
    }),
  };
}

/** Une page remplacée par une autre image : les zones y restent où on les voit, l'ancienne page garde les siennes. */
export function replacePage(
  workspace: { pages: PageDescriptor[]; annotations: PageAnnotation[] },
  index: number,
  replacement: PageDescriptor
): { pages: PageDescriptor[]; annotations: PageAnnotation[] } {
  const old = workspace.pages[index];
  const zones = workspace.annotations.filter((a) => a.type === 'redact' && !a.isTemporary && a.pageId === old.id);
  const next = { ...replacement, id: old.id, ...(zones.length > 0 || old.replaces ? { replaces: { page: old, zones } } : {}) };
  return {
    pages: workspace.pages.map((p, i) => (i === index ? next : p)),
    annotations: anchorRedactions(
      workspace.annotations.map((a) => (a.pageId === old.id && a.anchor ? { ...a, anchor: undefined } : a)),
      [next]
    ),
  };
}

const TOLERANCE = 0.002;

/**
 * Contrôle avant de produire : chaque zone recouvre encore l'endroit de la page d'origine où elle a
 * été posée. `shownSize` : la taille lue dans le document.
 */
export function assertZonesInPlace(page: PageDescriptor, zones: PageAnnotation[], shownSize: Size): void {
  for (const zone of zones) {
    // Déplacée à la main depuis : sa nouvelle place est la bonne.
    if (!isPlaced(zone)) continue;
    const { sourceDocId, sourcePageIndex, corners } = zone.anchor!;
    if (sourceDocId !== page.sourceDocId || sourcePageIndex !== page.sourcePageIndex) throw new RedactionCheckError('an area no longer covers its place', 'moved', zone.id);
    const x = Math.min(zone.x, zone.x + zone.width);
    const y = Math.min(zone.y, zone.y + zone.height);
    const spot = boundsOf(corners.map((p) => originToView(p, { ...page, shownSize })));
    const inside =
      spot.x >= x - TOLERANCE &&
      spot.y >= y - TOLERANCE &&
      spot.x + spot.width <= x + Math.abs(zone.width) + TOLERANCE &&
      spot.y + spot.height <= y + Math.abs(zone.height) + TOLERANCE;
    if (!inside) throw new RedactionCheckError('an area no longer covers its place', 'moved', zone.id);
  }
}
