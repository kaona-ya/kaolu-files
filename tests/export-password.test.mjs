// La protection par mot de passe cochée à l'export : elle s'applique, ou rien n'est écrit.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { appCallback, appState } from './helpers/app-callback.mjs';

const { inspectPdfBytes, exportWorkspaceToPdfBytes } = await import('../src/utils/pdfEngine.ts');
const { compileDestructivelyRedactedPdfBytes } = await import('../src/utils/smartAutoRedactEngine.ts');
const { MissingPasswordError, ImagePasswordError, PasswordCharacterError, assertExportPassword, assertImageExport, withExportPassword } = await import('../src/utils/exportPassword.ts');
const { unlockPasswordProtectedPdfBytes } = await import('../src/utils/pdfProTools.ts');
const { refusalText } = await import('../src/utils/failureText.ts');
const { PLAIN_FACTS } = await import('../src/i18n/plainFactStrings.ts');

const PASSWORD = 'mot-de-passe-invente';
const settings = (more) => ({ format: 'pdf', compressionPreset: 'lossless', imageQuality: 0.9, dpiScale: 1, flattenSignatures: false, pageNumbering: 'none', ...more });

async function workspace() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of ['Nom : Camille Martin', 'Page publique']) doc.addPage([300, 400]).drawText(text, { x: 40, y: 300, size: 12, font });
  const { sourceDoc, pages, metadata } = await inspectPdfBytes(await doc.save(), 'essai.pdf');
  return { sourceDocs: [sourceDoc], pages, annotations: [], metadata, watermark: { enabled: false } };
}
const read = (bytes, password) => pdfjs.getDocument({ data: bytes.slice(), password, verbosity: 0 }).promise;
async function assertLocked(bytes, pageCount) {
  await assert.rejects(read(bytes), { name: 'PasswordException' });
  assert.equal((await read(bytes, PASSWORD)).numPages, pageCount);
}

// Pages gardées telles quelles, puis pages redessinées en images : deux chemins d'écriture.
for (const [how, more] of [['pages gardées', {}], ['pages en images', { compressionPreset: 'compact', colorFilter: 'grayscale' }]]) {
  test(`export, ${how} : le mot de passe s’applique ; vide ou en espaces, l’export est refusé`, async () => {
    const work = await workspace();
    let touched = false;
    for (const userPassword of [undefined, '', '   ', '\t ']) {
      const postProcess = async (b) => ((touched = true), b);
      await assert.rejects(exportWorkspaceToPdfBytes({ ...work, postProcess, exportSettings: settings({ ...more, passwordProtected: true, userPassword }) }), MissingPasswordError);
    }
    assert.equal(touched, false);
    await assertLocked(await exportWorkspaceToPdfBytes({ ...work, exportSettings: settings({ ...more, passwordProtected: true, userPassword: PASSWORD }) }), 2);
    // Case décochée : un mot de passe resté dans le champ ne compte pas.
    assert.equal((await read(await exportWorkspaceToPdfBytes({ ...work, exportSettings: settings({ ...more, passwordProtected: false, userPassword: PASSWORD }) }))).numPages, 2);
  });
}

for (const flattenAllPages of [false, true]) {
  test(`export caviardé${flattenAllPages ? ', toutes les pages en images' : ''} : même règle`, async () => {
    const { annotations, ...work } = await workspace();
    const zone = { id: 'z', type: 'redact', pageId: work.pages[0].id, x: 0.1, y: 0.18, width: 0.8, height: 0.1, backgroundColor: '#09090b', text: '' };
    const compile = (password) => compileDestructivelyRedactedPdfBytes({ ...work, existingAnnotations: annotations, newRedactionsByPage: { [zone.pageId]: [zone] }, flattenAllPages, password });
    await assert.rejects(compile({ passwordProtected: true, userPassword: ' ' }), MissingPasswordError);
    await assertLocked(await compile({ passwordProtected: true, userPassword: PASSWORD }), 2);
    assert.equal((await read(await compile({ passwordProtected: false, userPassword: '' }))).numPages, 2);
  });
}

