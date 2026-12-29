// Une zone caviardée reste sur ce qu'elle couvre quand la page change d'affichage.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

const { createCanvas } = createRequire(import.meta.url)('@napi-rs/canvas');
const engine = await import('../src/utils/pdfEngine.ts');
const { anchorRedactions, changePages, copyAnnotation, originToView, replacePage, viewToOrigin } = await import('../src/utils/pagePlacement.ts');
const { coveredShare, rememberCoveredText } = await import('../src/utils/coveredMemory.ts');
const { refusalText, setZoneLocator } = await import('../src/utils/failureText.ts');
const { redactionSafeWorkspace } = await import('../src/utils/redactionSafeWorkspace.ts');
const { createTwoUpPdfBytes } = engine;
const { createFourUpPdfBytes, createBookletPdfBytes } = await import('../src/utils/pdfProTools.ts');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

const watermark = { enabled: false, text: '', opacity: 0.2, fontSize: 48, color: '#000000', angle: 0, position: 'diagonal' };
const settings = { format: 'pdf', compressionPreset: 'lossless', imageQuality: 0.92, dpiScale: 2, flattenSignatures: false, pageNumbering: 'none' };
const DECOR = { contentScale: 0.8, backdropStyle: 'warm-cream', textureOverlay: 'none', cornerRadius: 0, shadow: false };

const GESTURES = {
  'pivoter 90°': (p) => ({ ...p, rotation: (p.rotation + 90) % 360 }),
  'pivoter 180°': (p) => ({ ...p, rotation: (p.rotation + 180) % 360 }),
  recadrer: (p) => ({ ...p, cropBox: { x: 0.08, y: 0.1, width: 0.78, height: 0.7 } }),
  'recadrer sur une partie de la zone': (p) => ({ ...p, cropBox: { x: 0.3, y: 0.05, width: 0.6, height: 0.8 } }),
  redresser: (p) => ({ ...p, deskewAngle: 6 }),
  'redresser dans l’autre sens': (p) => ({ ...p, deskewAngle: -9 }),
  encadrer: (p) => ({ ...p, pageDecor: DECOR }),
};

/** Deux pages ; sur la première, un rectangle rouge (le contenu caché) et une zone juste dessus. */
async function scene({ rotate = 0 } = {}) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < 2; i++) {
    const page = doc.addPage([400, 500]);
    if (rotate) page.setRotation(degrees(rotate));
    page.drawRectangle({ x: 20, y: 20, width: 60, height: 20, color: rgb(0, 0, 1) });
  }
  doc.getPage(0).drawRectangle({ x: 100, y: 350, width: 120, height: 20, color: rgb(1, 0, 0) });
  const s = await engine.inspectPdfBytes(await doc.save(), 'document.pdf');
  return { sourceDocs: [s.sourceDoc], pages: s.pages, annotations: [], metadata: s.metadata, watermark };
}
/** La zone posée à la main sur le rectangle rouge, telle qu'on le voit à cet instant. */
function withZone(s) {
  const page = s.pages[0];
  const [w, h] = [400, 500];
  // Le rectangle dans la page affichée par le PDF, rotation comprise.
  const quarter = page.shownSize.width === 500;
  const at = (x, y) => (quarter ? { x: y / h, y: x / w } : { x: x / w, y: 1 - y / h });
  const points = [at(98, 348), at(222, 348), at(222, 372), at(98, 372)].map((p) => originToView(p, page));
  const x = Math.min(...points.map((p) => p.x));
  const y = Math.min(...points.map((p) => p.y));
  const zone = {
    id: 'z', type: 'redact', pageId: page.id, backgroundColor: '#09090b', text: '',
    x, y, width: Math.max(...points.map((p) => p.x)) - x, height: Math.max(...points.map((p) => p.y)) - y,
  };
  return { ...s, annotations: anchorRedactions([zone], s.pages) };
}
const change = (s, fn) => ({ ...s, ...changePages(s, fn) });
const compile = (s, more) => engine.exportWorkspaceToPdfBytes({ ...s, exportSettings: settings, ...more });

/** Pixels rouges et sombres d'une page produite. */
async function pixels(bytes, number = 1) {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 }).promise;
  const page = await doc.getPage(number);
  const viewport = page.getViewport({ scale: 1.5 });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let red = 0;
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 150 && data[i + 1] < 90 && data[i + 2] < 90) red++;
    if (data[i] < 40 && data[i + 1] < 40 && data[i + 2] < 40) dark++;
  }
  return { red, dark };
}
const hidden = async (s, more) => {
  const seen = await pixels(await compile(s, more));
  assert.equal(seen.red, 0);
  assert.ok(seen.dark > 500, `zone peinte : ${seen.dark}`);
};

