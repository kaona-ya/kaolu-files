// L'empreinte que l'appli donne se compare à un fichier que la personne a : ouvert, ou enregistré par l'appli.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './helpers/app-loader.mjs';

const { fileFingerprint } = await import('../src/utils/fileFingerprint.ts');
const HASH = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const doc = (id, more = {}) => ({ id, name: `${id}.pdf`, bytes: new Uint8Array(), pageCount: 2, contentHash: HASH, openedFile: `${id}.pdf`, ...more });
const page = (sourceDocId, sourcePageIndex = 0) => ({ id: `${sourceDocId}-${sourcePageIndex}`, sourceDocId, sourcePageIndex });

test('le fichier ouvert, même quand des pages ont été faites par l’appli', () => {
  const lettre = doc('lettre');
  const expected = { name: 'lettre.pdf', sha256: HASH };
  assert.deepEqual(fileFingerprint({ sourceDocs: [lettre], pages: [page('lettre'), page('lettre', 1)] }), expected);
  const blank = doc('vierge', { openedFile: undefined, madeFrom: null });
  const straightened = doc('redressée', { openedFile: undefined, madeFrom: 'lettre#1' });
  assert.deepEqual(fileFingerprint({ sourceDocs: [lettre, blank, straightened], pages: [page('redressée'), page('vierge')] }), expected);
  // Un document qui ne sert plus à aucune page ne compte pas.
  assert.deepEqual(fileFingerprint({ sourceDocs: [doc('retiré', { contentHash: OTHER }), lettre], pages: [page('lettre')] }), expected);
});

test('aucune empreinte sans fichier unique', () => {
  assert.equal(fileFingerprint({ sourceDocs: [], pages: [] }), null);
  assert.equal(fileFingerprint({ sourceDocs: [doc('modèle', { openedFile: undefined })], pages: [page('modèle')] }), null, 'fait par l’appli');
  assert.equal(fileFingerprint({ sourceDocs: [doc('a'), doc('b', { contentHash: OTHER })], pages: [page('a'), page('b')] }), null, 'fusionné');
  assert.equal(fileFingerprint({ sourceDocs: [doc('a', { contentHash: undefined })], pages: [page('a')] }), null, 'empreinte inconnue');
});

test('le dernier fichier écrit remplace le fichier ouvert', () => {
  const written = { path: 'documents\\copie.pdf', contentHash: OTHER, pageKeys: ['a#0', 'b#0'], pageIds: [], zones: [], redacted: false };
  const tab = { sourceDocs: [doc('a'), doc('b')], pages: [page('a'), page('b')], originFilePath: written.path, written };
  assert.deepEqual(fileFingerprint(tab), { name: 'copie.pdf', sha256: OTHER });
  assert.deepEqual(fileFingerprint({ ...tab, pages: [page('b')] }), { name: 'copie.pdf', sha256: OTHER });
  assert.equal(fileFingerprint({ ...tab, sourceDocs: [...tab.sourceDocs, doc('c')], pages: [...tab.pages, page('c')] }), null, 'page ajoutée depuis');
  assert.equal(fileFingerprint({ ...tab, originFilePath: undefined }), null, 'un export a remplacé son fichier');
});

test('dans l’application : la fenêtre, la page et le cartouche donnent la même empreinte, et les textes ne promettent pas de sceau', () => {
  const read = (file) => fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  const app = read('App.tsx');
  assert.equal(app.match(/fileFingerprint\(\{ sourceDocs, pages, originFilePath: activeOriginFilePath, written: writtenFilesRef\.current\.get\(activeTabId\) \}\)/g).length, 2);
  assert.equal(app.match(/await printedFingerprint\(\)/g).length, 3);
  assert.doesNotMatch(app, /E3B0C442/i);
  assert.match(app, /newSourceDocs\[i\]\.openedFile = file\.name;/);
  const translations = read('i18n/translations.ts');
  const titles = [...translations.matchAll(/'tools\.cryptoSeal': ['"](.+)['"],/g)].map((m) => m[1]);
  assert.equal(titles.length, 15);
  for (const title of titles) assert.match(title, /^(?!.*PAdES).*SHA-256/);
  for (const file of ['App.tsx', 'components/EnterpriseSuiteModal.tsx', 'i18n/phrases.ts', 'i18n/sealStrings.ts', 'utils/pdfSignatureVerify.ts']) {
    assert.doesNotMatch(read(file), /scellement|Scell(?:é|er)\b|Sceau Kaona|journal d’audit|audit log|Kaona seal/, file);
  }
});
