import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PrintScaling } from 'pdf-lib';
import { canPrintPdfDirectly, preparePdfForPrint, printHost, sheetsToPdf } from '../src/utils/directPrint.ts';

const base = {
  host: 'extension',
  colorMode: 'normal',
  twoUp: false,
  marked: false,
  orientation: 'auto',
  naturalOrientation: 'portrait',
};

test('le PDF part tel quel depuis l’extension, le bureau et le téléphone, sans option de recomposition', () => {
  for (const host of ['extension', 'desktop', 'phone']) assert.equal(canPrintPdfDirectly({ ...base, host }), true);
  assert.equal(canPrintPdfDirectly({ ...base, orientation: 'portrait' }), true);
});

test('les options de recomposition et les autres hôtes passent par les images', () => {
  for (const change of [
    { colorMode: 'grayscale' },
    { twoUp: true },
    { marked: true },
    { orientation: 'landscape' },
    { host: 'web' },
  ]) {
    assert.equal(canPrintPdfDirectly({ ...base, ...change }), false, JSON.stringify(change));
  }
});

test('échelle, copies, titre et pages sont conservés dans le PDF imprimé', async () => {
  const source = await PDFDocument.create();
  source.setTitle('Document exemple');
  source.addPage([288, 432]);
  source.addPage([595, 842]);
  const bytes = await source.save();

  const read = async (options) => {
    const pdf = await PDFDocument.load((await preparePdfForPrint(bytes, options)).bytes, { updateMetadata: false });
    const prefs = pdf.catalog.getOrCreateViewerPreferences();
    return { pdf, scaling: prefs.getPrintScaling(), copies: prefs.getNumCopies() };
  };

  const actual = await read({ actualSize: true, copies: 3 });
  assert.equal(actual.scaling, PrintScaling.None);
  assert.equal(actual.copies, 3);
  assert.equal(actual.pdf.getTitle(), 'Document exemple');
  assert.deepEqual(actual.pdf.getPages().map((p) => p.getWidth()), [288, 595]);

  const fitted = await read({ actualSize: false, copies: 500 });
  assert.equal(fitted.scaling, PrintScaling.AppDefault);
  assert.equal(fitted.copies, 99);
});

test('en mode ajusté, chaque page tient entière sur une feuille A4 ou Letter', async () => {
  const source = await PDFDocument.create();
  source.addPage([288, 432]);
  source.addPage([595.28, 841.89]);
  source.addPage([1190, 842]);
  const cropped = source.addPage([700, 900]);
  cropped.setCropBox(100, 200, 300, 400);

  const pdf = await PDFDocument.load(
    (await preparePdfForPrint(await source.save(), { actualSize: false, copies: 1 })).bytes,
    { updateMetadata: false }
  );
  const sizes = pdf.getPages().map((p) =>
    [p.getMediaBox().width, p.getMediaBox().height].map((v) => Number(v.toFixed(2)))
  );
  assert.deepEqual(sizes, [[595.28, 792], [595.28, 792], [792, 595.28], [595.28, 792]]);

  // La page recadrée reste centrée sur la feuille, à la bonne échelle.
  const ratio = Math.min((595.28 - 18) / 300, (792 - 18) / 400);
  const box = pdf.getPage(3).getCropBox();
  assert.ok(Math.abs(box.x + box.width / 2 - 250 * ratio) < 0.01);
  assert.ok(Math.abs(box.y + box.height / 2 - 400 * ratio) < 0.01);
});

test('l’hôte d’impression : bureau, téléphone, extension Chromium, sinon le web', () => {
  const web = { desktop: false, phone: false, protocol: 'https:', pdfViewerEnabled: true };
  assert.equal(printHost(web), 'web');
  assert.equal(printHost({ ...web, desktop: true, protocol: 'file:' }), 'desktop');
  assert.equal(printHost({ ...web, phone: true, protocol: 'capacitor:' }), 'phone');
  assert.equal(printHost({ ...web, protocol: 'chrome-extension:' }), 'extension');
  assert.equal(printHost({ ...web, protocol: 'chrome-extension:', pdfViewerEnabled: false }), 'web');
  assert.equal(printHost({ ...web, protocol: 'moz-extension:' }), 'web');
});

test('des feuilles en images donnent une page A4 chacune, dans le bon sens', async () => {
  const dot = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const size = async (landscape) => {
    const pdf = await PDFDocument.load(await sheetsToPdf([dot, dot], landscape));
    return pdf.getPages().map((p) => [p.getWidth(), p.getHeight()]);
  };
  assert.deepEqual(await size(false), [[595.28, 841.89], [595.28, 841.89]]);
  assert.deepEqual(await size(true), [[841.89, 595.28], [841.89, 595.28]]);
});