test('sans zone, le rectangle se voit : la mesure est bonne', async () => {
  assert.ok((await pixels(await compile(await scene()))).red > 1000);
});

for (const [name, gesture] of Object.entries(GESTURES)) {
  for (const rotate of [0, 90]) {
    const label = rotate ? `${name} (PDF déjà tourné)` : name;
    test(`${label} : après la zone, avant la zone, puis annuler et rétablir`, async () => {
      const before = withZone(await scene({ rotate }));
      const after = change(before, (p, i) => (i === 0 ? gesture(p) : p));
      await hidden(after);
      // Annuler puis rétablir : l'appli remet les pages et les annotations de chaque état.
      await hidden(before);
      await hidden(structuredClone(after));
      // Le geste d'abord, la zone ensuite.
      const bare = await scene({ rotate });
      await hidden(withZone(change(bare, (p, i) => (i === 0 ? gesture(p) : p))));
    });
  }
}

test('« Toutes les pages » depuis la page 2, et plusieurs gestes de suite', async () => {
  let s = withZone(await scene());
  for (const gesture of Object.values(GESTURES)) {
    s = change(s, gesture);
    await hidden(s);
  }
});

test('un recadrage annulé remet la zone exactement où elle était', async () => {
  const start = withZone(await scene());
  const outside = change(start, (p) => ({ ...p, cropBox: { x: 0.7, y: 0.7, width: 0.3, height: 0.3 } }));
  assert.equal(outside.annotations.length, 1, 'une zone hors du cadre est gardée');
  await compile(outside);
  const back = change(outside, (p) => ({ ...p, cropBox: undefined }));
  for (const key of ['x', 'y', 'width', 'height']) {
    assert.ok(Math.abs(back.annotations[0][key] - start.annotations[0][key]) < 1e-9, key);
  }
  await hidden(back);
});

test('le curseur de redressement ne fait pas grossir la zone', async () => {
  const start = withZone(await scene());
  let s = start;
  for (let angle = -10; angle <= 10; angle += 0.5) s = change(s, (p) => ({ ...p, deskewAngle: angle }));
  s = change(s, (p) => ({ ...p, deskewAngle: 0 }));
  assert.ok(Math.abs(s.annotations[0].width - start.annotations[0].width) < 1e-9);
});

test('duplication, session reprise, 2 et 4 pages par feuille, livret', async () => {
  const s = withZone(await scene());
  const page = { ...s.pages[0], id: 'copie', isCloned: true };
  const cloned = { ...s, pages: [...s.pages, page], annotations: [...s.annotations, { ...s.annotations[0], id: 'z2', pageId: 'copie' }] };
  const turned = structuredClone(change(cloned, GESTURES['pivoter 90°']));
  const bytes = await compile(turned);
  assert.equal((await pixels(bytes, 1)).red, 0);
  assert.equal((await pixels(bytes, 3)).red, 0);
  for (const postProcess of [createTwoUpPdfBytes, createFourUpPdfBytes, createBookletPdfBytes]) {
    const out = await compile(turned, { postProcess });
    const count = (await PDFDocument.load(out)).getPageCount();
    for (let i = 1; i <= count; i++) assert.equal((await pixels(out, i)).red, 0);
  }
});

test('un changement de page qui oublie les zones est refusé à l’export', async () => {
  const s = withZone(await scene());
  for (const [name, gesture] of Object.entries(GESTURES)) {
    const forgotten = { ...s, pages: s.pages.map((p, i) => (i === 0 ? gesture(p) : p)) };
    await assert.rejects(compile(forgotten), { name: 'RedactionCheckError', kind: 'moved' }, name);
    await assert.rejects(redactionSafeWorkspace(forgotten), { name: 'RedactionCheckError' }, name);
  }
  const swapped = { ...s, pages: [{ ...s.pages[1], id: s.pages[0].id }, s.pages[1]] };
  await assert.rejects(compile(swapped), { name: 'RedactionCheckError', kind: 'moved' });
});

