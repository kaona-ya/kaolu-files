// Une mention posée d'un clic : son cadre est mesuré, aucune lettre ne dépasse dans le PDF.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';

const { annotationFont, measuredTextBox, TEXT_PAD } = await import('../src/utils/textBox.ts');
const { MENTION_STRINGS, doneAtMention } = await import('../src/i18n/mentionStrings.ts');

const page = { id: 'p', sourceDocId: 'd', sourcePageIndex: 0, width: 595, height: 842, rotation: 0 };
const widthOf = (text, style, size) => {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = annotationFont(style, size);
  return ctx.measureText(text).width;
};

async function check(text, on, style, label) {
  const box = await measuredTextBox(text, on, style);
  assert.equal(box.text.replace(/\s/g, ''), text.replace(/\s/g, ''), label);
  assert.ok(box.width <= style.maxWidth + 1e-9, label);
  const [w, h] = on.rotation % 180 ? [on.height, on.width] : [on.width, on.height];
  for (const line of box.text.split('\n')) {
    assert.ok(TEXT_PAD * 2 + widthOf(line, style, style.fontSize) <= box.width * w, `${label} : ${line}`);
  }
  assert.ok(box.text.split('\n').length * style.fontSize * (style.lineHeight ?? 1.24) + TEXT_PAD <= box.height * h, label);
  return box;
}

test('chaque mention tient dans son cadre, dans les 15 langues', async () => {
  for (const [lang, dict] of Object.entries(MENTION_STRINGS)) {
    const mentions = [dict.approved, dict.agreed, dict.certified, doneAtMention(lang, 'Saint-Germain-en-Laye', '22/12/2026')];
    for (const text of mentions) {
      await check(text, page, { fontSize: 11.5, maxWidth: 0.9 }, lang);
      await check(text, { ...page, width: 298, height: 420 }, { fontSize: 11.5, maxWidth: 0.9 }, `${lang}, petite page`);
      await check(text, { ...page, rotation: 90 }, { fontSize: 11.5, maxWidth: 0.9 }, `${lang}, page tournée`);
    }
    await check(`${dict.approved} — ${dict.agreed}\n${mentions[4]}`, page, { fontSize: 10.5, lineHeight: 1.28, maxWidth: 0.44 }, `${lang}, parapheur`);
  }
});

test('une mention courte reste sur une ligne, une longue passe à la suivante', async () => {
  const style = { fontSize: 11.5, maxWidth: 0.9 };
  assert.equal((await check('Lu et approuvé', page, style, 'courte')).text, 'Lu et approuvé');
  assert.ok((await check('Une mention écrite par la personne. '.repeat(8).trim(), page, style, 'longue')).text.includes('\n'));
});

test('le PDF écrit avec la police qui a servi à mesurer', () => {
  assert.match(readFileSync(new URL('../src/utils/pdfEngine.ts', import.meta.url), 'utf8'), /ctx\.font = annotationFont\(ann, fSize\);/);
});
