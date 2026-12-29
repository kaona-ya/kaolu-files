// Ce qui accompagne une page caviardée : notes, pièces jointes, numéros, place des mots, calques.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { PDFDict, PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';

const engine = await import('../src/utils/pdfEngine.ts');
const { redactionReport } = await import('../src/utils/redactionReport.ts');
const { fileNameWithout, metadataWithout } = await import('../src/utils/redactedPages.ts');
const { touchedByRedaction } = await import('../src/utils/redactionGeometry.ts');
const { inspectFacturXAndAttachments, embedFacturXAndAttachmentsIntoPdfBytes } = await import('../src/utils/pdfSmartSuite.ts');
const { shownTextContent } = await import('../src/utils/shownPages.ts');
const { createFourUpPdfBytes, createBookletPdfBytes, sanitizeAndRepairPdfBytes } = await import('../src/utils/pdfProTools.ts');

const watermark = { enabled: false, text: '', opacity: 0.2, fontSize: 48, color: '#000000', angle: 0, position: 'diagonal' };
const settings = { format: 'pdf', compressionPreset: 'lossless', imageQuality: 0.92, dpiScale: 2, flattenSignatures: false, pageNumbering: 'none' };
const ZONE = { x: 0.1, y: 0.28, width: 0.6, height: 0.08 };

async function scene(build, zone = ZONE) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = [doc.addPage([400, 500]), doc.addPage([400, 500])];
  await build(doc, pages, font);
  const s = await engine.inspectPdfBytes(await doc.save(), 'document.pdf');
  const zones = zone ? [{ id: 'z', type: 'redact', pageId: s.pages[0].id, ...zone, backgroundColor: '#09090b', text: '' }] : [];
  return { sourceDocs: [s.sourceDoc], pages: s.pages, annotations: zones, metadata: s.metadata, watermark };
}
const compile = (s, more) => engine.exportWorkspaceToPdfBytes({ ...s, exportSettings: settings, ...more });

test('une note touchée par une zone ne montre rien, les autres perdent la valeur couverte', async () => {
  const s = await scene((_, [p1], font) => p1.drawText('Camille Martin', { x: 60, y: 335, size: 12, font }));
  const [p1, p2] = s.pages;
  const under = { id: 'h', type: 'highlight', pageId: p1.id, x: 0.15, y: 0.3, width: 0.2, height: 0.03, snappedText: 'Camille Martin' };
  const other = { id: 'n', type: 'sticky-note', pageId: p2.id, x: 0.15, y: 0.3, width: 0.05, height: 0.05, text: 'Rappeler Camille Martin lundi' };
  s.annotations.push(under, other);
  const report = await redactionReport(s);
  assert.equal(report.note(under, under.snappedText), null);
  assert.equal(report.note(other, other.text), 'Rappeler lundi');
  assert.equal(touchedByRedaction(under, s.annotations), true);
  assert.equal(touchedByRedaction(other, s.annotations), false);
  const none = await redactionReport({ ...s, annotations: [under] });
  assert.equal(none.note(under, under.snappedText), 'Camille Martin');
});

test('les pièces jointes d’origine d’un document caviardé ne sont pas reprises', async () => {
  const xml = '<?xml version="1.0"?><rsm:CrossIndustryInvoice><ram:IBANID>FR7600000000000000000000000</ram:IBANID></rsm:CrossIndustryInvoice>';
  const s = await scene(async (doc, [p1], font) => {
    p1.drawText('FR76 0000 0000 0000 0000 0000 000', { x: 60, y: 335, size: 10, font });
    await doc.attach(new TextEncoder().encode(xml), 'factur-x.xml', { mimeType: 'application/xml' });
  });
  const kept = await inspectFacturXAndAttachments(s.sourceDocs, s.pages, []);
  assert.equal(kept.attachments.length, 1);
  assert.equal(kept.leftOut, 0);
  const res = await inspectFacturXAndAttachments(s.sourceDocs, s.pages, s.annotations);
  assert.deepEqual([res.attachments.length, res.leftOut, res.invoice.rawXml], [0, 1, undefined]);
  assert.notEqual(res.invoice.iban.replace(/\s/g, ''), 'FR7600000000000000000000000');
  const out = await PDFDocument.load(await embedFacturXAndAttachmentsIntoPdfBytes(await compile(s), res.invoice, res.attachments));
  assert.ok(out.getPageCount() === 2);
});

test('un numéro est reconnu quels que soient ses espaces, points et tirets', () => {
  const title = (text, value) => metadataWithout({ title: text }, new Set([value])).title;
  assert.equal(title('Appel 06 12 34 56 78', '0612345678'), 'Appel');
  assert.equal(title('Appel 06.12.34.56.78', '0612345678'), 'Appel');
  assert.equal(title('Appel 0612345678', '06 12 34 56 78'), 'Appel');
  assert.equal(title('RIB FR76 3000 6000 0112 3456 7890 189', 'FR7630006000011234567890189'), 'RIB');
  assert.equal(title('Lot 2026-12', '0612345678'), 'Lot 2026-12');
  assert.equal(title('Facture 106123456789', '0612345678'), 'Facture 106123456789');
  assert.equal(fileNameWithout('Appel_06_12_34_56_78.pdf', new Set(['0612345678'])), 'Appel.pdf');
  assert.equal(fileNameWithout('Appel-06-12-34-56-78.pdf', new Set(['0612345678'])), 'Appel.pdf');
});

