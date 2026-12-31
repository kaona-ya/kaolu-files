// Montrer ou lire une page passe par shownPages.ts, qui tient compte des zones caviardées.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const root = path.resolve(import.meta.dirname, '../src');

/** Appels directs permis, par fichier, et pourquoi. */
const ALLOWED = {
  // La fabrique des PDF et le dessin de base.
  'utils/pdfEngine.ts': { render: 7, draw: 1 },
  // L'entrée unique, et la place des mots pour le contrôle avant l'export.
  'utils/shownPages.ts': { render: 2, text: 3 },
  // L'éditeur : la zone y reste modifiable.
  'components/PdfPageEditor.tsx': { render: 1 },
  // Compte des lettres pour reconnaître un scan ; aucun texte n'en sort.
  'utils/searchableOcrEngine.ts': { text: 1 },
  // Fichiers choisis sur le disque, hors du document ouvert.
  'utils/pdfProTools.ts': { text: 1, draw: 1 },
  'utils/antiUsurpationEngine.ts': { text: 1, draw: 1 },
  'utils/invoiceAccountingEngine.ts': { text: 1, draw: 1 },
  'utils/mediaCompressor.ts': { text: 1, draw: 2 },
  'components/FormsAndSignersModal.tsx': { draw: 2 },
  // Aperçu du PDF que Protéger vient de fabriquer, zones caviardées déjà appliquées.
  'desk/pdfPreview.ts': { draw: 1 },
};
const CALLS = {
  render: /(?<!function )\brenderPageToCanvas\s*\(/g,
  text: /\.\s*(?:getTextContent|streamTextContent)\s*\(/g,
  draw: /\.\s*render\s*\(\s*\{/g,
};

test('aucun appel direct hors de la liste permise', () => {
  const found = {};
  for (const file of fs.readdirSync(root, { recursive: true }).map((f) => f.replaceAll('\\', '/'))) {
    if (!/\.tsx?$/.test(file)) continue;
    const code = fs.readFileSync(path.join(root, file), 'utf8');
    for (const [kind, call] of Object.entries(CALLS)) {
      const count = [...code.matchAll(call)].length;
      if (count > 0) (found[file] ??= {})[kind] = count;
    }
    assert.doesNotMatch(code, /renderPageToCanvas\s+as\b|=\s*renderPageToCanvas\b/, `${file} : renommer l'appel le cacherait`);
  }
  assert.deepEqual(found, ALLOWED);
});

test('la place des mots, zones ignorées, ne sert qu’au contrôle avant l’export', () => {
  const users = fs
    .readdirSync(root, { recursive: true })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => /\.tsx?$/.test(f) && /\bplacedWords\b/.test(fs.readFileSync(path.join(root, f), 'utf8')));
  assert.deepEqual(users.sort(), ['utils/coveredMemory.ts', 'utils/shownPages.ts']);
});

// ─── Ce que l'entrée unique montre ───
const engine = await import('../src/utils/pdfEngine.ts');
const shown = await import('../src/utils/shownPages.ts');
const ZONE = { type: 'redact', x: 0.1, y: 0.28, width: 0.6, height: 0.08, backgroundColor: 'rgba(0, 0, 200, 0.2)', opacity: 0.1, text: '' };

async function scene() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([400, 500]);
  page.drawRectangle({ x: 60, y: 330, width: 100, height: 20, color: rgb(1, 0, 0) });
  page.drawText('Nom : Camille Martin', { x: 60, y: 335, size: 10, font });
  page.drawText('Agence Lilas                                        Camille', { x: 300 - 300, y: 336, size: 10, font });
  page.drawText('Texte public', { x: 60, y: 200, size: 10, font });
  const s = await engine.inspectPdfBytes(await doc.save(), 'page.pdf');
  return { sourceDocs: [s.sourceDoc], pages: s.pages, annotations: [{ ...ZONE, id: 'r', pageId: s.pages[0].id }] };
}
const red = (canvas) => {
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 200 && data[i + 1] < 60) n++;
  return n;
};

for (const [label, change, options] of [
  ['telle quelle'],
  ['tournée', { rotation: 90 }],
  ['entière malgré son recadrage', { cropBox: { x: 0.05, y: 0.05, width: 0.9, height: 0.9 } }, { whole: true }],
]) {
  test(`page ${label} : la zone est peinte, pleine et opaque`, async () => {
    const s = await scene();
    const page = { ...s.pages[0], ...change };
    // La même zone de la page, dans le repère de la page affichée.
    const place = change?.rotation
      ? { x: 1 - 0.28 - 0.08, y: 0.1, width: 0.08, height: 0.6 }
      : change?.cropBox
        ? { x: (0.1 - 0.05) / 0.9, y: (0.28 - 0.05) / 0.9, width: 0.6 / 0.9, height: 0.08 / 0.9 }
        : {};
    const canvas = document.createElement('canvas');
    await shown.renderShownPage(s.sourceDocs[0], page, [], canvas, 1, false, undefined, options);
    assert.ok(red(canvas) > 1000);
    await shown.renderShownPage(s.sourceDocs[0], page, [{ ...s.annotations[0], ...place }], canvas, 1, false, undefined, options);
    assert.equal(red(canvas), 0);
  });
}

test('deux dessins sur le même canevas : le dernier demandé reste', async () => {
  const s = await scene();
  const canvas = document.createElement('canvas');
  await Promise.all([
    shown.renderShownPage(s.sourceDocs[0], s.pages[0], [], canvas, 1, false).catch(() => {}),
    shown.renderShownPage(s.sourceDocs[0], s.pages[0], s.annotations, canvas, 1, false),
  ]);
  assert.equal(red(canvas), 0);
});

test('présentation : les zones passent au-dessus du reste, opaques', () => {
  const stack = shown.stackedAnnotations([
    { ...ZONE, id: 'r' },
    { id: 't', type: 'text', text: 'Camille' },
    { ...ZONE, id: 'brouillon', isTemporary: true },
  ]);
  assert.deepEqual(stack.map((a) => a.id), ['t', 'r']);
  assert.equal(stack[1].opacity, 1);
  assert.match(stack[1].backgroundColor, /^#[0-9a-f]{6}$|^rgb\(/i);
});

test('lecture à voix haute, recherche, sommaire, polices, sélection : sans les mots couverts', async () => {
  const { sourceDocs, pages, annotations } = await scene();
  const [smart, enterprise, precision, pro, library] = await Promise.all(
    ['pdfSmartSuite', 'pdfEnterpriseTools', 'pdfPrecisionTools', 'pdfProTools', 'libraryPersistence'].map((f) => import(`../src/utils/${f}.ts`))
  );
  const read = async (anns) => ({
    voix: await smart.extractPageSentencesForVoiceReader(sourceDocs, pages, anns, 0),
    tableaux: await smart.extractTablesFromPdfWorkspace(sourceDocs, pages, anns),
    facture: await smart.inspectFacturXAndAttachments(sourceDocs, pages, anns),
    recherche: await enterprise.searchFullTextInWorkspace(sourceDocs, pages, anns, 'Camille'),
    sommaire: await enterprise.extractBookmarksAndTocFromWorkspace(sourceDocs, pages, anns),
    polices: await precision.extractAllDocumentFontsSummary(sourceDocs, pages, anns),
    selection: await precision.extractNormalizedTextSpansForPage(sourceDocs[0], pages[0], anns),
    lignes: await precision.extractEditablePdfTextLinesForPage(sourceDocs[0], pages[0], anns),
    texte: await pro.extractTextAndMarkdownFromWorkspace(sourceDocs, pages, anns),
    bibliotheque: await library.extractDocumentSearchIndex(sourceDocs, pages, anns),
  });
  const raw = await read([]);
  assert.equal(raw.recherche.length, 2);
  for (const key of ['voix', 'selection', 'lignes', 'texte', 'bibliotheque', 'polices']) assert.match(JSON.stringify(raw[key]), /Camille/, key);
  const kept = await read(annotations);
  for (const [key, value] of Object.entries(kept)) assert.doesNotMatch(JSON.stringify(value), /Camille|Martin/, key);
  for (const key of ['voix', 'selection', 'texte', 'bibliotheque']) {
    assert.match(JSON.stringify(kept[key]), /Texte public/, key);
    assert.match(JSON.stringify(kept[key]), /Agence/, `${key} : le reste de la ligne`);
  }
});