test('le texte relevé sous une zone doit y être encore à l’export', async () => {
  const build = async (words) => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([400, 500]);
    words.forEach((word, i) => page.drawText(word, { x: 100, y: 354 - i * 60, size: 12, font }));
    return doc.save();
  };
  const s = await engine.inspectPdfBytes(await build(['Camille Martin', 'Texte public']), 'document.pdf');
  const state = withZone({ sourceDocs: [s.sourceDoc], pages: s.pages, annotations: [], metadata: s.metadata, watermark });
  await rememberCoveredText(state);
  for (const [name, gesture] of Object.entries(GESTURES)) {
    const moved = change(state, gesture);
    await rememberCoveredText(moved);
    await compile(moved).catch((error) => assert.fail(`${name} : ${error.message}`));
  }
  // La géométrie est juste, mais ce n'est plus le même texte qui se trouve sous la zone.
  engine.clearPdfjsCache();
  const other = { ...s.sourceDoc, bytes: await build(['Texte public', 'Camille Martin']) };
  await assert.rejects(compile({ ...state, sourceDocs: [other] }), (error) => error.name === 'RedactionCheckError' && error.kind === 'moved');
  engine.clearPdfjsCache();
  // Déplacée à la main, la zone reçoit un nouveau relevé ; annuler retrouve le premier.
  const [zone] = state.annotations;
  const byHand = { ...state, annotations: anchorRedactions([{ ...zone, y: zone.y + 0.12 }], s.pages) };
  await rememberCoveredText(byHand);
  await compile(byHand);
  await compile(state);
});

/** Un document dont chaque page porte ces textes : [texte, x, y]. */
async function written(lines, count = 1) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < count; i++) {
    const page = doc.addPage([400, 500]);
    for (const [text, x, y] of lines) page.drawText(text, { x, y, size: 12, font });
  }
  const s = await engine.inspectPdfBytes(await doc.save(), 'document.pdf');
  return { sourceDocs: [s.sourceDoc], pages: s.pages, annotations: [], metadata: s.metadata, watermark };
}
const zoneAt = (page, x, y, width, height, id = 'z') => ({ id, type: 'redact', pageId: page.id, backgroundColor: '#09090b', text: '', x, y, width, height });
const placed = async (s, zones) => {
  const state = { ...s, annotations: anchorRedactions(zones, s.pages) };
  await rememberCoveredText(state);
  return state;
};
const moved = (error) => error.name === 'RedactionCheckError' && error.kind === 'moved' && error.zoneId === 'z';

test('une zone copiée sur les autres pages s’enregistre et couvre chacune', async () => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < 4; i++) doc.addPage([400, 500]).drawRectangle({ x: 100, y: 350, width: 120, height: 20, color: rgb(1, 0, 0) });
  const s = await engine.inspectPdfBytes(await doc.save(), 'document.pdf');
  const start = withZone({ sourceDocs: [s.sourceDoc], pages: s.pages, annotations: [], metadata: s.metadata, watermark });
  const copies = s.pages.slice(1).map((p, i) => copyAnnotation(start.annotations[0], `c${i}`, p.id));
  assert.ok(copies.every((c) => !('anchor' in c)));
  const all = await placed(start, [...start.annotations, ...copies]);
  all.annotations.forEach((a, i) => assert.equal(a.anchor.sourcePageIndex, i));
  for (const state of [all, { ...start, annotations: [...start.annotations, ...copies] }, change(all, GESTURES['pivoter 90°'])]) {
    const bytes = await compile(state);
    for (let page = 1; page <= 4; page++) {
      const seen = await pixels(bytes, page);
      assert.equal(seen.red, 0, `page ${page}`);
      assert.ok(seen.dark > 500, `page ${page} couverte`);
    }
  }
  const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /copies\.push\(copyAnnotation\(target,/);
  assert.match(app, /\.\.\.copyAnnotation\(srcAnn,/);
});

