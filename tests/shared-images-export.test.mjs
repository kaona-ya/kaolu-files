// Une image ou une police utilisée par plusieurs pages n'est écrite qu'une fois à l'export.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts } from 'pdf-lib';

const engine = await import('../src/utils/pdfEngine.ts');
const { countDetachedPageObjects } = await import('../src/utils/pdfPageIsolation.ts');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

const watermark = { enabled: false, text: '', opacity: 0.2, fontSize: 48, color: '#000000', angle: 0, position: 'diagonal' };
const settings = { format: 'pdf', compressionPreset: 'lossless', imageQuality: 0.92, dpiScale: 2, flattenSignatures: false, pageNumbering: 'none' };

/** Quatre pages avec le même logo (transparent), un champ répété et un lien vers la page 2. */
async function source() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const canvas = createCanvas(60, 60);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c00000';
  ctx.fillRect(0, 0, 40, 60);
  const logo = await doc.embedPng(canvas.toBuffer('image/png'));
  const f = doc.getForm().createTextField('dossier');
  f.setText('A-12');
  const pages = [0, 1, 2, 3].map(() => doc.addPage([300, 300]));
  pages.forEach((page, i) => {
    page.drawImage(logo, { x: 200, y: 200, width: 60, height: 60 });
    page.drawText(`Page ${i + 1}`, { x: 20, y: 20, size: 12, font });
    f.addToPage(page, { x: 20, y: 100, width: 80, height: 20 });
    page.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9], Dest: [pages[1].ref, 'Fit'] })));
  });
  const s = await engine.inspectPdfBytes(await doc.save(), 'logo.pdf');
  return { sourceDocs: [s.sourceDoc], pages: s.pages, metadata: s.metadata, watermark, exportSettings: settings };
}
const objects = async (bytes) => (await PDFDocument.load(bytes)).context.enumerateIndirectObjects().map(([, o]) => o);
const count = (all, key, value) =>
  all.filter((o) => (o instanceof PDFRawStream ? o.dict : o instanceof PDFDict ? o : null)?.get(PDFName.of(key)) === PDFName.of(value)).length;
async function redOn(bytes, n) {
  const page = await (await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise).getPage(n);
  const ctx = createCanvas(300, 300).getContext('2d');
  await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: 1 }) }).promise;
  const [r, g] = ctx.getImageData(210, 70, 1, 1).data;
  return r > 150 && g < 60;
}

test('sans caviardage : un seul exemplaire, visible sur chaque page', async () => {
  const bytes = await engine.exportWorkspaceToPdfBytes({ ...(await source()), annotations: [] });
  const all = await objects(bytes);
  assert.equal(count(all, 'Subtype', 'Image'), 2, 'le logo et sa transparence');
  assert.equal(count(all, 'BaseFont', 'Helvetica'), 1 + 1, 'police du texte et du champ');
  for (const n of [1, 2, 3, 4]) assert.ok(await redOn(bytes, n), `page ${n}`);
  assert.equal(await countDetachedPageObjects(bytes), 0);
});

test('avec une page caviardée : ni page, ni champ, ni lien ne la rapporte', async () => {
  const s = await source();
  const zone = { id: 'r', type: 'redact', pageId: s.pages[1].id, x: 0.05, y: 0.58, width: 0.35, height: 0.12, backgroundColor: '#000000', text: '' };
  const bytes = await engine.exportWorkspaceToPdfBytes({ ...s, annotations: [zone] });
  const all = await objects(bytes);
  assert.equal(count(all, 'Subtype', 'Image') <= 4, true);
  assert.equal(count(all, 'FT', 'Tx'), 0);
  assert.equal(await countDetachedPageObjects(bytes), 0);
  for (const n of [1, 2, 3, 4]) assert.ok(await redOn(bytes, n), `page ${n}`);
  const doc = await PDFDocument.load(bytes);
  const link = doc.getPage(3).node.Annots().lookup(0, PDFDict);
  assert.equal(link.lookup(PDFName.of('Dest'), PDFArray).get(0), doc.getPage(1).ref);
});
