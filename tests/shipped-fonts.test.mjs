// The writing fonts shipped with the app: every declared file is there, and holds the letters it is declared for.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fontkit from '@pdf-lib/fontkit';

const css = fs.readFileSync(new URL('../src/fonts.css', import.meta.url), 'utf8');
const folder = new URL('../public/fonts/', import.meta.url);

const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) => {
  const value = (name) => body.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
  return {
    family: value('font-family').replace(/'/g, ''),
    style: value('font-style'),
    weight: value('font-weight'),
    file: body.match(/url\('\/fonts\/([^']+)'\)/)[1],
    range: value('unicode-range'),
  };
});

/** True when the browser would look for this character in this face. */
const covers = (face, char) => {
  if (!face.range) return true;
  const code = char.codePointAt(0);
  return face.range.split(',').some((part) => {
    const [from, to = from] = part.trim().slice(2).split('-').map((hex) => parseInt(hex, 16));
    return code >= from && code <= to;
  });
};

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789éèêàçùôïÉÀÇñöüß'];
const variants = Map.groupBy(faces, (face) => `${face.family} ${face.style} ${face.weight}`);

test('each font file is declared once, and each declared file is shipped', () => {
  const declared = faces.map((face) => face.file);
  assert.equal(new Set(declared).size, declared.length);
  assert.deepEqual([...declared].sort(), fs.readdirSync(folder).sort());
});

for (const [name, parts] of variants) {
  test(`${name} writes a name in full`, () => {
    const opened = parts.map((face) => ({ face, font: fontkit.create(fs.readFileSync(new URL(face.file, folder))) }));
    const missing = LETTERS.filter((char) => !opened.some(({ face, font }) => covers(face, char) && font.hasGlyphForCodePoint(char.codePointAt(0))));
    assert.deepEqual(missing, []);
  });
}
