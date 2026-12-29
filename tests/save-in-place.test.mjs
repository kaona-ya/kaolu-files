// Ctrl+S : l'original est copié avant le premier remplacement, et ce que la réécriture
// perdrait est annoncé avant d'écrire.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './helpers/app-loader.mjs';
import { startMainProcess } from './helpers/main-process.mjs';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';

const app = startMainProcess(test);
const { lostFeatures } = await import('../src/utils/pdfSaveLosses.ts');

/** Un document de la personne ouvert par double-clic : autorisé à l'écriture directe. */
async function authorized(name) {
  const file = path.join(app.home, name);
  fs.writeFileSync(file, 'original');
  app.openFile(file);
  return file;
}

test('le premier remplacement garde une copie de l’original, et une seule', async () => {
  const file = await authorized('contrat.pdf');
  const first = await app.call('kaona:save-file-direct', { filePath: file, buffer: Buffer.from('version 2') });
  assert.equal(first.ok, true, first.error);
  assert.equal(first.backupName, 'contrat (original).pdf');
  await app.call('kaona:save-file-direct', { filePath: file, buffer: Buffer.from('version 3') });
  assert.equal(fs.readFileSync(path.join(app.home, 'contrat (original).pdf'), 'utf8'), 'original');
  assert.equal(fs.readFileSync(file, 'utf8'), 'version 3');
  assert.equal(fs.readdirSync(app.home).filter((n) => n.startsWith('contrat')).length, 2);
});

test('une copie existante n’est jamais écrasée', async () => {
  fs.writeFileSync(path.join(app.home, 'bail (original).pdf'), 'copie ancienne');
  const file = await authorized('bail.pdf');
  const res = await app.call('kaona:save-file-direct', { filePath: file, buffer: Buffer.from('v2') });
  assert.equal(res.backupName, 'bail (original 2).pdf');
  assert.equal(fs.readFileSync(path.join(app.home, 'bail (original).pdf'), 'utf8'), 'copie ancienne');
});

test('un fichier que l’appli vient de créer n’a pas de copie « original »', async () => {
  const file = path.join(app.home, 'neuf.pdf');
  app.state.savePath = file;
  await app.call('kaona:save-pdf', { buffer: Buffer.from('v1'), defaultName: 'neuf.pdf' });
  const res = await app.call('kaona:save-file-direct', { filePath: file, buffer: Buffer.from('v2') });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.backupName, undefined);
  assert.equal(fs.existsSync(path.join(app.home, 'neuf (original).pdf')), false);
});

async function richPdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  page.drawText('Formulaire invente', { x: 20, y: 250, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) });
  doc.getForm().createTextField('nom').addToPage(page, { x: 20, y: 100, width: 100, height: 20 });
  await doc.attach(new Uint8Array([1, 2, 3]), 'piece.bin');
  const item = doc.context.register(doc.context.obj({ Title: PDFString.of('Chapitre') }));
  doc.catalog.set(PDFName.of('Outlines'), doc.context.register(doc.context.obj({ First: item, Last: item, Count: 1 })));
  doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 1, 2, 3] }));
  return doc.save();
}

async function plainPdf() {
  const doc = await PDFDocument.create();
  doc.addPage([300, 300]);
  return doc.save();
}

test('signature, formulaire, signets et pièces jointes perdus sont nommés', async () => {
  assert.deepEqual(await lostFeatures(await richPdf(), await plainPdf()), ['signature', 'form', 'bookmarks', 'attachments']);
});

test('rien à signaler quand rien ne se perd, une signature exceptée', async () => {
  const plain = await plainPdf();
  assert.deepEqual(await lostFeatures(plain, plain), []);
  const rich = await richPdf();
  assert.deepEqual(await lostFeatures(rich, rich), ['signature']);
});

const direct = (file, text, options) => app.call('kaona:save-file-direct', { filePath: file, buffer: Buffer.from(text), ...options });
const saveAs = (file, text, options) => {
  app.state.savePath = file;
  return app.call('kaona:save-pdf', { buffer: Buffer.from(text), ...options });
};
const inHome = (name) => path.join(app.home, name);
const read = (name) => fs.readFileSync(inHome(name), 'utf8');

test('un fichier remplacé par un autre programme est un nouvel original', async () => {
  const file = await authorized('recu.pdf');
  await direct(file, 'recu v2');
  fs.writeFileSync(file, 'autre fichier recu');
  app.openFile(file);
  const res = await direct(file, 'recu v3');
  assert.equal(res.backupName, 'recu (original 2).pdf');
  assert.equal(read('recu (original).pdf'), 'original');
  assert.equal(read('recu (original 2).pdf'), 'autre fichier recu');
});

test('« Enregistrer sous » sur un document ouvert depuis Récents garde l’original', async () => {
  fs.writeFileSync(inHome('recent.pdf'), 'original');
  await app.call('kaona:read-file-path', inHome('recent.pdf'));
  const res = await saveAs(inHome('recent.pdf'), 'recent v2');
  assert.equal(res.backupName, 'recent (original).pdf');
  assert.equal(read('recent (original).pdf'), 'original');
});

test('le nom retapé avec une autre casse garde l’original', { skip: process.platform === 'linux' }, async () => {
  await authorized('casse.pdf');
  await saveAs(inHome('Casse.pdf'), 'casse v2');
  assert.equal(fs.readdirSync(app.home).filter((n) => /^casse \(original\)/i.test(n)).length, 1);
});

