// Ce que l'appli garde sur l'appareil après un caviardage ou une ouverture avec mot de passe.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { everythingStored } from './helpers/memory-indexeddb.mjs';
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';

const { inspectPdfBytes, exportWorkspaceToPdfBytes } = await import('../src/utils/pdfEngine.ts');
const { rememberWritten, rewriteRisk } = await import('../src/utils/writtenZones.ts');
const session = await import('../src/utils/sessionPersistence.ts');
const library = await import('../src/utils/libraryPersistence.ts');

const FILE = '/home/user/lettre (caviardé).pdf';
const HIDDEN = 'Camille Martin';

async function letter(second = 'Texte public') {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([400, 500]).drawText(HIDDEN, { x: 60, y: 335, size: 10, font });
  doc.addPage([400, 500]).drawText(second, { x: 60, y: 335, size: 10, font });
  return doc.save({ useObjectStreams: false });
}
async function open(bytes, name = 'lettre.pdf') {
  const { sourceDoc, pages, metadata } = await inspectPdfBytes(bytes, name);
  return { sourceDocs: [sourceDoc], pages, metadata, annotations: [] };
}
const redact = (work) => ({
  ...work,
  annotations: [{ id: 'z', type: 'redact', pageId: work.pages[0].id, x: 0.1, y: 0.28, width: 0.6, height: 0.08, backgroundColor: '#09090b', text: '' }],
});
const tabOf = (work, more = {}) => ({ id: 't', title: 'Lettre', activePageIndex: 0, watermark: {}, ...work, ...more });
const settings = { format: 'pdf', compressionPreset: 'lossless', imageQuality: 0.9, dpiScale: 2, flattenSignatures: false, pageNumbering: 'none' };

test('la session garde le nombre de valeurs caviardées, pas les valeurs', async () => {
  const work = redact(await open(await letter()));
  const written = await rememberWritten(FILE, work);
  assert.ok(written.shown.values.join(' ').includes('Camille'));
  await session.saveWorkspaceSessionToIndexedDb({ activeTabId: 't', savedAt: 1, tabs: [tabOf(work, { writtenFile: written })] });
  const [tab] = (await session.loadWorkspaceSessionFromIndexedDb()).tabs;
  assert.deepEqual(tab.writtenFile.shown, { count: written.shown.values.length, times: 0 });

  // La règle tient après la reprise.
  const resumed = { ...work, sourceDocs: tab.sourceDocs, pages: tab.pages, annotations: tab.annotations };
  assert.equal(await rewriteRisk(tab.writtenFile, FILE, resumed), null, 'rien n’a changé');
  const other = await open(await letter(`Copie : ${HIDDEN}`), 'autre.pdf');
  const withOther = { ...resumed, sourceDocs: [...resumed.sourceDocs, ...other.sourceDocs], pages: [...resumed.pages, other.pages[1]] };
  assert.equal(await rewriteRisk(tab.writtenFile, FILE, withOther), 'uncovered', 'la valeur se lirait ailleurs');
  assert.equal(await rewriteRisk(tab.writtenFile, FILE, { ...resumed, annotations: [] }), 'uncovered', 'la zone est retirée');
  const moved = [{ ...work.annotations[0], id: 'y', pageId: work.pages[1].id }];
  assert.equal(await rewriteRisk(tab.writtenFile, FILE, { ...resumed, annotations: moved }), 'uncovered', 'une autre zone la remplace');
  const again = await rememberWritten(FILE, resumed, tab.writtenFile);
  assert.equal(again.shown.count, written.shown.values.length);
});

test('une valeur qui manque à la reprise compte comme un risque', async () => {
  const work = redact(await open(await letter()));
  const written = { ...(await rememberWritten(FILE, work)), shown: { count: 9, times: 0 } };
  assert.equal(await rewriteRisk(written, FILE, work), 'uncovered');
});