test('une zone posée sur une page redressée s’enregistre aussi une fois la page remise droite', async () => {
  const lines = [['Avant Camille Martin apres la suite de la ligne', 60, 354], ['Ligne du dessus avec des mots voisins', 60, 369], ['Ligne du dessous avec des mots voisins', 60, 339]];
  for (const angle of [4, -4, 9]) {
    const bent = change(await written(lines), (p) => ({ ...p, deskewAngle: angle }));
    // La place du nom sur la page penchée.
    const corners = [[97, 366], [180, 366], [180, 351], [97, 351]].map(([x, y]) => originToView({ x: x / 400, y: 1 - y / 500 }, bent.pages[0]));
    const [xs, ys] = [corners.map((p) => p.x), corners.map((p) => p.y)];
    const zone = zoneAt(bent.pages[0], Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const state = await placed(bent, [zone]);
    await compile(state);
    for (const back of [0, -angle, angle / 2]) await compile(change(state, (p) => ({ ...p, deskewAngle: back })));
  }
});

test('un mot relevé qui redevient visible, même en partie, est refusé', async () => {
  const s = await written([['Camille-Martin-Dupont', 100, 354]]);
  const state = await placed(s, [zoneAt(s.pages[0], 0.24, 0.26, 0.4, 0.05)]);
  await compile(state);
  const shift = async (x) => {
    engine.clearPdfjsCache();
    const other = await written([['Camille-Martin-Dupont', x, 354]]);
    const again = { ...state, sourceDocs: [{ ...s.sourceDocs[0], bytes: other.sourceDocs[0].bytes }] };
    return compile(again);
  };
  // La géométrie ne change pas, mais les premières lettres sortent de la zone.
  await assert.rejects(shift(70), moved);
  await assert.rejects(shift(4), moved);
  engine.clearPdfjsCache();
  await compile(state);
});

test('un cadre élargi ne montre pas la suite d’un mot que la zone couvrait', async () => {
  const s = change(await written([['Camille-Martin-Dupont', 100, 354]]), (p) => ({ ...p, cropBox: { x: 0, y: 0, width: 0.38, height: 1 } }));
  // Tout ce qui se voit du mot dans le cadre.
  const state = await placed(s, [zoneAt(s.pages[0], 0.6, 0.26, 0.4, 0.05)]);
  await compile(state);
  const wide = change(state, (p) => ({ ...p, cropBox: undefined }));
  await assert.rejects(compile(wide), (error) => error.kind === 'cut' && error.zoneId === 'z');
  await assert.rejects(compile(change(state, (p) => ({ ...p, cropBox: { x: 0, y: 0, width: 0.6, height: 1 } }))), { kind: 'cut' });
  // Un cadre qui n'en montre pas plus, ou une zone agrandie, s'enregistre.
  await compile(change(state, (p) => ({ ...p, cropBox: { x: 0.05, y: 0.05, width: 0.33, height: 0.9 } })));
  await compile(await placed(wide, wide.annotations.map((a) => ({ ...a, width: 0.5 }))));
});

test('le message de refus dit la page et la zone', async () => {
  const s = withZone(await scene());
  const forgotten = { ...s, pages: s.pages.map((p, i) => (i === 0 ? GESTURES.recadrer(p) : p)) };
  const error = await compile(forgotten).catch((e) => e);
  assert.equal(error.zoneId, 'z');
  assert.doesNotMatch(refusalText(error, 'fr'), /\{/);
  const asked = [];
  setZoneLocator((id) => (asked.push(id), { page: 3, zone: 2 }));
  assert.match(refusalText(error, 'fr'), /page 3, la zone caviardée 2 /);
  assert.match(refusalText(error, 'en'), /page 3, redacted area 2 /);
  assert.deepEqual(asked, ['z', 'z']);
  setZoneLocator(() => null);
});

test('part d’un rectangle couverte par une forme penchée', () => {
  const box = { x: 0, y: 0, width: 2, height: 2 };
  const square = (a, b) => [{ x: a, y: a }, { x: b, y: a }, { x: b, y: b }, { x: a, y: b }];
  assert.equal(coveredShare(box, square(-1, 3)), 1);
  assert.equal(coveredShare(box, square(1, 3)), 0.25);
  assert.equal(coveredShare(box, square(3, 4)), 0);
  assert.equal(coveredShare(box, [{ x: 1, y: 0 }, { x: 2, y: 1 }, { x: 1, y: 2 }, { x: 0, y: 1 }]), 0.5);
});

test('une zone déplacée à la main est rattachée à sa nouvelle place', async () => {
  const s = withZone(await scene());
  const moved = anchorRedactions(s.annotations.map((a) => ({ ...a, x: 0.5, y: 0.7 })), s.pages);
  assert.notDeepEqual(moved[0].anchor, s.annotations[0].anchor);
  await compile({ ...s, annotations: moved });
  assert.equal(anchorRedactions(moved, s.pages), moved);
});

test('une page remplacée garde la règle, même si la zone est retirée ensuite', async () => {
  const s = withZone(await scene());
  const scan = await scene();
  const next = replacePage(s, 0, scan.pages[1]);
  const all = { ...s, ...next, sourceDocs: [...s.sourceDocs, ...scan.sourceDocs] };
  await compile(all);
  assert.equal(next.pages[0].replaces.zones.length, 1);
  await compile({ ...change(all, GESTURES.recadrer), sourceDocs: all.sourceDocs });
});

test('les autres annotations suivent la page', async () => {
  const s = await scene();
  const pageId = s.pages[0].id;
  s.annotations = [
    { id: 't', type: 'text', pageId, x: 0.2, y: 0.1, width: 0.2, height: 0.04, text: 'Bonjour' },
    { id: 'h', type: 'highlight', pageId, x: 0.1, y: 0.2, width: 0.3, height: 0.05 },
    { id: 'f', type: 'freehand', pageId, x: 0.1, y: 0.1, width: 0.2, height: 0.2, points: [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.3 }] },
  ];
  const [text, highlight, freehand] = change(s, GESTURES['pivoter 90°']).annotations;
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);
  close(text.x + text.width / 2, 1 - 0.12);
  close(text.y + text.height / 2, 0.3);
  close(text.width * 500, 0.2 * 400);
  close(highlight.x, 1 - 0.25);
  close(highlight.width, 0.05);
  close(highlight.height, 0.3);
  close(freehand.points[1].x, 0.7);
});