test('un mot de passe accepté rouvre le fichier, tel qu’il a été tapé', async () => {
  const work = await workspace();
  const all = Array.from({ length: 0x100 }, (_, code) => String.fromCharCode(code));
  const accepted = all.filter((ch) => {
    try {
      assertExportPassword({ passwordProtected: true, userPassword: `a${ch}b` });
      return true;
    } catch (err) {
      assert.ok(err instanceof PasswordCharacterError);
      return false;
    }
  });
  // L'ASCII visible, puis le latin-1 sans l'espace insécable ni le trait d'union invisible.
  assert.deepEqual(accepted, all.filter((_, code) => (code >= 0x20 && code <= 0x7e) || (code >= 0xa1 && code <= 0xff && code !== 0xad)));
  const plain = await exportWorkspaceToPdfBytes({ ...work, exportSettings: settings() });
  for (const [typed, reopened] of [
    ...Array.from({ length: Math.ceil(accepted.length / 30) }, (_, i) => `x${accepted.slice(i * 30, i * 30 + 30).join('')}x`),
    'Été à Nîmes, ça brûle',
    'çüñàèé',
  ].map((p) => [p, p]).concat([['e\u0301te\u0301', 'été']])) {
    const locked = await withExportPassword(plain, { passwordProtected: true, userPassword: typed });
    await assert.rejects(read(locked), { name: 'PasswordException' });
    // Un mot de passe de plus de 32 lettres est coupé à la même place des deux côtés.
    assert.equal((await read(locked, reopened)).numPages, 2, JSON.stringify(typed));
    // Dans l'appli, la forme collée aussi l'ouvre.
    assert.equal((await PDFDocument.load(await unlockPasswordProtectedPdfBytes(locked, typed))).getPageCount(), 2, JSON.stringify(typed));
  }
});

test('un caractère que les lecteurs ne relisent pas est nommé, et rien n’est écrit', async () => {
  const work = await workspace();
  for (const [userPassword, character, shown] of [
    ['cœur', 'œ', '« œ »'],
    ['l’été', '’', '« ’ »'],
    ['100€', '€', '« € »'],
    ['пароль', 'п', '« п »'],
    ['مرور', 'م', '« م »'],
    ['clé😀', '😀', '« 😀 »'],
    ['mot\u202f!', '\u202f', 'U+202F'],
    ['mot\u00a0!', '\u00a0', 'U+00A0'],
    ['mot\t!', '\t', 'U+0009'],
    ['x\u0301', '\u0301', 'U+0301'],
    [' bord', ' ', 'commence ou finit par une espace'],
    ['bord ', ' ', 'commence ou finit par une espace'],
  ]) {
    let touched = false;
    const postProcess = async (b) => ((touched = true), b);
    const refused = await exportWorkspaceToPdfBytes({ ...work, postProcess, exportSettings: settings({ passwordProtected: true, userPassword }) }).catch((err) => err);
    assert.ok(refused instanceof PasswordCharacterError, userPassword);
    assert.equal(refused.character, character);
    assert.ok(refusalText(refused, 'fr').includes(shown), refusalText(refused, 'fr'));
    assert.equal(touched, false);
  }
});

test('le refus se dit dans chaque langue', () => {
  for (const [lang, text] of Object.entries(PLAIN_FACTS.passwordMissing)) {
    assert.equal(refusalText(new MissingPasswordError(), lang), text);
    assert.equal(refusalText(new ImagePasswordError(), lang), PLAIN_FACTS.passwordImage[lang]);
    assert.equal(refusalText(new PasswordCharacterError(' '), lang), PLAIN_FACTS.passwordEdgeSpace[lang]);
    assert.ok(refusalText(new PasswordCharacterError('œ'), lang).includes('œ'), lang);
    assert.ok(refusalText(new PasswordCharacterError('\u00a0'), lang).includes('U+00A0'), lang);
  }
  for (const key of ['passwordCharacter', 'passwordInvisible']) {
    for (const [lang, text] of Object.entries(PLAIN_FACTS[key])) assert.match(text, /\{character\}/, `${lang}.${key}`);
  }
});

test('une image demandée avec un mot de passe n’est pas écrite sans lui', async () => {
  assert.throws(() => assertImageExport({ passwordProtected: true, userPassword: PASSWORD }), ImagePasswordError);
  assertImageExport({ passwordProtected: false, userPassword: PASSWORD });
  for (const name of ['handleExportNow', 'handleQuickExportFormat']) {
    const failures = [];
    const never = async () => assert.fail('rien ne doit être préparé ni écrit');
    const scope = {
      pages: [{}], sourceDocs: [], annotations: [], watermark: {}, metadata: { title: 'Essai' }, magic: {}, cryptoSeal: { enabled: false }, language: 'fr',
      exportSettings: { format: 'png', passwordProtected: true, userPassword: PASSWORD },
      documentFileBase: (title) => title, setIsExporting() {}, showToast() {}, playKaonaSound() {}, tx: () => '', console: { error() {} },
      failureText: (err) => failures.push(err), assertImageExport, compileImagesExport: never, saveThenTell: never, saveBytesToDisk: never,
    };
    // Sans message dans la fonction, le refus remonte à l'écoute générale des erreurs, qui l'affiche.
    await appCallback(name, scope)('png').catch((err) => failures.push(err));
    assert.ok(failures[0] instanceof ImagePasswordError, `${name} : ${failures[0]}`);
  }
});

