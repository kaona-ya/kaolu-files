// Les PDF chiffrés. pdf-lib sait compter leurs pages mais ne les déchiffre pas : tout ce qu'il
// recopie ou réenregistre reste chiffré, sans la clé, donc illisible. Aucune écriture ne part
// d'un tel document.
import { PDFDocument, type LoadOptions } from 'pdf-lib';

export class ProtectedPdfError extends Error {
  constructor() {
    super('Protected PDF: it cannot be rewritten faithfully. The original file is not changed.');
    this.name = 'ProtectedPdfError';
  }
}

export function isProtectedPdfError(err: unknown): err is ProtectedPdfError {
  return err instanceof Error && err.name === 'ProtectedPdfError';
}

/** Lecture seule (nombre et taille des pages) : ne jamais réenregistrer ce document. */
export function loadPdfForReading(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes, { ignoreEncryption: true });
}

/** Chargement avant toute écriture : refuse un document chiffré. */
export async function loadWritablePdf(bytes: Uint8Array, options: LoadOptions = {}): Promise<PDFDocument> {
  const doc = await PDFDocument.load(bytes, { ...options, ignoreEncryption: true });
  if (doc.isEncrypted) throw new ProtectedPdfError();
  return doc;
}
