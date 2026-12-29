// « Enregistrer » et « Enregistrer sous » de l'application, avec le vrai moteur et les vraies écritures :
// le document tel qu'il se voit, sans les réglages choisis pour un export.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import './helpers/memory-indexeddb.mjs';
import { appCallback, appState } from './helpers/app-callback.mjs';
import { startMainProcess } from './helpers/main-process.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createHash } from 'node:crypto';

const app = startMainProcess(test);
const { inspectPdfBytes, exportWorkspaceToPdfBytes } = await import('../src/utils/pdfEngine.ts');
const { applyLegalHeaderFooterAndBatesToPdfBytes, sealPdfWithCryptographicProof } = await import('../src/utils/pdfEnterpriseTools.ts');
const { assertExportPassword, withExportPassword, MissingPasswordError } = await import('../src/utils/exportPassword.ts');
const { DOCUMENT_SETTINGS, savesInPlace } = await import('../src/utils/savedDocument.ts');
const { detachFrom, openTabOn, tabFileAfterWrite } = await import('../src/utils/tabFile.ts');
const { isRedactedCopy, rememberWritten, rewriteRisk } = await import('../src/utils/writtenZones.ts');
const { contentHashOf } = await import('../src/utils/fileHash.ts');
const { lostFeatures } = await import('../src/utils/pdfSaveLosses.ts');
const { fileFingerprint } = await import('../src/utils/fileFingerprint.ts');
const { hasRedactions, redactedFileName } = await import('../src/utils/redactedSave.ts');
const { saveWorkspaceSessionToIndexedDb, loadWorkspaceSessionFromIndexedDb } = await import('../src/utils/sessionPersistence.ts');

const PASSWORD = 'mot-de-passe-invente';
const TEXTS = ['Contrat de Camille Martin', 'Seconde page du contrat'];

const EXPORT = { format: 'pdf', compressionPreset: 'compact', imageQuality: 0.5, dpiScale: 1, colorFilter: 'grayscale', flattenSignatures: true, pageNumbering: 'bottom-center', sanitizeAntiTracking: true, targetMaxSizeMb: 1 };
const BATES = { enabled: true, headerLeft: '{title}', headerCenter: 'EN-TETE INVENTE', headerRight: '', footerLeft: '', footerCenter: '{bates}', footerRight: '', batesEnabled: true, batesPrefix: 'P', batesStartNumber: 1, batesDigits: 4, fontSize: 8, color: '#334155', showSeparatorLine: true };
const SEAL = { enabled: true, signerFullName: 'Camille Martin', signerEmail: '', signerOrganization: '', reason: 'Essai', location: '', appendAuditCertificatePage: true, placeVisualSealBadgeOnLastPage: true };