test('une session d’une version précédente est remise à cette forme à sa lecture', async () => {
  const work = redact(await open(await letter()));
  const written = await rememberWritten(FILE, work);
  const direct = await new Promise((resolve) => {
    const req = indexedDB.open('kaona_pdf_session_db_v1');
    req.onsuccess = () => resolve(req.result);
  });
  direct.transaction().objectStore('workspace_sessions').put({ activeTabId: 't', savedAt: 1, tabs: [tabOf(work, { writtenFile: written })] }, 'active_session');
  await session.loadWorkspaceSessionFromIndexedDb();
  assert.equal((await session.loadWorkspaceSessionFromIndexedDb()).tabs[0].writtenFile.shown.values, undefined);
});

test('une session d’une version précédente perd ses documents déverrouillés à sa lecture, et se reprend une fois', async () => {
  const { encryptPdfBytesWithPassword, unlockPasswordProtectedPdfBytes } = await import('../src/utils/pdfProTools.ts');
  const unlocked = await unlockPasswordProtectedPdfBytes(await encryptPdfBytesWithPassword(await letter('Contenu protégé'), 'mot-invente', {}), 'mot-invente');
  // Des informations mal écrites dans un PDF n'empêchent pas de reprendre la session.
  const odd = await PDFDocument.load(await letter());
  odd.context.lookup(odd.context.trailerInfo.Info).set(PDFName.of('Producer'), PDFName.of('Autre'));
  const plain = tabOf(await open(await odd.save({ useObjectStreams: false })), { id: 'a' });
  assert.throws(() => odd.getProducer());
  const secret = tabOf(await open(unlocked, 'protege.pdf'), { id: 'b' });
  const direct = await new Promise((resolve) => {
    const req = indexedDB.open('kaona_pdf_session_db_v1');
    req.onsuccess = () => resolve(req.result);
  });
  const put = (tabs) => direct.transaction().objectStore('workspace_sessions').put({ activeTabId: 'b', savedAt: 1, tabs }, 'active_session');
  put([plain, secret]);
  const resumed = await session.loadWorkspaceSessionFromIndexedDb();
  assert.deepEqual(resumed.tabs.map((t) => [t.id, Boolean(t.sourceDocs[0].openedWithPassword)]), [['a', false], ['b', true]]);
  assert.deepEqual((await session.loadWorkspaceSessionFromIndexedDb()).tabs.map((t) => t.id), ['a']);
  // Une session enregistrée pendant la lecture de l'ancienne n'est pas remplacée.
  put([secret]);
  const reading = session.loadWorkspaceSessionFromIndexedDb();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await session.saveWorkspaceSessionToIndexedDb({ activeTabId: 'a', savedAt: 2, tabs: [plain] });
  await reading;
  assert.deepEqual((await session.loadWorkspaceSessionFromIndexedDb()).tabs.map((t) => t.id), ['a']);
  put([secret]);
  await session.loadWorkspaceSessionFromIndexedDb();
  assert.equal(await session.loadWorkspaceSessionFromIndexedDb(), null);
});

test('un document déverrouillé sous un ancien nom de l’appli est reconnu', async () => {
  const { isUnlockedProducer, UNLOCKED_PRODUCER } = await import('../src/utils/unlockedPdf.ts');
  assert.equal(UNLOCKED_PRODUCER, 'Kaolu Files Unlocked Engine');
  assert.deepEqual(['Kao Files Engine', 'Kaolu Files', '', undefined].filter(isUnlockedProducer), []);
  const direct = await new Promise((resolve) => {
    const req = indexedDB.open('kaona_pdf_session_db_v1');
    req.onsuccess = () => resolve(req.result);
  });
  for (const name of ['Kaolu Files', 'Kao Files', 'Kaona Files', 'Kaona PDF']) {
    const pdf = await PDFDocument.load(await letter());
    pdf.setProducer(`${name} Unlocked Engine`);
    const secret = tabOf(await open(await pdf.save({ useObjectStreams: false })), { id: 'b' });
    direct.transaction().objectStore('workspace_sessions').put({ activeTabId: 'b', savedAt: 1, tabs: [secret] }, 'active_session');
    assert.equal((await session.loadWorkspaceSessionFromIndexedDb()).tabs[0].sourceDocs[0].openedWithPassword, true, name);
  }
});

