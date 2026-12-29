import { APP_NAME } from '../config/brand.ts';
import { PDFDocument } from 'pdf-lib';
import type {
  DocumentMetadata,
  ExportSettings,
  LoadedSourceDoc,
  MagicEnhancementConfig,
  PageAnnotation,
  PageDescriptor,
  WatermarkConfig,
} from '../types/pdf';
import {
  clearPdfjsCache,
  exportWorkspaceToPdfBytes,
  getPdfjsProxy,
  inspectPdfBytes,
} from './pdfEngine';
import { assertExportPassword, withExportPassword } from './exportPassword';
import { renderShownPage, shownTextContent } from './shownPages';
import { letterCover, shownItemRect, type LetterOf, type PdfTextItem } from './letterPlaces';
import { asTyped, rightToLeft, spacedOut, type LineReading } from './lineReadings';
import { shownAnnotationTexts, type AnnotationText } from './pageAnnotationTexts';
import { groupTextLines, type GroupedTextLine } from './pdfPrecisionTools';
import { sanitizeAndRepairPdfBytes } from './pdfProTools';
import type { NormalizedRect } from './redactedPages';
import { withRedactedMark } from './redactedMark';
import { loadWritablePdf } from './pdfProtection';
import { asSearched, findSensitive, findSpacedOut, findSplit, isSameWord, showsIban, type LineSetting, type RoomLeft, type SensitiveKind } from './sensitivePatterns';
import { tx } from '../i18n/phrases.ts';

export type AutoRedactCategory = SensitiveKind;

export type RedactVisualStyle =
  | 'solid-black'
  | 'label-confidential'
  | 'label-rgpd'
  | 'clean-whiteout';

export interface AutoRedactCandidate {
  id: string;
  category: AutoRedactCategory;
  categoryLabel: string;
  pageId: string;
  pageNumber: number; // 1-based
  matchedText: string;
  maskedPreview: string;
  contextSnippet: string;
  x: number;
  y: number;
  width: number;
  height: number;
  selected: boolean;
  /** Les deux moitiés d'une donnée coupée entre deux lignes : cochées et décochées ensemble. */
  splitId?: string;
}

export interface AutoRedactScan {
  candidates: AutoRedactCandidate[];
  /** Numéros des pages dont le texte ne se lit pas (scan, image) : rien n'y a été cherché. */
  unreadablePages: number[];
}

export const AUTO_REDACT_CATEGORIES: Array<{
  id: AutoRedactCategory;
  label: string;
  desc: string;
  defaultEnabled: boolean;
}> = [
  {
    id: 'email',
    get label() { return tx`E-mails`; },
    get desc() { return tx`Adresses électroniques personnelles & pro`; },
    defaultEnabled: true,
  },
  {
    id: 'phone',
    get label() { return tx`Téléphones`; },
    get desc() { return tx`Numéros mobiles/fixes FR & internationaux`; },
    defaultEnabled: true,
  },
  {
    id: 'banking',
    get label() { return tx`IBAN / Cartes / BIC`; },
    get desc() { return tx`Coordonnées bancaires, RIB & cartes de paiement`; },
    defaultEnabled: true,
  },
  {
    id: 'legal_id',
    get label() { return tx`NIR / SIRET / TVA`; },
    get desc() { return tx`N° Sécurité sociale, SIRET/SIREN, TVA & identifiants`; },
    defaultEnabled: true,
  },
  {
    id: 'amount',
    get label() { return tx`Montants & Salaires`; },
    get desc() { return tx`Sommes en €, $, £, CHF, k€ et tarifs chiffrés`; },
    defaultEnabled: false,
  },
  {
    id: 'person_entity',
    get label() { return tx`Noms & Civilités`; },
    get desc() { return tx`Noms précédés de M., Mme, Monsieur, Madame, Signé par…`; },
    defaultEnabled: true,
  },
  {
    id: 'address_ip',
    get label() { return tx`Adresses & IP`; },
    get desc() { return tx`Voies postales, codes postaux + villes & IPv4`; },
    defaultEnabled: false,
  },
  {
    id: 'custom',
    get label() { return tx`Mots-clés / Regex perso`; },
    get desc() { return tx`Noms de clients, projets ou motifs personnalisés`; },
    defaultEnabled: true,
  },
];