/** L'application ouverte sur `name`, tous les réglages d'export cochés, plus ceux de `more`. */
async function openApp(name, more = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of TEXTS) doc.addPage([300, 400]).drawText(text, { x: 40, y: 300, size: 12, font });
  const file = path.join(app.home, name);
  fs.writeFileSync(file, await doc.save());
  app.openFile(file);
  const { sourceDoc, pages, metadata } = await inspectPdfBytes(new Uint8Array(fs.readFileSync(file)), name);
  sourceDoc.openedFile = name;

  const asked = [];
  const none = () => {};
  const text = () => '';
  const scope = {
    window: {
      kaonaDesktop: {
        savePdf: (buffer, defaultName, filters, redacted, originPath, keepPath) => {
          asked.push(defaultName);
          return app.call('kaona:save-pdf', { buffer, defaultName, filters, redacted, originPath, keepPath });
        },
        saveFileDirect: (filePath, buffer, redacted) => app.call('kaona:save-file-direct', { filePath, buffer, redacted }),
        readFileFromPath: async (filePath) => ({ bytes: new Uint8Array(fs.readFileSync(filePath)) }),
      },
    },
    sourceDocs: [sourceDoc], pages, annotations: [], metadata: { ...metadata, title: 'Contrat' }, watermark: { enabled: false }, magic: { enabled: false },
    exportSettings: { ...EXPORT, ...more }, legalBates: BATES, cryptoSeal: SEAL, markdownSource: null, presentationDeck: null, customBookmarks: [], language: 'fr', activeTabId: 'a',
    writtenFilesRef: { current: new Map() }, writtenCopiesRef: { current: new Map() }, setWrittenCount: none, inspectPdfBytes, fileFingerprint,
    exportWorkspaceToPdfBytes, applyLegalHeaderFooterAndBatesToPdfBytes, sealPdfWithCryptographicProof, assertExportPassword, withExportPassword,
    DOCUMENT_SETTINGS, savesInPlace, isRedactedCopy, rememberWritten, contentHashOf, detachFrom, tabFileAfterWrite, lostFeatures,
    assertMarkdownRendered: none, commitInlineFormsToSourceDocs: async () => scope.sourceDocs,
    hasRedactions: () => false, fileKeptRedacted: async () => undefined, askQuestion: async () => assert.fail('aucune perte à annoncer'),
    safeRedactionReport: async () => ({ fileName: (n) => n, visibleElsewhere: [] }),
    documentFileBase: (title) => title, shortFileName: (n) => n,
    recordRecentDoc: none, keepRedactedInLibrary: none, setIsExporting: none, showToast: none, playKaonaSound: none,
    failures: [], failureText: (err) => scope.failures.push(err), console: { error: none },
    tx: text, formatBytes: text, visibleElsewhereNotice: text, questionString: text, safetyString: text, noticeString: text,
  };
  appState(scope, 'tabs', [{ id: 'a', originFilePath: file }]);
  appState(scope, 'activeOriginFilePath', file);
  appState(scope, 'activeTabIsDirty', true);
  for (const own of ['keepRedactedInSession', 'noteWrittenFile', 'printedFingerprint', 'saveBytesToDisk', 'saveThenTell', 'compileCurrentPdfBytesForSave', 'handleSaveAsPdf']) scope[own] = appCallback(own, scope);
  const into = (callback) => async (target) => {
    if (target) app.state.savePath = path.join(app.home, target);
    asked.length = 0;
    return callback();
  };
  return {
    file, asked, scope,
    save: into(appCallback('handleSaveInPlaceOrPrompt', scope)),
    saveAs: into(scope.handleSaveAsPdf),
    exportNow: into(appCallback('handleExportNow', scope)),
  };
}

async function readPages(file, password) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), password, verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) pages.push((await (await doc.getPage(i)).getTextContent()).items.map((item) => item.str).join(' ').trim());
  return pages;
}
const at = (name) => path.join(app.home, name);

test('après avoir choisi les réglages d’un export, « Enregistrer » garde le document tel quel', async () => {
  const { file, asked, scope, save } = await openApp('reglages.pdf');
  assert.equal(await save(), true);
  assert.deepEqual(asked, []);
  assert.deepEqual(await readPages(file), TEXTS);
  assert.equal(scope.activeTabIsDirty, false);
  // Le fichier que l'onglet vient d'écrire est reconnu quand on l'ouvre de nouveau.
  const tab = { id: 'a', originFilePath: file, sourceDocs: scope.sourceDocs };
  assert.equal(await openTabOn([tab], file, scope.writtenFilesRef.current, async () => new Uint8Array(fs.readFileSync(file))), tab);
});

test('le mot de passe coché : « Enregistrer » demande où écrire, et le nouveau fichier est protégé', async () => {
  const { file, asked, scope, save } = await openApp('contrat.pdf', { passwordProtected: true, userPassword: PASSWORD });
  const before = fs.readFileSync(file);
  assert.equal(await save('contrat 2.pdf'), true, String(scope.failures[0]));
  assert.deepEqual(asked, ['Contrat.pdf']);
  assert.deepEqual(fs.readFileSync(file), before);
  await assert.rejects(readPages(at('contrat 2.pdf')), { name: 'PasswordException' });
  assert.deepEqual(await readPages(at('contrat 2.pdf'), PASSWORD), TEXTS);
  assert.equal(scope.activeTabIsDirty, false);
});

