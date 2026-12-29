// Ce qu'une copie caviardée cache, et les fichiers dont elle est faite : avant de la réécrire, on
// vérifie que chaque zone est encore couverte et qu'aucune page n'est venue d'un autre fichier.
import type { DocumentMetadata, LoadedSourceDoc, PageAnnotation, PageDescriptor, PagePoint } from '../types/pdf';
import { contentHashOf } from './fileHash';
import { countIn, metadataWithout } from './redactedPages';
import { documentReading, type ReportedWorkspace } from './redactionReport';
import { isRedactedName } from './redactedSave';
import { coveredSpot, originToView, viewToOrigin } from './pagePlacement';

interface WrittenZone {
  pageId: string;
  sourceDocId: string;
  sourcePageIndex: number;
  /** Empreinte du fichier d'où vient la page : le même fichier ajouté une seconde fois se reconnaît. */
  contentHash?: string;
  /** Ce qu'elle couvre, sur la page d'origine. */
  corners: PagePoint[];
}

export interface WrittenZones {
  path: string;
  /** Les pages que contenait le fichier. */
  pageIds: string[];
  zones: WrittenZone[];
  /**
   * Les valeurs caviardées, leur nombre, et combien de fois elles se lisaient encore. Les valeurs restent
   * en mémoire : une session reprise n'a que leur nombre. Absent si la lecture a échoué.
   */
  shown?: { values?: string[]; count?: number; times: number };
}

/** Le dernier fichier écrit depuis un onglet. */
export interface WrittenFile extends WrittenZones {
  /** C'est une copie caviardée. */
  redacted: boolean;
  /** Les pages qu'il a contenues, par `pageKey`. */
  pageKeys: string[];
  /** Il s'ouvre avec un mot de passe. */
  locked?: boolean;
  /** Empreinte des octets écrits. */
  contentHash?: string;
}

/** Ce qui va dans la session : le nombre de valeurs caviardées, sans les valeurs. */
export function withoutValues(written: WrittenFile): WrittenFile {
  if (!written.shown) return written;
  return { ...written, shown: { count: shownCount(written.shown), times: written.shown.times } };
}

const shownCount = ({ values = [], count = 0 }: NonNullable<WrittenZones['shown']>): number => Math.max(count, values.length);

/** Une page par son document et son numéro : la même après un déplacement, une rotation ou un clonage. */
export const pageKey = ({ sourceDocId, sourcePageIndex }: Pick<PageDescriptor, 'sourceDocId' | 'sourcePageIndex'>): string =>
  `${sourceDocId}#${sourcePageIndex}`;

/** Pourquoi demander : un passage caché serait lisible, ou des pages sont venues d'un autre fichier. */
export type RewriteRisk = 'uncovered' | 'added';

type Hashes = Map<string, string>;
type WrittenWorkspace = Omit<ReportedWorkspace, 'annotations'> & { annotations: PageAnnotation[]; metadata?: DocumentMetadata };

const isZone = (a: PageAnnotation) => a.type === 'redact' && !a.isTemporary;

/** À appeler après chaque écriture. Les zones déjà connues du même fichier restent à couvrir. */
export function rememberZones(
  path: string,
  pages: PageDescriptor[],
  annotations: PageAnnotation[],
  before?: WrittenZones,
  hashes: Hashes = new Map()
): WrittenZones | undefined {
  const known = before?.path === path ? before : undefined;
  const byId = new Map(pages.map((p) => [p.id, p]));
  const zones = annotations.flatMap((a): WrittenZone[] => {
    const page = isZone(a) ? byId.get(a.pageId) : undefined;
    if (!page) return [];
    const contentHash = hashes.get(page.sourceDocId);
    return [{ pageId: page.id, sourceDocId: page.sourceDocId, sourcePageIndex: page.sourcePageIndex, ...(contentHash ? { contentHash } : {}), corners: coveredSpot(a, page, 'meant') }];
  });
  const all = [...new Map([...(known?.zones ?? []), ...zones].map((z) => [JSON.stringify(z), z])).values()];
  return all.length > 0 ? { path, pageIds: [...new Set([...(known?.pageIds ?? []), ...byId.keys()])], zones: all } : undefined;
}

