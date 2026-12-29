// Une page sans texte n'est un scan que si elle montre quelque chose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';

const { clearPdfjsCache, getPdfjsProxy } = await import('../src/utils/pdfEngine.ts');
const { detectWorkspaceScannedStatus } = await import('../src/utils/searchableOcrEngine.ts');

const A4 = [595.28, 841.89];
const scanPng = (() => {
  const canvas = createCanvas(300, 424);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f4f1e8';
  ctx.fillRect(0, 0, 300, 424);
  ctx.fillStyle = '#222222';
  for (let y = 40; y < 380; y += 20) ctx.fillRect(40, y, 200, 6);
  return canvas.toBuffer('image/png');
})();
const draw = {
  blank: () => {},
  white: (page) => page.drawRectangle({ x: 0, y: 0, width: A4[0], height: A4[1], color: rgb(1, 1, 1) }),
  scan: async (page, doc) => page.drawImage(await doc.embedPng(scanPng), { x: 0, y: 0, width: A4[0], height: A4[1] }),
  text: async (page, doc) =>
    page.drawText('Une page qui a son propre texte.', { x: 50, y: 700, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) }),
  // Un titre et son filet : le canvas des tests ne dessine pas les polices standard, le filet rend la page visible.
  short: async (page, doc) => {
    page.drawText('Annexe B', { x: 50, y: 700, size: 24, font: await doc.embedFont(StandardFonts.Helvetica) });
    page.drawRectangle({ x: 50, y: 690, width: 200, height: 2, color: rgb(0, 0, 0) });
  },
  stamped: async (page, doc) => {
    await draw.scan(page, doc);
    page.drawText('p. 1', { x: 280, y: 30, size: 10, font: await doc.embedFont(StandardFonts.Helvetica) });
  },
  drawing: (page) => page.drawRectangle({ x: 60, y: 600, width: 200, height: 40, color: rgb(0, 0, 0) }),
};

async function detect(...kinds) {
  const doc = await PDFDocument.create();
  for (const kind of kinds) await draw[kind](doc.addPage(A4), doc);
  const id = kinds.join('-');
  const source = { id, name: 'essai.pdf', bytes: await doc.save(), pageCount: kinds.length };
  const pages = kinds.map((_, i) => ({ id: `p${i}`, sourceDocId: id, sourcePageIndex: i, rotation: 0 }));
  const { isMostlyScanned, scannedPageIndices } = await detectWorkspaceScannedStatus([source], pages);
  clearPdfjsCache();
  return [isMostlyScanned, scannedPageIndices];
}

test('un document vierge n’est pas un scan', async () => {
  assert.deepEqual(await detect('blank'), [false, []]);
  assert.deepEqual(await detect('white', 'blank'), [false, []]);
});

test('une page en image reste un scan, même après une page vierge', async () => {
  assert.deepEqual(await detect('scan'), [true, [0]]);
  assert.deepEqual(await detect('blank', 'scan'), [true, [0, 1]]);
});

test('un document avec du texte n’est pas un scan', async () => {
  assert.deepEqual(await detect('text', 'text', 'scan'), [false, [2]]);
});

test('une page de vrai texte très court n’est pas un scan', async () => {
  assert.deepEqual(await detect('short'), [false, []]);
  assert.deepEqual(await detect('short', 'short', 'blank'), [false, []]);
});

test('une image tamponnée d’un numéro de page reste un scan', async () => {
  assert.deepEqual(await detect('stamped'), [true, [0]]);
});

test('une page dessinée sans aucun texte reste proposée à la lecture', async () => {
  assert.deepEqual(await detect('drawing'), [true, [0]]);
});

test('un long scan numéroté : trois images décodées au plus, aucune gardée', async () => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < 8; i++) await draw.stamped(doc.addPage(A4), doc);
  const source = { id: 'numerote', name: 'essai.pdf', bytes: await doc.save(), pageCount: 8 };
  const pages = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, sourceDocId: 'numerote', sourcePageIndex: i, rotation: 0 }));
  const proxy = await getPdfjsProxy(source);
  const shown = await Promise.all(pages.map((_, i) => proxy.getPage(i + 1)));
  let decoded = 0;
  for (const page of shown) {
    const read = page.getOperatorList.bind(page);
    page.getOperatorList = (...args) => { decoded++; return read(...args); };
  }
  const { scannedPageIndices } = await detectWorkspaceScannedStatus([source], pages);
  assert.deepEqual(scannedPageIndices, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(decoded, 3);
  assert.deepEqual(shown.slice(1).map((page) => [...page.objs].length), [0, 0, 0, 0, 0, 0, 0]);
  clearPdfjsCache();
});