test('le mot de passe coché et vide : « Enregistrer » le dit, et rien n’est écrit', async () => {
  const { file, asked, scope, save } = await openApp('vide.pdf', { passwordProtected: true, userPassword: '' });
  const before = fs.readFileSync(file);
  assert.equal(await save('vide 2.pdf'), false);
  assert.ok(scope.failures[0] instanceof MissingPasswordError);
  assert.deepEqual(asked, []);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.equal(fs.existsSync(at('vide 2.pdf')), false);
  assert.equal(scope.activeTabIsDirty, true);
});

/** Un document ouvert avec un mot de passe, ajouté à la suite de l'onglet. */
async function addProtected(scope) {
  const doc = await PDFDocument.create();
  doc.addPage([300, 400]).drawText('Page protégée', { x: 40, y: 300, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) });
  const added = await inspectPdfBytes(await doc.save(), 'protege.pdf');
  added.sourceDoc.openedWithPassword = true;
  scope.sourceDocs = [...scope.sourceDocs, added.sourceDoc];
  scope.pages = [...scope.pages, ...added.pages];
  scope.activeTabIsDirty = true;
  return added.pages;
}

test('une page d’un document protégé ajoutée à l’onglet : « Enregistrer » demande où écrire, une seule fois', async () => {
  const { file, asked, scope, save } = await openApp('dossier.pdf');
  assert.equal(await save(), true);
  const before = fs.readFileSync(file);
  await addProtected(scope);
  assert.equal(await save('dossier 2.pdf'), true, String(scope.failures[0]));
  assert.deepEqual(asked, ['Contrat.pdf']);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.deepEqual(await readPages(at('dossier 2.pdf')), [...TEXTS, 'Page protégée']);
  // Le nouveau fichier a déjà cette page : il se réécrit sur place.
  scope.pages = scope.pages.slice(1);
  assert.equal(await save(), true);
  assert.deepEqual(asked, []);
  assert.deepEqual(await readPages(at('dossier 2.pdf')), [TEXTS[1], 'Page protégée']);
});

test('une page protégée remplacée par son image suit la même règle ; retirée, elle ne compte plus', async () => {
  const { file, asked, scope, save } = await openApp('annexes.pdf');
  const [page] = await addProtected(scope);
  const own = scope.pages.slice(0, 2);
  const image = await inspectPdfBytes(new Uint8Array(fs.readFileSync(file)), 'image.pdf');
  scope.sourceDocs = [...scope.sourceDocs, { ...image.sourceDoc, madeFrom: `${page.sourceDocId}#${page.sourcePageIndex}` }];
  scope.pages = [...own, image.pages[0]];
  await save('annexes 2.pdf');
  assert.deepEqual(asked, ['Contrat.pdf']);
  const kept = await openApp('sans annexe.pdf');
  await addProtected(kept.scope);
  kept.scope.pages = kept.scope.pages.slice(0, 2);
  assert.equal(await kept.save(), true);
  assert.deepEqual(kept.asked, []);
});

test('l’export, lui, applique ces réglages', async () => {
  const { file, scope, exportNow } = await openApp('devis.pdf');
  assert.equal(await exportNow('devis-kaona.pdf'), 'done');
  // Pages en images, en-tête et numéros par-dessus, page récapitulative à la fin.
  const pages = await readPages(at('devis-kaona.pdf'));
  assert.equal(pages.length, 3);
  assert.match(pages[0], /EN-TETE INVENTE/);
  assert.doesNotMatch(pages[0], /Camille/);
  Object.assign(scope.exportSettings, { passwordProtected: true, userPassword: PASSWORD });
  assert.equal(await exportNow('devis-protege.pdf'), 'done');
  await assert.rejects(readPages(at('devis-protege.pdf')), { name: 'PasswordException' });
  assert.deepEqual(await readPages(file), TEXTS);
});

