/** What a page wrote, or why it wrote nothing. */
export interface OutputFile {
  name: string;
  bytes: Uint8Array;
  mimeType: string;
}
export type SaveOne = (bytes: Uint8Array, name: string, mimeType: string, ext: string) => Promise<boolean>;

const extOf = (name: string) => (name.split('.').pop() || 'bin').toLowerCase();

/**
 * One file asks where to go; several go together to the folder chosen once. A name already taken
 * there gets a number (main process), nothing is replaced.
 * Returns how many were written, or null when the person changed their mind.
 */
export async function saveFiles(files: OutputFile[], saveOne: SaveOne): Promise<number | null> {
  const desktop = window.kaonaDesktop;
  if (files.length === 1 || !desktop?.chooseOutputDirectory || !desktop.writeFileToDirectory) {
    let written = 0;
    for (const f of files) if (await saveOne(f.bytes, f.name, f.mimeType, extOf(f.name))) written++;
    return written || null;
  }
  const folder = await desktop.chooseOutputDirectory();
  if (folder.canceled || !folder.dirPath) return null;
  let written = 0;
  for (const f of files) {
    const res = await desktop.writeFileToDirectory({ dirPath: folder.dirPath, fileName: f.name, buffer: f.bytes });
    if (!res.ok) throw new Error(f.name);
    written++;
  }
  return written;
}
