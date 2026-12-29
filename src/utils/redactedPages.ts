// Pages caviardées : ce que recouvre un rectangle est retiré de tout le document produit. La page
// elle-même devient une image (voir pdfEngine) ; ce module s'occupe de ce qui peut être rangé
// ailleurs : champ répété sur une autre page, valeurs du formulaire, titre, ressources partagées.
// Aucune dépendance au DOM ni à pdf.js.
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  decodePDFRawStream,
  type PDFPage,
} from 'pdf-lib';
import type { DocumentMetadata, PageAnnotation, PageDescriptor } from '../types/pdf';
import { decorScale } from './redactionGeometry';
import { findSensitive } from './sensitivePatterns';
import { annotationOwners, isPageDict, isTreeOrCatalog } from './pdfPageIsolation';

/** Le résultat ne peut pas être garanti : rien n'est produit. */
export class RedactionCheckError extends Error {
  /**
   * `moved` : une zone ne couvre plus l'endroit où elle a été posée. `cut` : le cadre de la page
   * montre maintenant la suite d'un mot que la zone couvrait.
   */
  readonly kind: 'unsure' | 'moved' | 'cut';
  /** L'identifiant de la zone en cause. */
  readonly zoneId?: string;

  constructor(reason: string, kind: 'unsure' | 'moved' | 'cut' = 'unsure', zoneId?: string) {
    super(`Redaction: ${reason}. No file was produced.`);
    this.kind = kind;
    this.zoneId = zoneId;
    this.name = 'RedactionCheckError';
  }
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CoveredContent {
  /** Nom complet de chaque champ recouvert → ses valeurs. */
  fields: Map<string, Set<string>>;
  /** Noms complets des autres champs : la même valeur a le droit d'y rester. */
  otherFields: Set<string>;
  /** Toutes les valeurs recouvertes : champs, notes, textes libres, texte de la page. */
  values: Set<string>;
  /** Contenu des dessins que seules des pages caviardées affichent. */
  drawings: Uint8Array[];
}

export const nothingCovered = (): CoveredContent => ({
  fields: new Map(),
  otherFields: new Set(),
  values: new Set(),
  drawings: [],
});

const name = (key: string) => PDFName.of(key);
const HIDDEN_FLAGS = 2 | 32; // Hidden, NoView

export function redactionsOf(annotations: PageAnnotation[], pageId: string): PageAnnotation[] {
  const found = annotations.filter((a) => a.type === 'redact' && !a.isTemporary && a.pageId === pageId);
  for (const a of found) {
    if (![a.x, a.y, a.width, a.height].every(Number.isFinite)) throw new RedactionCheckError('invalid area');
  }
  return found;
}

/** Change dès qu'une zone (de cette page, ou de tout le document) change : pour redessiner au bon moment. */
export const redactionsKey = (annotations: PageAnnotation[], pageId?: string): string =>
  JSON.stringify(
    annotations
      .filter((a) => a.type === 'redact' && !a.isTemporary && (!pageId || a.pageId === pageId))
      .map((a) => [a.pageId, a.x, a.y, a.width, a.height, a.backgroundColor, a.color, a.text, a.fontSize])
  );

/** D'un rectangle placé sur la page affichée (recadrée, encadrée) au même endroit de la page entière. */
export function viewRectToPage(rect: NormalizedRect, page: Pick<PageDescriptor, 'cropBox' | 'pageDecor'>): NormalizedRect {
  let { x, y, width, height } = rect;
  const s = decorScale(page);
  x = (x - (1 - s) / 2) / s;
  y = (y - (1 - s) / 2) / s;
  width /= s;
  height /= s;
  const crop = page.cropBox;
  if (crop) {
    x = crop.x + x * crop.width;
    y = crop.y + y * crop.height;
    width *= crop.width;
    height *= crop.height;
  }
  return { x, y, width, height };
}

/** Un cadre peut être écrit de n'importe quel coin au coin opposé. */
const upright = ({ x, y, width, height }: NormalizedRect): NormalizedRect => ({
  x: Math.min(x, x + width),
  y: Math.min(y, y + height),
  width: Math.abs(width),
  height: Math.abs(height),
});

/** Marge de recherche quand la page affichée est redressée de quelques degrés. */
export const deskewMargin = (page: Pick<PageDescriptor, 'deskewAngle'>) =>
  Math.abs(Math.sin(((page.deskewAngle || 0) * Math.PI) / 180));

/** Le cadre visible d'une page, comme pdf.js le comprend. */
function visibleBox(page: PDFPage): NormalizedRect {
  const media = upright(page.getMediaBox());
  const crop = upright(page.getCropBox());
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  const width = Math.min(media.x + media.width, crop.x + crop.width) - x;
  const height = Math.min(media.y + media.height, crop.y + crop.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : media;
}

/** Taille de la page affichée, rotation du PDF comprise. */
export function shownSizeOf(page: PDFPage): { width: number; height: number } {
  const { width, height } = visibleBox(page);
  return Math.round(page.getRotation().angle / 90) % 2 ? { width: height, height: width } : { width, height };
}

/** Position d'un `/Rect` sur la page affichée entière, comme pdf.js : cadre visible puis rotation. */
function pdfRectToPage(rect: number[], page: PDFPage, extraRotation: number): NormalizedRect {
  const { x: x0, y: y0, width: w, height: h } = visibleBox(page);
  const rotation = (((page.getRotation().angle + extraRotation) % 360) + 360) % 360;
  const at = (px: number, py: number): [number, number] => {
    const u = (px - x0) / w;
    const v = 1 - (py - y0) / h;
    if (rotation === 90) return [1 - v, u];
    if (rotation === 180) return [1 - u, 1 - v];
    if (rotation === 270) return [v, 1 - u];
    return [u, v];
  };
  const [ax, ay] = at(rect[0], rect[1]);
  const [bx, by] = at(rect[2], rect[3]);
  return { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(ax - bx), height: Math.abs(ay - by) };
}

function textsOf(doc: PDFDocument, value: PDFObject | undefined): string[] {
  const target = value && doc.context.lookup(value);
  if (target instanceof PDFString || target instanceof PDFHexString) return [target.decodeText()];
  if (target instanceof PDFArray) return target.asArray().flatMap((item) => textsOf(doc, item));
  if (target instanceof PDFRawStream) {
    try {
      return [new TextDecoder().decode(decodePDFRawStream(target).decode())];
    } catch {
      return [];
    }
  }
  return [];
}

function dictAt(doc: PDFDocument, value: PDFObject | undefined): PDFDict | undefined {
  const target = value && doc.context.lookup(value);
  return target instanceof PDFDict ? target : undefined;
}

/** Le dictionnaire et ses parents, du plus proche au plus lointain. */
function chainOf(doc: PDFDocument, dict: PDFDict): PDFDict[] {
  const chain: PDFDict[] = [];
  for (let d: PDFDict | undefined = dict; d && !chain.includes(d); d = dictAt(doc, d.get(name('Parent')))) chain.push(d);
  return chain;
}

const partialName = (doc: PDFDocument, dict: PDFDict) => textsOf(doc, dict.get(name('T')))[0];

function fullName(doc: PDFDocument, dict: PDFDict): string {
  return chainOf(doc, dict)
    .map((d) => partialName(doc, d))
    .filter((t) => t !== undefined)
    .reverse()
    .join('.');
}

function annotationsOf(doc: PDFDocument, page: PDFPage): Array<{ index: number; dict: PDFDict }> {
  const list = page.node.lookup(name('Annots'));
  if (!(list instanceof PDFArray)) return [];
  return list.asArray().flatMap((value, index) => {
    const dict = dictAt(doc, value);
    return dict ? [{ index, dict }] : [];
  });
}

const isWidget = (dict: PDFDict) => dict.get(name('Subtype')) === name('Widget');
const VALUE_KEYS = ['V', 'DV', 'RV', 'RC', 'Contents'];
const valuesOf = (doc: PDFDocument, dicts: PDFDict[], keys = VALUE_KEYS) =>
  dicts.flatMap((d) => keys.flatMap((key) => textsOf(doc, d.get(name(key))))).filter((v) => v.trim());

/** L'état d'une case ou d'un bouton : comparé d'un champ à l'autre, jamais cherché dans un texte. */
const statesOf = (doc: PDFDocument, dicts: PDFDict[]) =>
  dicts.flatMap((d) => {
    const state = doc.context.lookup(d.get(name('V')));
    return state instanceof PDFName && state !== name('Off') ? [state.asString()] : [];
  });

/** Pour chaque annotation du PDF, vrai si l'une des zones de cette page la recouvre. */
function touchedBy(doc: PDFDocument, page: PageDescriptor, redactions: PageAnnotation[]): (dict: PDFDict) => boolean {
  const pdfPage = doc.getPage(page.sourcePageIndex);
  const margin = deskewMargin(page);
  const areas = redactions.map((a) => upright(viewRectToPage(a, page)));
  const { width: pageWidth, height: pageHeight } = upright({ x: 0, y: 0, ...pdfPage.getSize() });
  // Se toucher par le bord n'est pas se recouvrir : il faut plus d'un point (ou la moitié du plus petit).
  const point = 1 / Math.min(pageWidth, pageHeight);
  const overlaps = (start: number, size: number, otherStart: number, otherSize: number) =>
    Math.min(start + size, otherStart + otherSize) - Math.max(start, otherStart) + margin >
    Math.min(point, size / 2, otherSize / 2);
  return (dict) => {
    const rect = dict.lookup(name('Rect'));
    if (!(rect instanceof PDFArray) || rect.size() < 4) return false;
    const numbers = [0, 1, 2, 3].map((i) => rect.lookupMaybe(i, PDFNumber)?.asNumber() ?? NaN);
    if (!numbers.every(Number.isFinite)) return false;
    const box = pdfRectToPage(numbers, pdfPage, page.rotation || 0);
    return areas.some((a) => overlaps(a.x, a.width, box.x, box.width) && overlaps(a.y, a.height, box.y, box.height));
  };
}

/** Ajoute à `covered` les champs et annotations que touchent les rectangles de cette page. */
export function collectCovered(
  doc: PDFDocument,
  page: PageDescriptor,
  redactions: PageAnnotation[],
  covered: CoveredContent
): void {
  const isTouched = touchedBy(doc, page, redactions);
  for (const { dict } of annotationsOf(doc, doc.getPage(page.sourcePageIndex))) {
    if (!isTouched(dict)) continue;
    const values = valuesOf(doc, isWidget(dict) ? chainOf(doc, dict) : [dict]);
    values.forEach((v) => covered.values.add(v));
    if (isWidget(dict)) {
      const field = fullName(doc, dict);
      const known = covered.fields.get(field) ?? new Set<string>();
      [...values, ...statesOf(doc, chainOf(doc, dict))].forEach((v) => known.add(v));
      covered.fields.set(field, known);
    }
  }
}

/** « Ajout : camille@exemple.fr » recouvert : l'adresse seule est aussi une valeur recouverte, à chercher ailleurs. */
export function collectDataWithin(covered: CoveredContent): void {
  for (const line of [...covered.values].flatMap((value) => value.split(/[\r\n]+/))) {
    for (const { kind, start, end } of findSensitive(line)) {
      if (kind === 'email' || kind === 'phone' || kind === 'banking' || kind === 'legal_id') covered.values.add(line.slice(start, end));
    }
  }
}

export interface ZonedPage {
  page: PageDescriptor;
  zones: PageAnnotation[];
}

/** Les pages caviardées et leurs zones, y compris celles qu'un scan a remplacées. */
export function zonedPages(pages: PageDescriptor[], annotations: PageAnnotation[]): ZonedPage[] {
  const replacedBy = (page: PageDescriptor): ZonedPage[] =>
    page.replaces ? [page.replaces, ...replacedBy(page.replaces.page)] : [];
  return pages
    .flatMap((page) => [{ page, zones: redactionsOf(annotations, page.id) }, ...replacedBy(page)])
    .filter(({ zones }) => zones.length > 0);
}

/** Noms complets des champs du document qui ne sont pas recouverts. */
export function collectOtherFields(doc: PDFDocument, covered: CoveredContent): void {
  for (const page of doc.getPages()) {
    for (const { dict } of annotationsOf(doc, page)) {
      if (isWidget(dict) && !covered.fields.has(fullName(doc, dict))) covered.otherFields.add(fullName(doc, dict));
    }
  }
}

/** Ce que montrent les champs de la page que rien ne recouvre. */
export function shownFieldValues(doc: PDFDocument, pageIndex: number, covered: CoveredContent): string[] {
  return annotationsOf(doc, doc.getPage(pageIndex)).flatMap(({ dict }) => {
    const flags = dict.lookupMaybe(name('F'), PDFNumber)?.asNumber() ?? 0;
    if (!isWidget(dict) || (flags & HIDDEN_FLAGS) !== 0 || covered.fields.has(fullName(doc, dict))) return [];
    return valuesOf(doc, chainOf(doc, dict), ['V']).slice(0, 1);
  });
}

/** Les zones de texte du PDF que les zones caviardées ne recouvrent pas : la page les montre encore, même devenue une image. */
export function shownFreeTexts(doc: PDFDocument, page: PageDescriptor, redactions: PageAnnotation[]): string[][] {
  const isTouched = touchedBy(doc, page, redactions);
  return annotationsOf(doc, doc.getPage(page.sourcePageIndex)).flatMap(({ dict }) => {
    const flags = dict.lookupMaybe(name('F'), PDFNumber)?.asNumber() ?? 0;
    if (dict.get(name('Subtype')) !== name('FreeText') || (flags & HIDDEN_FLAGS) !== 0 || isTouched(dict)) return [];
    return [['Contents', 'RC'].flatMap((key) => textsOf(doc, dict.get(name(key))))];
  });
}

/** Notes, liens et surlignages du PDF : les textes de chaque annotation. */
export function shownNotes(doc: PDFDocument, pageIndex: number): string[][] {
  return annotationsOf(doc, doc.getPage(pageIndex)).flatMap(({ dict }) => {
    const flags = dict.lookupMaybe(name('F'), PDFNumber)?.asNumber() ?? 0;
    if (isWidget(dict) || (flags & HIDDEN_FLAGS) !== 0 || dict.get(name('Subtype')) === name('Popup')) return [];
    const link = textsOf(doc, dictAt(doc, dict.get(name('A')))?.get(name('URI'))).map((uri) => {
      try {
        return decodeURIComponent(uri);
      } catch {
        return uri;
      }
    });
    return [[...['Contents', 'RC', 'Subj', 'T'].flatMap((key) => textsOf(doc, dict.get(name(key)))), ...link]];
  });
}

// ─── Retrouver une valeur dans un texte ───
// Une seule règle pour le titre, le nom de fichier, les notes cachées et le contrôle final.
const UNSPACED = ['Han', 'Hiragana', 'Katakana', 'Hangul', 'Thai', 'Lao', 'Khmer', 'Myanmar'].map((s) => `\\p{Script=${s}}`).join('');
const isUnspaced = new RegExp(`[${UNSPACED}]`, 'u');
const wordsIn = (text: string) => text.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];

const GROUPING = '[\\s._\\-‐-–/]{0,3}';
const isNumber = (word: string) => word.length >= 6 && (word.match(/\p{N}/gu)?.length ?? 0) >= 5;

/** Mots entiers, sans tenir compte de la casse, des accents ni des séparateurs. */
function patternOf(value: string): string | null {
  const words = wordsIn(value.normalize('NFC'));
  const text = words.join('');
  const unspaced = isUnspaced.test(text);
  // Une valeur plus courte n'est cherchée qu'à l'identique : « 1 » est partout.
  if (Array.from(text).length < (unspaced ? 2 : 3)) return null;
  const body = words
    // Un numéro se groupe de bien des façons : « 0612345678 », « 06 12 34 56 78 », « 06.12.34.56.78 ».
    .map((word) => Array.from(word.normalize('NFD').replace(/\p{M}/gu, '')).map((c) => `${c}\\p{M}*`).join(isNumber(word) ? GROUPING : ''))
    .join('[^\\p{L}\\p{N}]*');
  const edge = '[\\p{L}\\p{N}\\p{M}]';
  const start = isUnspaced.test(text[0]) ? '' : `(?<!${edge})`;
  // Une terminaison (pluriel, déclinaison) part avec le mot ; « art » n'est pas dans « partenariat ».
  const last = words[words.length - 1];
  const end = isUnspaced.test(last) ? '' : /\p{L}{5}$/u.test(last) ? '[\\p{L}\\p{M}]*' : `(?!${edge})`;
  return start + body + end;
}

function searchFor(values: Iterable<string>): RegExp | null {
  const patterns = [...new Set([...values].sort((a, b) => b.length - a.length).map(patternOf))].filter(Boolean);
  return patterns.length > 0 ? new RegExp(patterns.join('|'), 'giu') : null;
}

const searches = new WeakMap<Set<string>, { size: number; search: RegExp | null }>();
const holds = (text: string, values: Set<string>) => {
  let known = searches.get(values);
  if (known?.size !== values.size) searches.set(values, (known = { size: values.size, search: searchFor(values) }));
  return [...values].some((v) => text.trim() === v.trim()) || Boolean(known.search && text.normalize('NFD').search(known.search) >= 0);
};

/** Les valeurs, et chacun de leurs mots qui peut être un nom ou un numéro. */
function withTheirWords(values: Set<string>): Set<string> {
  const all = new Set(values);
  for (const value of values) {
    for (const word of wordsIn(value.normalize('NFC'))) if (/^[\p{Lu}\p{Lt}\p{Lo}]|\p{N}/u.test(word)) all.add(word);
  }
  return all;
}

function textWithout(text: string, values: Set<string>): string {
  const plain = (t: string) => t.normalize('NFC').trim().toLowerCase();
  let out = text.normalize('NFD');
  if ([...values].some((v) => v.trim() && plain(v) === plain(text))) return '';
  const search = searchFor(values);
  if (!search) return text;
  for (let before = ''; before !== out; ) {
    before = out;
    out = out.replace(search, '');
  }
  if (out === text.normalize('NFD')) return text;
  return out
    .normalize('NFC')
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/([-_–—,;])(?:\s*[-_–—,;])+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s_\-–—,;:.·|/]+|[\s_\-–—,;:.·|/]+$/gu, '');
}

