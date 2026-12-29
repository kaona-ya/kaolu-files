// Une copie caviardée déjà écrite : si l'écrire maintenant y rend lisible un passage qu'elle cache,
// la question est posée ; si rien n'a changé, ou pour un document sans rapport, elle ne l'est pas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const { inspectPdfBytes } = await import('../src/utils/pdfEngine.ts');
const { rememberWritten, rewriteRisk, isRedactedCopy, pageKey } = await import('../src/utils/writtenZones.ts');
const { exportWorkspaceToPdfBytes } = await import('../src/utils/pdfEngine.ts');
const { sanitizeAndRepairPdfBytes, createTwoUpPdfBytes } = await import('../src/utils/pdfProTools.ts');
const { isRedactedName, otherFileName } = await import('../src/utils/redactedSave.ts');
const { isMarkedRedacted } = await import('../src/utils/redactedMark.ts');
const uncoversFile = async (...args) => (await rewriteRisk(...args)) === 'uncovered';
const typed = await import('../src/utils/typedFormValues.ts');

const FILE = '/home/user/lettre (caviardé).pdf';
const ZONE = { type: 'redact', x: 0.1, y: 0.28, width: 0.6, height: 0.08, backgroundColor: '#09090b', text: '' };

async function letter(name, { second = 'Texte public', title, field } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [a, b] = [doc.addPage([400, 500]), doc.addPage([400, 500])];
  a.drawText(name, { x: 60, y: 335, size: 10, font });
  b.drawText(second, { x: 60, y: 335, size: 10, font });
  if (title) doc.setTitle(title);
  if (field) doc.getForm().createTextField(field).addToPage(b, { x: 60, y: 100, width: 120, height: 20 });
  return doc.save();
}
/** Deux pages qui ne sont que des images : aucun texte à lire. */
async function scan(mark) {
  const doc = await PDFDocument.create();
  for (const shift of [0, 60]) {
    const canvas = createCanvas(200, 250);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 200, 250);
    ctx.fillStyle = '#000';
    ctx.fillRect(30 + mark, 80 + shift, 90, 8);
    doc.addPage([400, 500]).drawImage(await doc.embedPng(canvas.toBuffer('image/png')), { x: -1, y: -1, width: 402, height: 502 });
  }
  return doc.save();
}
async function open(bytes, name = 'lettre.pdf') {
  const { sourceDoc, pages, metadata } = await inspectPdfBytes(bytes, name);
  return { sourceDocs: [sourceDoc], pages, metadata, annotations: [] };
}
const zoneOn = (page, more = {}) => ({ id: `z-${page.id}`, pageId: page.id, ...ZONE, ...more });
/** Le document ouvert, sa première page caviardée, et ce qu'on retient de son écriture. */
async function redactedCopy(bytes) {
  const work = await open(bytes);
  work.annotations = [zoneOn(work.pages[0])];
  return { work, written: await rememberWritten(FILE, work) };
}
const append = (work, added, pages = added.pages) => ({
  ...work,
  sourceDocs: [...work.sourceDocs, ...added.sourceDocs],
  pages: [...work.pages, ...pages],
});
const without = (work, page) => ({
  ...work,
  pages: work.pages.filter((p) => p !== page),
  annotations: work.annotations.filter((a) => a.pageId !== page.id),
});

