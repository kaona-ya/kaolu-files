// Une ligne de la page lue autrement : phrases arabes et hébraïques, lettres espacées une à une.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { assertLinear, repeat } from './helpers/timing.mjs';
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';

const { inspectPdfBytes } = await import('../src/utils/pdfEngine.ts');
const { scanWorkspaceForAutoRedaction } = await import('../src/utils/smartAutoRedactEngine.ts');
const { asTyped, rightToLeft, spacedOut } = await import('../src/utils/lineReadings.ts');

/** Une ligne faite de passages rangés de gauche à droite, comme pdf.js les rend. */
function lineOf(...runs) {
  const text = runs.join('');
  const letters = runs.flatMap((str) => {
    const item = { str };
    return [...str].map((_, at) => ({ item, at }));
  });
  return { text, letters };
}
const readings = (...runs) => rightToLeft(lineOf(...runs)).map((r) => r.text);

test('une phrase hébraïque se relit de droite à gauche, nombres compris', () => {
  assert.ok(readings('בערב', ' 78 56 34 12 06 ', 'טלפון').includes('טלפון 06 12 34 56 78 בערב'));
  assert.ok(readings('לתשלום', ' FR76 3000 6000 0112 ', 'חשבון').includes('חשבון FR76 3000 6000 0112 לתשלום'));
});

test('une phrase arabe se relit de droite à gauche, chaque caractère gardant sa place', () => {
  const line = lineOf('مساء', ' 78 56 34 12 06 ', 'هاتف');
  const [reading] = rightToLeft(line);
  assert.equal(reading.text, 'هاتف 06 12 34 56 78 مساء');
  assert.equal(reading.at.length, reading.text.length);
  [...reading.text].forEach((char, i) => assert.equal(line.text[reading.at[i]], char));
});

test('une ligne sans lettre arabe ni hébraïque n’a pas d’autre lecture', () => {
  assert.deepEqual(rightToLeft(lineOf('Tél. 06 12 34 56 78')), []);
});

test('les formes de lettres d’une police arabe se lisent comme on les tape', () => {
  // Lam et alif isolés, puis yeh sans points et kaf persan.
  assert.equal(asTyped('\ufedf\ufef4\ufee0\ufef0'), 'ليلي');
  assert.equal(asTyped('ليلى'), 'ليلي');
  assert.equal(asTyped('کتاب'), 'كتاب');
  assert.equal(asTyped('كــتاب'), 'كتاب');
  assert.equal(asTyped('Zoé ﬁn'), 'Zoé ﬁn');
});

test('des lettres espacées se relisent sans leurs espaces', () => {
  assert.deepEqual(spacedOut({ text: 'Tél : 0 6 1 2 3 4 5 6 7 8 merci' }), [{ text: '0612345678', at: [6, 8, 10, 12, 14, 16, 18, 20, 22, 24] }].map((r) => ({ ...r, text: ':' + r.text, at: [4, ...r.at] })));
  assert.deepEqual(spacedOut({ text: 'a b c et 1 2 3' }), []);
});

test('le temps de lecture suit la longueur de la ligne', () => {
  for (const piece of ['.', ' .', ' 12', ' a', 'م1 ']) assertLinear(`« ${piece} »`, (n) => lineOf('م', repeat(piece, n)), rightToLeft, { size: 32 * 1024 });
});

/** Une police latine dont les lettres A, B, C… se lisent comme celles de `letters`. */
async function pageWith(letters, draw) {
  const doc = await PDFDocument.create();
  const [latin, other] = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  const page = doc.addPage([595, 842]);
  const places = draw(page, latin, other);
  const saved = await PDFDocument.load(await doc.save());
  const hex = (n) => n.toString(16).padStart(4, '0');
  const map = [...letters].map((char, i) => `<${(65 + i).toString(16)}> <${hex(char.codePointAt(0))}>`).join(' ');
  const cmap = `begincmap 1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <20> <0020> endbfchar ${letters.length} beginbfchar ${map} endbfchar endcmap`;
  const fonts = saved.getPage(0).node.Resources().lookup(PDFName.of('Font'));
  for (const [, ref] of fonts.entries()) {
    const font = saved.context.lookup(ref);
    if (font.get(PDFName.of('BaseFont')) === PDFName.of('Helvetica-Bold')) font.set(PDFName.of('ToUnicode'), saved.context.register(saved.context.stream(cmap)));
  }
  const { sourceDoc, pages } = await inspectPdfBytes(await saved.save(), 'essai.pdf');
  const scan = (customTermsRaw = '') => scanWorkspaceForAutoRedaction({ pages, sourceDocsMap: new Map([[sourceDoc.id, sourceDoc]]), customTermsRaw });
  return { scan, places };
}