/** Un texte libre (note, réponse), sans les valeurs recouvertes. */
export const textWithoutCovered = (text: string, values: Set<string>): string =>
  values.size === 0 ? text : textWithout(text, withTheirWords(values));

/** Combien de fois l'une des valeurs se lit dans ces textes. */
export function countIn(texts: string[], values: Set<string>): number {
  const wanted = new Set<string>();
  for (const value of values) {
    wanted.add(value);
    // « Nom : Camille Martin » : c'est « Camille Martin » qu'on cherche ailleurs.
    for (const [name] of value.normalize('NFC').matchAll(/\p{Lu}[\p{L}\p{M}'’-]+(?:\s+\p{Lu}[\p{L}\p{M}'’-]+)+|[\p{L}\p{N}]*\p{N}{5,}[\p{L}\p{N}]*/gu)) wanted.add(name);
  }
  const search = searchFor(wanted);
  return search ? texts.reduce((sum, text) => sum + (text.normalize('NFD').match(search)?.length ?? 0), 0) : 0;
}

/** Le nom proposé pour un fichier, sans les valeurs recouvertes, même réduites aux lettres simples. */
export function fileNameWithout(fileName: string, values: Set<string>): string {
  if (values.size === 0) return fileName;
  const [, base, suffix] = /^(.*?)((?: \((?:caviardé|redacted)(?: \d+)?\))?(?:\.[^.]+)?)$/su.exec(fileName) ?? ['', fileName, ''];
  const terms = withTheirWords(values);
  for (const term of [...terms]) {
    const simple = term.normalize('NFC').replace(/[^a-zA-Z0-9]+/g, ' ').trim();
    if (simple !== term) terms.add(simple);
  }
  const kept = textWithout(base, terms);
  return kept === base ? fileName : `${/[\p{L}\p{N}]/u.test(kept) ? kept : 'document'}${suffix}`;
}