for (const [kind, original, other] of [
  ['texte', () => letter('Camille Martin'), () => letter('Une autre lettre')],
  ['scanné', () => scan(0), () => scan(25)],
]) {
  test(`${kind} : l’original ajouté à la suite pose la question, un autre document non`, async () => {
    const bytes = await original();
    const { work, written } = await redactedCopy(bytes);
    assert.equal(await uncoversFile(written, FILE, work), false, 'rien n’a changé');
    const twice = append(work, await open(bytes.slice()));
    assert.equal(await uncoversFile(written, FILE, twice), true);
    assert.equal(await uncoversFile(written, '/home/user/lettre (2).pdf', twice), false, 'un autre fichier');
    const covered = { ...twice, annotations: [...work.annotations, zoneOn(twice.pages[2])] };
    assert.equal(await uncoversFile(written, FILE, covered), false, 'la page ajoutée est caviardée aussi');
    assert.equal(await uncoversFile(written, FILE, append(work, await open(await other()))), false);
    const added = await open(bytes.slice());
    assert.equal(await uncoversFile(written, FILE, append(work, added, [added.pages[1]])), false, 'une page que rien ne cachait');
  });

  test(`${kind} : la page caviardée supprimée puis remise depuis le disque pose la question`, async () => {
    const bytes = await original();
    const { work, written } = await redactedCopy(bytes);
    const removed = without(work, work.pages[0]);
    assert.equal(await uncoversFile(written, FILE, removed), false);
    const after = await rememberWritten(FILE, removed, written);
    const added = await open(bytes.slice());
    for (const record of [written, after]) {
      assert.equal(await uncoversFile(record, FILE, append(removed, added, [added.pages[0]])), true);
    }
  });

  test(`${kind} : la session reprise garde la règle`, async () => {
    const bytes = await original();
    const { work, written } = await redactedCopy(bytes);
    const saved = structuredClone({ work, written });
    assert.equal(await uncoversFile(saved.written, FILE, saved.work), false);
    assert.equal(await uncoversFile(saved.written, FILE, append(saved.work, await open(bytes.slice()))), true);
    for (const doc of saved.work.sourceDocs) delete doc.contentHash;
    const older = await rememberWritten(FILE, saved.work);
    assert.equal(await uncoversFile(older, FILE, append(saved.work, await open(bytes.slice()))), true, 'document sans empreinte');
  });
}

test('le même texte dans un autre fichier pose la question', async () => {
  const { work, written } = await redactedCopy(await letter('Camille Martin'));
  assert.equal(await uncoversFile(written, FILE, append(work, await open(await letter('Vu', { second: 'Copie : Camille Martin' })))), true);
});

test('une valeur déjà lisible ailleurs, ou une zone de plus, ne pose pas la question', async () => {
  const { work, written } = await redactedCopy(await letter('Camille Martin', { second: 'Camille Martin et Alix Durand, puis Alix Durand' }));
  assert.equal(written.shown.times, 1);
  assert.equal(await uncoversFile(written, FILE, work), false);
  const more = { ...work, annotations: [...work.annotations, { ...zoneOn(work.pages[1], { width: 0.32 }), id: 'z2' }] };
  assert.equal(await uncoversFile(written, FILE, more), false);
  const { [1]: second } = work.pages;
  assert.equal(await uncoversFile(written, FILE, append(work, work, [{ ...second, id: 'copie' }])), true, 'elle se lirait une fois de plus');
});

test('une saisie de formulaire n’empêche pas de reconnaître le fichier de départ', async () => {
  const bytes = await letter('x', { field: 'ville' });
  const work = await open(bytes);
  typed.rememberTypedValue(work.sourceDocs[0].id, 'ville', 'Brest');
  try {
    work.sourceDocs = await typed.withTypedValues(work.sourceDocs);
    work.annotations = [zoneOn(work.pages[0])];
    const written = await rememberWritten(FILE, work);
    assert.equal(await uncoversFile(written, FILE, work), false);
    assert.equal(await uncoversFile(written, FILE, append(work, await open(bytes.slice()))), true);
  } finally {
    typed.forgetTypedValues(work.sourceDocs[0].id);
  }
});

test('le titre qui reprendrait la valeur pose la question', async () => {
  const { work, written } = await redactedCopy(await letter('Camille Martin', { title: 'Bail Camille Martin' }));
  assert.equal(await uncoversFile(written, FILE, work), false);
  const removed = without(work, work.pages[0]);
  assert.equal(await uncoversFile(written, FILE, removed), true);
  assert.equal(await uncoversFile(written, FILE, { ...removed, metadata: { ...work.metadata, title: 'Bail' } }), false);
});