/** Le rectangle sans ce qui sort de la page, jamais plus petit qu'une lettre. */
function insidePage(rect: NormalizedRect): NormalizedRect {
  const x = Math.max(0, rect.x);
  const y = Math.max(0, rect.y);
  return {
    x,
    y,
    width: Math.max(0.018, Math.min(1, rect.x + rect.width) - x),
    height: Math.max(0.015, Math.min(1, rect.y + rect.height) - y),
  };
}

/** Les lettres trouvées, jusqu'au bout du mot : une ligature mal décrite par la police coupe un nom en deux. */
function lettersToCover({ text, letters }: GroupedTextLine, category: AutoRedactCategory, start: number, end: number): LetterOf[] {
  if (category !== 'custom') {
    while (isSameWord(text[start], text[start - 1])) start--;
    while (isSameWord(text[end - 1], text[end])) end++;
  }
  return letters.slice(start, end).filter((letter): letter is LetterOf => letter !== null);
}

interface ReadPage {
  /** Les lignes, une liste par sens de lecture : la suite d'une ligne se lit dans le même sens. */
  directions: GroupedTextLine[][];
  /** Les champs et les zones de texte posés sur la page ; rien s'ils ne se lisent pas. */
  annotations: AnnotationText[] | null;
  /** Là où se voient ces lettres sur la page. */
  coverOf: () => Promise<(letters: LetterOf[]) => NormalizedRect>;
}

/** Le texte de la partie visible d'une page, qu'il se lise droit, sur le côté ou à l'envers. */
async function readPage(srcDoc: LoadedSourceDoc, pg: PageDescriptor): Promise<ReadPage> {
  const pdfPage = await (await getPdfjsProxy(srcDoc)).getPage(pg.sourcePageIndex + 1);
  // Tout le texte est lu : une donnée à côté d'une zone déjà posée doit être trouvée.
  const content = await shownTextContent(pdfPage, pg, []);
  const isVertical = (item: PdfTextItem) => Boolean(content.styles[item.fontName ?? '']?.vertical);
  const items = (content.items as PdfTextItem[]).filter((item) => {
    if (!item.str?.trim() || !item.transform) return false;
    const { x, y, width, height } = shownItemRect(pdfPage, pg, item, isVertical(item));
    return x < 1 && y < 1 && x + width > 0 && y + height > 0;
  });
  const viewAt = (quarters: number) =>
    pdfPage.getViewport({ scale: 1, rotation: (((pdfPage.rotate + (pg.rotation || 0) + 90 * quarters) % 360) + 360) % 360 });
  // Les quarts de tour à faire pour lire ce passage de gauche à droite.
  const [a, b, c, d] = viewAt(0).transform;
  const quartersOf = ({ transform }: PdfTextItem) => {
    const angle = Math.atan2(b * transform![0] + d * transform![1], a * transform![0] + c * transform![1]);
    return ((-Math.round(angle / (Math.PI / 2)) % 4) + 4) % 4;
  };
  const directions = [0, 1, 2, 3].map((quarters) => {
    const { transform, width, height } = viewAt(quarters);
    const sameWay = items.filter((item) => quartersOf(item) === quarters);
    return groupTextLines(sameWay, content.styles, pg.id, { transform, cropX: 0, cropY: 0, effW: width, effH: height });
  });
  return {
    directions,
    annotations: await shownAnnotationTexts(pdfPage, pg).catch(() => null),
    coverOf: () => letterCover(pdfPage, pg, items, isVertical),
  };
}

function maskSensitivePreview(str: string): string {
  const t = str.trim();
  if (t.length <= 4) return '••••';
  if (t.includes('@')) {
    const [u, d] = t.split('@');
    return `${u.slice(0, 2)}•••@${d}`;
  }
  return `${t.slice(0, 3)}••••${t.slice(-2)}`;
}