/** Des passages posés l'un après l'autre ; rend la place de chacun, en part de la page. */
const drawRuns = (page, y, runs) => {
  let x = 60;
  return runs.map(([text, font]) => {
    page.drawText(text, { x, y, size: 11, font });
    const from = x;
    x += font.widthOfTextAtSize(text, 11);
    return { from: from / 595, to: x / 595 };
  });
};

test('un téléphone et un IBAN à espaces, dans des phrases hébraïques, sont trouvés et couverts en entier', async () => {
  // Les mots sont dessinés de gauche à droite ; les groupes de chiffres se voient dans l'ordre inverse.
  const work = await pageWith('ןופלטברע', (page, latin, other) => [
    drawRuns(page, 700, [['GHF ', other], ['78 56 34 12 06', latin], [' ABCDE', other]]),
    drawRuns(page, 670, [['GHF ', other], ['FR76 3000 6000 0112 3456 7890 189', latin], [' ABCDE', other]]),
  ]);
  const { candidates } = await work.scan();
  for (const [kind, value, line] of [['phone', '06 12 34 56 78', 0], ['banking', 'FR76 3000 6000 0112 3456 7890 189', 1]]) {
    const zone = candidates.find((c) => c.category === kind && c.matchedText === value);
    assert.ok(zone, `${value} : ${JSON.stringify(candidates.map((c) => c.matchedText))}`);
    const { from, to } = work.places[line][1];
    assert.ok(zone.x <= from && zone.x + zone.width >= to, value);
    // Le passage montré autour se lit dans l'ordre, le numéro isolé de gauche à droite.
    assert.ok(zone.contextSnippet.replace(/\s/g, '').includes(`\u2066${value}\u2069`.replace(/\s/g, '')), zone.contextSnippet);
  }
});

test('un mot-clé arabe tapé normalement est trouvé sous les formes de lettres du document', async () => {
  // Les lettres de « ليلى », de gauche à droite : yeh final, lam, yeh, lam initial.
  const work = await pageWith('\ufef0\ufee0\ufef4\ufedf', (page, latin, other) => [
    drawRuns(page, 700, [['ABCD', other]]),
    drawRuns(page, 600, [['Une ligne ordinaire du document', latin]]),
  ]);
  const { candidates } = await work.scan('ليلى');
  assert.deepEqual(candidates.map((c) => c.category), ['custom']);
  const { from, to } = work.places[0][0];
  assert.ok(candidates[0].x <= from && candidates[0].x + candidates[0].width >= to);
});

test('un numéro aux lettres espacées est trouvé et couvert en entier, une grille de chiffres non', async () => {
  const work = await pageWith('א', (page, latin) => {
    const at = (text, x, y) => [...text].forEach((char, i) => page.drawText(char, { x: x + i * 9, y, size: 11, font: latin }));
    at('0612345678', 60, 700);
    at('0100210300', 60, 660);
    page.drawText('Une ligne ordinaire du document', { x: 60, y: 600, size: 11, font: latin });
    return { from: 60 / 595, to: (60 + 9 * 9 + latin.widthOfTextAtSize('8', 11)) / 595 };
  });
  const { candidates } = await work.scan();
  assert.deepEqual(candidates.map((c) => [c.category, c.matchedText]), [['phone', '0612345678']]);
  assert.ok(candidates[0].x <= work.places.from && candidates[0].x + candidates[0].width >= work.places.to);
});

test('l’espace entre deux mots arabes très étroits est gardé', async () => {
  const { groupTextLines } = await import('../src/utils/pdfPrecisionTools.ts');
  const word = (str, x, width) => ({ str, dir: 'rtl', width, height: 11, transform: [11, 0, 0, 11, x, 700], fontName: 'F', hasEOL: false });
  const [line] = groupTextLines([word('و', 60, 2.2), word('ليلى', 64.5, 20)], { F: { ascent: 0.9, descent: -0.2 } }, 'p', { transform: [1, 0, 0, -1, 0, 842], cropX: 0, cropY: 0, effW: 595, effH: 842 });
  assert.equal(line.text, 'و ليلى');
});
