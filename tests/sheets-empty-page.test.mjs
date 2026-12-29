// Plusieurs pages par feuille : une page blanche, sans aucun contenu, garde sa place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName } from 'pdf-lib';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';

const { createTwoUpPdfBytes, createBlankPagePdfBytes } = await import('../src/utils/pdfEngine.ts');
const { createFourUpPdfBytes, createBookletPdfBytes } = await import('../src/utils/pdfProTools.ts');

async function withEmptyPages() {
  const doc = await PDFDocument.create();
  doc.addPage([300, 400]).drawRectangle({ x: 10, y: 10, width: 50, height: 50 });
  doc.addPage([300, 400]);
  doc.addPage([300, 400]).drawRectangle({ x: 10, y: 10, width: 50, height: 50 });
  doc.addPage([300, 400]).node.set(PDFName.of('Contents'), doc.context.obj([]));
  return doc.save();
}

const drawn = (page) => page.node.Resources().lookup(PDFName.of('XObject')).keys().length;

for (const [label, make, sheets, perSheet] of [
  ['2 pages par feuille', createTwoUpPdfBytes, 2, 2],
  ['4 pages par feuille', createFourUpPdfBytes, 1, 4],
  ['livret', createBookletPdfBytes, 2, 2],
]) {
  test(`${label} : les pages blanches gardent leur place`, async () => {
    const out = await PDFDocument.load(await make(await withEmptyPages()));
    assert.equal(out.getPageCount(), sheets);
    for (const page of out.getPages()) assert.equal(drawn(page), perSheet);
  });
}

test('un document fait seulement d’une page blanche s’exporte aussi', async () => {
  const out = await PDFDocument.load(await createTwoUpPdfBytes(await createBlankPagePdfBytes()));
  assert.equal(out.getPageCount(), 1);
});