/**
 * Retire de `doc`, avant toute copie de page, les champs recouverts partout où ils se répètent.
 * `sameDocument` : faux pour un autre document fusionné, où seul un champ de même valeur est visé.
 */
export function removeCovered(doc: PDFDocument, covered: CoveredContent, sameDocument: boolean): void {
  const isCovered = (dict: PDFDict) => {
    const known = covered.fields.get(fullName(doc, dict));
    if (!known) return false;
    const chain = chainOf(doc, dict);
    return sameDocument || [...valuesOf(doc, chain), ...statesOf(doc, chain)].some((v) => known.has(v));
  };
  const emptied = new Set<PDFDict>();
  // Le nom d'un calque se lit dans le volet des calques.
  for (const [, layer] of doc.context.enumerateIndirectObjects()) {
    if (!(layer instanceof PDFDict) || layer.get(name('Type')) !== name('OCG')) continue;
    if (textsOf(doc, layer.get(name('Name'))).some((v) => holds(v, covered.values))) layer.set(name('Name'), PDFString.of('Layer'));
  }
  for (const page of doc.getPages()) {
    page.node.delete(name('Metadata'));
    page.node.delete(name('PieceInfo'));
    const list = page.node.lookup(name('Annots'));
    for (const { index, dict } of annotationsOf(doc, page).reverse()) {
      const flags = dict.lookupMaybe(name('F'), PDFNumber)?.asNumber() ?? 0;
      const unseen = (flags & HIDDEN_FLAGS) !== 0 || dict.get(name('Subtype')) === name('Popup');
      const chain = isWidget(dict) ? chainOf(doc, dict) : [dict];
      if (isWidget(dict) && isCovered(dict)) {
        chain.forEach((d) => emptied.add(d));
        (list as PDFArray).remove(index);
      } else if (unseen && valuesOf(doc, chain).some((v) => holds(v, covered.values))) {
        chain.forEach((d) => emptied.add(d));
        (list as PDFArray).remove(index);
      } else if (isWidget(dict)) {
        // Jamais affichés : valeur par défaut, texte enrichi, bulle d'aide.
        for (const d of chain) {
          for (const key of ['DV', 'RV', 'TU']) {
            if (textsOf(doc, d.get(name(key))).some((v) => holds(v, covered.values))) d.delete(name(key));
          }
        }
      }
    }
  }
  // Un groupe de champs mène à tous ses enfants : les champs vidés le sont aussi vus de là.
  const seen = new Set<PDFDict>();
  const visit = (value: PDFObject | undefined) => {
    const dict = dictAt(doc, value);
    if (!dict || seen.has(dict)) return;
    seen.add(dict);
    if (isCovered(dict)) emptied.add(dict);
    const kids = dict.lookup(name('Kids'));
    if (kids instanceof PDFArray) kids.asArray().forEach(visit);
  };
  const form = dictAt(doc, doc.catalog.get(name('AcroForm')));
  const roots = form?.lookup(name('Fields'));
  if (roots instanceof PDFArray) roots.asArray().forEach(visit);
  for (const dict of [...emptied]) chainOf(doc, dict).forEach(visit);
  for (const dict of emptied) {
    for (const key of [...VALUE_KEYS, 'AP', 'MK', 'Opt', 'I', 'TU', 'TM', 'AA', 'A']) dict.delete(name(key));
  }
}

