// « Enregistrer » et « Enregistrer sous » écrivent le document tel qu'il se voit. Les réglages d'un
// export (taille, couleurs, sceau, numéros) ne valent que pour la copie exportée. Le mot de passe coché,
// lui, vaut aussi ici : « Enregistrer sous » s'ouvre et protège le nouveau fichier.
import type { ExportSettings, LoadedSourceDoc, PageDescriptor } from '../types/pdf';
import { pageKey, type WrittenFile } from './writtenZones';

/** Le document lui-même : pages gardées telles quelles, rien d'ajouté. */
export const DOCUMENT_SETTINGS: ExportSettings = {
  format: 'pdf',
  compressionPreset: 'balanced',
  imageQuality: 0.84,
  dpiScale: 2,
  flattenSignatures: false,
  pageNumbering: 'none',
};

interface SavedTab {
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  exportSettings: Pick<ExportSettings, 'passwordProtected'>;
}

/** Vrai si une page vient d'un document ouvert avec un mot de passe, et n'est pas déjà dans le fichier `own`. */
function addsProtectedPage({ sourceDocs, pages }: SavedTab, own: Set<string>): boolean {
  const docs = new Map(sourceDocs.map((doc) => [doc.id, doc]));
  // Une page faite par l'appli vaut celle qu'elle reprend.
  const isAdded = (key: string): boolean => {
    if (own.has(key)) return false;
    const doc = docs.get(key.slice(0, key.lastIndexOf('#')));
    return Boolean(doc?.openedWithPassword) || (Boolean(doc?.madeFrom) && doc!.madeFrom !== key && isAdded(doc!.madeFrom!));
  };
  return pages.some((page) => isAdded(pageKey(page)));
}

/**
 * Vrai si « Enregistrer » réécrit `path` sans rien demander. La fenêtre d'enregistrement s'ouvre si le mot
 * de passe est coché, si l'onglet a écrit ce fichier avec un mot de passe, ou si une page d'un document
 * protégé y entrerait. Une fois le nouveau fichier choisi, ces pages y sont : il se réécrit sur place.
 */
export function savesInPlace(path: string | undefined, written: WrittenFile | undefined, tab: SavedTab): path is string {
  if (!path || !/\.pdf$/i.test(path) || tab.exportSettings.passwordProtected) return false;
  const last = written?.path === path ? written : undefined;
  return !last?.locked && !addsProtectedPage(tab, new Set(last?.pageKeys));
}