/** Vrai si une zone écrite dans ce fichier n'est plus couverte en entier par celles d'aujourd'hui. */
export function uncoversWritten(
  written: WrittenZones | undefined,
  path: string,
  pages: PageDescriptor[],
  annotations: PageAnnotation[],
  hashes: Hashes = new Map()
): boolean {
  if (!written || written.path !== path) return false;
  const known = new Set(written.pageIds);
  return pages.some((page) => {
    const covers = annotations.filter((a) => isZone(a) && a.pageId === page.id).map((a) => coveredSpot(a, page, 'shown'));
    return written.zones.some((zone) => {
      // Une page ajoutée depuis montre peut-être le même endroit que celle d'où vient la zone.
      const spot = known.has(page.id) && zone.pageId !== page.id ? null : spotOn(zone, page, hashes);
      return spot !== null && !isCovered(spot, covers);
    });
  });
}

/** La zone sur la page telle qu'elle est maintenant ; une page remplacée par son image garde l'emplacement affiché. */
function spotOn(zone: WrittenZone, page: PageDescriptor, hashes: Hashes): PagePoint[] | null {
  const sameFile = zone.sourceDocId === page.sourceDocId || (zone.contentHash !== undefined && zone.contentHash === hashes.get(page.sourceDocId));
  if (sameFile && zone.sourcePageIndex === page.sourcePageIndex) return zone.corners;
  const old = page.replaces?.page;
  const spot = old && spotOn(zone, old, hashes);
  if (!spot) return null;
  const bare = { ...page, rotation: 0, deskewAngle: undefined, cropBox: undefined, pageDecor: undefined } as PageDescriptor;
  return spot.map((p) => viewToOrigin(originToView(p, old), bare));
}

/** Un document d'une ancienne session n'a pas d'empreinte : elle se calcule sur ce qu'il contient. */
async function hashesOf(docs: LoadedSourceDoc[]): Promise<Hashes> {
  const hashes: Hashes = new Map();
  for (const doc of docs) {
    const hash = doc.contentHash ?? (await contentHashOf(doc.bytes));
    if (hash) hashes.set(doc.id, hash);
  }
  return hashes;
}

/** Combien de fois ces valeurs se liraient dans le fichier écrit maintenant : pages, notes, titre. */
async function readingOf(workspace: WrittenWorkspace): Promise<{ covered: Set<string>; times: (values: Set<string>) => number }> {
  const reading = await documentReading(workspace);
  const { title = '', author = '', subject = '', keywords = '' } = metadataWithout<Partial<DocumentMetadata>>(workspace.metadata ?? {}, reading.values);
  const times = (values: Set<string>) => reading.pagesShowing(values).length + countIn([title, author, subject, keywords], values);
  return { covered: reading.values, times };
}

/** Ce qu'on sait de `path` ; pour un fichier ouvert et jamais réécrit, d'après sa marque ou son nom. */
function knownFile(written: WrittenFile | undefined, path: string, docs: LoadedSourceDoc[]): WrittenFile {
  if (written?.path === path) return written;
  const opened = docs.slice(0, 1);
  return {
    path,
    pageIds: [],
    zones: [],
    shown: { values: [], times: 0 },
    redacted: opened.some((d) => d.redactedCopy) || isRedactedName(path),
    pageKeys: opened.flatMap((d) => Array.from({ length: d.pageCount }, (_, i) => pageKey({ sourceDocId: d.id, sourcePageIndex: i }))),
  };
}

/** Vrai si `path` est une copie caviardée : la réécrire garde sa marque. */
export const isRedactedCopy = (written: WrittenFile | undefined, path: string, docs: LoadedSourceDoc[]): boolean =>
  knownFile(written, path, docs).redacted;

/**
 * À appeler après chaque écriture de `path` : ce que le fichier cache, ce qui s'y lit encore, ses pages.
 * `openedPath` est le fichier ouvert dans l'onglet avant cette écriture.
 */
export async function rememberWritten(path: string, workspace: WrittenWorkspace, before?: WrittenFile, openedPath?: string): Promise<WrittenFile> {
  const { pages, annotations, sourceDocs } = workspace;
  const known = knownFile(before, path, sourceDocs);
  const hidden = rememberZones(path, pages, annotations, known.zones.length > 0 ? known : undefined, await hashesOf(sourceDocs));
  const used = new Set(pages.map((p) => p.sourceDocId));
  // Une copie réécrite sur place garde les pages qu'elle avait déjà ; un autre fichier n'a que les siennes.
  const already = known.redacted && (before?.path === path || openedPath === path) ? known.pageKeys : [];
  const file: WrittenFile = {
    path,
    pageIds: pages.map((p) => p.id),
    zones: [],
    ...hidden,
    redacted: known.redacted || hidden !== undefined || sourceDocs.some((d) => d.redactedCopy && used.has(d.id)),
    pageKeys: [...new Set([...already, ...pages.map(pageKey)])],
  };
  if (!hidden) return { ...file, shown: { values: [], times: 0 } };
  try {
    const { covered, times } = await readingOf(workspace);
    const values = new Set([...(known.shown?.values ?? []), ...covered]);
    const count = Math.max(values.size, known.shown ? shownCount(known.shown) : 0);
    return { ...file, shown: { values: [...values], count, times: times(values) } };
  } catch {
    return file;
  }
}

