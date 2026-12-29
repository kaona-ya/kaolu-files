// Le fichier d'un onglet : celui que « Enregistrer » réécrit.
import type { LoadedSourceDoc } from '../types/pdf';
import { contentHashOf } from './fileHash';
import type { WrittenFile } from './writtenZones';

/** « Enregistrer sous » donne son fichier à l'onglet ; un export est une copie à part, l'onglet garde le sien. */
export const tabFileAfterWrite = (current: string | undefined, written: string, attach: boolean): string | undefined =>
  attach ? written : current;

const pathKey = (path: string) => path.replace(/\\/g, '/').toLowerCase();

/** Windows ne distingue ni la casse ni le sens des barres ; ailleurs, deux écritures sont deux fichiers. */
const isWindowsPath = (path: string) => /^(?:[a-z]:[\\/]|\\\\)/i.test(path);
const isSamePath = (a: string, b: string) => a === b || (isWindowsPath(a) && isWindowsPath(b) && pathKey(a) === pathKey(b));

/**
 * L'onglet déjà ouvert sur `path`, tant que `readBytes` rend ce que cet onglet a lu ou écrit : un fichier
 * changé depuis par un autre programme s'ouvre à part, avec son nouveau contenu.
 */
export async function openTabOn<T extends { id: string; originFilePath?: string; sourceDocs: LoadedSourceDoc[] }>(
  tabs: T[],
  path: string,
  written: Map<string, WrittenFile>,
  readBytes: () => Promise<Uint8Array>
): Promise<T | undefined> {
  const same = tabs.filter((tab) => tab.originFilePath && isSamePath(tab.originFilePath, path));
  if (same.length === 0) return undefined;
  const hash = await contentHashOf(await readBytes());
  return same.find((tab) => {
    const last = written.get(tab.id);
    const known: Array<{ contentHash?: string }> = last && last.path === tab.originFilePath ? [last] : tab.sourceDocs;
    return hash !== undefined && known.some((content) => content.contentHash === hash);
  });
}

/** Les onglets sans le fichier qu'un export vient de remplacer : leur « Enregistrer » demandera où écrire. */
export function detachFrom<T extends { id: string; originFilePath?: string }>(tabs: T[], written: string, exportedFrom: string): T[] {
  const replaced = (tab: T) => tab.id !== exportedFrom && Boolean(tab.originFilePath) && pathKey(tab.originFilePath!) === pathKey(written);
  return tabs.some(replaced) ? tabs.map((tab) => (replaced(tab) ? { ...tab, originFilePath: undefined } : tab)) : tabs;
}
