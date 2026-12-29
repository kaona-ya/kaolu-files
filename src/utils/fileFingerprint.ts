// Le fichier d'un onglet dont l'empreinte se compare : celui que la personne a ouvert ou enregistré en dernier.
import type { LoadedSourceDoc, PageDescriptor } from '../types/pdf';
import { pageKey, type WrittenFile } from './writtenZones';

export interface FileFingerprint {
  name: string;
  sha256: string;
}

interface FingerprintedTab {
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  originFilePath?: string;
  written?: WrittenFile;
}

/** Rien si le document n'a pas encore de fichier, ou si ses pages viennent de plusieurs fichiers. */
export function fileFingerprint({ sourceDocs, pages, originFilePath, written }: FingerprintedTab): FileFingerprint | null {
  const docs = new Map(sourceDocs.map((doc) => [doc.id, doc]));
  // Une page faite par l'appli compte pour celle qu'elle reprend ; une page vierge ne vient d'aucun fichier.
  const origin = (key: string): string | null => {
    const from = docs.get(key.slice(0, key.lastIndexOf('#')))?.madeFrom;
    return from === undefined ? key : from === null || from === key ? null : origin(from);
  };
  const keys = pages.flatMap((page) => origin(pageKey(page)) ?? []);
  if (written) {
    if (written.path !== originFilePath || !written.contentHash) return null;
    const own = new Set(written.pageKeys.flatMap((key) => [key, origin(key) ?? key]));
    return keys.every((key) => own.has(key)) ? { name: written.path.split(/[\\/]/).pop() || written.path, sha256: written.contentHash } : null;
  }
  const used = [...new Set(keys.map((key) => key.slice(0, key.lastIndexOf('#'))))];
  const doc = used.length === 1 ? docs.get(used[0]) : undefined;
  return doc?.openedFile && doc.contentHash ? { name: doc.openedFile, sha256: doc.contentHash } : null;
}