// ─── Dessins : chaque page gardée n'emporte que ce qu'elle affiche ───
function streamsOf(doc: PDFDocument, value: PDFObject | undefined): PDFStream[] {
  const target = value && doc.context.lookup(value);
  if (target instanceof PDFStream) return [target];
  return target instanceof PDFArray ? target.asArray().flatMap((item) => streamsOf(doc, item)) : [];
}

const SPACE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITER = new Set(Array.from('()<>[]{}/%', (c) => c.charCodeAt(0)));

/** Les noms cités par un contenu, hors textes, commentaires et images intégrées. */
function namesIn(stream: PDFStream): Set<PDFName> {
  const bytes = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents();
  const names = new Set<PDFName>();
  const word = (from: number) => {
    let end = from;
    while (end < bytes.length && !SPACE.has(bytes[end]) && !DELIMITER.has(bytes[end])) end++;
    return end;
  };
  for (let i = 0; i < bytes.length; ) {
    const c = bytes[i];
    if (c === 0x28) {
      let depth = 0;
      do {
        if (bytes[i] === 0x5c) i++;
        else if (bytes[i] === 0x28) depth++;
        else if (bytes[i] === 0x29) depth--;
        i++;
      } while (depth > 0 && i < bytes.length);
      if (depth > 0) throw new Error('unfinished text');
    } else if (c === 0x25) {
      while (i < bytes.length && bytes[i] !== 10 && bytes[i] !== 13) i++;
    } else if (c === 0x2f) {
      const end = word(i + 1);
      names.add(PDFName.of(String.fromCharCode(...bytes.subarray(i + 1, end))));
      i = end;
    } else if (SPACE.has(c) || DELIMITER.has(c)) {
      i++;
    } else {
      const end = word(i);
      // Image intégrée : ses octets vont de « ID » à « EI ».
      if (end - i === 2 && c === 0x49 && bytes[i + 1] === 0x44) {
        i = end + 1;
        while (
          i < bytes.length &&
          !(SPACE.has(bytes[i]) && bytes[i + 1] === 0x45 && bytes[i + 2] === 0x49 && (i + 3 >= bytes.length || SPACE.has(bytes[i + 3])))
        ) i++;
        i += 3;
      } else i = end;
    }
  }
  return names;
}

