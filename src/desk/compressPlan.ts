import type { MediaCompressorSettings } from '../utils/mediaCompressor';

export type Quality = 'highest' | 'balanced' | 'compact' | 'smallest';
export type CompressChoice = Pick<MediaCompressorSettings, 'imageQuality' | 'imageMaxDimension' | 'pdfPreset' | 'videoPreset'>;

/** The four weights; "By type" then changes one value at a time. */
export const QUALITIES: Record<Quality, CompressChoice> = {
  highest: { imageQuality: 0.92, imageMaxDimension: 0, pdfPreset: 'lossless', videoPreset: 'high' },
  balanced: { imageQuality: 0.72, imageMaxDimension: 1920, pdfPreset: 'balanced', videoPreset: 'balanced' },
  compact: { imageQuality: 0.58, imageMaxDimension: 1920, pdfPreset: 'compact', videoPreset: 'balanced' },
  smallest: { imageQuality: 0.45, imageMaxDimension: 1280, pdfPreset: 'extreme', videoPreset: 'compact' },
};

/** The weight these settings are, or none when a value was changed by hand. */
export function qualityOf(s: CompressChoice): Quality | null {
  const keys = Object.keys(QUALITIES.balanced) as Array<keyof CompressChoice>;
  return (Object.keys(QUALITIES) as Quality[]).find((q) => keys.every((k) => QUALITIES[q][k] === s[k])) ?? null;
}

export const PDF_DPI: Record<MediaCompressorSettings['pdfPreset'], number> = { lossless: 0, balanced: 150, compact: 120, extreme: 90 };
export const VIDEO_LINES: Record<MediaCompressorSettings['videoPreset'], number> = { high: 1080, balanced: 720, compact: 540 };