test('un export de mise en page refusé le dit, et n’écrit rien', async () => {
  const names = ['handleSplitAllPagesToZip', 'handleExportTwoUpPdf', 'handleExportFourUpPdf', 'handleExportBookletPdf', 'handleExportWithLegalBatesNow'];
  for (const name of names) {
    const shown = [];
    const busy = [];
    const scope = {
      pages: [{}], sourceDocs: [], annotations: [], watermark: {}, metadata: { title: 'Essai' }, magic: {}, legalBates: {}, language: 'fr',
      exportSettings: { format: 'pdf', passwordProtected: true, userPassword: 'cœur' },
      documentFileBase: (title) => title, setIsExporting: (value) => busy.push(value), tx: (words) => words[0],
      createTwoUpPdfBytes() {}, createFourUpPdfBytes() {}, createBookletPdfBytes() {}, applyLegalHeaderFooterAndBatesToPdfBytes() {},
      JSZip: class { file() {} generateAsync() { assert.fail('rien ne doit être rassemblé'); } },
      exportWorkspaceToPdfBytes: async () => { throw new PasswordCharacterError('œ'); },
      saveBytesToDisk: async () => assert.fail('rien ne doit être écrit'),
      failureText: (err, fallback) => refusalText(err, 'fr') ?? fallback, showToast: (text) => shown.push(text),
    };
    await appCallback(name, scope)();
    assert.equal(shown.length, 1, name);
    assert.ok(shown[0].includes('œ'), `${name} : ${shown[0]}`);
    assert.deepEqual(busy, [true, false], name);
  }
});

/** Le lot en mode sécurité, sur un document, avec ce que la personne a coché et tapé. */
async function batch({ protect, password }) {
  const folder = [];
  const file = new File([await (await PDFDocument.create().then((doc) => (doc.addPage([300, 400]), doc))).save()], 'fiche.pdf', { type: 'application/pdf' });
  const scope = {
    window: { kaonaDesktop: { writeFileToDirectory: async ({ fileName, buffer }) => (folder.push([fileName, buffer]), { ok: true, filePath: fileName }), selectDirectory: async () => ((scope.folderAsked = true), { path: '/home/user/sortie' }) } },
    mode: 'security', outputMode: 'folder', chosenFolder: '/home/user/sortie', fileSuffix: '-kaona', isFr: true, language: 'fr',
    batchProtect: protect, batchPassword: password, batchSanitize: true, batchFlatten: false, batesStart: 1, markdownTheme: 'normal',
    cancelRef: { current: false }, folderAsked: false,
    assertExportPassword, refusalText, exportWorkspaceToPdfBytes, inspectPdfBytes, sanitizeAndRepairPdfBytes: async (bytes) => bytes,
    normalizeInputFileToPdfBytes: async (f) => new Uint8Array(await f.arrayBuffer()), clearPdfjsCache() {}, formatBytes: String,
    stripExt: (name) => name.replace(/\.[^.]+$/, ''), getExt: (name) => name.split('.').pop(), tx: () => '', playKaonaSound() {}, onShowToast() {}, showToast() {},
  };
  appState(scope, 'queue', [{ id: '1', name: 'fiche.pdf', file, originalBytes: file.size, status: 'pending' }]);
  for (const [name, value] of [['isRunning', false], ['doneCount', 0], ['summaryMsg', null], ['refusal', null], ['chosenFolder', '/home/user/sortie']]) appState(scope, name, value);
  await appCallback('runBatch', scope, 'components/BatchStudioModal.tsx')();
  return { folder, scope };
}

test('le lot : protection demandée sans mot de passe utilisable, rien n’est écrit et le message est celui de l’export', async () => {
  for (const [password, error] of [['', new MissingPasswordError()], ['   ', new MissingPasswordError()], ['cœur', new PasswordCharacterError('œ')]]) {
    const { folder, scope } = await batch({ protect: true, password });
    assert.deepEqual(folder, []);
    assert.equal(scope.refusal, refusalText(error, 'fr'));
    assert.equal(scope.summaryMsg, null);
    assert.equal(scope.queue[0].status, 'pending');
    assert.equal(scope.isRunning, false);
  }
  const { folder, scope } = await batch({ protect: true, password: 'clé été' });
  assert.equal(scope.refusal, null);
  assert.equal(folder.length, 1, scope.queue[0].errorMsg);
  await assert.rejects(read(folder[0][1]), { name: 'PasswordException' });
  assert.equal((await read(folder[0][1], 'clé été')).numPages, 1);
  // Sans protection demandée, le nettoyage seul reste possible.
  const cleaned = await batch({ protect: false, password: '' });
  assert.equal((await read(cleaned.folder[0][1])).numPages, 1);
});