const RESOURCE_GROUPS = ['XObject', 'Pattern', 'ExtGState', 'Font', 'Properties', 'Shading', 'ColorSpace'].map(name);
/** Servent sans être cités. */
const ALWAYS_USED = ['DefaultGray', 'DefaultRGB', 'DefaultCMYK'].map(name);

/** Réduit les ressources à ce qui sert, jusque dans les dessins, polices, motifs et masques cités. */
class ResourceKeeper {
  private readonly doc: PDFDocument;
  private readonly done = new Set<PDFDict>();
  /** Tout ce que dessinent les pages gardées. */
  readonly drawn = new Set<PDFStream>();

  constructor(doc: PDFDocument) {
    this.doc = doc;
  }

  keep(resources: PDFDict, contents: PDFStream[]): PDFDict {
    const own = this.doc.context.obj({}) as PDFDict;
    const procSet = resources.get(name('ProcSet'));
    if (procSet) own.set(name('ProcSet'), procSet);
    const groups = RESOURCE_GROUPS.flatMap((key) => {
      const group = resources.lookup(key);
      return group instanceof PDFDict ? [{ key, group }] : [];
    });
    const seen = new Set<PDFName>();
    const queue = [...contents];
    const read = new Set<PDFStream>();
    const use = (entry: PDFName) => {
      if (seen.has(entry)) return;
      seen.add(entry);
      for (const { key, group } of groups) {
        const value = group.get(entry);
        if (!value) continue;
        if (!own.has(key)) own.set(key, this.doc.context.obj({}));
        (own.get(key) as PDFDict).set(entry, value);
        queue.push(...this.visit(this.doc.context.lookup(value)));
      }
    };
    ALWAYS_USED.forEach(use);
    for (let stream = queue.pop(); stream; stream = queue.pop()) {
      if (read.has(stream)) continue;
      read.add(stream);
      this.drawn.add(stream);
      namesIn(stream).forEach(use);
    }
    return own;
  }

