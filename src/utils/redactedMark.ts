// Une copie caviardée se reconnaît à une marque dans le PDF : un simple oui, sans rien d'autre.
import { PDFBool, PDFDocument, PDFName } from 'pdf-lib';
import { loadPdfForReading } from './pdfProtection';

const MARK = PDFName.of('KaonaRedacted');

export const markRedacted = (doc: PDFDocument): void => doc.catalog.set(MARK, PDFBool.True);

export function isMarkedRedacted(doc: PDFDocument): boolean {
  try {
    return doc.catalog.lookup(MARK) === PDFBool.True;
  } catch {
    return false;
  }
}

/** Un PDF refait à partir d'un autre en garde la marque. */
export function carryMark(from: PDFDocument, to: PDFDocument): void {
  if (isMarkedRedacted(from)) markRedacted(to);
}

/** Vrai si ce fichier porte la marque, protégé ou non ; faux s'il ne se lit pas. */
export const isRedactedFile = (bytes: Uint8Array): Promise<boolean> =>
  loadPdfForReading(bytes).then(isMarkedRedacted, () => false);

/** Le même fichier, avec la marque : certaines retouches recomposent le PDF sans elle. */
export async function withRedactedMark(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  if (isMarkedRedacted(doc)) return bytes;
  markRedacted(doc);
  return doc.save({ updateFieldAppearances: false });
}
