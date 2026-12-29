// « Trouver et caviarder » sur un vrai PDF : ce qui est trouvé, ce qui sort du fichier, et les pages sans texte.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib';

const { inspectPdfBytes, getPdfjsProxy } = await import('../src/utils/pdfEngine.ts');
const { scanWorkspaceForAutoRedaction, buildRedactionAnnotations, compileDestructivelyRedactedPdfBytes } = await import('../src/utils/smartAutoRedactEngine.ts');
const { letterCover } = await import('../src/utils/letterPlaces.ts');
const { PLAIN_FACTS } = await import('../src/i18n/plainFactStrings.ts');
const { MENTION_STRINGS } = await import('../src/i18n/mentionStrings.ts');
const pdfjs = await import('pdfjs-dist');

const LINES = [
  'Montant du salaire : 2 450,00 €',
  'Carte 4970101234567890 et SIRET 12345678900012',
  'Compte fr76 3000 6000 0112 3456 7890 189',
  'Suite du compte FR76 3000 6000 0112',
  '3456 7890 189 fin du compte',
  'Portable +33 (0)6 12 34 56 78',
];

async function build() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  LINES.forEach((line, i) => page.drawText(line, { x: 60, y: 760 - i * 18, size: 11, font }));
  // Deux colonnes : la suite est dessous, pas à droite.
  page.drawText('SIRET 123 456', { x: 60, y: 500, size: 11, font });
  page.drawText('Colonne de droite', { x: 330, y: 500, size: 11, font });
  page.drawText('789 00012', { x: 60, y: 485, size: 11, font });
  const canvas = createCanvas(200, 280);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 200, 280);
  ctx.fillStyle = '#000';
  ctx.fillRect(30, 80, 90, 8);
  const scan = doc.addPage([595, 842]);
  scan.drawImage(await doc.embedPng(canvas.toBuffer('image/png')), { x: 0, y: 0, width: 595, height: 842 });
  scan.drawText('Page 2', { x: 280, y: 20, size: 9, font });
  const { sourceDoc, pages, metadata } = await inspectPdfBytes(await doc.save(), 'essai.pdf');
  return { sourceDocs: [sourceDoc], pages, metadata, scan: () => scanWorkspaceForAutoRedaction({ pages, sourceDocsMap: new Map([[sourceDoc.id, sourceDoc]]), customTermsRaw: '' }) };
}

test('les données trouvées sortent du fichier, et la page sans texte est nommée', async () => {
  const work = await build();
  const { candidates, unreadablePages } = await work.scan();
  assert.deepEqual(unreadablePages, [2]);
  const texts = candidates.map((c) => c.matchedText);
  for (const value of ['2 450,00 €', '4970101234567890', '12345678900012', 'fr76 3000 6000 0112 3456 7890 189', '+33 (0)6 12 34 56 78']) assert.ok(texts.includes(value), `${value} : ${JSON.stringify(texts)}`);
  for (const value of ['FR76 3000 6000 0112 3456 7890 189', 'SIRET 123 456 789 00012'.slice(6)]) {
    const halves = candidates.filter((c) => c.matchedText === value && c.splitId);
    assert.equal(halves.length, 2, value);
    assert.equal(halves[0].splitId, halves[1].splitId);
    assert.notEqual(halves[0].y, halves[1].y);
  }
  const bytes = await compileDestructivelyRedactedPdfBytes({
    sourceDocs: work.sourceDocs, pages: work.pages, existingAnnotations: [], newRedactionsByPage: buildRedactionAnnotations(candidates, 'solid-black'),
    watermark: { enabled: false, text: '', color: '#000000', opacity: 0.1, fontSize: 10, angle: 0, position: 'diagonal' }, metadata: work.metadata,
  });
  const out = await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise;
  assert.equal(out.numPages, 2);
  assert.equal((await (await out.getPage(1)).getTextContent()).items.length, 0);
});

const DATA = ['06 12 34 56 78', '1 85 05 78 006 084 36', 'FR76 3000 6000 0112 3456 7890 189', 'Monsieur Camille Martin', '4970 1012 3456 7890'];
const [LEFT, BOTTOM, SIZE] = [40, 60, 11];