  /** Les contenus sans ressources propres : ils se servent de celles d'où on les cite. */
  visit(target: PDFObject | undefined): PDFStream[] {
    const type = (dict: PDFDict, key: string) => dict.get(name(key));
    if (target instanceof PDFStream) {
      const isForm = type(target.dict, 'Subtype') === name('Form');
      const isTiling = type(target.dict, 'PatternType')?.toString() === '1';
      if (isForm || isTiling) return this.nested(target.dict, [target]);
      this.drawn.add(target);
      for (const key of ['SMask', 'Mask']) streamsOf(this.doc, type(target.dict, key)).forEach((s) => this.drawn.add(s));
      return [];
    }
    if (!(target instanceof PDFDict)) return [];
    if (type(target, 'Subtype') === name('Type3')) {
      const glyphs = dictAt(this.doc, type(target, 'CharProcs'));
      return this.nested(target, (glyphs?.values() ?? []).flatMap((g) => streamsOf(this.doc, g)));
    }
    // Réglage graphique (masque, police) ou motif dégradé, qui a le sien.
    const mask = dictAt(this.doc, type(target, 'SMask'));
    const font = this.doc.context.lookup(type(target, 'Font'));
    return [
      ...(mask ? streamsOf(this.doc, type(mask, 'G')).flatMap((g) => this.visit(g)) : []),
      ...(font instanceof PDFArray ? this.visit(font.lookup(0)) : []),
      ...(type(target, 'ExtGState') ? this.visit(this.doc.context.lookup(type(target, 'ExtGState'))) : []),
    ];
  }

