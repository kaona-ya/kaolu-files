// Files sent far away: hidden data really gone from photos, and a size shared fairly.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';

const { shareOut, withoutPhotoData } = await import('../src/utils/shareReady.ts');
const text = (s) => [...Buffer.from(s, 'latin1')];
const has = (bytes, s) => Buffer.from(bytes).includes(Buffer.from(s, 'latin1'));
const part = (mark, body) => [0xff, mark, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const exif = (turn, secret) => [...text('Exif\0\0II'), 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, turn, 0, 0, 0, 0, 0, 0, 0, ...text(secret)];
const picture = [0x11, 0xff, 0x00, 0x22, 0xff, 0xd0, 0x33];
const jpeg = (...parts) => Uint8Array.from([0xff, 0xd8, ...parts.flat(), ...part(0xda, [1, 1, 0, 0, 63, 0]), ...picture, 0xff, 0xd9, ...text('GLUED AFTER')]);

test('a photo loses its place, comment and what is glued after, not its picture', () => {
  const out = withoutPhotoData(jpeg(part(0xe0, text('JFIF\0')), part(0xe1, exif(1, 'GPS 48.1')), part(0xe1, text('http://ns.adobe.com/xap AUTHOR')), part(0xe2, text('ICC_PROFILE\0colours')), part(0xe2, text('MPF\0OTHER')), part(0xed, text('CITY')), part(0xfe, text('COMMENT')), part(0xdb, [1, 2, 3])));
  for (const gone of ['GPS', 'AUTHOR', 'OTHER', 'CITY', 'COMMENT', 'GLUED', 'Exif']) assert.ok(!has(out, gone), gone);
  for (const kept of ['JFIF', 'ICC_PROFILE', '\xff\xdb', Buffer.from(picture).toString('latin1')]) assert.ok(has(out, kept));
  assert.deepEqual([...out.slice(-2)], [0xff, 0xd9]);
});

test('a photo taken sideways stays the right way up', () => {
  const out = withoutPhotoData(jpeg(part(0xe1, exif(6, 'GPS'))));
  assert.ok(!has(out, 'GPS'));
  assert.deepEqual([...out.slice(0, 4)], [0xff, 0xd8, 0xff, 0xe1]);
  const again = withoutPhotoData(out);
  assert.deepEqual([...again], [...out], 'nothing more to remove');
  assert.equal(out[2 + 4 + 6 + 8 + 2 + 9], 6);
});

test('a PNG loses its texts, and an unknown or cut file is refused', () => {
  const chunk = (kind, body) => [0, 0, 0, body.length, ...text(kind), ...body, 9, 9, 9, 9];
  const png = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, ...chunk('IHDR', [1]), ...chunk('tEXt', text('AUTHOR')), ...chunk('eXIf', text('GPS')), ...chunk('IDAT', [5, 6]), ...chunk('IEND', [])];
  const out = withoutPhotoData(Uint8Array.from([...png, ...text('GLUED')]));
  for (const gone of ['AUTHOR', 'GPS', 'GLUED']) assert.ok(!has(out, gone));
  assert.ok(has(out, 'IHDR') && has(out, 'IDAT') && has(out, 'IEND'));
  assert.equal(withoutPhotoData(Uint8Array.from(png.slice(0, -4))), null);
  assert.equal(withoutPhotoData(jpeg().slice(0, 14)), null);
  assert.equal(withoutPhotoData(Uint8Array.from(text('RIFF....WEBP'))), null);
});

test('small files keep their size, big ones split what is left', () => {
  assert.deepEqual(shareOut([1, 50, 100], 41), [1, 20, 20]);
  assert.deepEqual(shareOut([5, 5], 100), [5, 5]);
  assert.deepEqual(shareOut([], 10), []);
});
