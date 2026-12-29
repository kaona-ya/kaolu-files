// Caviarder de nouveau une page d'une copie rouverte : la page écrite cache les anciennes zones et
// les nouvelles, et le contrôle final refuse toujours un contenu recouvert resté dans le fichier.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from 'pdf-lib';

const { inspectPdfBytes, exportWorkspaceToPdfBytes, renderPageToCanvas } = await import('../src/utils/pdfEngine.ts');
const { assertCoveredAbsent } = await import('../src/utils/redactedPages.ts');

const FIRST = { x: 0.1, y: 0.3, width: 0.3, height: 0.1 };
const PLACES = {
  'à côté': { x: 0.1, y: 0.6, width: 0.3, height: 0.1 },
  'par-dessus': FIRST,
  'plus petite, dedans': { x: 0.2, y: 0.33, width: 0.1, height: 0.04 },
  'à cheval': { x: 0.3, y: 0.35, width: 0.3, height: 0.1 },
};
const zone = (page, spot) => ({ id: `z${Math.random()}`, pageId: page.id, type: 'redact', backgroundColor: '#09090b', text: '', ...spot });

async function letter() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of ['Camille Martin', 'Texte public']) {
    const page = doc.addPage([400, 500]);
    for (const y of [325, 175]) page.drawText(text, { x: 45, y, size: 14, font });
  }
  return doc.save();
}
/** Des pages en images, écrites par la même bibliothèque que l'appli. */
async function scan() {
  const doc = await PDFDocument.create();
  for (const shift of [0, 40]) {
    const canvas = createCanvas(400, 500);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 400, 500);
    ctx.fillStyle = '#c00';
    for (const y of [165, 315]) ctx.fillRect(50 + shift, y, 90, 20);
    doc.addPage([400, 500]).drawImage(await doc.embedJpg(canvas.toBuffer('image/jpeg')), { x: 0, y: 0, width: 400, height: 500 });
  }
  return doc.save();
}
const open = async (bytes) => {
  const { sourceDoc, pages, metadata } = await inspectPdfBytes(bytes, 'copie.pdf');
  return { sourceDocs: [sourceDoc], pages, metadata, annotations: [] };
};
const write = (work) => exportWorkspaceToPdfBytes({ ...work, watermark: { enabled: false } });
async function redact(bytes, spot, rotation = 0) {
  const work = await open(bytes);
  work.pages[0] = { ...work.pages[0], rotation };
  work.annotations = [zone(work.pages[0], spot)];
  return write(work);
}
async function picture(bytes) {
  const { sourceDocs, pages } = await open(bytes);
  const canvas = document.createElement('canvas');
  await renderPageToCanvas(sourceDocs[0], pages[0], canvas, 1, false);
  return canvas;
}
/** Vrai si tout l'intérieur de la zone est noir sur la page écrite. */
function isBlack(canvas, { x, y, width, height }) {
  const [w, h] = [canvas.width, canvas.height];
  const { data } = canvas.getContext('2d').getImageData(Math.round(x * w) + 3, Math.round(y * h) + 3, Math.round(width * w) - 6, Math.round(height * h) - 6);
  for (let i = 0; i < data.length; i += 4) if (data[i] > 60 || data[i + 1] > 60 || data[i + 2] > 60) return false;
  return true;
}
/** Un quart de tour dans le sens des aiguilles : où se retrouve une zone de la page droite. */
const turned = ({ x, y, width, height }) => ({ x: 1 - y - height, y: x, width: height, height: width });

for (const [kind, original] of [['texte', letter], ['scan', scan]]) {
  for (const [place, spot] of Object.entries(PLACES)) {
    test(`${kind}, zone ${place} : l’ancienne et la nouvelle restent cachées`, async () => {
      const copy = await redact(await original(), FIRST);
      assert.equal(isBlack(await picture(copy), FIRST), true, 'première écriture');
      let again = copy;
      for (let turn = 0; turn < 6; turn++) again = await redact(again, spot);
      const canvas = await picture(again);
      assert.equal(isBlack(canvas, FIRST), true, 'ancienne zone');
      assert.equal(isBlack(canvas, spot), true, 'nouvelle zone');
      assert.equal(isBlack(canvas, { x: 0.6, y: 0.8, width: 0.3, height: 0.1 }), false, 'le reste se lit');
      const { pages } = await open(again);
      assert.equal(pages.length, 2);
    });
  }

  test(`${kind}, page tournée : l’ancienne et la nouvelle restent cachées`, async () => {
    const copy = await redact(await original(), FIRST);
    const spot = { x: 0.1, y: 0.6, width: 0.2, height: 0.2 };
    const canvas = await picture(await redact(copy, spot, 90));
    assert.ok(canvas.width > canvas.height, 'la page est écrite tournée');
    assert.equal(isBlack(canvas, turned(FIRST)), true, 'ancienne zone');
    assert.equal(isBlack(canvas, spot), true, 'nouvelle zone, posée sur la page affichée');
  });
}

const streams = async (bytes) => {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return doc.context.enumerateIndirectObjects().flatMap(([, o]) => (o instanceof PDFRawStream ? [o.contents] : []));
};
const covering = (drawings) => ({ values: new Set(), fields: new Map(), otherFields: new Set(), drawings });

test('le contrôle final refuse toujours l’image ou le tracé de la page de départ', async () => {
  for (const original of [await scan(), await redact(await letter(), FIRST)]) {
    const [first] = (await PDFDocument.load(original)).getPages();
    const page = first.node.Contents();
    const drawn = page.contents ?? page.lookup(0).contents;
    const image = (await streams(original)).find((c) => c[0] === 0xff && c[1] === 0xd8);
    assert.ok(drawn && image);
    for (const contents of [drawn, image]) {
      await assert.rejects(assertCoveredAbsent(original, covering([contents])), /a covered drawing remains/);
    }
    // Le même contenu recopié dans un autre fichier est reconnu aussi.
    const other = await PDFDocument.create();
    other.addPage();
    other.context.register(other.context.stream(image));
    await assert.rejects(assertCoveredAbsent(await other.save(), covering([image])), /a covered drawing remains/);
  }
});

test('ni l’image ni le tracé de la page rouverte ne passent dans la nouvelle copie', async () => {
  const copy = await redact(await scan(), FIRST);
  const doc = await PDFDocument.load(copy);
  const page = doc.getPage(0).node;
  const own = [...page.Resources().lookup(PDFName.of('XObject')).values()].map((ref) => doc.context.lookup(ref).contents);
  assert.equal(own.length, 1);
  const again = await streams(await redact(copy, PLACES['à côté']));
  for (const old of own) assert.equal(again.some((c) => Buffer.compare(Buffer.from(c), Buffer.from(old)) === 0), false);
});
