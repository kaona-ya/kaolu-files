// Les champs de formulaire et les zones de texte d'une page, dans « Trouver et caviarder » et dans le fichier écrit.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { PDFDocument, PDFString, StandardFonts } from 'pdf-lib';

const { inspectPdfBytes } = await import('../src/utils/pdfEngine.ts');
const { scanWorkspaceForAutoRedaction, buildRedactionAnnotations, compileDestructivelyRedactedPdfBytes } = await import('../src/utils/smartAutoRedactEngine.ts');
const { redactionReport } = await import('../src/utils/redactionReport.ts');
const { rememberTypedValue, forgetTypedValues } = await import('../src/utils/typedFormValues.ts');
const pdfjs = await import('pdfjs-dist');

const EMAIL = 'lea.moulin@exemple-invente.fr';
const PHONE = '06 12 34 56 78';

async function workspace(build) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('Une ligne ordinaire du document', { x: 60, y: 780, size: 11, font });
  build(doc, page, font);
  const { sourceDoc, pages, metadata } = await inspectPdfBytes(await doc.save(), 'essai.pdf');
  return { sourceDocs: [sourceDoc], pages, metadata, sourceDoc };
}
const field = (doc, page, name, value, y, multiline = false) => {
  const f = doc.getForm().createTextField(name);
  if (multiline) f.enableMultiline();
  if (value) f.setText(value);
  f.addToPage(page, { x: 60, y, width: 260, height: multiline ? 60 : 20 });
};
const freeText = (doc, page, text, y, flags = 4) =>
  page.node.addAnnot(
    doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'FreeText', Rect: [60, y, 320, y + 20], F: flags, DA: PDFString.of('/Helv 11 Tf 0 g'), Contents: PDFString.of(text) }))
  );
const scan = ({ pages, sourceDoc }, customTermsRaw = '') =>
  scanWorkspaceForAutoRedaction({ pages, sourceDocsMap: new Map([[sourceDoc.id, sourceDoc]]), customTermsRaw });
const covers = (zone, y, height = 20) =>
  zone.x <= 60 / 595 + 1e-6 && zone.x + zone.width >= 320 / 595 - 1e-6 && zone.y <= 1 - (y + height) / 842 + 1e-6 && zone.y + zone.height >= 1 - y / 842 - 1e-6;

async function written(work, candidates) {
  const bytes = await compileDestructivelyRedactedPdfBytes({
    sourceDocs: work.sourceDocs, pages: work.pages, existingAnnotations: [], newRedactionsByPage: buildRedactionAnnotations(candidates, 'solid-black'),
    watermark: { enabled: false, text: '', color: '#000000', opacity: 0.1, fontSize: 10, angle: 0, position: 'diagonal' }, metadata: work.metadata,
  });
  const page = await (await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise).getPage(1);
  return JSON.stringify([(await page.getTextContent()).items.map((i) => i.str), await page.getAnnotations()]);
}

test('les valeurs d’un champ et d’une zone de texte sont trouvées, couvertes et absentes du fichier écrit', async () => {
  const work = await workspace((doc, page) => {
    field(doc, page, 'courriel', EMAIL, 700);
    field(doc, page, 'notes', `Appeler le ${PHONE}\nou le Dr Paul Tavernier`, 600, true);
    freeText(doc, page, `Joindre ${EMAIL}`, 500);
  });
  const { candidates, unreadablePages } = await scan(work);
  assert.deepEqual(unreadablePages, []);
  for (const [value, y, height] of [[EMAIL, 700, 20], [PHONE, 600, 60], ['Dr Paul Tavernier', 600, 60], [EMAIL, 500, 20]]) {
    assert.ok(candidates.some((c) => c.matchedText === value && covers(c, y, height)), `${value} : ${JSON.stringify(candidates.map((c) => c.matchedText))}`);
  }
  assert.doesNotMatch(await written(work, candidates), /moulin|12 34 56|Tavernier/);
});

test('un mot-clé et une valeur coupée entre deux lignes sont trouvés dans un champ', async () => {
  const work = await workspace((doc, page) => field(doc, page, 'notes', 'Projet Aubépine, compte FR76 3000 6000\n0112 3456 7890 189 merci', 600, true));
  const texts = (await scan(work, 'aubépine')).candidates.map((c) => [c.category, c.matchedText]);
  assert.ok(texts.some(([kind, text]) => kind === 'custom' && text === 'Aubépine'));
  assert.ok(texts.some(([kind, text]) => kind === 'banking' && text === 'FR76 3000 6000 0112 3456 7890 189'), JSON.stringify(texts));
});

test('la valeur saisie dans l’application est cherchée à la place de celle du fichier', async () => {
  const work = await workspace((doc, page) => field(doc, page, 'courriel', 'a@exemple.fr', 700));
  rememberTypedValue(work.sourceDoc.id, 'courriel', EMAIL);
  try {
    assert.deepEqual((await scan(work)).candidates.map((c) => c.matchedText), [EMAIL]);
  } finally {
    forgetTypedValues(work.sourceDoc.id);
  }
});

test('une zone de texte masquée n’est pas proposée', async () => {
  const work = await workspace((doc, page) => freeText(doc, page, EMAIL, 500, 2));
  assert.deepEqual((await scan(work)).candidates, []);
});

test('une valeur couverte dans la page et visible dans une zone de texte de la même page est signalée avec son numéro', async () => {
  const work = await workspace((doc, page, font) => {
    page.drawText(`Contact ${EMAIL}`, { x: 60, y: 650, size: 11, font });
    freeText(doc, page, `Joindre ${EMAIL}`, 500);
  });
  const { candidates } = await scan(work);
  const zones = (list) => Object.values(buildRedactionAnnotations(list, 'solid-black')).flat();
  const inText = candidates.filter((c) => !covers(c, 500));
  assert.equal(inText.length, 1);
  assert.deepEqual((await redactionReport({ ...work, annotations: zones(inText) })).visibleElsewhere, [1]);
  // À l'inverse, la zone de texte est couverte et l'adresse se lit encore dans la page.
  const report = await redactionReport({ ...work, annotations: zones(candidates.filter((c) => covers(c, 500))) });
  assert.deepEqual(report.visibleElsewhere, [1]);
  assert.equal(report.title(`Note ${EMAIL}`), 'Note');
  assert.deepEqual((await redactionReport({ ...work, annotations: zones(candidates) })).visibleElsewhere, []);
});
