/** What goes in and what comes out, by family. Media formats follow electron/convert.cjs. */
export type Family = 'audio' | 'video' | 'image' | 'doc';

export const FAMILIES: Record<Family, { from: string[]; shown: string[]; to: string[] }> = {
  audio: {
    from: ['mp3', 'm4a', 'aac', 'flac', 'wav', 'ogg', 'opus', 'wma', 'aiff', 'aif', 'alac'],
    shown: ['mp3', 'm4a', 'aac', 'flac', 'wav', 'ogg', 'opus', 'wma', 'aiff', 'alac'],
    to: ['mp3', 'm4a', 'opus', 'flac', 'wav'],
  },
  video: {
    from: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'wmv', 'm4v', 'mpg', 'mpeg', 'ts', 'vob', '3gp'],
    shown: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'wmv', 'm4v', 'mpg', 'ts', 'vob', '3gp'],
    to: ['mp4', 'mp3', 'm4a', 'wav', 'jpg', 'png'],
  },
  image: {
    from: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'avif', 'gif', 'tif', 'tiff', 'bmp'],
    shown: ['jpg', 'png', 'webp', 'heic', 'avif', 'gif', 'tiff', 'bmp'],
    to: ['jpg', 'png', 'webp'],
  },
  doc: {
    from: ['pdf', 'docx', 'odt', 'xlsx', 'csv', 'tsv', 'html', 'htm', 'md', 'markdown', 'txt', 'key', 'pptx', 'epub', 'fb2', 'cbz'],
    shown: ['pdf', 'docx', 'odt', 'xlsx', 'csv', 'html', 'md', 'txt', 'key', 'pptx', 'epub', 'fb2', 'cbz'],
    to: ['pdf', 'docx', 'odt', 'rtf', 'md', 'html', 'txt', 'jpg', 'png'],
  },
};
export const FAMILY_IDS = Object.keys(FAMILIES) as Family[];
export const CONVERTIBLE_EXT = FAMILY_IDS.flatMap((f) => FAMILIES[f].from);

export const familyOf = (ext: string): Family | null => FAMILY_IDS.find((f) => FAMILIES[f].from.includes(ext.toLowerCase())) ?? null;

const ALIAS: Record<string, string> = { jpeg: 'jpg', heif: 'heic', tif: 'tiff', aif: 'aiff', htm: 'html', markdown: 'md' };
/** A file already in the format asked for has nothing to become. */
export const isAlready = (ext: string, to: string) => (ALIAS[ext.toLowerCase()] ?? ext.toLowerCase()) === to;

export interface ConvertChoice {
  kbps: number;
  sameVolume: boolean;
  keepTags: boolean;
  /** 0 keeps the size of the original. */
  lines: number;
  videoQuality: 'small' | 'balanced' | 'high';
  sound: boolean;
  side: number;
  imageQuality: number;
  dpi: number;
  pageSize: 'original' | 'a4' | 'letter';
}
export const FIRST_CHOICE: ConvertChoice = { kbps: 192, sameVolume: false, keepTags: true, lines: 1080, videoQuality: 'balanced', sound: true, side: 0, imageQuality: 82, dpi: 150, pageSize: 'original' };

const VIDEO_MBPS: Record<number, number> = { 540: 1.6, 720: 2.8, 1080: 5.2, 0: 5.2 };
const QUALITY_WEIGHT = { small: 0.6, balanced: 1, high: 1.7 };

/** Order of size, in bytes, of a known example: 3 minutes of sound, 1 minute of video, a 12-megapixel photo, a 10-page letter. */
export function exampleBytes(family: Family, to: string, c: ConvertChoice): number {
  const seconds = family === 'audio' ? 180 : 60;
  if (['mp3', 'm4a', 'opus'].includes(to)) return (c.kbps * 1000 * seconds) / 8;
  if (to === 'wav') return (1411200 * seconds) / 8;
  if (to === 'flac') return (1411200 * 0.62 * seconds) / 8;
  if (to === 'mp4') return ((VIDEO_MBPS[c.lines] * QUALITY_WEIGHT[c.videoQuality] + (c.sound ? 0.16 : 0)) * 1e6 * seconds) / 8;
  if (family === 'doc') {
    if (to === 'jpg' || to === 'png') return 10 * (to === 'png' ? 210e3 : 260e3) * (c.dpi / 150) ** 2;
    return to === 'pdf' ? 180e3 : to === 'docx' || to === 'odt' ? 24e3 : 30e3;
  }
  const pixels = family === 'image' ? 12e6 : 2.07e6;
  const long = family === 'image' ? 4000 : 1920;
  const kept = pixels * (c.side ? Math.min(1, c.side / long) ** 2 : 1);
  if (to === 'png') return kept * 1.7;
  const q = c.imageQuality / 100;
  return kept * (to === 'webp' ? 0.55 : 1) * (0.05 + 0.45 * q ** 3);
}
