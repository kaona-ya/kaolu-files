/**
 * The only way a file leaves the page: saving it (saveFile) and offering it to another app
 * (shareFiles). In a browser, in the extension and on the computer, saving is a download link and
 * sharing is navigator.share. In a phone app the web view does not write downloads: when the app has
 * the KaonaFileOutput plugin, it writes the file itself and answers what really happened.
 *
 * KaonaFileOutput, the same contract on Android and on the iPhone
 * ----------------------------------------------------------------
 * A plugin may leave out `share` or `print`: the page asks for a method only when the app declares it.
 * All arguments are plain JSON; every method answers with an object.
 *
 *  begin({ name }) → { id }
 *      Opens an empty private copy in the cache of the app. `name` is the file name offered to the
 *      person, extension included. The page has cleaned it (outputName); the app checks it again and
 *      refuses (BAD_NAME) an empty name, a name over 255 bytes, one that starts with ".", and one that
 *      holds "/", "\" or a control character.
 *  append({ id, offset, data }) → { size }
 *      Adds one piece at the end of the copy. `data` is base64 of at most CHUNK_BYTES bytes, `offset`
 *      the number of bytes already sent. An offset other than the size of the copy is refused
 *      (BAD_CHUNK). `size` is the new size of the copy. Pieces are sent one at a time, in order.
 *  save({ id, size }) → { saved: true, name } or { saved: false }
 *      Checks the size of the copy (BAD_CHUNK otherwise), opens the system window where the person
 *      chooses the place and the name, then writes. `saved: true` only once every byte is written and
 *      the file is closed; `name` is the name the file really has. `saved: false` when the person closed
 *      the window: a cancellation is an answer, not an error. A failed write leaves no new file behind.
 *  share({ ids, title }) → { opened: true, completed?: boolean }        (optional method)
 *      Offers the copies in the system share sheet. `completed` is given only by a system that tells
 *      whether something was sent; Android does not, and answers as soon as the sheet is open.
 *  print({ id, title }) → { opened: true, completed?: boolean }         (optional method)
 *      Opens the system print panel on the copy, a PDF. `completed` as for share.
 *  discard({ id }) → {}
 *      Deletes a copy that will not be used. An unknown id is not an error.
 *
 *  Errors: a rejected call with one of these codes. The page never shows the message of the app.
 *      BAD_NAME      refused file name
 *      BAD_CHUNK     missing, damaged or out of order piece, or wrong final size
 *      NOT_FOUND     unknown id
 *      BUSY          a save window is already open
 *      UNAVAILABLE   the system has no window for this (no file picker, no printing)
 *      NO_SPACE      not enough room for the copy or for the file
 *      WRITE_FAILED  the chosen place refused the file
 *      BAD_PDF       print: the copy is not a PDF the system can read
 *
 *  Who deletes the copies: `save` deletes its copy before it answers, whatever the answer; `print`
 *  when the panel is done with it. A shared copy stays, because the other app reads it later. The app
 *  deletes every copy older than one day when it starts and on each `begin`.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { tx } from '../i18n/phrases.ts';
import { shortFileName } from './documentFileName.ts';

export interface KaonaFileOutputPlugin {
  begin(options: { name: string }): Promise<{ id: string }>;
  append(options: { id: string; offset: number; data: string }): Promise<{ size: number }>;
  save(options: { id: string; size: number }): Promise<{ saved: boolean; name?: string }>;
  share(options: { ids: string[]; title: string }): Promise<{ opened: boolean; completed?: boolean }>;
  print(options: { id: string; title: string }): Promise<{ opened: boolean; completed?: boolean }>;
  discard(options: { id: string }): Promise<void>;
}

/** Bytes in one piece: a multiple of 3, so that its base64 (2 MiB) has no padding. */
export const CHUNK_BYTES = 3 * 512 * 1024;

const PLUGIN = 'KaonaFileOutput';
const KaonaFileOutput = registerPlugin<KaonaFileOutputPlugin>(PLUGIN);

type PluginHeader = { name: string; methods: Array<{ name: string }> };

/** True when the app around the page has the plugin, with this method. */
function appOffers(method: 'save' | 'share' | 'print'): boolean {
  if (!Capacitor.isPluginAvailable(PLUGIN)) return false;
  const headers = (Capacitor as unknown as { PluginHeaders?: PluginHeader[] }).PluginHeaders ?? [];
  return headers.some((h) => h.name === PLUGIN && h.methods.some((m) => m.name === method));
}

/** True when the app writes the file and says whether it did. A download link never says. */
export const appSavesFiles = (): boolean => appOffers('save');