  private nested(owner: PDFDict, contents: PDFStream[]): PDFStream[] {
    const resources = dictAt(this.doc, owner.get(name('Resources')));
    if (!resources) return contents;
    if (!this.done.has(owner)) {
      this.done.add(owner);
      owner.set(name('Resources'), this.keep(resources, contents));
    }
    return [];
  }

  page(index: number): void {
    const page = this.doc.getPage(index);
    const contents = streamsOf(this.doc, page.node.get(name('Contents')));
    contents.forEach((s) => this.drawn.add(s));
    const resources = page.node.Resources();
    if (resources) page.node.set(name('Resources'), this.keep(resources, contents));
    for (const { dict } of annotationsOf(this.doc, page)) {
      const drawings = dictAt(this.doc, dict.get(name('AP')))?.values() ?? [];
      const looks = dictAt(this.doc, dict.get(name('MK')));
      for (const value of [...drawings, ...['I', 'RI', 'IX'].map((key) => looks?.get(name(key)))]) {
        const target = value && this.doc.context.lookup(value);
        const states = target instanceof PDFDict ? target.values() : [value];
        for (const s of states.flatMap((state) => streamsOf(this.doc, state))) this.visit(s).forEach((bare) => this.drawn.add(bare));
      }
      // Ressources par défaut d'un champ : elles ne servent qu'à choisir une police.
      for (const d of chainOf(this.doc, dict)) {
        const defaults = dictAt(this.doc, d.get(name('DR')));
        const fonts = defaults && dictAt(this.doc, defaults.get(name('Font')));
        if (!defaults) continue;
        fonts?.values().forEach((font) => this.visit(this.doc.context.lookup(font)));
        d.set(name('DR'), this.doc.context.obj(fonts ? { Font: defaults.get(name('Font'))! } : {}));
      }
    }
  }
}

/** Les dessins qu'une copie de cette page emporterait, affichés ou non. */
export function drawingsCopiedWith(doc: PDFDocument, pageIndex: number): Set<PDFStream> {
  const owners = annotationOwners(doc);
  const page = doc.getPage(pageIndex).node;
  const found = new Set<PDFStream>();
  const seen = new Set<PDFObject>([page]);
  const stack: Array<[PDFName, PDFObject]> = page.entries().filter(([key]) => key !== name('Parent'));
  const inherited = page.Resources();
  if (inherited) stack.push([name('Resources'), inherited]);
  for (let next = stack.pop(); next; next = stack.pop()) {
    const [key, value] = next;
    if (value instanceof PDFRef && owners.has(value) && owners.get(value) !== pageIndex) continue;
    const target = doc.context.lookup(value);
    if (!target || seen.has(target) || isPageDict(target) || isTreeOrCatalog(target)) continue;
    seen.add(target);
    if (target instanceof PDFArray) stack.push(...target.asArray().map((item): [PDFName, PDFObject] => [key, item]));
    const dict = target instanceof PDFStream ? target.dict : target;
    if (!(dict instanceof PDFDict)) continue;
    if (target instanceof PDFStream) {
      const subtype = dict.get(name('Subtype'));
      if (key === name('Contents') || subtype === name('Form') || subtype === name('Image') || key === GLYPH || dict.has(name('PatternType'))) {
        found.add(target);
      }
    }
    for (const [k, v] of dict.entries()) stack.push([key === name('CharProcs') ? GLYPH : k, v]);
  }
  return found;
}
const GLYPH = name('KaonaGlyph');