test('un remplacement refusé ne supprime pas une copie déjà présente', async () => {
  fs.writeFileSync(inHome('garde (original).pdf'), 'copie precieuse');
  const file = await authorized('garde.pdf');
  const real = { copy: fs.copyFileSync, open: fs.openSync };
  const refuse = () => { throw Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' }); };
  fs.copyFileSync = refuse;
  fs.openSync = (p, ...rest) => (String(p).includes('(original') ? refuse() : real.open(p, ...rest));
  let res;
  try {
    res = await direct(file, 'garde v2');
  } finally {
    fs.copyFileSync = real.copy;
    fs.openSync = real.open;
  }
  assert.equal(res.code, 'backup-failed');
  assert.equal(read('garde (original).pdf'), 'copie precieuse');
  assert.equal(read('garde.pdf'), 'original');
});

test('après un caviardage, Ctrl+S n’écrit rien par-dessus l’original et ne laisse pas de copie', async () => {
  const file = await authorized('facture.pdf');
  const res = await direct(file, 'caviardé', { redacted: true });
  assert.deepEqual([res.ok, res.code], [false, 'redacted']);
  assert.equal(read('facture.pdf'), 'original');
  assert.equal(fs.existsSync(inHome('facture (original).pdf')), false);
});

test('la version caviardée enregistrée sous un autre nom se réenregistre ensuite sur place', async () => {
  const target = inHome('facture (caviardé).pdf');
  await saveAs(target, 'caviardé 1', { redacted: true });
  const res = await direct(target, 'caviardé 2', { redacted: true });
  assert.equal(res.ok, true, res.error);
  assert.equal(read('facture (caviardé).pdf'), 'caviardé 2');
  assert.equal(fs.existsSync(inHome('facture (caviardé) (original).pdf')), false);
});

test('un caviardage fait après un premier Ctrl+S est proposé sous un autre nom', async () => {
  const file = await authorized('releve.pdf');
  await direct(file, 'releve v2');
  assert.equal((await direct(file, 'releve caviardé', { redacted: true })).code, 'redacted');
  assert.equal(read('releve.pdf'), 'releve v2');
});

test('remplacer soi-même l’original par la version caviardée ne laisse pas de copie', async () => {
  const file = await authorized('note.pdf');
  await saveAs(file, 'note caviardée', { redacted: true, originPath: file });
  assert.equal(read('note.pdf'), 'note caviardée');
  assert.equal(fs.existsSync(inHome('note (original).pdf')), false);
});

async function formPdf(...names) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  names.forEach((name, i) => doc.getForm().createTextField(name).addToPage(page, { x: 20, y: 40 * i + 20, width: 100, height: 20 }));
  return doc.save();
}

test('un champ ajouté ne cache pas la perte de ceux d’origine', async () => {
  assert.deepEqual(await lostFeatures(await formPdf('nom', 'adresse.rue'), await formPdf('ajoute')), ['form']);
  assert.deepEqual(await lostFeatures(await formPdf('nom'), await formPdf('nom', 'ajoute')), []);
});

test('une pièce jointe ou un signet ajouté ne cache pas la perte des autres', async () => {
  const rich = await richPdf();
  const other = await PDFDocument.create();
  other.addPage([300, 300]);
  await other.attach(new Uint8Array([4]), 'autre.bin');
  const item = other.context.register(other.context.obj({ Title: PDFString.of('Ajout') }));
  other.catalog.set(PDFName.of('Outlines'), other.context.register(other.context.obj({ First: item, Last: item, Count: 1 })));
  assert.deepEqual(await lostFeatures(rich, await other.save()), ['signature', 'form', 'bookmarks', 'attachments']);
});

test('la version caviardée se voit proposer un nom à part', async () => {
  const { hasRedactions, redactedFileName } = await import('../src/utils/redactedSave.ts');
  assert.equal(redactedFileName('/home/user/Reçu été.pdf', 'fr'), 'Reçu été (caviardé).pdf');
  assert.equal(redactedFileName('facture (caviardé).pdf', 'fr'), 'facture (caviardé).pdf');
  assert.equal(redactedFileName('invoice.pdf', 'en'), 'invoice (redacted).pdf');
  assert.equal(hasRedactions([{ type: 'redact', isTemporary: true }, { type: 'text' }]), false);
  assert.equal(hasRedactions([{ type: 'redact' }]), true);
});

test('une version caviardée enregistrée sur un autre document ouvert garde une copie de celui-ci', async () => {
  const origin = await authorized('dossier-a.pdf');
  const other = await authorized('dossier-b.pdf');
  const res = await saveAs(other, 'a caviardé', { redacted: true, originPath: origin });
  assert.equal(res.backupName, 'dossier-b (original).pdf');
  assert.equal(read('dossier-b (original).pdf'), 'original');
  assert.equal(read('dossier-b.pdf'), 'a caviardé');
});

test('la version caviardée d’une version caviardée peut remplacer l’original sans copie', async () => {
  const origin = await authorized('dossier-c.pdf');
  const version = inHome('dossier-c (caviardé).pdf');
  await saveAs(version, 'v1', { redacted: true, originPath: origin });
  app.openFile(version);
  await saveAs(origin, 'v2', { redacted: true, originPath: version });
  assert.equal(read('dossier-c.pdf'), 'v2');
  assert.equal(fs.existsSync(inHome('dossier-c (original).pdf')), false);
});

test('provenance inconnue ou refusée : le document remplacé est copié', async () => {
  for (const [i, originPath] of [undefined, '', '\\\\hote\\partage\\x.pdf'].entries()) {
    const file = await authorized(`inconnu-${i}.pdf`);
    await saveAs(file, 'v2', { redacted: true, originPath });
    assert.equal(read(`inconnu-${i} (original).pdf`), 'original');
  }
});