/** True when the app can print a PDF through the plugin. */
export const appPrintsPdf = (): boolean => appOffers('print');

export interface OutputFile {
  name: string;
  bytes: Uint8Array;
  mimeType: string;
}

/** Nothing was written or shared: the message is ready to be shown. */
export class OutputError extends Error {}

export type SaveResult = { saved: true; name: string } | { saved: false };

/** A plain file name: no separator, no character a phone refuses, no leading dot, short enough for the disk. */
export function outputName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const plain = name.replace(/[/\\:?%*|"<>\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/^[.\s]+/, '').trimEnd();
  return shortFileName(plain || 'document');
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Hands the bytes to the app piece by piece and returns the id of its copy. */
async function sendCopy(name: string, bytes: Uint8Array): Promise<string> {
  const { id } = await KaonaFileOutput.begin({ name: outputName(name) });
  try {
    for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
      const piece = bytes.subarray(offset, offset + CHUNK_BYTES);
      const { size } = await KaonaFileOutput.append({ id, offset, data: toBase64(piece) });
      if (size !== offset + piece.length) throw new Error(`KaonaFileOutput: ${size} bytes received`);
    }
    return id;
  } catch (err) {
    dropCopy(id);
    throw err;
  }
}

function dropCopy(id: string): void {
  void KaonaFileOutput.discard({ id }).catch(() => undefined);
}

let saving = false;

async function saveWithApp(bytes: Uint8Array, name: string): Promise<SaveResult> {
  // A second tap while the first file is on its way opens no second window.
  if (saving) return { saved: false };
  saving = true;
  try {
    const id = await sendCopy(name, bytes);
    const answer = await KaonaFileOutput.save({ id, size: bytes.length });
    return answer.saved === true ? { saved: true, name: answer.name || outputName(name) } : { saved: false };
  } catch (err) {
    console.error('File not saved:', err);
    throw new OutputError(tx`Erreur lors de l’enregistrement`);
  } finally {
    saving = false;
  }
}

function saveWithLink(bytes: Uint8Array, name: string, mimeType: string): SaveResult {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { saved: true, name };
}

/**
 * Saves a file. In an app with the plugin: `saved: false` when the person closed the window, an
 * OutputError when the file could not be written. Elsewhere the browser takes the file over
 * and says nothing back: `saved` is true as soon as it has it.
 */
export async function saveFile(bytes: Uint8Array, name: string, mimeType: string): Promise<SaveResult> {
  return appSavesFiles() ? saveWithApp(bytes, name) : saveWithLink(bytes, name, mimeType);
}

export type ShareResult = 'shared' | 'cancelled' | 'unavailable';

async function shareWithApp(files: OutputFile[], title: string): Promise<ShareResult> {
  const ids: string[] = [];
  try {
    for (const file of files) ids.push(await sendCopy(file.name, file.bytes));
    const answer = await KaonaFileOutput.share({ ids, title });
    return answer.completed === false ? 'cancelled' : 'shared';
  } catch (err) {
    ids.forEach(dropCopy);
    console.error('Files not shared:', err);
    throw new OutputError(tx`Échec du partage.`);
  }
}

const webFiles = (files: OutputFile[]): File[] =>
  files.map((f) => new File([f.bytes as BlobPart], f.name, { type: f.mimeType }));

/** True when there is a share sheet for these files. */
export function canShareFiles(files: OutputFile[]): boolean {
  if (appOffers('share')) return true;
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  return !navigator.canShare || navigator.canShare({ files: webFiles(files) });
}

/** Offers files to another app. Sharing is not saving: the document keeps its unsaved changes. */
export async function shareFiles(files: OutputFile[], title?: string): Promise<ShareResult> {
  if (!canShareFiles(files)) return 'unavailable';
  if (appOffers('share')) return shareWithApp(files, title ?? files[0]?.name ?? '');
  const list = webFiles(files);
  try {
    await navigator.share(title === undefined ? { files: list } : { title, files: list });
    return 'shared';
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return 'cancelled';
    throw err;
  }
}

/** Opens the print panel of the app on a PDF. False when the person closed it, if the system tells. */
export async function printPdfWithApp(bytes: Uint8Array, title: string): Promise<boolean> {
  const id = await sendCopy(`${title.replace(/\.pdf$/i, '')}.pdf`, bytes);
  try {
    return (await KaonaFileOutput.print({ id, title })).completed !== false;
  } catch (err) {
    dropCopy(id);
    throw err;
  }
}

/** The bytes of an image kept as a base64 data: address. */
export function dataUrlBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
