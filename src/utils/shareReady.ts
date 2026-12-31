import type { ReadyFile, WaitingFile } from '../desk/sharing';
import { compressMediaQueueItem, DEFAULT_MEDIA_COMPRESSOR_SETTINGS, inspectWebMediaFile, readCompressedQueueItemBytes } from './mediaCompressor';
import { withExportPassword } from './exportPassword';
import { withoutHiddenData } from './mergeFiles';

export interface ReadyOptions {
  /** Size the whole message must stay under, in MB; 0 leaves the files as they are. */
  fitMb: number;
  zip: boolean;
  clean: boolean;
  /** Password of the PDFs; empty for none. */
  password: string;
}

export class CleaningError extends Error {
  readonly fileName: string;
  constructor(fileName: string) {
    super('Hidden data could not be removed');
    this.name = 'CleaningError';
    this.fileName = fileName;
  }
}

const isPdf = (name: string) => /\.pdf$/i.test(name);
const isPhoto = (name: string) => /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp|tiff?)$/i.test(name);
const CAN_SHRINK = /\.(pdf|jpe?g|png|webp|bmp|mp4|mov|m4v|webm|mkv|avi)$/i;

const u32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const join = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** The direction written by the camera (1 to 8), or 1. */
function orientationOf(exif: Uint8Array): number {
  const at = 6; // after "Exif\0\0"
  const little = exif[at] === 0x49;
  const u16 = (i: number) => (little ? exif[i] | (exif[i + 1] << 8) : (exif[i] << 8) | exif[i + 1]);
  const long = (i: number) => (little ? u32(new Uint8Array([exif[i + 3], exif[i + 2], exif[i + 1], exif[i]]), 0) : u32(exif, i));
  const dir = at + long(at + 4);
  for (let i = 0, n = u16(dir); i < n && dir + 14 + i * 12 <= exif.length; i += 1) {
    if (u16(dir + 2 + i * 12) === 0x0112) {
      const value = u16(dir + 10 + i * 12);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}

/** Exif block that says only which way is up. */
const uprightOnly = (o: number) =>
  new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);

/**
 * The same picture, pixel for pixel, without what was written beside it: place, date, device, author,
 * thumbnail, and anything glued after its end. Null when the file is not a JPEG or a PNG it can read.
 */
export function withoutPhotoData(bytes: Uint8Array): Uint8Array | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const parts = [bytes.subarray(0, 2)];
    let turn = 1;
    let at = 2;
    let ended = false;
    while (at + 2 <= bytes.length) {
      if (bytes[at] !== 0xff) return null;
      const mark = bytes[at + 1];
      if (mark === 0xff) {
        at += 1;
        continue;
      }
      if (mark === 0xd9) {
        parts.push(bytes.subarray(at, at + 2));
        ended = true;
        break;
      }
      if (at + 4 > bytes.length) return null;
      const end = at + 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
      if (end > bytes.length || end < at + 4) return null;
      const body = bytes.subarray(at + 4, end);
      const says = String.fromCharCode(...body.subarray(0, 12));
      if (mark === 0xe1 && says.startsWith('Exif')) turn = orientationOf(body);
      // Kept: the structure of the picture, its colours (ICC) and how they are coded (JFIF, Adobe).
      const keep = mark < 0xe0 || mark === 0xe0 || mark === 0xee || (mark === 0xe2 && says.startsWith('ICC_PROFILE')) || (mark > 0xef && mark !== 0xfe);
      if (keep) parts.push(bytes.subarray(at, end));
      at = end;
      if (mark !== 0xda) continue;
      // Picture data, up to the next real mark.
      const from = at;
      while (at + 1 < bytes.length && !(bytes[at] === 0xff && bytes[at + 1] !== 0 && !(bytes[at + 1] >= 0xd0 && bytes[at + 1] <= 0xd7))) at += 1;
      if (at + 1 >= bytes.length) return null;
      parts.push(bytes.subarray(from, at));
    }
    if (!ended) return null;
    if (turn !== 1) parts.splice(1, 0, uprightOnly(turn));
    return join(parts);
  }
  if (u32(bytes, 0) === 0x89504e47) {
    const parts = [bytes.subarray(0, 8)];
    for (let at = 8; at + 12 <= bytes.length; ) {
      const end = at + 12 + u32(bytes, at);
      if (end > bytes.length) return null;
      const kind = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
      if (!['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME', 'caBX'].includes(kind)) parts.push(bytes.subarray(at, end));
      at = end;
      if (kind === 'IEND') return join(parts);
    }
  }
  return null;
}