test('un onglet ouvert avec un mot de passe n’entre pas dans la session', async () => {
  const plain = tabOf(await open(await letter()), { id: 'a' });
  const secret = tabOf(await open(await letter('Contenu protégé'), 'protege.pdf'), { id: 'b' });
  secret.sourceDocs[0].openedWithPassword = true;
  await session.saveWorkspaceSessionToIndexedDb({ activeTabId: 'b', savedAt: 1, tabs: [plain, secret] });
  assert.deepEqual((await session.loadWorkspaceSessionFromIndexedDb()).tabs.map((t) => t.id), ['a']);
  await session.saveWorkspaceSessionToIndexedDb({ activeTabId: 'b', savedAt: 1, tabs: [secret] });
  assert.equal(await session.loadWorkspaceSessionFromIndexedDb(), null);
});

async function shelve(work, bytes, path, readSince) {
  const id = library.computeLibraryEntryId('lettre.pdf', path);
  await library.upsertVisualLibraryEntry({
    entry: { id, title: 'Lettre', name: 'lettre.pdf', ext: 'pdf', filePath: path, pageCount: 2, lastPageIndex: 1, sizeBytes: bytes.byteLength, coverDataUrl: 'data:ancienne', collection: 'invoices', isFavorite: true, lastOpenedAt: 1 },
    pageTexts: await library.extractDocumentSearchIndex(work.sourceDocs, work.pages, []),
    offlineBytes: bytes,
    readSince,
  });
  return id;
}

for (const [where, path, name, target] of [
  ['sous un autre nom', '/home/user/lettre.pdf', 'lettre (caviardé).pdf', FILE],
  ['sur le même fichier', '/home/user/lettre.pdf', 'lettre.pdf', '/home/user/lettre.pdf'],
  ['sur un téléphone, sans chemin', undefined, 'lettre (caviardé).pdf', undefined],
]) {
  test(`la bibliothèque garde le fichier caviardé écrit ${where}`, async () => {
    await library.clearAllVisualLibrary();
    const bytes = await letter();
    const work = await open(bytes.slice());
    const id = await shelve(work, bytes, path);
    const search = async (q) => library.searchAcrossEntireLibrary(q, await library.loadAllVisualLibraryEntries());
    assert.equal((await search(HIDDEN)).length, 1);

    const written = await exportWorkspaceToPdfBytes({ ...redact(work), watermark: { enabled: false }, exportSettings: settings });
    const kept = await library.replaceLibraryEntryWithRedacted([id], { name, filePath: target, bytes: written });
    const entries = await library.loadAllVisualLibraryEntries();
    assert.deepEqual(entries.map((e) => e.id), [kept]);
    assert.deepEqual([entries[0].name, entries[0].collection, entries[0].isFavorite, entries[0].lastPageIndex], [name, 'invoices', true, 1]);
    assert.notEqual(entries[0].coverDataUrl, 'data:ancienne');
    assert.equal((await search(HIDDEN)).length, 0);
    assert.equal((await search('Texte public')).length, 1);
    assert.deepEqual((await library.loadOfflineBytesFromLibrary(kept)).bytes, written);
    if (kept !== id) assert.equal(await library.loadOfflineBytesFromLibrary(id), null);
    assert.ok(!everythingStored().includes('data:ancienne'));
  });
}

test('un document absent de la bibliothèque n’y est pas ajouté, et une lecture commencée avant ne le remet pas', async () => {
  await library.clearAllVisualLibrary();
  const bytes = await letter();
  const work = await open(bytes.slice());
  const path = '/home/user/lente.pdf';
  const id = library.computeLibraryEntryId('lettre.pdf', path);
  const readSince = Date.now() - 1;
  assert.equal(await library.replaceLibraryEntryWithRedacted([id], { name: 'lente.pdf', filePath: path, bytes }), null);
  await shelve(work, bytes, path, readSince);
  assert.equal((await library.loadAllVisualLibraryEntries()).length, 0);
});

test('dans l’application : les deux ouvertures avec mot de passe et les deux enregistrements suivent ces règles', () => {
  const code = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const unlocks = code.match(/await unlockPasswordProtectedPdfBytes\(/g).length;
  assert.equal(code.match(/^\s+sourceDoc\.openedWithPassword = true;/gm).length, unlocks);
  assert.equal(code.match(/void keepRedactedInLibrary\(/g).length, 3);
});
