// Convert: the options of the page become known ffmpeg arguments, and nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import './helpers/app-loader.mjs';

const { cleanOptions, tunedArgs, presetArgs, buildArgs, targetsFor, PRESETS } = createRequire(import.meta.url)('../electron/convert.cjs');
const { FAMILIES, familyOf, isAlready, exampleBytes, FIRST_CHOICE } = await import('../src/desk/convertPlan.ts');
const { DESK_LANGS, DESK_ROWS } = await import('../src/desk/deskStrings.ts');
const after = (args, flag) => args[args.indexOf(flag) + 1];

test('an option outside the list is ignored, never passed on', () => {
  const none = cleanOptions({ kbps: '192; rm', lines: 9999, side: -1, videoQuality: '-i', imageQuality: 'x' });
  assert.deepEqual([none.kbps, none.lines, none.side, none.videoQuality, none.imageQuality], [null, null, null, null, null]);
  assert.equal(cleanOptions({ imageQuality: 4000 }).imageQuality, 95);
  for (const id of Object.keys(PRESETS)) assert.deepEqual(tunedArgs(id, null, null), presetArgs(id));
});

test('sound: bitrate, volume, tags and cover', () => {
  const mp3 = tunedArgs('mp3', null, { kbps: 256, sameVolume: true }, { kind: 'audio', pixels: 90000 });
  assert.equal(after(mp3, '-b:a'), '256k');
  assert.ok(!mp3.includes('-q:a') && !mp3.includes('-vn') && mp3.includes('attached_pic') && /loudnorm/.test(after(mp3, '-af')));
  assert.ok(tunedArgs('mp3', null, { kbps: 256 }, { kind: 'video', pixels: 90000 }).includes('-vn'), 'the picture of a film is not a cover');
  assert.ok(!tunedArgs('flac', null, { kbps: 128 }, { kind: 'audio' }).includes('-b:a'));
  const bare = buildArgs({ input: 'a.flac', out: 'a.mp3', kind: 'audio', presetList: tunedArgs('mp3', null, { keepTags: false }, { kind: 'audio', pixels: 9 }) });
  assert.deepEqual(bare.filter((a, i) => bare[i - 1] === '-map_metadata'), ['-1']);
});

test('video and pictures: size and quality', () => {
  const mf = tunedArgs('mp4', new Set(['h264_mf', 'aac']), { lines: 720, videoQuality: 'small', sound: false }, { kind: 'video' });
  assert.equal(after(mf, '-quality'), '50');
  assert.ok(mf.includes('-an') && /min\(720/.test(after(mf, '-vf')));
  assert.equal(after(tunedArgs('jpg', null, { imageQuality: 95 }), '-q:v'), '2');
  assert.equal(after(tunedArgs('webp', null, { imageQuality: 40, side: 1280 }), '-quality'), '40');
});

test('the page offers what the converter makes, with a text for each format', () => {
  for (const f of ['audio', 'video', 'image']) for (const ext of FAMILIES[f].from) assert.deepEqual([...FAMILIES[f].to].sort(), targetsFor(ext).sort(), ext);
  assert.equal(familyOf('HEIC'), 'image');
  assert.equal(familyOf('exe'), null);
  assert.ok(isAlready('jpeg', 'jpg') && !isAlready('png', 'jpg'));
  for (const [f, { to }] of Object.entries(FAMILIES))
    for (const t of to) {
      assert.equal(DESK_ROWS[`to.${t}`].split('|').length, DESK_LANGS.length, t);
      assert.ok(exampleBytes(f, t, FIRST_CHOICE) > 0, `${f} ${t}`);
    }
});