function dataUrlToUint8(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** En dessous, une page n'a qu'un numéro ou un tampon : le reste est une image. */
const MIN_READABLE_CHARS = 14;

/** Les lignes où peut continuer celle-ci : la suivante, et celle du dessous dans la même colonne. */
function continuations(lines: GroupedTextLine[], i: number): number[] {
  const line = lines[i];
  const below = lines.findIndex((next, j) => {
    const shared = Math.min(line.x + line.width, next.x + next.width) - Math.max(line.x, next.x);
    return j > i && next.y > line.y + line.height * 0.5 && next.y - line.y < line.height * 3 && shared > Math.min(line.width, next.width) * 0.5;
  });
  return [...new Set([i + 1, below])].filter((j) => j > i && j < lines.length);
}

/** La place qui restait au bout de la ligne `i` quand le texte est passé à la ligne `j`. */
function roomLeft(lines: GroupedTextLine[], i: number, j: number): RoomLeft {
  const [line, next] = [lines[i], lines[j]];
  // À côté, plus haut ou loin dessous : le texte n'est pas passé à la ligne ici.
  if (next.y < line.y + line.height * 0.5 || next.y > line.y + line.height * 3) return 'enough';
  const letter = next.width / next.text.length;
  const inColumn = lines.filter(
    (l) => Math.abs(l.x - next.x) < letter * 2 && Math.abs(l.y - line.y) < line.height * 15 && Math.abs(l.height - line.height) < line.height * 0.3
  );
  const room = Math.max(...inColumn.map((l) => l.x + l.width)) - (line.x + line.width);
  if (room < letter * 1.8) return 'none';
  return room > letter * (/^\S*/.exec(next.text)![0].length + 1) ? 'enough' : 'some';
}

interface LineSpan {
  kind: SensitiveKind;
  start: number;
  end: number;
  /** La donnée, si elle ne se lit pas telle quelle dans la ligne. */
  text?: string;
}

const contains = (a: LineSpan, b: LineSpan) => a.start <= b.start && b.end <= a.end;

/** Ce qu'une ligne ne montre que lue autrement : lettres espacées, nombres d'une phrase arabe ou hébraïque. */
function otherwiseRead(line: GroupedTextLine, setting: LineSetting, typed: RegExp[]): LineSpan[] {
  const readings = [
    ...spacedOut(line).map(({ text, at }) => ({ text, at, spans: findSpacedOut(text, setting) })),
    ...rightToLeft(line).map(({ text, at }) => ({ text, at, spans: findSensitive(text, { ...setting, custom: typed }) })),
  ];
  const found = readings.flatMap(({ text, at, spans }) =>
    spans.map(({ kind, start, end }): LineSpan => {
      const [first, last] = at.slice(start, end).reduce(([low, high], rank) => [Math.min(low, rank), Math.max(high, rank)], [Infinity, 0]);
      return { kind, start: first, end: last + 1, text: text.slice(start, end) };
    })
  );
  return found.filter((span, i) => !found.some((other, k) => k !== i && contains(other, span) && (k < i || !contains(span, other))));
}

/**
 * Scans all pages of the PDF workspace locally and returns, for every detected PII / confidential
 * pattern, a box that covers each of its letters where the page draws them.
 */
export async function scanWorkspaceForAutoRedaction(params: {
  pages: PageDescriptor[];
  sourceDocsMap: Map<string, LoadedSourceDoc>;
  customTermsRaw: string;
}): Promise<AutoRedactScan> {
  const { pages, sourceDocsMap, customTermsRaw } = params;
  const candidates: AutoRedactCandidate[] = [];
  const unreadablePages: number[] = [];

  // Parse custom terms or `/regex/flags` entries separated by commas or newlines
  const customMatchers: RegExp[] = [];
  // Les mêmes, pour les lignes arabes et hébraïques relues.
  const typedMatchers: RegExp[] = [];
  const rawPieces = customTermsRaw
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  for (const piece of rawPieces) {
    const slashMatch = piece.match(/^\/(.+)\/([gimsuy]*)$/);
    if (slashMatch) {
      try {
        const flags = slashMatch[2].includes('g')
          ? slashMatch[2]
          : `${slashMatch[2]}g`;
        customMatchers.push(new RegExp(slashMatch[1], flags));
        typedMatchers.push(new RegExp(slashMatch[1], flags));
      } catch {
        // ignore invalid regex
      }
    } else {
      const literal = (text: string) => new RegExp(asSearched(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      customMatchers.push(literal(piece));
      typedMatchers.push(literal(asTyped(piece)));
    }
  }

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const pg = pages[pIdx];
    const srcDoc = sourceDocsMap.get(pg.sourceDocId);
    if (!srcDoc) {
      unreadablePages.push(pIdx + 1);
      continue;
    }

    const page = await readPage(srcDoc, pg).catch((): ReadPage | null => null);
    const everyLine = page?.directions.flat() ?? [];

    const readable = everyLine.reduce((sum, line) => sum + line.text.replace(/\s/g, '').length, 0);
    if (readable < MIN_READABLE_CHARS || !page?.annotations) unreadablePages.push(pIdx + 1);
    if (!page) continue;

    type Found = [line: GroupedTextLine, category: AutoRedactCategory, start: number, end: number, whole?: string, splitId?: string];
    const spans: Found[] = [];
    const add = (...span: Found) => {
      if (span[0].text.slice(span[2], span[3]).trim()) spans.push(span);
    };
    const propose = (category: AutoRedactCategory, matched: string, context: string, box: NormalizedRect, splitId?: string) => {
      const known = AUTO_REDACT_CATEGORIES.find((c) => c.id === category);
      candidates.push({
        id: `red_${pIdx}_${candidates.length}_${Math.random().toString(36).slice(2, 6)}`,
        category,
        categoryLabel: known?.label ?? category,
        pageId: pg.id,
        pageNumber: pIdx + 1,
        matchedText: matched,
        maskedPreview: maskSensitivePreview(matched),
        contextSnippet: context,
        ...insidePage(box),
        selected: known?.defaultEnabled ?? true,
        ...(splitId ? { splitId } : {}),
      });
    };
    const around = (text: string, start: number, end: number, value = text.slice(start, end)) => {
      const [from, to] = [Math.max(0, start - 18), Math.min(text.length, end + 18)];
      return `${from > 0 ? '…' : ''}${text.slice(from, start)}${value}${text.slice(end, to)}${to < text.length ? '…' : ''}`;
    };
    // Une phrase arabe ou hébraïque se montre dans son ordre de lecture, la donnée isolée de gauche à droite.
    const readings = new Map<GroupedTextLine, LineReading | undefined>();
    const contextOf = (line: GroupedTextLine, start: number, end: number, value: string) => {
      if (!readings.has(line)) readings.set(line, rightToLeft(line)[0]);
      const { text, at } = readings.get(line) ?? { text: line.text, at: [] };
      const isInside = (rank: number) => rank >= start && rank < end;
      const from = at.findIndex(isInside);
      if (from < 0) return around(line.text, start, end);
      let to = at.length;
      while (!isInside(at[to - 1])) to--;
      return around(text, from, to, /\p{Script=Arabic}|\p{Script=Hebrew}/u.test(value) ? undefined : `\u2066${value}\u2069`);
    };
    const place = (cover: (letters: LetterOf[]) => NormalizedRect, [line, category, start, end, whole, splitId]: Found) => {
      const here = line.text.slice(start, end);
      propose(category, whole ?? here, contextOf(line, start, end, splitId ? here : (whole ?? here)), cover(lettersToCover(line, category, start, end)), splitId);
    };

    const bankPage = everyLine.some((line) => /\b(?:IBAN|BIC|SWIFT|RIB)\b/i.test(line.text) || showsIban(line.text));
    page.directions.forEach((lines, direction) => {
      const nextOf = lines.map((_, i) => continuations(lines, i));
      const near = lines.map(() => '');
      nextOf.forEach((nexts, i) => nexts.forEach((j) => (near[j] += ` ${lines[i].text}`)));
      const settings = lines.map((_, i): LineSetting => ({ near: near[i], bankPage, custom: customMatchers }));
      const found = lines.map((line, i) => findSensitive(line.text, settings[i]));
      const splits = lines.flatMap((line, i) =>
        nextOf[i].flatMap((j) =>
          findSplit(line.text, lines[j].text, found[i], found[j], { ...settings[i], room: roomLeft(lines, i, j) }).map((split) => ({ ...split, i, j }))
        )
      );
      lines.forEach((line, i) => {
        const others = otherwiseRead(line, settings[i], typedMatchers).filter((other) => !found[i].some((span) => contains(span, other)));
        // Une donnée comprise dans une autre, plus longue, n'est pas répétée.
        const longer = [
          ...others,
          ...splits.flatMap(({ kind, first, second, ...at }) => (at.i === i ? [{ kind, ...first }] : at.j === i ? [{ kind, ...second }] : [])),
        ];
        for (const span of found[i]) if (!longer.some((other) => other.kind === span.kind && contains(other, span))) add(line, span.kind, span.start, span.end);
        for (const { kind, start, end, text } of others) add(line, kind, start, end, text);
      });
      for (const { kind, text, first, second, i, j } of splits) {
        const splitId = `split_${pIdx}_${direction}_${i}_${j}_${first.start}`;
        add(lines[i], kind, first.start, first.end, text, splitId);
        add(lines[j], kind, second.start, second.end, text, splitId);
      }
    });

    for (const { lines, label, box } of page.annotations ?? []) {
      const setting: LineSetting = { near: label, bankPage, custom: customMatchers };
      const found = lines.map((line) => findSensitive(line, setting));
      const halves = lines.slice(1).flatMap((next, i) => findSplit(lines[i], next, found[i], found[i + 1], setting));
      const text = lines.join(' ');
      const kept = new Set<string>();
      // Une valeur coupée d'abord : ses morceaux ne sont pas proposés une seconde fois.
      for (const value of [...halves, ...found.flatMap((spans, i) => spans.map(({ kind, start, end }) => ({ kind, text: lines[i].slice(start, end) })))]) {
        if (!value.text.trim() || kept.has(value.kind + value.text)) continue;
        if (halves.some((half) => half !== value && half.kind === value.kind && half.text !== value.text && half.text.includes(value.text))) continue;
        kept.add(value.kind + value.text);
        const start = Math.max(0, text.indexOf(value.text));
        propose(value.kind, value.text, around(text, start, start + value.text.length), box);
      }
    }
    if (spans.length === 0) continue;
    const cover = await page.coverOf();
    spans.forEach((span) => place(cover, span));
  }

  return { candidates, unreadablePages };
}

/**
 * Converts selected `AutoRedactCandidate` items into Kaolu `PageAnnotation` blocks.
 */
export function buildRedactionAnnotations(
  selectedCandidates: AutoRedactCandidate[],
  visualStyle: RedactVisualStyle
): Record<string, PageAnnotation[]> {
  const byPage: Record<string, PageAnnotation[]> = {};

  for (const item of selectedCandidates) {
    if (!byPage[item.pageId]) byPage[item.pageId] = [];

    if (visualStyle === 'clean-whiteout') {
      byPage[item.pageId].push({
        id: `ann_autored_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        pageId: item.pageId,
        // A redaction drawn in white: export destroys the covered text like any other redaction
        // (a plain 'whiteout' is only a cosmetic eraser and leaves the text in the file)
        type: 'redact',
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        backgroundColor: '#ffffff',
        color: '#0f172a',
        text: '',
      });
    } else {
      const labelText =
        visualStyle === 'label-confidential'
          ? '[CONFIDENTIEL]'
          : visualStyle === 'label-rgpd'
          ? '[RGPD]'
          : '';
      byPage[item.pageId].push({
        id: `ann_autored_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        pageId: item.pageId,
        type: 'redact',
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        backgroundColor: '#09090b',
        color: '#f8fafc',
        fontSize: 7.5,
        fontWeight: 'bold',
        textAlign: 'center',
        text: labelText,
      });
    }
  }

  return byPage;
}

/**
 * Produces an irreversibly redacted PDF where any page containing redactions
 * has its underlying PDF text stream physically destroyed (the page is saved as an image, bars included)
 * while untouched pages remain crisp vector PDF, followed by anti-tracking XMP/metadata purge.
 */
/** Ici un effacement en blanc compte comme un caviardage : la page devient une image. */
export const withNewRedactions = (existing: PageAnnotation[], added: Record<string, PageAnnotation[]>): PageAnnotation[] =>
  [...existing, ...Object.values(added).flat()].map((a) =>
    a.type === 'whiteout' ? { ...a, type: 'redact', backgroundColor: a.backgroundColor || '#ffffff', color: a.color || '#0f172a' } : a
  );

export async function compileDestructivelyRedactedPdfBytes(params: {
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  existingAnnotations: PageAnnotation[];
  newRedactionsByPage: Record<string, PageAnnotation[]>;
  watermark: WatermarkConfig;
  metadata: DocumentMetadata;
  magic?: MagicEnhancementConfig;
  flattenAllPages?: boolean;
  /** Le mot de passe d'export, appliqué au fichier terminé. */
  password?: Parameters<typeof withExportPassword>[1];
}): Promise<Uint8Array> {
  const {
    sourceDocs,
    pages,
    existingAnnotations,
    newRedactionsByPage,
    watermark,
    metadata,
    magic,
    flattenAllPages = false,
    password = {},
  } = params;
  assertExportPassword(password);

  const mergedAnns = withNewRedactions(existingAnnotations, newRedactionsByPage);

  const baseSettings: ExportSettings = {
    format: 'pdf',
    compressionPreset: 'lossless',
    imageQuality: 0.92,
    dpiScale: 2.4,
    flattenSignatures: false,
    pageNumbering: 'none',
    passwordProtected: false,
    userPassword: '',
    sanitizeAntiTracking: true,
  };

  // Step 1: Compile full workspace with redaction rectangles drawn on top
  const visualBytes = await exportWorkspaceToPdfBytes({
    sourceDocs,
    pages,
    annotations: mergedAnns,
    watermark,
    metadata: {
      title: metadata.title || 'Document Caviardé',
      author: '',
      subject: '',
      keywords: '',
      creator: `${APP_NAME} Redaction Engine`,
      producer: `${APP_NAME} Anti-Extraction`,
    },
    exportSettings: baseSettings,
    magic,
  });

  if (!flattenAllPages) return withExportPassword(visualBytes, password);

  // Step 2: les autres pages deviennent des images aussi.
  const { sourceDoc: tempSrc, pages: tempPages } = await inspectPdfBytes(
    visualBytes,
    'redact-stage.pdf'
  );
  const outPdf = await PDFDocument.create();
  const canvas = document.createElement('canvas');
  const scale = 2.4;
  for (const page of tempPages) {
    await renderShownPage(tempSrc, page, [], canvas, scale, false);
    const jpgImg = await outPdf.embedJpg(dataUrlToUint8(canvas.toDataURL('image/jpeg', 0.92)));
    const size = { width: canvas.width / scale, height: canvas.height / scale };
    outPdf.addPage([size.width, size.height]).drawImage(jpgImg, { x: 0, y: 0, ...size });
  }

  clearPdfjsCache(tempSrc.id);
  const savedBytes = await outPdf.save({ useObjectStreams: true });
  return withExportPassword(await withRedactedMark(await sanitizeAndRepairPdfBytes(savedBytes, false)), password);
}