/** Ce que risque la copie caviardée `path` si on la réécrit maintenant. Dans le doute, un risque. */
export async function rewriteRisk(written: WrittenFile | undefined, path: string, workspace: WrittenWorkspace): Promise<RewriteRisk | null> {
  const { pages, annotations, sourceDocs } = workspace;
  const file = knownFile(written, path, sourceDocs);
  if (!file.redacted) return null;
  if (uncoversWritten(file, path, pages, annotations, await hashesOf(sourceDocs))) return 'uncovered';
  if (!file.shown) return 'uncovered';
  const count = shownCount(file.shown);
  if (count > 0) {
    // Seules les valeurs déjà caviardées dans le fichier comptent : une zone de plus ne dévoile rien.
    try {
      const { covered, times } = await readingOf(workspace);
      const values = new Set(file.shown.values);
      // Session reprise : les valeurs se relisent sous les zones ; s'il en manque, on ne peut pas conclure.
      if (values.size < count) covered.forEach((value) => values.add(value));
      if (values.size < count || times(values) > file.shown.times) return 'uncovered';
    } catch {
      return 'uncovered';
    }
  }
  const own = new Set(file.pageKeys);
  const madeFrom = new Map(sourceDocs.map((d) => [d.id, d.madeFrom]));
  // Une page faite par l'appli vaut celle qu'elle reprend.
  const isOwn = (key: string): boolean => {
    if (own.has(key)) return true;
    const from = madeFrom.get(key.slice(0, key.lastIndexOf('#')));
    return from === null || (from !== undefined && from !== key && isOwn(from));
  };
  return pages.some((p) => !isOwn(pageKey(p))) ? 'added' : null;
}

/** Un tiers de point sur une page A4 : l'arrondi des calculs, moins qu'un pas de flèche. */
const SLACK = 0.0005;

const area = (shape: PagePoint[]) =>
  shape.reduce((sum, p, i) => {
    const q = shape[(i + 1) % shape.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0) / 2;

/** La part d'une forme convexe d'un côté de la droite a→b : `side` 1 pour la gauche, -1 pour la droite. */
function half(shape: PagePoint[], a: PagePoint, b: PagePoint, side: 1 | -1): PagePoint[] {
  const at = (p: PagePoint) => side * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
  return shape.flatMap((p, i) => {
    const q = shape[(i + 1) % shape.length];
    const [from, to] = [at(p), at(q)];
    const cut = from * to < 0 ? [{ x: p.x + ((q.x - p.x) * from) / (from - to), y: p.y + ((q.y - p.y) * from) / (from - to) }] : [];
    return from >= 0 ? [p, ...cut] : cut;
  });
}

const isSliver = (shape: PagePoint[]) => {
  if (shape.length < 3) return true;
  const longest = Math.max(...shape.map((p) => Math.max(...shape.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))));
  return Math.abs(area(shape)) <= longest * SLACK;
};

/** Retire de `spot` chaque forme qui le couvre : il ne doit rien rester. */
function isCovered(spot: PagePoint[], covers: PagePoint[][]): boolean {
  // Hors de la page, il n'y a rien à couvrir.
  const page = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
  let left = [page.reduce((shape, a, i) => half(shape, a, page[(i + 1) % 4], 1), spot)];
  for (const cover of covers) {
    const around = area(cover) < 0 ? [...cover].reverse() : cover;
    left = left.flatMap((piece) => {
      const outside: PagePoint[][] = [];
      let inside = piece;
      around.forEach((a, i) => {
        const b = around[(i + 1) % around.length];
        outside.push(half(inside, a, b, -1));
        inside = half(inside, a, b, 1);
      });
      return outside.filter((shape) => !isSliver(shape));
    });
  }
  return left.every(isSliver);
}