test('« Enregistrer sous » écrit le même document, et l’onglet continue dans ce fichier', async () => {
  const { file, asked, save, saveAs } = await openApp('bail.pdf');
  assert.equal(await saveAs('bail 2.pdf'), true);
  assert.deepEqual(asked, ['Contrat.pdf']);
  assert.deepEqual(await readPages(at('bail 2.pdf')), TEXTS);
  fs.writeFileSync(file, 'autre contenu');
  assert.equal(await save(), true);
  assert.deepEqual(asked, []);
  assert.deepEqual(await readPages(at('bail 2.pdf')), TEXTS);
  assert.equal(fs.readFileSync(file, 'utf8'), 'autre contenu');
});

test('« Enregistrer sous » avec le mot de passe coché : le fichier est protégé, et « Enregistrer » ne lui retire pas', async () => {
  const { asked, scope, save, saveAs } = await openApp('paie.pdf', { passwordProtected: true, userPassword: PASSWORD });
  assert.equal(await saveAs('paie 2.pdf'), true);
  await assert.rejects(readPages(at('paie 2.pdf')), { name: 'PasswordException' });
  assert.deepEqual(await readPages(at('paie 2.pdf'), PASSWORD), TEXTS);
  scope.exportSettings = { ...scope.exportSettings, passwordProtected: false };
  assert.equal(await save('paie 3.pdf'), true);
  assert.deepEqual(asked, ['Contrat.pdf']);
  await assert.rejects(readPages(at('paie 2.pdf')), { name: 'PasswordException' });
  assert.deepEqual(await readPages(at('paie 3.pdf')), TEXTS);
  // Le nouveau fichier n'a pas de mot de passe : « Enregistrer » y écrit directement.
  assert.equal(await save(), true);
  assert.deepEqual(asked, []);
});

test('« Enregistrer sous » avec le mot de passe coché et vide : rien n’est écrit', async () => {
  const { asked, scope, saveAs } = await openApp('note.pdf', { passwordProtected: true, userPassword: ' ' });
  assert.equal(await saveAs('note 2.pdf'), false);
  assert.ok(scope.failures[0] instanceof MissingPasswordError);
  assert.deepEqual(asked, []);
  assert.equal(fs.existsSync(at('note 2.pdf')), false);
});

const hashOnDisk = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();

test('l’empreinte de la page ajoutée est celle du fichier de l’onglet, à chaque étape', async () => {
  const { file, scope, save, saveAs, exportNow } = await openApp('acte.pdf');
  scope.exportSettings = { ...DOCUMENT_SETTINGS };
  const sealPage = async (name) => {
    assert.equal(await exportNow(name), 'done', String(scope.failures[0]));
    return (await readPages(at(name))).at(-1).replace(/\s+/g, ' ');
  };
  const opened = await sealPage('acte empreinte 1.pdf');
  assert.ok(opened.includes(hashOnDisk(file)) && opened.includes('« acte.pdf »'), opened);

  // Enregistré sous un autre nom : le nom et l'empreinte sont ceux du nouveau fichier.
  assert.equal(await saveAs('acte 2.pdf'), true);
  const attached = await sealPage('acte empreinte 2.pdf');
  assert.ok(attached.includes(hashOnDisk(at('acte 2.pdf'))) && attached.includes('« acte 2.pdf »'), attached);

  // Réécrit sur place après un changement : l'empreinte suit le fichier.
  const before = hashOnDisk(at('acte 2.pdf'));
  scope.pages = scope.pages.slice(0, 1);
  assert.equal(await save(), true);
  assert.notEqual(hashOnDisk(at('acte 2.pdf')), before);
  assert.ok((await sealPage('acte empreinte 3.pdf')).includes(hashOnDisk(at('acte 2.pdf'))));

  // Une page venue d'un autre fichier : aucune empreinte, et la page le dit.
  const other = await inspectPdfBytes(new Uint8Array(fs.readFileSync(file)), 'annexe.pdf');
  other.sourceDoc.openedFile = 'annexe.pdf';
  scope.sourceDocs = [...scope.sourceDocs, other.sourceDoc];
  scope.pages = [...scope.pages, other.pages[1]];
  const merged = await sealPage('acte empreinte 4.pdf');
  assert.match(merged, /ne donne pas d’empreinte/);
  assert.doesNotMatch(merged, /[0-9A-F]{64}/);
});

