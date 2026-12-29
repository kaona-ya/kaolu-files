// Le nom proposé à l'enregistrement : accents et écritures gardés, assez court, sans valeur recouverte.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';

const { documentFileBase, shortFileName } = await import('../src/utils/documentFileName.ts');
const { fileNameWithout } = await import('../src/utils/redactedPages.ts');
const { smartSplitPdfBytes } = await import('../src/utils/pdfSmartSuite.ts');
const { PDFDocument } = await import('pdf-lib');

const bytes = (text) => new TextEncoder().encode(text).length;

test('a title keeps its letters, in every script', () => {
  for (const [title, name] of [
    ['Relevé d’été 2026', 'Relevé-d-été-2026'],
    ['Releve\u0301'.normalize('NFD'), 'Relevé'],
    ['Счёт №12', 'Счёт-12'],
    ['署名済み文書', '署名済み文書'],
    ['مستند موقّع', 'مستند-موقّع'],
    ['a/b\\c:d*e?"<>|', 'a-b-c-d-e'],
    ['../../secret', 'secret'],
    ['', 'document'],
    ['…', 'document'],
    [undefined, 'document'],
  ]) assert.equal(documentFileBase(title, 'document'), name);
  assert.equal(documentFileBase('Bilan de l’année', 'document', '_'), 'Bilan_de_l_année');
});

test('a long name fits on the disk and keeps its end', () => {
  assert.equal(shortFileName('court (caviardé).pdf'), 'court (caviardé).pdf');
  for (const letter of ['a', 'é', 'ж', '文', '𝄞']) {
    const name = shortFileName(`${letter.repeat(300)} (caviardé 2).pdf`);
    assert.ok(bytes(name) <= 240 && bytes(name) > 230, `${letter} : ${bytes(name)}`);
    assert.ok(name.endsWith(`${letter} (caviardé 2).pdf`), letter);
  }
});

test('a covered value leaves the name before the name is shortened', () => {
  const covered = new Set(['Élodie Dubœuf']);
  for (const lead of ['Contrat', 'Contrat '.repeat(29)]) {
    const base = documentFileBase(`${lead} Élodie Dubœuf`, 'document');
    const name = shortFileName(fileNameWithout(`${base}.pdf`, covered));
    assert.doesNotMatch(name, /lodie|Dub/u);
    assert.match(name, /^Contrat.*\.pdf$/u);
  }
  const app = fs.readFileSync(fileURLToPath(new URL('../src/App.tsx', import.meta.url)), 'utf8');
  assert.deepEqual([...app.matchAll(/shortFileName\((?!report\.fileName\()/g)].map((m) => m[0]), []);
});

test('chapters give readable names to the pieces of a document', async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.addPage();
  const bookmarks = [{ pageIndex: 0, title: 'Été à Zürich' }, { pageIndex: 1, title: 'Ж'.repeat(60) }];
  const chunks = await smartSplitPdfBytes(await doc.save(), bookmarks, { mode: 'by-chapters' }, 'Année 2026');
  assert.deepEqual(chunks.map((c) => c.filename), ['Année_2026_01_Été_à_Zürich.pdf', `Année_2026_02_${'Ж'.repeat(42)}.pdf`]);
});

test('no screen cuts the accents of a file name', () => {
  const src = fileURLToPath(new URL('../src', import.meta.url));
  const found = fs.readdirSync(src, { recursive: true }).filter((file) => /\.tsx?$/.test(file)
    && fs.readFileSync(`${src}/${file}`, 'utf8').includes('[^a-zA-Z0-9_-]'));
  assert.deepEqual(found, []);
});