/** Shares a size between files: each keeps its place while it is small, the big ones split the rest. */
export function shareOut(sizes: number[], total: number): number[] {
  const out = sizes.map(() => 0);
  let left = total;
  let open = sizes.map((_, i) => i);
  while (open.length) {
    const each = left / open.length;
    const small = open.filter((i) => sizes[i] <= each);
    if (!small.length) {
      for (const i of open) out[i] = each;
      break;
    }
    for (const i of small) {
      out[i] = sizes[i];
      left -= sizes[i];
    }
    open = open.filter((i) => !small.includes(i));
  }
  return out;
}

/** Files ready to join to a message. What is asked but cannot be done stops everything. */
export async function readyFiles(files: WaitingFile[], options: ReadyOptions, signal?: AbortSignal): Promise<{ files: ReadyFile[]; bytes: number }> {
  const api = window.kaonaDesktop!.sharing!;
  const room = options.fitMb * 1024 * 1024 * 0.97; // the message and the zip weigh a little too
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const fixed = files.filter((f) => f.folder || !CAN_SHRINK.test(f.name)).reduce((sum, f) => sum + f.size, 0);
  const shrink = room > 0 && total > room;
  const soft = files.filter((f) => !f.folder && CAN_SHRINK.test(f.name));
  const shares = new Map(shareOut(soft.map((f) => f.size), Math.max(0, room - fixed)).map((size, i) => [soft[i].id, size]));
  const out: ReadyFile[] = [];
  let bytes = 0;
  for (const f of files) {
    signal?.throwIfAborted();
    const goal = shrink ? (shares.get(f.id) ?? f.size) : f.size;
    const smaller = goal < f.size;
    const lock = options.password !== '' && isPdf(f.name);
    const clean = options.clean && (isPdf(f.name) || isPhoto(f.name));
    if (f.folder || (!smaller && !lock && !clean)) {
      out.push({ name: f.name, id: f.id });
      bytes += f.size;
      continue;
    }
    const read = await api.read(f.id);
    if (!read.ok || !read.bytes) throw new Error(read.error ?? 'unreadable');
    let data = read.bytes;
    let name = f.name;
    if (smaller) {
      const item = await inspectWebMediaFile(new File([data as BlobPart], name));
      // Smallest useful goal: 0.05 MB.
      const made = await compressMediaQueueItem(item, { ...DEFAULT_MEDIA_COMPRESSOR_SETTINGS, stripExif: true, targetMaxMb: Math.max(0.05, goal / 1024 / 1024) }, undefined, signal);
      const done = await readCompressedQueueItemBytes({ ...item, ...made });
      if (done && done.bytes.length < data.length) ({ bytes: data, fileName: name } = done);
    }
    if (clean) {
      try {
        const cleaned = isPdf(name) ? await withoutHiddenData(data) : withoutPhotoData(data);
        if (!cleaned) throw new Error('kind');
        data = cleaned;
      } catch {
        throw new CleaningError(f.name);
      }
    }
    if (lock) data = await withExportPassword(data, { passwordProtected: true, userPassword: options.password, allowPrinting: true, allowCopying: true, allowModifying: true });
    out.push({ name, bytes: data });
    bytes += data.length;
  }
  return { files: out, bytes };
}