test('un texte ajouté sous une zone reste dessous quand la page tourne, penche ou s’encadre', async () => {
  const s = withZone(await scene());
  const zone = s.annotations[0];
  const word = { id: 't', type: 'text', pageId: zone.pageId, x: zone.x + 0.02, y: zone.y + 0.01, width: zone.width - 0.04, height: zone.height - 0.02, text: 'Camille', fontSize: 12 };
  const start = { ...s, annotations: [word, zone] };
  const inside = (state, label) => {
    const [t, z] = state.annotations;
    assert.ok(
      z.x <= t.x + 1e-9 && z.y <= t.y + 1e-9 && z.x + z.width >= t.x + t.width - 1e-9 && z.y + z.height >= t.y + t.height - 1e-9,
      label
    );
  };
  for (const [name, gesture] of Object.entries(GESTURES)) {
    let state = change(start, gesture);
    inside(state, name);
    await hidden(state);
    state = change(state, GESTURES['pivoter 90°']);
    inside(state, `${name}, puis pivoter`);
    state = change(state, GESTURES.recadrer);
    inside(state, `${name}, puis pivoter et recadrer`);
  }
  // Quatre quarts de tour : la zone retrouve sa taille.
  let state = start;
  for (let i = 0; i < 4; i++) state = change(state, GESTURES['pivoter 90°']);
  assert.ok(Math.abs(state.annotations[1].width - zone.width) < 1e-6 && Math.abs(state.annotations[1].height - zone.height) < 1e-6);
  // Un trait ou un surlignage suit la page point par point : la zone garde sa taille.
  const line = { id: 'd', type: 'highlight', pageId: zone.pageId, x: 0, y: zone.y + 0.005, width: 0.95, height: 0.02 };
  const [, thin] = change({ ...s, annotations: [line, zone] }, GESTURES['pivoter 90°']).annotations;
  assert.ok(Math.abs(thin.height - zone.width) < 1e-6);
  // Un texte posé à côté ne change rien à la zone.
  const beside = { ...word, y: zone.y + zone.height + 0.02 };
  const [, alone] = change({ ...s, annotations: [beside, zone] }, GESTURES['pivoter 90°']).annotations;
  const [plain] = change(s, GESTURES['pivoter 90°']).annotations;
  assert.deepEqual([alone.x, alone.y, alone.width, alone.height], [plain.x, plain.y, plain.width, plain.height]);
});

test('aller puis retour rend le même point', () => {
  const page = { rotation: 270, width: 400, height: 500, shownSize: { width: 500, height: 400 }, deskewAngle: 7, cropBox: { x: 0.1, y: 0.2, width: 0.5, height: 0.6 }, pageDecor: DECOR };
  const back = viewToOrigin(originToView({ x: 0.31, y: 0.77 }, page), page);
  assert.ok(Math.abs(back.x - 0.31) < 1e-9 && Math.abs(back.y - 0.77) < 1e-9);
});

test('dans l’application, l’affichage d’une page ne change que par cette entrée', () => {
  const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const lines = app.split('\n').filter((l) => /\.\.\.p,.*\b(rotation|cropBox|deskewAngle|pageDecor):/.test(l));
  assert.ok(lines.length >= 6);
  for (const line of lines) assert.match(line, /changeShownPages\(|applyToAllPages \|\|/);
  assert.equal(app.match(/setPages\(\(prev\) =>\s*prev\.map\(/g), null);
});