/** Une page où chaque donnée est au début, au milieu et à la fin d'une ligne, et la place de ses lettres en points. */
async function placedData(fontName, turned = 0) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(fontName);
  const page = doc.addPage([595, 842]);
  const places = [];
  const lines = DATA.flatMap((value) => [['', value, ' MMMM fin'], ['illisible iiiii lllll ', value, ' fin'], ['WWWWW MMMMM illisible iiiii lllll ', value, '']]);
  lines.forEach(([before, value, after], i) => {
    const y = BOTTOM + i * 40;
    page.drawText(before + value + after, { x: LEFT, y, size: SIZE, font });
    const x = LEFT + font.widthOfTextAtSize(before, SIZE);
    places.push({ value, x0: x, x1: x + font.widthOfTextAtSize(value, SIZE), y0: y - 0.21 * SIZE, y1: y + 0.72 * SIZE });
  });
  page.setRotation(degrees(turned));
  const { sourceDoc, pages } = await inspectPdfBytes(await doc.save(), 'essai.pdf');
  return { sourceDoc, page: pages[0], places };
}
const find = ({ sourceDoc, page }, customTermsRaw = '') =>
  scanWorkspaceForAutoRedaction({ pages: [page], sourceDocsMap: new Map([[sourceDoc.id, sourceDoc]]), customTermsRaw });

/** Un rectangle de la page, en points, là où il se voit une fois la page tournée de `quarters`. */
function seenAt({ x0, x1, y0, y1 }, quarters) {
  const corners = [[x0 / 595, 1 - y1 / 842], [x1 / 595, 1 - y0 / 842]];
  for (let i = 0; i < quarters; i++) corners.forEach((p) => p.splice(0, 2, 1 - p[1], p[0]));
  const [[ax, ay], [bx, by]] = corners;
  return { left: Math.min(ax, bx), right: Math.max(ax, bx), top: Math.min(ay, by), bottom: Math.max(ay, by) };
}

const covers = (zone, { left, right, top, bottom }) =>
  zone.x <= left && zone.x + zone.width >= right && zone.y <= top && zone.y + zone.height >= bottom;

for (const fontName of [StandardFonts.Helvetica, StandardFonts.TimesRoman, StandardFonts.TimesRomanItalic, StandardFonts.Courier]) {
  // Tournée dans l'application, puis dans le fichier lui-même.
  for (const [rotation, turned] of [[0, 0], [90, 0], [0, 90], [180, 0], [180, 90]]) {
    test(`${fontName}, page tournée de ${rotation}° et ${turned}° : chaque zone couvre toutes les lettres trouvées`, async () => {
      const work = await placedData(fontName, turned);
      work.page = { ...work.page, rotation };
      const { candidates } = await find(work);
      for (const place of work.places) {
        const seen = seenAt(place, (rotation + turned) / 90);
        assert.ok(candidates.some((zone) => covers(zone, seen)), `${place.value} à ${Math.round(place.x0)} pt`);
      }
      // Pas plus que quelques points de chaque côté : les mots voisins restent lisibles.
      const wide = Math.max(...candidates.map((z) => Math.max(z.width, z.height)));
      const longest = Math.max(...work.places.map((p) => seenAt(p, (rotation + turned) / 90)).map((s) => Math.max(s.right - s.left, s.bottom - s.top)));
      assert.ok(wide < longest + 0.02, `${wide} pour ${longest}`);
    });
  }
}

/** Une page écrite opérateur par opérateur, avec la police Times. */
async function rawPage(content) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const page = doc.addPage([595, 842]);
  page.node.setFontDictionary(PDFName.of('F'), font.ref);
  page.node.addContentStream(doc.context.register(doc.context.stream(content)));
  const { sourceDoc, pages } = await inspectPdfBytes(await doc.save(), 'essai.pdf');
  return { sourceDoc, page: pages[0], font };
}

