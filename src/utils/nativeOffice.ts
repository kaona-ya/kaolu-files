// Faithful Office rendering on the iPhone (KaonaOfficePlugin): the system reader lays the document out
// (tables, columns, alignments, fonts, images) and prints it to an A4 PDF. Elsewhere it is unavailable
// and the caller keeps its own conversion.
import { Capacitor, registerPlugin } from '@capacitor/core';

interface KaonaOfficeNativePlugin {
  isAvailable(): Promise<{ available: boolean }>;
  convertToPdf(options: { name: string; data: string; tableBorders?: boolean[] }): Promise<{ data: string; pages: number }>;
}

const KaonaOfficeNative = registerPlugin<KaonaOfficeNativePlugin>('KaonaOffice');

/** Extensions the native reader is asked for. */
const NATIVE_EXTENSIONS = new Set(['docx']);

export function canConvertOfficeNatively(fileName: string): boolean {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  return (
    NATIVE_EXTENSIONS.has(ext) &&
    Capacitor.getPlatform() === 'ios' &&
    Capacitor.isPluginAvailable('KaonaOffice')
  );
}

/**
 * The PDF bytes, or null when the native reader could not open the document. tableBorders: one flag
 * per table of a Word file (document order), for the borders the reader would drop.
 */
export async function convertOfficeToPdfNatively(file: File, tableBorders: boolean[] = []): Promise<Uint8Array | null> {
  if (!canConvertOfficeNatively(file.name)) return null;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const r = await KaonaOfficeNative.convertToPdf({ name: file.name, data: bytesToBase64(bytes), tableBorders });
    if (!r?.data) return null;
    return base64ToBytes(r.data);
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(out);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
