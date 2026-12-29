// Pages caviardées : dans chaque sortie, la zone est d'une seule couleur et rien de ce qu'elle
// recouvre ne se retrouve dans le fichier. Tous les documents sont inventés.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { register } from 'node:module';
import JSZip from 'jszip';
import { loadImage, createCanvas } from '@napi-rs/canvas';
import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFStream, PDFString, StandardFonts, decodePDFRawStream, degrees,
} from 'pdf-lib';

// Un moteur de lecture factice : il garde l'image qu'on lui donne.
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier !== 'tesseract.js') return next(specifier, context);
  const code = 'export const createWorker = async () => ({ recognize: async (canvas) => { globalThis.readByOcr(canvas); return { data: { text: "", blocks: [] } }; }, terminate: async () => {} });';
  return { url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true };
}`));

const engine = await import('../src/utils/pdfEngine.ts');
const { redactionSafeWorkspace } = await import('../src/utils/redactionSafeWorkspace.ts');
const { rememberTypedValue, forgetTypedValues } = await import('../src/utils/typedFormValues.ts');
const { compileDestructivelyRedactedPdfBytes } = await import('../src/utils/smartAutoRedactEngine.ts');
const { buildAntiUsurpationDossierPdf } = await import('../src/utils/antiUsurpationEngine.ts');
const { extractTextAndMarkdownFromWorkspace } = await import('../src/utils/pdfProTools.ts');
const { exportWorkspaceToPptxBytes } = await import('../src/utils/presentationVideoExporter.ts');
const { reconstructStructuredDocument } = await import('../src/utils/documentExportEngine.ts');
const { runLocalDocumentAudit } = await import('../src/utils/pdfLocalAuditEngine.ts');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

const LATIN = { field: 'Zorglub', typed: 'Quartz 77', note: 'Plume verte', free: 'Tambour', stamp: 'Cachalot', under: 'Marmotte', option: 'Belette' };
const RUSSIAN = { ...LATIN, field: 'Борис', typed: 'Казань 77', note: 'Синяя папка', option: 'Соловей' };
const OPEN = 'Texte public';
const KEPT = 'Camille';

/** Tout ce qui se lit dans un PDF : chaînes, flux décompressés, texte dessiné avec une police simple. */
async function readable(bytes) {
  const out = [];
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const seen = new Set();
  const visit = (object) => {
    if (!object || seen.has(object)) return;
    seen.add(object);
    if (object instanceof PDFString || object instanceof PDFHexString) out.push(object.decodeText());
    if (object instanceof PDFArray) object.asArray().forEach(visit);
    if (object instanceof PDFDict) object.values().forEach(visit);
    if (object instanceof PDFStream) {
      visit(object.dict);
      if (object instanceof PDFRawStream && object.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) {
        const text = Buffer.from(decodePDFRawStream(object).decode()).toString('latin1');
        out.push(text, text.replace(/<([0-9A-Fa-f]+)>/g, (_, hex) => Buffer.from(hex, 'hex').toString('latin1')));
      }
    }
  };
  for (const [, object] of doc.context.enumerateIndirectObjects()) visit(object);
  out.push(Buffer.from(bytes).toString('latin1'));
  const opened = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 }).promise;
  for (let i = 1; i <= opened.numPages; i++) {
    const page = await opened.getPage(i);
    out.push((await page.getTextContent()).items.map((t) => t.str).join(' '));
    out.push(JSON.stringify(await page.getAnnotations()));
  }
  out.push(JSON.stringify((await opened.getMetadata()).info));
  return out.join('\n');
}
const assertAbsent = (text, words, where) => {
  for (const word of Object.values(words)) assert.ok(!text.includes(word), `${where} : « ${word} » se lit encore`);
};

/** Page 1 : tout ce qu'un autre logiciel sait poser. Page 2 : le même champ, un autre, un texte. */
async function makeSource(words, { rotate = 0, nativeCrop = false } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const ctx = doc.context;
  const p1 = doc.addPage([400, 500]);
  const p2 = doc.addPage([400, 500]);
  p1.drawText(OPEN, { x: 40, y: 60, size: 14, font });
  p2.drawText(`${OPEN} deux`, { x: 40, y: 60, size: 14, font });
  p1.drawText(words.under, { x: 60, y: 300, size: 14, font });

  const drawing = (text, color = '1 1 0.6', w = 90, h = 24) =>
    ctx.register(ctx.stream(`${color} rg 0 0 ${w} ${h} re f 0 g BT /F1 12 Tf 4 8 Td (${text}) Tj ET`, {
      Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h], Resources: { Font: { F1: font.ref } },
    }));
  const string = (text) => PDFHexString.fromText(text);
  // Un seul champ « identite.nom » sur les deux pages, dans un groupe avec « identite.prenom ».
  const group = ctx.obj({ T: PDFString.of('identite'), Kids: [] });
  const groupRef = ctx.register(group);
  const field = ctx.obj({ FT: 'Tx', T: PDFString.of('nom'), Parent: groupRef, V: string(words.field), DV: string(words.field), Kids: [] });
  const fieldRef = ctx.register(field);
  const widget = (page, rect, extra) => {
    const ref = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Widget', F: 4, Rect: rect, P: page.ref, ...extra }));
    page.node.addAnnot(ref);
    return ref;
  };
  const ascii = /^[\x20-\x7e]*$/.test(words.field) ? words.field : 'Boris';
  field.set(PDFName.of('Kids'), ctx.obj([
    widget(p1, [60, 330, 150, 354], { Parent: fieldRef, AP: { N: drawing(ascii) } }),
    widget(p2, [60, 330, 150, 354], { Parent: fieldRef, AP: { N: drawing(ascii) } }),
  ]));
  const other = widget(p2, [60, 200, 150, 224], { FT: 'Tx', T: PDFString.of('prenom'), Parent: groupRef, V: string(KEPT), TU: string(`voir ${words.field}`), AP: { N: drawing(KEPT) } });
  group.set(PDFName.of('Kids'), ctx.obj([fieldRef, other]));
  const form = doc.getForm();
  form.acroForm.addField(groupRef);
  form.acroForm.dict.set(PDFName.of('XFA'), string(`<xfa>${words.field}</xfa>`));
  // Une liste, elle aussi sur les deux pages, et un signet qui reprend la valeur du champ.
  const choices = [string(words.option), string('Autre')];
  const list = ctx.obj({ FT: 'Ch', Ff: 1 << 17, T: PDFString.of('choix'), V: choices[0], Opt: choices, Kids: [] });
  const listRef = ctx.register(list);
  const optionText = drawing(/^[\x20-\x7e]*$/.test(words.option) ? words.option : 'Option');
  list.set(PDFName.of('Kids'), ctx.obj([
    widget(p1, [160, 316, 250, 328], { Parent: listRef, AP: { N: optionText } }),
    widget(p2, [160, 316, 250, 328], { Parent: listRef, AP: { N: optionText } }),
  ]));
  form.acroForm.addField(listRef);
  const mark = ctx.register(ctx.obj({ Title: string(`Fiche ${words.field}`), Dest: [p2.ref, 'Fit'] }));
  doc.catalog.set(PDFName.of('Outlines'), ctx.register(ctx.obj({ Type: 'Outlines', First: mark, Last: mark, Count: 1 })));
  form.createTextField('adresse').addToPage(p1, { x: 160, y: 330, width: 120, height: 24 });

  const annotation = (page, dict) => {
    const ref = ctx.register(ctx.obj({ Type: 'Annot', F: 4, P: page.ref, ...dict }));
    page.node.addAnnot(ref);
    return ref;
  };
  annotation(p1, { Subtype: 'FreeText', Rect: [160, 290, 250, 314], Contents: string(words.free), AP: { N: drawing(words.free) } });
  annotation(p1, { Subtype: 'Stamp', Rect: [260, 290, 330, 314], Contents: string(words.stamp), AP: { N: drawing(words.stamp, '1 0.6 0.6', 70) } });
  const note = annotation(p1, { Subtype: 'Text', Rect: [290, 330, 310, 350], Contents: string(words.note), AP: { N: drawing('!', '0.6 1 0.6', 20, 20) } });
  annotation(p1, { Subtype: 'Popup', Rect: [300, 100, 390, 150], Parent: note, Contents: string(words.note) });
  annotation(p2, { Subtype: 'Text', F: 2, Rect: [5, 5, 10, 10], Contents: string(words.note) });

  // Les deux pages partagent leurs ressources, dessin et calque caché de la page 1 compris.
  const layer = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of('calque') }));
  doc.catalog.set(PDFName.of('OCProperties'), ctx.obj({ OCGs: [layer], D: { OFF: [layer] } }));
  const hidden = ctx.register(ctx.stream(`BT /F1 12 Tf 4 8 Td (${words.under}) Tj ET`, {
    Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 90, 24], OC: layer, Resources: { Font: { F1: font.ref } },
  }));
  const shared = p1.node.Resources();
  shared.set(PDFName.of('XObject'), ctx.obj({ Dessin: hidden }));
  const fonts2 = p2.node.Resources().lookup(PDFName.of('Font'));
  for (const [key, value] of fonts2.entries()) shared.lookup(PDFName.of('Font')).set(key, value);
  p2.node.set(PDFName.of('Resources'), shared);
  p1.node.addContentStream(ctx.register(ctx.stream('q 1 0 0 1 100 150 cm /Dessin Do Q')));

  doc.setTitle(`Dossier ${words.field}`);
  doc.setKeywords([words.field]);
  if (rotate) p1.setRotation(degrees(rotate));
  if (nativeCrop) p1.setCropBox(20, 30, 360, 450);
  const source = await engine.inspectPdfBytes(await doc.save({ updateFieldAppearances: false }), 'dossier.pdf');
  rememberTypedValue(source.sourceDoc.id, 'adresse', words.typed);
  return source;
}

/** La zone à couvrir, en points de la page source, telle qu'elle se dessine à l'écran. */
const ZONE = [50, 280, 340, 364];
async function zoneOnScreen(source, page) {
  const pdfPage = await (await engine.getPdfjsProxy(source.sourceDoc)).getPage(1);
  const viewport = pdfPage.getViewport({ scale: 1, rotation: (pdfPage.rotate + page.rotation) % 360 });
  const [ax, ay, bx, by] = viewport.convertToViewportRectangle(ZONE);
  let box = { x: Math.min(ax, bx) / viewport.width, y: Math.min(ay, by) / viewport.height, width: Math.abs(ax - bx) / viewport.width, height: Math.abs(ay - by) / viewport.height };
  const crop = page.cropBox;
  if (crop) box = { x: (box.x - crop.x) / crop.width, y: (box.y - crop.y) / crop.height, width: box.width / crop.width, height: box.height / crop.height };
  if (page.pageDecor) {
    const s = page.pageDecor.contentScale;
    box = { x: (1 - s) / 2 + box.x * s, y: (1 - s) / 2 + box.y * s, width: box.width * s, height: box.height * s };
  }
  return box;
}
async function scene(words = LATIN, sourceOptions = {}, pageOptions = {}) {
  const source = await makeSource(words, sourceOptions);
  const pages = source.pages.map((p, i) => (i === 0 ? { ...p, ...pageOptions } : p));
  const zone = await zoneOnScreen(source, pages[0]);
  const annotations = [{ id: 'r', type: 'redact', pageId: pages[0].id, ...zone, backgroundColor: '#09090b', color: '#f8fafc', text: '' }];
  return { words, zone, sourceDocs: [source.sourceDoc], pages, annotations, metadata: source.metadata, watermark: { enabled: false, text: '', opacity: 0.2, fontSize: 48, color: '#000000', angle: 0, position: 'diagonal' } };
}
const settings = (extra = {}) => ({ format: 'pdf', compressionPreset: 'lossless', imageQuality: 0.92, dpiScale: 2, flattenSignatures: false, pageNumbering: 'none', ...extra });
const compile = (s, extra, more) =>
  engine.exportWorkspaceToPdfBytes({ sourceDocs: s.sourceDocs, pages: s.pages, annotations: s.annotations, metadata: s.metadata, watermark: s.watermark, exportSettings: settings(extra), ...more });

async function pagePixels(bytes, password) {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), password, isEvalSupported: false, verbosity: 0 }).promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 2 });
  const canvas = createCanvas(Math.floor(viewport.width), Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}
/** Toute la zone est noire, et la page ne l'est pas ailleurs. */
function assertCovered(canvas, zone, where, dark = (r, g, b) => r < 70 && g < 70 && b < 70) {
  const ctx = canvas.getContext('2d');
  const x = Math.ceil(zone.x * canvas.width) + 2;
  const y = Math.ceil(zone.y * canvas.height) + 2;
  const { data } = ctx.getImageData(x, y, Math.floor(zone.width * canvas.width) - 4, Math.floor(zone.height * canvas.height) - 4);
  let clear = 0;
  for (let i = 0; i < data.length; i += 4) if (!dark(data[i], data[i + 1], data[i + 2])) clear++;
  assert.equal(clear, 0, `${where} : ${clear} points de la zone ne sont pas couverts`);
  const all = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let light = 0;
  for (let i = 0; i < all.length; i += 4) if (all[i] > 200) light++;
  assert.ok(light > all.length / 4 / 3, `${where} : la page entière est couverte`);
}
async function assertSafe(bytes, s, where) {
  assertCovered(await pagePixels(bytes), s.zone, where);
  assertAbsent(await readable(bytes), s.words, where);
}

const geometries = {
  'page droite': [],
  'page tournée de 90°': [{ rotate: 90 }],
  'rotation ajoutée dans l’appli et recadrage': [{ rotate: 90 }, { rotation: 180, cropBox: { x: 0.1, y: 0.05, width: 0.85, height: 0.9 } }],
  'cadre visible du fichier plus petit que la page': [{ nativeCrop: true }],
  'cadre décoratif': [{}, { pageDecor: { contentScale: 0.8, backdropStyle: 'warm-cream', textureOverlay: 'none', cornerRadius: 0, shadow: false } }],
};
for (const [label, [sourceOptions, pageOptions]] of Object.entries(geometries)) {
  test(`PDF : zone peinte en dernier, ${label}`, async () => {
    const s = await scene(LATIN, sourceOptions, pageOptions);
    await assertSafe(await compile(s), s, label);
  });
}

test('PDF : redressement et recadrage ensemble', async () => {
  const s = await scene(LATIN, {}, { deskewAngle: 4, cropBox: { x: 0.05, y: 0.05, width: 0.9, height: 0.9 } });
  Object.assign(s.zone, { x: 0.02, y: 0.18, width: 0.96, height: 0.4 });
  Object.assign(s.annotations[0], s.zone);
  await assertSafe(await compile(s), s, 'redressement');
});

const variants = {
  aplati: { flattenSignatures: true },
  compact: { compressionPreset: 'compact', dpiScale: 1.5, imageQuality: 0.75 },
  équilibré: { compressionPreset: 'balanced' },
  'sans pistage': { sanitizeAntiTracking: true },
  'taille maximale': { targetMaxSizeMb: 5 },
  'niveaux de gris': { colorFilter: 'grayscale' },
};
for (const [label, extra] of Object.entries(variants)) {
  test(`PDF ${label} : la zone et le reste du fichier`, async () => {
    const s = await scene();
    await assertSafe(await compile(s, extra), s, label);
  });
}

test('valeurs en russe : ni dans les champs, ni dans le titre', async () => {
  const s = await scene(RUSSIAN);
  await assertSafe(await compile(s), s, 'russe');
});

test('la page gardée conserve son texte et ses autres champs', async () => {
  const s = await scene();
  const text = await readable(await compile(s));
  assert.ok(text.includes(`${OPEN} deux`));
  assert.ok(text.includes(KEPT));
});

test('PDF protégé par mot de passe', async () => {
  const s = await scene();
  const bytes = await compile(s, { passwordProtected: true, userPassword: 'essai' });
  assertCovered(await pagePixels(bytes, 'essai'), s.zone, 'protégé');
  const doc = await pdfjs.getDocument({ data: bytes.slice(), password: 'essai', verbosity: 0 }).promise;
  let text = JSON.stringify((await doc.getMetadata()).info);
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    text += JSON.stringify([(await page.getTextContent()).items, await page.getAnnotations()]);
  }
  assertAbsent(text, s.words, 'protégé');
});

test('page isolée : le champ répété n’y garde pas sa valeur', async () => {
  const s = await scene();
  const bytes = await compile({ ...s, pages: [s.pages[1]] }, {}, { workspacePages: s.pages });
  assertAbsent(await readable(bytes), s.words, 'page 2 seule');
});

test('images : une par page', async () => {
  const s = await scene();
  for (const format of ['png', 'jpeg']) {
    const res = await engine.compileImagesExport({ ...s, exportSettings: settings({ format }) });
    const zip = await JSZip.loadAsync(res.bytes);
    const picture = await loadImage(await Object.values(zip.files)[0].async('nodebuffer'));
    const canvas = createCanvas(picture.width, picture.height);
    canvas.getContext('2d').drawImage(picture, 0, 0);
    assertCovered(canvas, s.zone, format);
  }
});

for (const flattenAllPages of [false, true]) {
  test(`caviardage automatique${flattenAllPages ? ', toutes les pages en images' : ''}`, async () => {
    const s = await scene();
    const bytes = await compileDestructivelyRedactedPdfBytes({ ...s, existingAnnotations: [], newRedactionsByPage: { [s.pages[0].id]: s.annotations }, flattenAllPages });
    await assertSafe(bytes, s, 'automatique');
  });
}

test('caviardage automatique : un effacement en blanc compte aussi', async () => {
  const s = await scene();
  const whiteout = { ...s.annotations[0], type: 'whiteout', backgroundColor: '#ffffff' };
  const bytes = await compileDestructivelyRedactedPdfBytes({ ...s, existingAnnotations: [whiteout], newRedactionsByPage: {} });
  assertCovered(await pagePixels(bytes), s.zone, 'blanc', (r, g, b) => r > 235 && g > 235 && b > 235);
  assertAbsent(await readable(bytes), s.words, 'blanc');
});

test('anti-usurpation', async () => {
  const s = await scene();
  const view = await redactionSafeWorkspace(s);
  const config = { recipient: 'Agence', purpose: 'Location', dateStr: '', applicantName: '', dossierTitle: 'Dossier', colorId: 'slate', opacity: 0.02, fontSize: 10, density: 'balanced', angleDeg: -32, generateCoverSummaryPage: false };
  const { pdfBytes } = await buildAntiUsurpationDossierPdf({ config, mode: 'active-workspace', sourceDocs: view.sourceDocs, pages: view.pages, uploadedPieces: [] });
  assertAbsent(await readable(pdfBytes), s.words, 'anti-usurpation');
});

test('texte, Markdown, Word et analyse lisent la version caviardée', async () => {
  const s = await scene();
  const view = await redactionSafeWorkspace(s);
  const text = await extractTextAndMarkdownFromWorkspace(view.sourceDocs, view.pages, view.annotations, view.metadata?.title || 'Document');
  assertAbsent(JSON.stringify(text), s.words, 'texte');
  const word = await reconstructStructuredDocument(view.pages, new Map(view.sourceDocs.map((d) => [d.id, d])), {}, view.metadata ?? s.metadata, { includeUserAnnotations: true, detectTables: true, mergeWrappedLines: true, insertPageBreaks: true });
  assertAbsent(JSON.stringify(word), s.words, 'Word');
  assertAbsent(JSON.stringify(await runLocalDocumentAudit({ sourceDocs: view.sourceDocs, pages: view.pages, annotations: view.annotations })), s.words, 'analyse');
});

for (const mode of ['editable-hybrid', 'visual-fidelity']) {
  test(`PowerPoint ${mode}`, async () => {
    const s = await scene();
    s.annotations.push({ id: 't', type: 'text', pageId: s.pages[0].id, ...s.zone, text: 'Girafe', fontSize: 12 });
    const bytes = await exportWorkspaceToPptxBytes({ ...s, options: { mode, aspectPreset: 'match-first-page', includeSpeakerNotes: true } });
    const zip = await JSZip.loadAsync(bytes);
    for (const [name, file] of Object.entries(zip.files)) {
      if (/\.(xml|rels)$/.test(name)) assertAbsent(await file.async('string'), { ...s.words, app: 'Girafe' }, name);
    }
  });
}

test('un texte, un lien et une note posés dans l’appli sous la zone disparaissent aussi', async () => {
  const s = await scene();
  const under = { pageId: s.pages[0].id, x: s.zone.x + 0.02, y: s.zone.y + 0.02, width: 0.2, height: 0.05 };
  s.annotations.push(
    { id: 't', type: 'text', isNativeTextEdit: true, text: 'Girafe', fontSize: 12, linkUrl: 'https://example.com/girafe', ...under },
    { id: 'n', type: 'sticky-note', text: 'Pangolin', ...under }
  );
  for (const extra of [{}, { flattenSignatures: true }]) {
    const bytes = await compile(s, extra);
    assertCovered(await pagePixels(bytes), s.zone, 'appli');
    assertAbsent(await readable(bytes), { ...s.words, a: 'Girafe', b: 'example.com/girafe', c: 'Pangolin' }, 'appli');
  }
});

test('l’étape finale reçoit un titre sans valeur recouverte', async () => {
  const s = await scene();
  let title;
  await compile(s, {}, { postProcess: async (bytes, metadata) => ((title = metadata?.title), bytes) });
  assert.equal(title, 'Dossier');
});

test('une zone sans dimensions valables arrête l’export', async () => {
  const s = await scene();
  s.annotations[0].width = NaN;
  await assert.rejects(compile(s), { name: 'RedactionCheckError' });
});

test('une nouvelle saisie est prise en compte par les autres sorties', async () => {
  const source = await makeSource(LATIN);
  const page = async () => {
    const view = await redactionSafeWorkspace({ sourceDocs: [source.sourceDoc], pages: source.pages, annotations: [] });
    const config = { recipient: 'Agence', purpose: 'Location', dateStr: '', applicantName: '', dossierTitle: 'Dossier', colorId: 'slate', opacity: 0.1, fontSize: 10, density: 'balanced', angleDeg: -32, generateCoverSummaryPage: false };
    const { pdfBytes } = await buildAntiUsurpationDossierPdf({ config, mode: 'active-workspace', sourceDocs: view.sourceDocs, pages: view.pages, uploadedPieces: [] });
    return readable(pdfBytes);
  };
  assert.ok((await page()).includes(LATIN.typed));
  rememberTypedValue(source.sourceDoc.id, 'adresse', 'Autre rue 5');
  assert.ok((await page()).includes('Autre rue 5'));
  forgetTypedValues(source.sourceDoc.id);
});

for (const [label, [sourceOptions, pageOptions]] of Object.entries(geometries)) {
  test(`reconnaissance de texte : la zone est peinte avant la lecture, ${label}`, async () => {
    const { makeWorkspaceSearchableWithOcr } = await import('../src/utils/searchableOcrEngine.ts');
    const s = await scene(LATIN, sourceOptions, pageOptions);
    const whole = await zoneOnScreen({ sourceDoc: s.sourceDocs[0] }, { ...s.pages[0], cropBox: undefined, pageDecor: undefined });
    let read = 0;
    globalThis.readByOcr = (canvas) => { read++; assertCovered(canvas, whole, label); };
    globalThis.window = { location: { href: 'http://localhost/' }, requestAnimationFrame: setImmediate };
    try {
      await makeWorkspaceSearchableWithOcr({ sourceDocs: s.sourceDocs, pages: s.pages, annotations: s.annotations, targetPageIndices: [0], lang: 'fra' });
    } finally {
      delete globalThis.window;
    }
    assert.equal(read, 1);
  });
}