test('espacements, crénage, étirement, exposant, échelle et corps négatif : la zone suit les lettres dessinées', async () => {
  const work = await rawPage(`q 1.2 0 0 1.2 10 -80 cm
    BT /F 11 Tf 0.6 Tc 3 Tw 80 Tz 4 Ts 14 TL 40 714 Td T* [(Tel iiiii) -900 ( ) 400 (06 12 ) 250 (34) -700 ( 56 78) 90 ( fin)] TJ ET Q
    BT /F -11 Tf 1 0 0 1 500 300 Tm (Tel 07 11 22 33 44 fin) Tj ET`);
  const wide = (text) => work.font.widthOfTextAtSize(text, 11);
  const run = (text) => (wide(text) + 0.6 * text.length + 3 * (text.split(' ').length - 1)) * 0.8;
  const gap = (n) => (-n / 1000) * 11 * 0.8;
  const x0 = 40 + run('Tel iiiii') + gap(-900) + run(' ') + gap(400);
  const x1 = x0 + run('06 12 ') + gap(250) + run('34') + gap(-700) + run(' 56 78') - 0.6 * 0.8;
  const place = { x0: 10 + 1.2 * x0, x1: 10 + 1.2 * x1, y0: -80 + 1.2 * (704 - 0.01 * 11), y1: -80 + 1.2 * (704 + 0.67 * 11) };
  const { candidates } = await find(work);
  assert.deepEqual(candidates.map((c) => c.matchedText), ['06 12 34 56 78', '07 11 22 33 44']);
  assert.ok(covers(candidates[0], seenAt(place, 0)));
  assert.ok(candidates[0].width < (place.x1 - place.x0) / 595 + 0.012);
  // Un corps négatif écrit de droite à gauche, la tête en bas.
  const right = 500 - wide('Tel ');
  assert.ok(covers(candidates[1], seenAt({ x0: right - wide('07 11 22 33 44'), x1: right, y0: 300 - 0.67 * 11, y1: 300 }, 0)));
});

test('page redressée et recadrée : la zone est là où les lettres se voient', async () => {
  const work = await placedData(StandardFonts.Helvetica);
  const { originToView } = await import('../src/utils/pagePlacement.ts');
  work.page = { ...work.page, deskewAngle: 3, cropBox: { x: 0.02, y: 0.1, width: 0.9, height: 0.87 } };
  const { candidates } = await find(work);
  for (const { value, x0, x1, y0, y1 } of work.places) {
    const corners = [[x0, y0], [x0, y1], [x1, y0], [x1, y1]].map(([x, y]) => originToView({ x: x / 595, y: 1 - y / 842 }, work.page));
    const [xs, ys] = [corners.map((p) => p.x), corners.map((p) => p.y)];
    assert.ok(candidates.some((z) => covers(z, { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) })), value);
  }
});

test('des lettres qui ne se retrouvent pas une à une : tout leur passage est couvert', async () => {
  const { sourceDoc, page, font } = await rawPage('BT /F 11 Tf 40 700 Td (Tel 06 12 34 56 78 fin) Tj ET');
  const pdfPage = await (await getPdfjsProxy(sourceDoc)).getPage(1);
  const [item] = (await pdfPage.getTextContent()).items;
  const other = { ...item, str: item.str.split('').reverse().join('') };
  const cover = await letterCover(pdfPage, page, [other], () => false);
  const whole = { x0: 40, x1: 40 + font.widthOfTextAtSize(item.str, 11), y0: 698, y1: 707 };
  assert.ok(covers(cover([{ item: other, at: 4 }]), seenAt(whole, 0)));
});