test('un mot entre des lettres très étroites et très larges est retiré avec sa zone', async () => {
  for (const [lead, tail] of [['.'.repeat(30) + ' ', ' ' + 'M'.repeat(30)], ['MW'.repeat(14) + ' ', ' ' + 'il'.repeat(20)]]) {
    let [start, end] = [0, 0];
    const s = await scene((_, [p1], font) => {
      p1.drawText(`${lead}SECRET${tail}`, { x: 10, y: 335, size: 9, font });
      start = 10 + font.widthOfTextAtSize(lead, 9);
      end = start + font.widthOfTextAtSize('SECRET', 9);
    }, null);
    const zone = { id: 'z', type: 'redact', pageId: s.pages[0].id, x: (start - 1) / 400, y: 0.3, width: (end - start + 2) / 400, height: 0.04 };
    const page = await (await engine.getPdfjsProxy(s.sourceDocs[0])).getPage(1);
    const text = (await shownTextContent(page, s.pages[0], [zone])).items.map((i) => i.str).join('');
    assert.doesNotMatch(text, /SECRET/, lead);
  }
});

test('l’avis compte aussi les notes, les liens et les surlignages du PDF', async () => {
  const s = await scene((doc, [p1, p2], font) => {
    p1.drawText('Camille Martin', { x: 60, y: 335, size: 12, font });
    const add = (dict) => p2.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Rect: [20, 20, 60, 60], ...dict })));
    add({ Subtype: 'Text', Contents: PDFString.of('Vu avec Camille Martin') });
    add({ Subtype: 'Highlight', Contents: PDFString.of('Camille Martin'), QuadPoints: [20, 60, 60, 60, 20, 20, 60, 20] });
    add({ Subtype: 'Link', A: { S: 'URI', URI: PDFString.of('https://example.com/?nom=Camille%20Martin') } });
    add({ Subtype: 'Text', Contents: PDFString.of('Rien à voir') });
  });
  assert.deepEqual((await redactionReport(s)).visibleElsewhere, [2, 2, 2]);
});

/** Page 2 : un calque masqué rouge et un calque visible bleu. */
const layered = (doc, [p1, p2]) => {
  p1.drawRectangle({ x: 10, y: 10, width: 5, height: 5 });
  const { context } = doc;
  const layer = (title) => context.register(context.obj({ Type: 'OCG', Name: PDFString.of(title) }));
  const [off, on] = [layer('Masqué'), layer('Visible')];
  doc.catalog.set(PDFName.of('OCProperties'), context.obj({ OCGs: [off, on], D: { ON: [on], OFF: [off] } }));
  p2.node.set(PDFName.of('Resources'), context.obj({ Properties: { Off: off, On: on } }));
  const draw = (key, color, y) => `/OC /${key} BDC ${color} rg 50 ${y} 200 80 re f EMC`;
  p2.node.set(PDFName.of('Contents'), context.register(context.stream(`${draw('Off', '1 0 0', 300)} ${draw('On', '0 0 1', 100)}`)));
};
async function colors(bytes, number) {
  const { sourceDoc, pages } = await engine.inspectPdfBytes(bytes, 'x.pdf');
  const canvas = document.createElement('canvas');
  await engine.renderPageToCanvas(sourceDoc, pages[number - 1], canvas, 1, false);
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  let [red, blue] = [0, 0];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 180 && data[i + 2] < 90) red++;
    if (data[i + 2] > 180 && data[i] < 90) blue++;
  }
  return { red, blue };
}

test('un calque masqué reste masqué dans chaque PDF produit', async () => {
  for (const zone of [null, ZONE]) {
    const s = await scene(layered, zone);
    const outputs = {
      pdf: [await compile(s), 2],
      compact: [await compile(s, { exportSettings: { ...settings, compressionPreset: 'compact' } }), 2],
      '2 par feuille': [await compile(s, { postProcess: engine.createTwoUpPdfBytes }), 1],
      '4 par feuille': [await compile(s, { postProcess: createFourUpPdfBytes }), 1],
      livret: [await compile(s, { postProcess: createBookletPdfBytes }), 2],
      nettoyé: [await sanitizeAndRepairPdfBytes(await compile(s)), 2],
    };
    for (const [name, [bytes, page]] of Object.entries(outputs)) {
      const seen = await colors(bytes, page);
      assert.equal(seen.red, 0, name);
      assert.ok(seen.blue > 500, name);
    }
    const doc = await PDFDocument.load(outputs.pdf[0]);
    const properties = doc.catalog.lookup(PDFName.of('OCProperties'), PDFDict);
    assert.equal(properties.lookup(PDFName.of('OCGs')).size(), 2);
  }
});

test('une annotation posée sur une page encadrée sort là où on la voit', async () => {
  const s = await scene(() => {}, null);
  s.pages[0] = { ...s.pages[0], pageDecor: { contentScale: 0.8, backdropStyle: 'warm-cream', textureOverlay: 'none', cornerRadius: 0, shadow: false } };
  s.annotations = [{ id: 'w', type: 'rectangle', pageId: s.pages[0].id, x: 0.2, y: 0.2, width: 0.2, height: 0.1, color: '#ff0000', backgroundColor: '#ff0000', borderColor: '#ff0000', borderWidth: 2 }];
  const { sourceDoc, pages } = await engine.inspectPdfBytes(await compile(s), 'x.pdf');
  const canvas = document.createElement('canvas');
  await engine.renderPageToCanvas(sourceDoc, pages[0], canvas, 1, false);
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  let left = Infinity;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 180 && data[i + 1] < 120 && data[i + 2] < 120) left = Math.min(left, (i / 4) % canvas.width);
  assert.ok(Math.abs(left / canvas.width - 0.2) < 0.02, `bord gauche : ${left / canvas.width}`);
});
