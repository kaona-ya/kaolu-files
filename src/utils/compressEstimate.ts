// Size expected after compression, shown before the user starts it. Pure functions (no DOM, no
// imports) so they can be tested on their own. A measured value from the native compressor, when
// there is one, replaces these figures.

export type EstimateKind = 'image' | 'video' | 'pdf' | 'audio';
export type EstimatePlatform = 'ios' | 'android' | 'web';

export interface EstimateItem {
  kind: EstimateKind;
  originalBytes: number;
  width: number;
  height: number;
  durationSec?: number;
}

export interface EstimateSettings {
  videoPreset: 'compact' | 'balanced' | 'high';
  preferHevc: boolean;
  imageQuality: number;
  imageMaxDimension: number;
  imageFormat: 'jpeg' | 'heic' | 'webp';
  pdfPreset: 'lossless' | 'balanced' | 'compact' | 'extreme';
  audioPreset: 'compact' | 'balanced' | 'high';
  targetMaxMb: number;
}

export interface SizeEstimate {
  /** Expected output size in bytes. */
  bytes: number;
  /** 'target': the size asked for (the output is searched under it); 'estimate': a forecast. */
  source: 'target' | 'estimate';
  /** With a target: the smallest output the engine can make is likely above it. */
  targetUnlikely?: boolean;
}

/** Can this engine aim at a size for this kind of file? */
export function canTargetSize(kind: EstimateKind, platform: EstimatePlatform): boolean {
  if (platform === 'android') return kind === 'pdf';
  if (platform === 'web') return kind === 'image' || kind === 'video' || kind === 'pdf';
  return true;
}

/** Bitrates of the presets, bit/s: the browser recorder, and Apple's export presets on iPhone. */
export function videoPresetBitrate(
  preset: EstimateSettings['videoPreset'],
  platform: EstimatePlatform,
  hevc: boolean
): number {
  if (platform === 'web') {
    return preset === 'compact' ? 950_000 : preset === 'high' ? 3_200_000 : 1_800_000;
  }
  const h264 = preset === 'compact' ? 1_800_000 : preset === 'high' ? 9_000_000 : 4_500_000;
  return hevc ? Math.round(h264 * 0.6) : h264;
}

export function audioPresetBitrate(preset: EstimateSettings['audioPreset']): number {
  return preset === 'compact' ? 64_000 : preset === 'high' ? 192_000 : 128_000;
}

/** Lowest bitrates the encoders are given (video floor + audio), used to warn about a target. */
const MIN_VIDEO_BPS = 120_000;
const MIN_AUDIO_BPS = 24_000;

/** Output size of an image once its longest side is limited to maxDimension (0 = unchanged). */
export function scaledPixels(width: number, height: number, maxDimension: number): number {
  if (!(width > 0) || !(height > 0)) return 0;
  const longest = Math.max(width, height);
  const scale = maxDimension > 0 && longest > maxDimension ? maxDimension / longest : 1;
  return Math.round(width * scale) * Math.round(height * scale);
}

/** JPEG bits per pixel for photos at a given quality (0..1), interpolated from measured photos. */
export function jpegBitsPerPixel(quality: number): number {
  const table: Array<[number, number]> = [
    [0.15, 0.3],
    [0.3, 0.5],
    [0.5, 0.85],
    [0.72, 1.45],
    [0.85, 2.2],
    [0.92, 3.1],
    [0.95, 3.8],
  ];
  const q = Math.max(table[0][0], Math.min(table[table.length - 1][0], quality));
  for (let i = 1; i < table.length; i++) {
    const [q1, b1] = table[i];
    if (q <= q1) {
      const [q0, b0] = table[i - 1];
      return b0 + ((b1 - b0) * (q - q0)) / (q1 - q0);
    }
  }
  return table[table.length - 1][1];
}

/**
 * The size to show before compressing, or null when no honest figure can be given (a PDF without a
 * target: how much it shrinks depends on what its pages hold).
 */
export function estimateCompressedSize(
  item: EstimateItem,
  settings: EstimateSettings,
  platform: EstimatePlatform
): SizeEstimate | null {
  const original = Math.max(0, item.originalBytes || 0);
  const duration = item.durationSec && item.durationSec > 0 ? item.durationSec : 0;
  const targetBytes = settings.targetMaxMb > 0 ? Math.floor(settings.targetMaxMb * 1024 * 1024) : 0;

  if (targetBytes > 0 && canTargetSize(item.kind, platform)) {
    let unlikely = false;
    if (duration > 0 && (item.kind === 'video' || item.kind === 'audio')) {
      const floorBps = item.kind === 'video' ? MIN_VIDEO_BPS + MIN_AUDIO_BPS : MIN_AUDIO_BPS;
      unlikely = (floorBps * duration) / 8 > targetBytes;
    }
    return { bytes: original > 0 ? Math.min(original, targetBytes) : targetBytes, source: 'target', targetUnlikely: unlikely };
  }

  let bytes = 0;
  switch (item.kind) {
    case 'video': {
      if (!duration) return null;
      const audio = platform === 'web' ? 96_000 : 128_000;
      const v = videoPresetBitrate(settings.videoPreset, platform, settings.preferHevc && platform === 'ios');
      bytes = ((v + audio) * duration) / 8 * 1.01;
      break;
    }
    case 'audio': {
      if (!duration) return null;
      bytes = (audioPresetBitrate(settings.audioPreset) * duration) / 8 * 1.02;
      break;
    }
    case 'image': {
      const px = scaledPixels(item.width, item.height, settings.imageMaxDimension);
      if (!px) return null;
      const factor = settings.imageFormat === 'heic' ? 0.55 : settings.imageFormat === 'webp' ? 0.75 : 1;
      bytes = (px * jpegBitsPerPixel(settings.imageQuality) * factor) / 8;
      break;
    }
    default:
      return null;
  }
  if (original > 0) bytes = Math.min(bytes, original);
  return { bytes: Math.max(1, Math.round(bytes)), source: 'estimate' };
}