test('un nom coupé par une ligature est couvert jusqu’au bout du mot ; un mot-clé, seulement ses lettres', async () => {
  // La police dit « 0 » pour la ligature « ti » : ce n'est pas une lettre, le nom paraît s'arrêter avant.
  const work = await rawPage('BT /F 11 Tf 40 700 Td (Monsieur Camille MarXn suite) Tj ET');
  const doc = await PDFDocument.load(work.sourceDoc.bytes);
  const fonts = doc.getPage(0).node.Resources().lookup(PDFName.of('Font'));
  const map = 'begincmap 1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfrange <20> <7E> <0020> endbfrange 1 beginbfchar <58> <0030> endbfchar endcmap';
  fonts.lookup(PDFName.of('F')).set(PDFName.of('ToUnicode'), doc.context.register(doc.context.stream(map)));
  const { sourceDoc, pages } = await inspectPdfBytes(await doc.save(), 'ligature.pdf');
  const { candidates } = await find({ sourceDoc, page: pages[0] }, 'Cami');
  const at = (before, text) => {
    const x0 = 40 + work.font.widthOfTextAtSize(before, 11);
    return seenAt({ x0, x1: x0 + work.font.widthOfTextAtSize(text, 11), y0: 700, y1: 707 }, 0);
  };
  assert.equal(candidates.find((c) => c.category === 'person_entity').matchedText, 'Monsieur Camille Mar');
  assert.ok(covers(candidates.find((c) => c.category === 'person_entity'), at('', 'Monsieur Camille MarXn')));
  const keyword = candidates.find((c) => c.category === 'custom');
  assert.ok(covers(keyword, at('Monsieur ', 'Cami')));
  assert.equal(covers(keyword, at('Monsieur ', 'Camille')), false);
});

test('montant, SIRET, BIC, carte et nom : ce qui se lit sur la page est proposé en entier', async () => {
  const scan = async (lines) => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    lines.forEach((line, i) => page.drawText(line, { x: 60, y: 760 - i * 16, size: 11, font }));
    const { sourceDoc, pages } = await inspectPdfBytes(await doc.save(), 'essai.pdf');
    return (await find({ sourceDoc, page: pages[0] })).candidates;
  };
  const texts = (found) => found.map((c) => c.matchedText);
  const bill = await scan(['Le montant de la facture du mois est de 1', '234,56 € à régler avant la fin du mois.', 'Mme DUPONT Marie et M. de La Fontaine', 'SIRET 732 829 320 000 74', 'Carte 4970  1012  3456  7890']);
  assert.equal(bill.filter((c) => c.matchedText === '1 234,56 €' && c.splitId).length, 2, JSON.stringify(texts(bill)));
  for (const value of ['Mme DUPONT Marie', 'M. de La Fontaine', '732 829 320 000 74', '4970 1012 3456 7890']) assert.ok(texts(bill).includes(value), `${value} : ${JSON.stringify(texts(bill))}`);
  // Le mot sur la ligne d'avant, puis un IBAN sans aucun de ces mots.
  assert.ok(texts(await scan(['Code BIC', 'ABCDFRPP'])).includes('ABCDFRPP'));
  assert.ok(texts(await scan(['Compte FR76 3000 6000 0112 3456 7890 189', 'Agence du centre', 'ABCDFRPP'])).includes('ABCDFRPP'));
  assert.deepEqual(await scan(['DOCUMENT', 'Un texte ordinaire', 'ABCDFRPP']), []);
});

test('la fenêtre dit que la recherche est une aide, et nomme les pages sans texte', () => {
  const code = fs.readFileSync(new URL('../src/components/SmartAutoRedactModal.tsx', import.meta.url), 'utf8');
  assert.match(PLAIN_FACTS.redactHelp.fr, /est une aide.*Relisez chaque page/);
  for (const key of ['redactHelp', 'redactNoText', 'redactNoneFound', 'redactScanFailed']) assert.match(code, new RegExp(`plainFact\\(language, '${key}'`));
});

test('chaque texte existe dans toutes les langues, avec les mêmes valeurs insérées', () => {
  const slots = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [key, texts] of Object.entries(PLAIN_FACTS)) {
    assert.deepEqual(Object.keys(texts).sort(), Object.keys(MENTION_STRINGS).sort(), key);
    for (const [lang, text] of Object.entries(texts)) {
      assert.ok(text.trim(), `${key} ${lang}`);
      assert.equal(slots(text), slots(texts.en), `${key} ${lang}`);
    }
  }
});
