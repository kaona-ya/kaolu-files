// « Enregistrer sous » donne son fichier à l'onglet ; un export laisse l'onglet à son document.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './helpers/app-loader.mjs';
import { appCallback, appState } from './helpers/app-callback.mjs';
import { startMainProcess } from './helpers/main-process.mjs';

const app = startMainProcess(test);
const { tabFileAfterWrite, detachFrom, openTabOn } = await import('../src/utils/tabFile.ts');
const { contentHashOf } = await import('../src/utils/fileHash.ts');
const read = (file) => fs.readFileSync(file, 'utf8');

/** Un onglet ouvert sur un document, avec les écritures de l'appli : fenêtre d'enregistrement, puis Ctrl+S. */
function openTab(name) {
  const file = path.join(app.home, name);
  fs.writeFileSync(file, `${name} d’origine`);
  app.openFile(file);
  const tab = { file };
  tab.write = async (target, text, { attach, redacted = false }) => {
    app.state.savePath = target;
    const res = await app.call('kaona:save-pdf', {
      buffer: Buffer.from(text), redacted, originPath: tab.file, keepPath: attach ? undefined : tab.file,
    });
    if (res.filePath) tab.file = tabFileAfterWrite(tab.file, res.filePath, attach);
    return res;
  };
  tab.save = (text) => app.call('kaona:save-file-direct', { filePath: tab.file, buffer: Buffer.from(text) });
  return tab;
}

test('après un export caviardé, « Enregistrer » écrit dans le document ouvert, pas dans l’export', async () => {
  const tab = openTab('lettre.pdf');
  const opened = tab.file;
  const exported = path.join(app.home, 'lettre-caviarde.pdf');
  await tab.write(exported, 'copie caviardée', { attach: false, redacted: true });
  assert.equal(tab.file, opened);
  assert.equal((await tab.save('document entier')).ok, true);
  assert.equal(read(exported), 'copie caviardée');
  assert.equal(read(opened), 'document entier');
});

test('après une extraction de pages, « Enregistrer » laisse le fichier extrait tel quel', async () => {
  const tab = openTab('rapport.pdf');
  const exported = path.join(app.home, 'rapport-p2-3.pdf');
  await tab.write(exported, 'pages 2 et 3', { attach: false });
  await tab.save('rapport entier');
  assert.equal(read(exported), 'pages 2 et 3');
});

test('un export choisi sur le document ouvert n’écrit rien', async () => {
  const tab = openTab('bail.pdf');
  const res = await tab.write(tab.file, 'pages 2 et 3', { attach: false });
  assert.equal(res.sameFile, 'bail.pdf');
  assert.equal(read(tab.file), 'bail.pdf d’origine');
});

test('après « Enregistrer sous », « Enregistrer » écrit dans le nouveau fichier', async () => {
  const tab = openTab('note.pdf');
  const opened = tab.file;
  const copy = path.join(app.home, 'note 2.pdf');
  await tab.write(copy, 'v1', { attach: true });
  await tab.save('v2');
  assert.equal(read(copy), 'v2');
  assert.equal(read(opened), 'note.pdf d’origine');
});

test('un document ouvert dans un autre onglet et remplacé par un export est détaché', () => {
  const tabs = [
    { id: 'a', originFilePath: '/home/user/A.pdf' },
    { id: 'b', originFilePath: '/home/user/B.pdf' },
    { id: 'c' },
  ];
  const after = detachFrom(tabs, '\\home\\user\\b.pdf', 'a');
  assert.deepEqual(after.map((t) => t.originFilePath), ['/home/user/A.pdf', undefined, undefined]);
  assert.equal(detachFrom(tabs, '/home/user/D.pdf', 'a'), tabs);
});

/** Le `saveBytesToDisk` de l'application, avec les vraies fenêtres d'enregistrement de `app`. */
function appSave(tabs, activeTabId) {
  const scope = {
    window: {
      kaonaDesktop: {
        savePdf: (buffer, defaultName, filters, redacted, originPath, keepPath) =>
          app.call('kaona:save-pdf', { buffer, defaultName, filters, redacted, originPath, keepPath }),
      },
    },
    annotations: [], sourceDocs: [], pages: [{}], exportSettings: {}, language: 'fr', activeTabId, tabFileAfterWrite, detachFrom,
    hasRedactions: () => false,
    safeRedactionReport: async () => ({ fileName: (name) => name, visibleElsewhere: [] }),
    fileKeptRedacted: async () => undefined,
  };
  for (const text of ['formatBytes', 'shortFileName', 'visibleElsewhereNotice', 'tx', 'questionString', 'safetyString', 'noticeString']) scope[text] = () => '';
  for (const done of ['showToast', 'recordRecentDoc', 'noteWrittenFile', 'keepRedactedInLibrary']) scope[done] = () => {};
  appState(scope, 'tabs', tabs);
  appState(scope, 'activeOriginFilePath', tabs.find((tab) => tab.id === activeTabId).originFilePath);
  appState(scope, 'activeTabIsDirty', true);
  const save = (target, attach) => {
    app.state.savePath = target;
    return appCallback('saveBytesToDisk', scope)(Buffer.from('nouveau'), 'x.pdf', 'application/pdf', 'pdf', undefined, attach);
  };
  return { scope, save };
}

