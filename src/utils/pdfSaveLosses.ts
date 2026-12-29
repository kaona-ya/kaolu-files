// Ce qu'un PDF sur le disque contient et que sa réécriture ne contiendrait plus.
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString } from 'pdf-lib';
import { loadPdfForReading } from './pdfProtection';

export type PdfSaveLoss = 'signature' | 'form' | 'bookmarks' | 'attachments';

const dictOf = (value: unknown): PDFDict | undefined =>
  value instanceof PDFDict ? value : value instanceof PDFRawStream ? value.dict : undefined;

const textOf = (value: unknown): string =>
  value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : '';

/** Parcourt un arbre de dictionnaires, chacun une fois ; `Next` mène à un frère, le reste à un enfant. */
function walk(start: unknown, visit: (node: PDFDict, path: string) => string, links: string[]): void {
  const seen = new Set<PDFDict>();
  const todo: Array<[unknown, string]> = [[start, '']];
  while (todo.length > 0) {
    const [value, path] = todo.pop()!;
    const node = dictOf(value);
    if (!node || seen.has(node)) continue;
    seen.add(node);
    const here = visit(node, path);
    for (const key of links) {
      const next = node.lookup(PDFName.of(key));
      if (next instanceof PDFArray) {
        for (let i = 0; i < next.size(); i++) todo.push([next.lookup(i), here]);
      } else todo.push([next, key === 'Next' ? path : here]);
    }
  }
}

/** Chaque élément est nommé : un ajout ne doit pas masquer la disparition des autres. */
function features(doc: PDFDocument): Map<PdfSaveLoss, Set<string>> {
  const found = new Map<PdfSaveLoss, Set<string>>();
  const add = (kind: PdfSaveLoss, name: string) => {
    if (!found.has(kind)) found.set(kind, new Set());
    found.get(kind)!.add(name);
  };
  const look = (parent: PDFDict | undefined, key: string) =>
    parent ? parent.lookup(PDFName.of(key)) : undefined;
  if (doc.context.enumerateIndirectObjects().some(([, o]) => dictOf(o)?.has(PDFName.of('ByteRange')))) {
    add('signature', '');
  }
  const fields = look(dictOf(look(doc.catalog, 'AcroForm')), 'Fields');
  if (fields instanceof PDFArray) {
    for (let i = 0; i < fields.size(); i++) {
      walk(fields.lookup(i), (node, path) => {
        const own = textOf(node.lookup(PDFName.of('T')));
        const name = [path, own].filter(Boolean).join('.');
        add('form', name);
        return name;
      }, ['Kids']);
    }
  }
  walk(look(dictOf(look(doc.catalog, 'Outlines')), 'First'), (node, path) => {
    const name = `${path}/${textOf(node.lookup(PDFName.of('Title')))}`;
    add('bookmarks', name);
    return name;
  }, ['First', 'Next']);
  walk(look(dictOf(look(doc.catalog, 'Names')), 'EmbeddedFiles'), (node) => {
    const names = node.lookup(PDFName.of('Names'));
    if (names instanceof PDFArray) {
      for (let i = 0; i < names.size(); i += 2) add('attachments', textOf(names.lookup(i)));
    }
    return '';
  }, ['Kids']);
  return found;
}

/** Une signature ne survit à aucune réécriture ; le reste se perd s'il en manque dans `after`. */
export async function lostFeatures(before: Uint8Array, after: Uint8Array): Promise<PdfSaveLoss[]> {
  const had = features(await loadPdfForReading(before));
  const kept = features(await loadPdfForReading(after));
  return (['signature', 'form', 'bookmarks', 'attachments'] as const).filter(
    (kind) => had.has(kind) && (kind === 'signature' || [...had.get(kind)!].some((name) => !kept.get(kind)?.has(name)))
  );
}