test('un document qui ne se lit plus pose la question', async () => {
  const { work, written } = await redactedCopy(await letter('Camille Martin'));
  const broken = { ...work, sourceDocs: work.sourceDocs.map((d) => ({ ...d, bytes: new Uint8Array([1, 2, 3]) })) };
  assert.equal(await uncoversFile(written, FILE, broken), true);
});

test('la question vient avant toute écriture, et le nom proposé change', () => {
  const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const save = app.slice(app.indexOf('const handleSaveInPlaceOrPrompt'), app.indexOf('const handleExportNow'));
  assert.ok(save.indexOf('await fileKeptRedacted()') > 0);
  assert.ok(save.indexOf('await fileKeptRedacted()') < save.indexOf('saveFileDirect('));
  assert.equal(app.match(/(?<!await )fileKeptRedacted\(\)/g), null);
  assert.equal(app.match(/(?<!await )noteWrittenFile\(/g), null);
});

const write = (work, more = {}) =>
  exportWorkspaceToPdfBytes({ ...work, watermark: { enabled: false }, ...more });
const marked = async (bytes) => isMarkedRedacted(await PDFDocument.load(bytes, { updateMetadata: false }));
const PLAIN = '/home/user/copie.pdf';

test('la marque est écrite dans une copie caviardée, par chaque chemin, et ne dit rien d’autre', async () => {
  const { work } = await redactedCopy(await letter('Camille Martin'));
  const settings = { format: 'pdf', imageQuality: 0.8, dpiScale: 1, flattenSignatures: false, pageNumbering: 'none' };
  const flat = { exportSettings: { ...settings, compressionPreset: 'compact' } };
  for (const more of [{}, flat, { postProcess: (b) => sanitizeAndRepairPdfBytes(b, false) }, { postProcess: createTwoUpPdfBytes }]) {
    assert.equal(await marked(await write(work, more)), true);
  }
  const doc = await PDFDocument.load(await write(work), { updateMetadata: false });
  const extra = doc.catalog.entries().map(([k, v]) => `${k} ${v}`).filter((e) => /kaona/i.test(e));
  assert.deepEqual(extra, ['/KaonaRedacted true']);
  assert.equal(await marked(await write(await open(await letter('Camille Martin')))), false, 'sans zone, pas de marque');
  assert.equal(await marked(await write({ ...work, pages: [work.pages[1]] })), false, 'une page que rien ne cache');
});

for (const [kind, original] of [['texte', () => letter('Camille Martin')], ['scanné', () => scan(0)]]) {
  test(`${kind} : une copie rouverte ne pose la question que si une page est ajoutée, et une seule fois`, async () => {
    const bytes = await original();
    const copy = await open(await write((await redactedCopy(bytes)).work), 'copie.pdf');
    assert.equal(await rewriteRisk(undefined, PLAIN, copy), null, 'rien n’a changé');
    assert.equal(await rewriteRisk(undefined, PLAIN, { ...copy, pages: [...copy.pages].reverse() }), null, 'pages déplacées');
    const more = append(copy, await open(bytes.slice()));
    assert.equal(await rewriteRisk(undefined, PLAIN, more), 'added');
    const saved = structuredClone(more);
    assert.equal(await rewriteRisk(undefined, PLAIN, saved), 'added', 'session reprise');
    const other = '/home/user/copie (2).pdf';
    const accepted = await rememberWritten(other, more, undefined);
    assert.equal(await rewriteRisk(accepted, other, more), null, 'déjà acceptées');
    assert.equal(await rewriteRisk(accepted, other, append(more, await open(bytes.slice()))), 'added', 'encore une page');
    // Réécrite sans changement, la copie rouverte garde sa marque.
    assert.equal(await marked(await write(copy)), true);
  });
}

test('un scan réécrit par l’appli puis remis dans sa copie caviardée pose la question', async () => {
  const work = await open(await scan(0));
  const rewritten = await write(work);
  const kept = await rememberWritten('/home/user/scan.pdf', work);
  assert.equal(await rewriteRisk(kept, '/home/user/scan.pdf', append(work, await open(await scan(9)))), null, 'un fichier ordinaire');
  const redacted = { ...work, annotations: [zoneOn(work.pages[0])] };
  const written = await rememberWritten(FILE, redacted, kept);
  assert.equal(await rewriteRisk(written, FILE, redacted), null);
  assert.equal(await rewriteRisk(written, FILE, append(redacted, await open(rewritten))), 'added');
});

test('une copie sans marque se reconnaît à son nom', async () => {
  const bytes = await letter('Camille Martin');
  const added = await open(bytes.slice());
  for (const name of ['lettre (caviardé).pdf', 'lettre (Caviardé 2).pdf', 'letter (redacted).pdf', 'lettre (caviarde\u0301).pdf']) {
    const copy = await open(bytes, name);
    assert.equal(await rewriteRisk(undefined, `/home/user/${name}`, copy), null, name);
    assert.equal(await rewriteRisk(undefined, `/home/user/${name}`, append(copy, added)), 'added', name);
    assert.equal(isRedactedCopy(undefined, `/home/user/${name}`, copy.sourceDocs), true);
  }
  const plain = await open(bytes);
  assert.equal(await rewriteRisk(undefined, '/home/user/lettre.pdf', append(plain, added)), null);
});

test('une page vierge ne pose pas la question, une page revenue par annulation si', async () => {
  const { work, written } = await redactedCopy(await letter('Camille Martin'));
  const blank = await open(await letter(' '));
  const from = (madeFrom) => ({ ...blank, sourceDocs: blank.sourceDocs.map((d) => ({ ...d, madeFrom })) });
  assert.equal(await rewriteRisk(written, FILE, append(work, from(null))), null);
  assert.equal(await rewriteRisk(written, FILE, append(work, from(pageKey(work.pages[0])))), null, 'une page déjà là, redressée');
  const foreign = await open(await scan(0));
  const straightened = append({ ...work, sourceDocs: [...work.sourceDocs, ...foreign.sourceDocs] }, from(pageKey(foreign.pages[0])));
  assert.equal(await rewriteRisk(written, FILE, straightened), 'added', 'une page ajoutée, puis redressée');
  const more = append(work, await open(await scan(0)));
  // Écrite sans les pages ajoutées, puis elles reviennent.
  const after = await rememberWritten(FILE, { ...more, pages: work.pages }, written);
  assert.equal(await rewriteRisk(after, FILE, more), 'added');
});

test('une page retirée avant l’enregistrement, puis ramenée, pose la question', async () => {
  for (const original of [() => letter('Camille Martin'), () => scan(0)]) {
    const bytes = await original();
    const copy = await open(await write((await redactedCopy(bytes)).work), 'copie.pdf');
    const added = await open(bytes.slice());
    const half = append(copy, added, [added.pages[1]]);
    const other = '/home/user/copie (2).pdf';
    const accepted = await rememberWritten(other, half, undefined, PLAIN);
    assert.equal(await rewriteRisk(accepted, other, half), null, 'les pages acceptées');
    assert.equal(await rewriteRisk(accepted, other, { ...half, pages: [...half.pages, { ...added.pages[1], id: 'clone' }] }), null, 'une page acceptée, clonée');
    assert.equal(await rewriteRisk(accepted, other, append(copy, added)), 'added', 'la page ramenée');
  }
  // Retirée avant la première écriture de la copie.
  const work = await open(await scan(0));
  const kept = without({ ...work, annotations: [zoneOn(work.pages[1])] }, work.pages[0]);
  const written = await rememberWritten(FILE, kept, undefined, '/home/user/scan.pdf');
  assert.equal(await rewriteRisk(written, FILE, { ...kept, pages: work.pages }), 'added');
});

test('une copie rouverte retrouve sa propre page sans question', async () => {
  const copy = await open(await write((await redactedCopy(await letter('Camille Martin'))).work), 'copie.pdf');
  const written = await rememberWritten(PLAIN, without(copy, copy.pages[1]), undefined, PLAIN);
  assert.equal(await rewriteRisk(written, PLAIN, copy), null);
});

test('le nom d’une copie se reconnaît avec ce que le système y ajoute', () => {
  const suffixes = [' (1)', ' - Copie', ' - Copie (2)', ' - Copy', ' - Kopie', ' - copia', ' — копия', ' - 副本', ' - コピー', ' copie', ' copie 2', ' copy 2', ' Kopie', 'のコピー', ' 복사본', '的副本', ' نسخة', ' kopyası'];
  for (const word of ['(caviardé)', '(redacted)', '(caviardé 2)', '(Redacted 3)']) {
    for (const suffix of ['', ...suffixes]) {
      for (const name of [`lettre ${word}${suffix}.pdf`, `Copie de lettre ${word}.pdf`]) {
        assert.equal(isRedactedName(name), true, name);
        assert.equal(isRedactedName(`C:\\Users\\user\\${name.normalize('NFD')}`), true, `${name}, décomposé`);
      }
    }
  }
  for (const name of ['lettre.pdf', 'lettre (1).pdf', 'lettre caviardé.pdf', 'dossier (caviardé)/lettre.pdf', 'lettre (redacted by me).pdf']) {
    assert.equal(isRedactedName(name), false, name);
  }
  assert.equal(otherFileName('/home/user/lettre (caviardé) (1).pdf', true, 'fr'), 'lettre (caviardé 2).pdf');
  assert.equal(otherFileName('/home/user/lettre (caviardé 2) - Copie.pdf', false, 'fr'), 'lettre (3).pdf');
  assert.equal(otherFileName('/home/user/lettre (4).pdf', false, 'fr'), 'lettre (5).pdf');
});

test('la marque suit le découpage, le nettoyage, le déverrouillage et le dossier', async () => {
  const [{ smartSplitPdfBytes }, { unlockPasswordProtectedPdfBytes, encryptPdfBytesWithPassword }, { buildAntiUsurpationDossierPdf }] = await Promise.all([
    import('../src/utils/pdfSmartSuite.ts'), import('../src/utils/pdfProTools.ts'), import('../src/utils/antiUsurpationEngine.ts'),
  ]);
  const { work } = await redactedCopy(await letter('Camille Martin'));
  for (const [bytes, expected] of [[await write(work), true], [await letter('Camille Martin'), false]]) {
    const chunks = await smartSplitPdfBytes(bytes, [], { mode: 'every-n-pages', everyNPages: 1 }, 'copie');
    assert.equal(chunks.length, 2);
    for (const chunk of chunks) assert.equal(await marked(chunk.bytes), expected, 'découpage');
    assert.equal(await marked(await sanitizeAndRepairPdfBytes(bytes, false)), expected, 'nettoyage');
    assert.equal(await marked(await sanitizeAndRepairPdfBytes(bytes, true)), expected, 'reconstruction');
    const locked = await encryptPdfBytesWithPassword(bytes, 'essai', { allowPrinting: true, allowCopying: true, allowModifying: false });
    assert.equal(await marked(await unlockPasswordProtectedPdfBytes(locked, 'essai')), expected, 'déverrouillage');
    const copy = await open(bytes, 'copie.pdf');
    const config = { presetId: 'custom', recipient: 'Test', purpose: 'Test', dateStr: '1/1/2026', applicantName: '', colorId: 'red', density: 'balanced', opacity: 0.2, angleDeg: -32, includeGuillocheWaves: false, includeBottomLegalBanner: false, generateCoverSummaryPage: false, dossierTitle: 'Dossier', targetMaxSizeMb: null };
    const piece = { id: 'p', fileName: 'piece.pdf', pieceLabel: 'Pièce', mimeOrExt: 'pdf', bytes };
    for (const mode of ['active-workspace', 'multi-pieces']) {
      const { pdfBytes } = await buildAntiUsurpationDossierPdf({ config, mode, ...copy, uploadedPieces: [piece] });
      assert.equal(await marked(pdfBytes), expected, mode);
    }
  }
});
