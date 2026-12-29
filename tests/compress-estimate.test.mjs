import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canTargetSize,
  estimateCompressedSize,
  jpegBitsPerPixel,
  scaledPixels,
} from '../src/utils/compressEstimate.ts';

const base = {
  videoPreset: 'balanced',
  preferHevc: false,
  imageQuality: 0.72,
  imageMaxDimension: 1920,
  imageFormat: 'jpeg',
  pdfPreset: 'balanced',
  audioPreset: 'balanced',
  targetMaxMb: 0,
};
const MB = 1024 * 1024;

test('estimation : une taille visée prime quand le moteur sait la viser', () => {
  const video = { kind: 'video', originalBytes: 80 * MB, width: 1920, height: 1080, durationSec: 60 };
  const e = estimateCompressedSize(video, { ...base, targetMaxMb: 10 }, 'ios');
  assert.equal(e.source, 'target');
  assert.equal(e.bytes, 10 * MB);
  assert.equal(e.targetUnlikely, false);
  // Android : la vidéo garde ses préréglages, on prévoit
  assert.equal(estimateCompressedSize(video, { ...base, targetMaxMb: 10 }, 'android').source, 'estimate');
});

test('estimation : une cible impossible pour la durée est signalée', () => {
  const long = { kind: 'video', originalBytes: 900 * MB, width: 1920, height: 1080, durationSec: 600 };
  assert.equal(estimateCompressedSize(long, { ...base, targetMaxMb: 2 }, 'ios').targetUnlikely, true);
});

test('estimation : vidéo et audio suivent le débit et la durée', () => {
  const audio = { kind: 'audio', originalBytes: 50 * MB, width: 0, height: 0, durationSec: 100 };
  const a = estimateCompressedSize(audio, base, 'ios');
  assert.ok(Math.abs(a.bytes - (128_000 * 100) / 8 * 1.02) < 2);
  const video = { kind: 'video', originalBytes: 500 * MB, width: 1920, height: 1080, durationSec: 60 };
  const compact = estimateCompressedSize(video, { ...base, videoPreset: 'compact' }, 'ios').bytes;
  const high = estimateCompressedSize(video, { ...base, videoPreset: 'high' }, 'ios').bytes;
  assert.ok(compact < high);
  assert.ok(estimateCompressedSize(video, { ...base, preferHevc: true }, 'ios').bytes < estimateCompressedSize(video, base, 'ios').bytes);
});

test('estimation : jamais plus que l’original, rien pour un PDF sans cible', () => {
  const small = { kind: 'image', originalBytes: 20_000, width: 4000, height: 3000 };
  assert.equal(estimateCompressedSize(small, base, 'web').bytes, 20_000);
  assert.equal(estimateCompressedSize({ kind: 'pdf', originalBytes: MB, width: 0, height: 0 }, base, 'web'), null);
  assert.equal(canTargetSize('audio', 'web'), false);
  assert.equal(canTargetSize('pdf', 'android'), true);
});

test('estimation : pixels et débit d’une photo', () => {
  assert.equal(scaledPixels(4000, 3000, 1920), 1920 * 1440);
  assert.equal(scaledPixels(800, 600, 1920), 800 * 600);
  assert.ok(jpegBitsPerPixel(0.3) < jpegBitsPerPixel(0.72));
  assert.ok(jpegBitsPerPixel(0.72) < jpegBitsPerPixel(0.92));
});