test('le mot de passe d’un fichier enregistré n’empêche pas de le reconnaître à son empreinte', async () => {
  const { scope, saveAs } = await openApp('solde.pdf', { passwordProtected: true, userPassword: PASSWORD });
  assert.equal(await saveAs('solde 2.pdf'), true);
  assert.deepEqual(await scope.printedFingerprint(), { name: 'solde 2.pdf', sha256: hashOnDisk(at('solde 2.pdf')).toLowerCase() });
});

for (const [how, more] of [['', {}], [' avec un mot de passe', { passwordProtected: true, userPassword: PASSWORD }]]) {
  test(`une copie caviardée enregistrée${how} : la session du disque n’a plus le document d’origine`, async () => {
    const { scope, saveAs } = await openApp(`dossier${how}.pdf`, more);
    Object.assign(scope, {
      hasRedactions, redactedFileName,
      annotations: [{ id: 'z', type: 'redact', pageId: scope.pages[0].id, x: 0.1, y: 0.2, width: 0.8, height: 0.1, backgroundColor: '#09090b', text: '' }],
    });
    const session = async () => {
      const { sourceDocs, pages, annotations, metadata, watermark, markdownSource, presentationDeck, customBookmarks } = scope;
      const tab = {
        id: 'a', title: metadata.title, activePageIndex: 1, sourceDocs, pages, annotations, metadata, watermark, markdownSource, presentationDeck, customBookmarks,
        originFilePath: scope.activeOriginFilePath, isDirty: scope.activeTabIsDirty,
        writtenFile: scope.writtenFilesRef.current.get('a'), writtenCopy: scope.writtenCopiesRef.current.get('a'),
      };
      await saveWorkspaceSessionToIndexedDb({ activeTabId: 'a', savedAt: 1, tabs: [tab] });
      return (await loadWorkspaceSessionFromIndexedDb())?.tabs ?? [];
    };
    const textOf = async ([tab]) => (await Promise.all(tab.sourceDocs.map(async ({ bytes }) => {
      const doc = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
      return Promise.all(Array.from({ length: doc.numPages }, async (_, i) => (await (await doc.getPage(i + 1)).getTextContent()).items.map((item) => item.str).join(' ')));
    }))).flat().join('\n');
    assert.match(await textOf(await session()), /Camille Martin/, 'avant l’enregistrement, tout le travail est gardé');

    assert.equal(await saveAs(`dossier${how} (caviardé).pdf`), true, String(scope.failures[0]));
    const kept = await session();
    if (more.passwordProtected) {
      assert.deepEqual(kept, [], 'un fichier à mot de passe n’est pas gardé en clair');
    } else {
      assert.doesNotMatch(await textOf(kept), /Camille|Martin/);
      assert.deepEqual(kept[0].sourceDocs[0].bytes, new Uint8Array(fs.readFileSync(scope.activeOriginFilePath)));
      assert.deepEqual([kept[0].annotations, kept[0].originFilePath, kept[0].activePageIndex, kept[0].isDirty], [[], scope.activeOriginFilePath, 1, false]);
      // Reprise après une fermeture brutale : la copie se réécrit sans question, et reste une copie caviardée.
      assert.equal(isRedactedCopy(kept[0].writtenFile, kept[0].originFilePath, kept[0].sourceDocs), true);
      assert.equal(await rewriteRisk(kept[0].writtenFile, kept[0].originFilePath, kept[0]), null);
      assert.equal(fileFingerprint({ ...kept[0], written: undefined }).sha256.toUpperCase(), hashOnDisk(scope.activeOriginFilePath));
    }

    // Une modification depuis : tout l'onglet revient dans la session, pour ne rien perdre.
    scope.annotations = [...scope.annotations, { id: 't', type: 'text', pageId: scope.pages[1].id, x: 0.1, y: 0.5, width: 0.4, height: 0.05, text: 'Note ajoutée' }];
    const changed = await session();
    assert.equal(changed[0].annotations.length, 2, 'même sans marque « modifié »');
    scope.activeTabIsDirty = true;
    assert.equal((await session())[0].annotations.length, 2);
  });
}
