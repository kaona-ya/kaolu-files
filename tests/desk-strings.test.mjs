// Desktop pages: every text exists in the 15 languages, with the same blanks to fill.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';

const { DESK_LANGS, DESK_ROWS, deskText } = await import('../src/desk/deskStrings.ts');
const blanks = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();

test('no text is missing, empty, or without one of its blanks', () => {
  assert.equal(DESK_LANGS.length, 15);
  const wrong = [];
  for (const [key, row] of Object.entries(DESK_ROWS)) {
    const all = row.split('|');
    if (all.length !== 15) wrong.push(`${key}: ${all.length} languages`);
    all.forEach((text, i) => {
      if (!text.trim() || text !== text.trim()) wrong.push(`${key}.${DESK_LANGS[i]}: empty or loose spaces`);
      if (blanks(text) !== blanks(all[0])) wrong.push(`${key}.${DESK_LANGS[i]}: ${text}`);
    });
  }
  assert.deepEqual(wrong, []);
});

test('a blank is filled, a missing value stays visible', () => {
  assert.equal(deskText('fr', 'saveN', { n: 3 }), 'Enregistrer 3 fichiers');
  assert.match(deskText('en', 'saveN'), /\{n\}/);
});

test('no text of the Send page hides behind another one of the same name', async () => {
  const { SHARE_ROWS } = await import('../src/desk/shareStrings.ts');
  for (const [key, row] of Object.entries(SHARE_ROWS)) assert.equal(DESK_ROWS[key], row, key);
});