test('dans l’application, un export laisse l’onglet à son fichier et à son travail en cours', async () => {
  const [mine, other] = ['devis.pdf', 'facture.pdf'].map((name) => openTab(name).file);
  const { scope, save } = appSave([{ id: 'a', originFilePath: mine }, { id: 'b', originFilePath: other }], 'a');
  const exported = path.join(app.home, 'devis-kaona.pdf');
  assert.equal(await save(exported), exported);
  assert.equal(scope.activeOriginFilePath, mine);
  assert.equal(scope.activeTabIsDirty, true);
  assert.equal(await save(mine), false);
  assert.equal(read(mine), 'devis.pdf d’origine');
  await save(other);
  assert.deepEqual(scope.tabs.map((tab) => tab.originFilePath), [mine, undefined]);
  assert.equal(scope.activeOriginFilePath, mine);
});

test('dans l’application, « Enregistrer sous » donne son fichier à l’onglet', async () => {
  const mine = openTab('plan.pdf').file;
  const { scope, save } = appSave([{ id: 'a', originFilePath: mine }], 'a');
  const copy = path.join(app.home, 'plan 2.pdf');
  await save(copy, true);
  assert.equal(scope.activeOriginFilePath, copy);
  assert.equal(scope.activeTabIsDirty, false);
});

/** Le `handleFilesSelected` de l'application : `opened` compte les documents vraiment ouverts. */
function appOpen(tabs, activeTabId) {
  const scope = {
    openTabOn, activeTabId, writtenFilesRef: { current: new Map() }, readingComfortMode: 'normal', language: 'fr', opened: 0, pageShown: undefined,
    window: { setTimeout: (run) => run() },
    inspectPdfBytes: () => {
      scope.opened++;
      throw new Error('assez pour ce test');
    },
    checkIfPdfRequiresPassword: async () => false,
    console: { error() {} },
    setActiveStudioModule() {}, showToast() {}, noticeString() {},
    isSupportedEbookOrComicFile: () => false, isSupportedIncomingOfficeOrWebFile: () => false,
  };
  appState(scope, 'tabs', tabs);
  const switchTo = (id) => (scope.activeTabId = id);
  scope.openTabsRef = { current: { tabs, handleSwitchTab: switchTo, navigateToPage: (page) => (scope.pageShown = page) } };
  const open = (file, { mode = 'new-tab', page, also = [] } = {}) => {
    const files = [file, ...also].map((f) => new File([fs.readFileSync(f)], path.basename(f), { type: 'application/pdf' }));
    return appCallback('handleFilesSelected', scope)(files, mode, { [path.basename(file)]: file }, page);
  };
  return { scope, open };
}
const opened = async (id, file) => ({ id, originFilePath: file, sourceDocs: [{ contentHash: await contentHashOf(new Uint8Array(fs.readFileSync(file))) }] });

test('dans l’application, ouvrir un fichier déjà ouvert ramène à son onglet', async () => {
  const [first, second, third] = ['contrat.pdf', 'avenant.pdf', 'annexe.pdf'].map((name) => openTab(name).file);
  const { scope, open } = appOpen([await opened('a', first), await opened('b', second)], 'b');
  await open(first, { page: 3 });
  assert.deepEqual([scope.activeTabId, scope.opened, scope.pageShown], ['a', 0, 3]);
  await open(third);
  assert.deepEqual([scope.activeTabId, scope.opened], ['a', 1]);
  // Ajouter ses pages au document ouvert, ou ouvrir plusieurs fichiers ensemble, reste possible.
  await open(second, { mode: 'merge' });
  await open(second, { also: [third] });
  assert.deepEqual([scope.activeTabId, scope.opened], ['a', 3]);
});

test('un fichier changé par un autre programme s’ouvre à part ; écrit par l’onglet, il y ramène', async () => {
  const file = openTab('releve.pdf').file;
  const tab = await opened('a', file);
  const written = new Map();
  const find = () => openTabOn([tab], file, written, async () => new Uint8Array(fs.readFileSync(file)));
  assert.equal(await find(), tab);
  fs.writeFileSync(file, 'écrit par « Enregistrer »');
  assert.equal(await find(), undefined);
  written.set('a', { path: file, contentHash: await contentHashOf(new Uint8Array(fs.readFileSync(file))) });
  assert.equal(await find(), tab);
  fs.writeFileSync(file, 'écrit par un autre programme');
  assert.equal(await find(), undefined);
});

test('sous Windows, la casse et le sens des barres ne font pas un autre fichier', async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const contentHash = await contentHashOf(bytes);
  const finds = async (open, asked) =>
    Boolean(await openTabOn([{ id: 'a', originFilePath: open, sourceDocs: [{ contentHash }] }], asked, new Map(), async () => bytes));
  assert.equal(await finds('C:\\Photos\\Bail.pdf', 'c:/photos/BAIL.PDF'), true);
  assert.equal(await finds('C:\\Photos\\Bail.pdf', 'D:\\Photos\\Bail.pdf'), false);
  assert.equal(await finds('/home/user/Bail.pdf', '/home/user/Bail.pdf'), true);
  assert.equal(await finds('/home/user/Bail.pdf', '/home/user/bail.pdf'), false);
});

test('dans l’application, seul « Enregistrer sous » rattache l’onglet', () => {
  const code = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(code, /attach = false\n/);
  const attached = [...code.matchAll(/'pdf',\s*undefined,\s*true\s*\)/g)];
  assert.equal(attached.length, 1);
  const from = code.lastIndexOf('useCallback(', attached[0].index);
  assert.match(code.slice(code.lastIndexOf('\n', from), from), /handleSaveAsPdf/);
  // Donnée telle quelle à une fenêtre, elle laisserait passer ce choix.
  assert.doesNotMatch(code, /=\{saveBytesToDisk\}/);
});
