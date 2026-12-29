// Une copie caviardée garde ses zones : tout ce qu'elle couvre reste couvert quand on la réécrit,
// ou la question est posée.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './helpers/app-loader.mjs';
import { startMainProcess } from './helpers/main-process.mjs';

const app = startMainProcess(test);
const { rememberZones, uncoversWritten } = await import('../src/utils/writtenZones.ts');
const { anchorRedactions, changePages, replacePage } = await import('../src/utils/pagePlacement.ts');
const { otherFileName, redactedFileName } = await import('../src/utils/redactedSave.ts');

const FILE = '/home/user/bail (caviardé).pdf';
const page = (id, more = {}) => ({ id, sourceDocId: 'doc', sourcePageIndex: 0, width: 595, height: 842, rotation: 0, ...more });
const zone = (id, more = {}) => ({ id, pageId: 'p1', type: 'redact', x: 0.2, y: 0.3, width: 0.3, height: 0.05, ...more });
const pages = [page('p1'), page('p2', { sourcePageIndex: 1 })];
const placed = (list, on = pages) => anchorRedactions(list, on);
const written = rememberZones(FILE, pages, placed([zone('a')]));
const asks = (list, on = pages, file = FILE, record = written) => uncoversWritten(record, file, on, list);

test('retirer, déplacer, réduire ou rendre provisoire une zone écrite pose la question', () => {
  assert.equal(asks([]), true);
  assert.equal(asks(placed([zone('a', { x: 0.2025 })])), true, 'un pas de flèche');
  assert.equal(asks(placed([zone('a', { width: 0.29 })])), true);
  assert.equal(asks(placed([zone('a', { height: 0.04 })])), true);
  assert.equal(asks([zone('a', { isTemporary: true })]), true);
  assert.equal(asks(placed([zone('a', { pageId: 'p2' })])), true);
  assert.equal(asks([zone('a', { type: 'whiteout' })]), true);
});

test('laisser, ajouter ou agrandir une zone ne demande rien', () => {
  assert.equal(asks(placed([zone('a')])), false);
  assert.equal(asks(placed([zone('a'), zone('b', { y: 0.6 })])), false);
  assert.equal(asks(placed([zone('b', { x: 0.1, y: 0.2, width: 0.6, height: 0.3 })])), false);
  assert.equal(asks(placed([zone('b', { width: 0.16 }), zone('c', { x: 0.35, width: 0.2 })])), false, 'deux zones qui se touchent');
  assert.equal(asks(placed([zone('b', { width: 0.14 }), zone('c', { x: 0.35, width: 0.2 })])), true, 'un vide entre deux zones');
});

test('une page tournée ou recadrée garde ses zones', () => {
  const start = { pages, annotations: placed([zone('a')]) };
  for (const change of [
    (p) => ({ ...p, rotation: 90 }),
    (p) => ({ ...p, rotation: 270, cropBox: { x: 0.1, y: 0.1, width: 0.7, height: 0.8 } }),
    (p) => ({ ...p, deskewAngle: 3 }),
  ]) {
    const next = changePages(start, change);
    assert.equal(asks(next.annotations, next.pages), false);
    assert.equal(asks([], next.pages), true);
    const back = changePages(next, () => pages[0]);
    assert.equal(asks(back.annotations, [back.pages[0]]), false);
  }
  const cropped = changePages(start, (p) => ({ ...p, cropBox: { x: 0, y: 0.5, width: 1, height: 0.5 } }));
  assert.equal(asks([], cropped.pages), true, 'le texte hors du cadre reste dans le fichier');
});

test('page retirée, copiée, ou remplacée par son image', () => {
  assert.equal(asks([], [pages[1]]), false);
  assert.equal(asks(placed([zone('a')]), [...pages, page('copie')]), true);
  assert.equal(asks(placed([zone('a'), zone('b', { pageId: 'copie' })], [...pages, page('copie')]), [...pages, page('copie')]), false);
  const scan = replacePage({ pages, annotations: placed([zone('a')]) }, 0, page('x', { sourceDocId: 'scan' }));
  assert.equal(asks(scan.annotations, scan.pages), false);
  assert.equal(asks([], scan.pages), true);
});

test('le fichier garde ce qu’il couvrait d’une écriture à l’autre, un autre fichier repart de zéro', () => {
  const more = rememberZones(FILE, pages, placed([zone('a'), zone('b', { y: 0.6 })]), written);
  assert.equal(asks(placed([zone('a')]), pages, FILE, more), true);
  const slowly = rememberZones(FILE, pages, placed([zone('a', { width: 0.2997 })]), written);
  assert.equal(asks(placed([zone('a', { width: 0.2994 })]), pages, FILE, slowly), true, 'réduite peu à peu');
  assert.equal(asks([], pages, '/home/user/bail (2).pdf'), false);
  assert.equal(rememberZones('/home/user/bail (2).pdf', pages, [], written), undefined);
});

test('rouvrir le fichier caviardé ne demande rien', () => {
  const reopened = [page('n1', { sourceDocId: 'image' })];
  assert.equal(uncoversWritten(undefined, FILE, reopened, []), false);
  assert.equal(asks([], reopened), false);
});

test('le nom proposé n’est pas celui du fichier', () => {
  assert.equal(otherFileName(FILE, true, 'fr'), 'bail (caviardé 2).pdf');
  assert.equal(otherFileName('/home/user/bail (caviardé 2).pdf', true, 'fr'), 'bail (caviardé 3).pdf');
  assert.equal(otherFileName(FILE, false, 'fr'), 'bail (2).pdf');
  assert.equal(otherFileName('/home/user/bail.pdf', true, 'en'), 'bail (redacted 2).pdf');
  assert.equal(redactedFileName('/home/user/bail (caviardé 2).pdf', 'fr'), 'bail (caviardé 2).pdf');
});

test('choisir quand même le même fichier n’écrit rien', async () => {
  const file = path.join(app.home, 'bail (caviardé).pdf');
  fs.writeFileSync(file, 'avant');
  app.state.savePath = file;
  const res = await app.call('kaona:save-pdf', { buffer: Buffer.from('après'), keepPath: file });
  assert.deepEqual(res, { canceled: true, sameFile: 'bail (caviardé).pdf' });
  assert.equal(fs.readFileSync(file, 'utf8'), 'avant');
  app.state.savePath = path.join(app.home, 'bail (2).pdf');
  assert.equal((await app.call('kaona:save-pdf', { buffer: Buffer.from('après'), keepPath: file })).canceled, false);
});