const bytesOf = (stream: PDFStream) => (stream instanceof PDFRawStream ? stream.contents : stream.getContents());
/** Plus court, un contenu ne montre rien (« q », « Q »). */
const MIN_DRAWING = 16;

/** Reconnaît un contenu parmi d'autres, à l'octet près. */
function contentSet(contents: Iterable<Uint8Array>): (bytes: Uint8Array) => boolean {
  const byLength = new Map<number, Uint8Array[]>();
  for (const bytes of contents) byLength.set(bytes.length, [...(byLength.get(bytes.length) ?? []), bytes]);
  return (bytes) => byLength.get(bytes.length)?.some((known) => known.every((b, i) => b === bytes[i])) ?? false;
}

/**
 * Prépare les pages gardées, en retient les dessins interdits dans `covered.drawings`, et rend
 * celles qu'on ne sait pas analyser : elles seront produites en images.
 * `ownDrawings` : ce qu'emportent les pages caviardées, relevé avant tout nettoyage.
 */
export function prepareKeptPages(
  kept: Array<{ id: string; doc: PDFDocument; index: number }>,
  ownDrawings: Set<PDFStream>,
  covered: CoveredContent
): Set<string> {
  const flat = new Set<string>();
  for (let again = true; again; ) {
    again = false;
    const keepers = new Map<PDFDocument, ResourceKeeper>();
    for (const { id, doc, index } of kept) {
      if (flat.has(id)) continue;
      if (!keepers.has(doc)) keepers.set(doc, new ResourceKeeper(doc));
      try {
        keepers.get(doc)!.page(index);
      } catch {
        flat.add(id);
        again = true;
      }
    }
    if (again) continue;
    const isDrawn = contentSet([...keepers.values()].flatMap((k) => [...k.drawn].map(bytesOf)));
    covered.drawings = [...ownDrawings].map(bytesOf).filter((bytes) => bytes.length >= MIN_DRAWING && !isDrawn(bytes));
    const isForbidden = contentSet(covered.drawings);
    for (const { id, doc, index } of kept) {
      if (!flat.has(id) && [...drawingsCopiedWith(doc, index)].some((s) => isForbidden(bytesOf(s)))) flat.add(id);
    }
  }
  return flat;
}

/** Titre, auteur, sujet et mots-clés sans les valeurs recouvertes, ni les noms qu'elles contiennent. */
export function metadataWithout<T extends Partial<DocumentMetadata>>(metadata: T, values: Set<string>): T {
  if (values.size === 0) return metadata;
  const terms = withTheirWords(values);
  const out = { ...metadata };
  for (const key of ['title', 'author', 'subject', 'keywords'] as const) {
    if (typeof out[key] === 'string') out[key] = textWithout(out[key], terms);
  }
  return out;
}

/** Dernier contrôle, sur le fichier produit : ni champ recouvert, ni dessin, ni titre n'y est resté. */
export async function assertCoveredAbsent(bytes: Uint8Array, covered: CoveredContent): Promise<void> {
  if (covered.values.size === 0 && covered.drawings.length === 0) return;
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const isForbidden = contentSet(covered.drawings);
  // Un champ qui a perdu ses parents ne garde que son dernier nom.
  const byLastName = new Map<string, Set<string>>();
  for (const [field, values] of covered.fields) {
    const last = field.split('.').pop()!;
    byLastName.set(last, new Set([...(byLastName.get(last) ?? []), ...values]));
  }
  const seen = new Set<PDFObject>();
  const stack: PDFObject[] = doc.context.enumerateIndirectObjects().map(([, object]) => object);
  for (let object = stack.pop(); object; object = stack.pop()) {
    if (seen.has(object)) continue;
    seen.add(object);
    if (object instanceof PDFArray) stack.push(...object.asArray());
    if (object instanceof PDFStream && isForbidden(bytesOf(object))) throw new RedactionCheckError('a covered drawing remains');
    const dict = object instanceof PDFStream ? object.dict : object instanceof PDFDict ? object : undefined;
    if (!dict) continue;
    stack.push(...dict.values());
    if (partialName(doc, dict) === undefined || (dict.has(name('Subtype')) && !isWidget(dict))) continue;
    const field = fullName(doc, dict);
    const values = covered.fields.get(field) ?? (covered.otherFields.has(field) ? undefined : byLastName.get(field.split('.').pop()!));
    if (values && valuesOf(doc, [dict]).some((v) => values.has(v))) throw new RedactionCheckError('a covered field remains');
  }
  const info = { title: doc.getTitle(), author: doc.getAuthor(), subject: doc.getSubject(), keywords: doc.getKeywords() };
  const clean = metadataWithout(info as Partial<DocumentMetadata>, covered.values);
  if (Object.entries(info).some(([key, text]) => text !== clean[key as keyof typeof info])) {
    throw new RedactionCheckError('a covered value remains');
  }
}
