// Ce que contient le document autour d'une zone caviardée : champs voisins ou de même nom, dessins
// partagés entre pages, titre et nom de fichier. Tous les documents sont inventés.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFStream, PDFString, StandardFonts, decodePDFRawStream, rgb } from 'pdf-lib';

const engine = await import('../src/utils/pdfEngine.ts');
const redacted = await import('../src/utils/redactedPages.ts');
const { redactionSafeWorkspace } = await import('../src/utils/redactionSafeWorkspace.ts');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

const watermark = { enabled: false, text: '', opacity: 0.2, fontSize: 48, color: '#000000', angle: 0, position: 'diagonal' };
const settings = { format: 'pdf', compressionPreset: 'lossless', imageQuality: 0.92, dpiScale: 2, flattenSignatures: false, pageNumbering: 'none' };
/** La zone, en fraction de la page : points 40 à 280 en largeur, 320 à 360 en hauteur. */
const ZONE = { x: 0.1, y: 0.28, width: 0.6, height: 0.08 };

/** Deux pages de 400 × 500, une zone sur la première. */
async function scene(build, { title, zone = ZONE, raw } = {}) {
  let bytes = raw;
  if (!bytes) {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = [doc.addPage([400, 500]), doc.addPage([400, 500])];
    pages.forEach((page, i) => page.drawText(`Texte public ${i + 1}`, { x: 40, y: 60, size: 12, font }));
    if (title) doc.setTitle(title);
    await build(doc, pages, font);
    bytes = await doc.save({ updateFieldAppearances: false });
  }
  const s = await engine.inspectPdfBytes(bytes, 'document.pdf');
  return {
    sourceDocs: [s.sourceDoc],
    pages: s.pages,
    annotations: [{ id: 'r', type: 'redact', pageId: s.pages[0].id, ...zone, backgroundColor: '#09090b', text: '' }],
    metadata: s.metadata,
    watermark,
  };
}
const compile = (s, more) => engine.exportWorkspaceToPdfBytes({ ...s, exportSettings: settings, ...more });
const field = (doc, page, name, value, { x = 60, y = 335 } = {}) => {
  const f = doc.getForm().createTextField(name);
  if (value) f.setText(value);
  f.addToPage(page, { x, y, width: 120, height: 20 });
  return f;
};
const open = (bytes) => pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 }).promise;
async function fieldsOf(bytes, pageNumber = 2) {
  const page = await (await open(bytes)).getPage(pageNumber);
  return Object.fromEntries((await page.getAnnotations()).filter((a) => a.fieldName).map((a) => [a.fieldName, a.fieldValue]));
}
const titleOf = async (bytes) => (await (await open(bytes)).getMetadata()).info.Title ?? '';
/** Tous les flux du fichier, décompressés. */
async function streams(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return doc.context
    .enumerateIndirectObjects()
    .map(([, o]) => o)
    .filter((o) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image'))
    .map((o) => {
      try {
        return Buffer.from(decodePDFRawStream(o).decode()).toString('latin1');
      } catch {
        return '';
      }
    })
    .join('\n');
}

// ─── Champs de même nom ou de même valeur ───
for (const [covered, kept, value] of [
  ['responsable1.nom', 'responsable2.nom', 'Camille Martin'],
  ['ligne1.qte', 'ligne2.qte', '1'],
  ['ligne1.qte', 'qte', '1'],
  ['form1[0].Page1[0].Nom[0]', 'form1[0].Page2[0].Nom[0]', 'Camille'],
]) {
  test(`« ${covered} » couvert, « ${kept} » de même valeur gardé`, async () => {
    const s = await scene((doc, [a, b]) => {
      field(doc, a, covered, value);
      field(doc, b, kept, value);
    });
    assert.deepEqual(await fieldsOf(await compile(s)), { [kept]: value });
  });
}

const coveredWith = (more) => ({ fields: new Map(), otherFields: new Set(), values: new Set(), drawings: [], ...more });

test('le contrôle final reconnaît un champ couvert qui a perdu ses parents', async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.context.register(doc.context.obj({ FT: 'Tx', T: PDFString.of('nom'), V: PDFString.of('Camille') }));
  const bytes = await doc.save();
  const covered = coveredWith({ fields: new Map([['identite.nom', new Set(['Camille'])]]), values: new Set(['Camille']) });
  await assert.rejects(redacted.assertCoveredAbsent(bytes, covered), { name: 'RedactionCheckError' });
  await redacted.assertCoveredAbsent(bytes, { ...covered, otherFields: new Set(['nom']) });
});

test('un champ voisin de la zone garde ses autres exemplaires', async () => {
  // Le bas de « voisin » est à un demi-point au-dessus de la zone.
  const s = await scene((doc, [a, b]) => {
    field(doc, a, 'voisin', 'Garder', { y: 360.5 }).addToPage(b, { x: 60, y: 200, width: 120, height: 20 });
    field(doc, a, 'nom', 'Camille').addToPage(b, { x: 60, y: 300, width: 120, height: 20 });
  });
  assert.deepEqual(await fieldsOf(await compile(s)), { voisin: 'Garder' });
});

test('cadre de page écrit à l’envers : le champ répété perd sa valeur', async () => {
  const s = await scene((doc, pages) => {
    field(doc, pages[0], 'nom', 'Camille').addToPage(pages[1], { x: 60, y: 200, width: 120, height: 20 });
    for (const page of pages) page.node.set(PDFName.of('MediaBox'), doc.context.obj([400, 500, 0, 0]));
  });
  assert.deepEqual(await fieldsOf(await compile(s)), {});
});

// ─── Dessins partagés entre les pages ───
const form = (doc, body, Resources) =>
  doc.context.register(doc.context.stream(body, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 30], ...(Resources ? { Resources: doc.context.getObjectRef(Resources) ?? Resources } : {}) }));
const textDrawing = (doc, font, text) => form(doc, `BT /F1 12 Tf 3 6 Td (${text}) Tj ET`, { Font: { F1: font.ref } });

const sharedCases = {
  'un en-tête commun': (doc, font, shared, [, p2]) => {
    shared.lookup(PDFName.of('XObject')).set(PDFName.of('Entete'), form(doc, 'BT /F1 12 Tf 40 6 Td (Entete commun) Tj ET', shared));
    return ['/Entete Do', 'Entete commun'];
  },
  'un masque de transparence': (doc, font, shared) => {
    const mask = form(doc, '1 g 0 0 200 30 re f', shared);
    shared.set(PDFName.of('ExtGState'), doc.context.obj({ GS0: { Type: 'ExtGState', SMask: { Type: 'Mask', S: 'Luminosity', G: mask } }, GS1: { Type: 'ExtGState', SMask: { Type: 'Mask', S: 'Luminosity', G: textDrawing(doc, font, 'Marmotte') } } }));
    return ['/GS0 gs'];
  },
  'une police dessinée': (doc, font, shared) => {
    const glyph = doc.context.register(doc.context.stream('1000 0 d0 0 0 500 500 re f'));
    shared.lookup(PDFName.of('Font')).set(PDFName.of('F3'), doc.context.register(doc.context.obj({
      Type: 'Font', Subtype: 'Type3', FontBBox: [0, 0, 1000, 1000], FontMatrix: [0.001, 0, 0, 0.001, 0, 0], CharProcs: { a: glyph },
      Encoding: { Type: 'Encoding', Differences: [97, 'a'] }, FirstChar: 97, LastChar: 97, Widths: [1000], Resources: doc.context.getObjectRef(shared),
    })));
    return ['BT /F3 12 Tf 40 100 Td (a) Tj ET'];
  },
  'un motif': (doc, font, shared) => {
    const pattern = doc.context.register(doc.context.stream('0 0 5 5 re f', { Type: 'Pattern', PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 10, 10], XStep: 10, YStep: 10, Resources: doc.context.getObjectRef(shared) }));
    shared.set(PDFName.of('Pattern'), doc.context.obj({ P1: pattern }));
    return ['/Pattern cs /P1 scn 40 100 50 50 re f'];
  },
  'un tampon': (doc, font, shared, [, p2]) => {
    p2.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Stamp', F: 4, Rect: [40, 90, 240, 120], AP: { N: form(doc, 'BT /F1 12 Tf 3 6 Td (Tampon public) Tj ET', shared) } })));
    return ['', 'Tampon public'];
  },
  'un champ': (doc, font, shared, [, p2]) => {
    p2.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of('avis'), V: PDFString.of('ok'), DR: doc.context.getObjectRef(shared), F: 4, Rect: [40, 90, 240, 120], AP: { N: textDrawing(doc, font, 'ok') } })));
    return [''];
  },
  'un dessin sans ressources propres': (doc, font, shared) => {
    shared.lookup(PDFName.of('XObject')).set(PDFName.of('Nu'), form(doc, 'BT /F1 12 Tf 40 6 Td (Dessin nu) Tj ET'));
    return ['/Nu Do', 'Dessin nu'];
  },
  'un nom cité dans un texte': () => ['BT /F1 12 Tf 40 100 Td (voir /Dessin \\) et \\() Tj ET % /Dessin\n'],
};
for (const [label, build] of Object.entries(sharedCases)) {
  test(`la page gardée n’emporte pas le dessin de l’autre page par ${label}`, async () => {
    let expected;
    const s = await scene((doc, pages, font) => {
      const shared = doc.context.obj({ Font: { F1: font.ref }, XObject: { Dessin: textDrawing(doc, font, 'Marmotte') } });
      const ref = doc.context.register(shared);
      const [content, visible] = build(doc, font, shared, pages);
      expected = visible;
      const write = (page, body) => {
        page.node.set(PDFName.of('Resources'), ref);
        page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(body)));
      };
      write(pages[0], 'q 1 0 0 1 60 330 cm /Dessin Do Q');
      write(pages[1], `BT /F1 12 Tf 40 60 Td (Texte gardé) Tj ET ${content}`);
    });
    const bytes = await compile(s);
    const all = await streams(bytes);
    assert.ok(!all.includes('Marmotte'), 'le dessin est encore dans le fichier');
    assert.ok(all.includes('Texte gard'), 'la page gardée reste une vraie page');
    if (expected) assert.ok(all.includes(expected));
    const page = await (await open(bytes)).getPage(2);
    await page.getOperatorList();
  });
}

test('une page gardée illisible devient une image, sans bloquer', async () => {
  const s = await scene((doc, [a, b], font) => {
    // Des aplats : les polices standard ne se dessinent pas dans Node.
    b.drawRectangle({ x: 40, y: 60, width: 120, height: 20, color: rgb(0, 0, 0) });
    const f = doc.getForm().createTextField('nom');
    f.setText('Camille');
    for (const [page, y] of [[a, 335], [a, 120], [b, 200]]) f.addToPage(page, { x: 60, y, width: 120, height: 20, backgroundColor: rgb(0, 0, 0) });
    const broken = doc.context.register(PDFRawStream.of(doc.context.obj({ Filter: 'FlateDecode' }), new Uint8Array(40).fill(120)));
    b.node.normalizedEntries();
    b.node.addContentStream(broken);
  });
  const out = await open(await compile(s));
  assert.equal(out.numPages, 2);
  const inkOn = async (n, x, y, w, h) => {
    const p = await out.getPage(n);
    const drawn = createCanvas(400, 500).getContext('2d');
    await p.render({ canvasContext: drawn, viewport: p.getViewport({ scale: 1 }) }).promise;
    const { data } = drawn.getImageData(x, y, w, h);
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 120) ink++;
    return ink;
  };
  const page = await out.getPage(2);
  assert.deepEqual((await page.getTextContent()).items, []);
  assert.deepEqual(await page.getAnnotations(), []);
  assert.ok((await inkOn(2, 40, 420, 120, 20)) > 2000, 'le dessin public se voit');
  assert.equal(await inkOn(2, 64, 284, 110, 12), 0, 'le champ couvert ne se voit pas');
  assert.equal(await inkOn(1, 64, 364, 110, 12), 0, 'ni ailleurs sur la page caviardée');
});

test('le contrôle final reconnaît un dessin de la page caviardée', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage().node.set(PDFName.of('Resources'), doc.context.obj({ XObject: { X: textDrawing(doc, font, 'Marmotte') } }));
  const bytes = await doc.save();
  const again = await PDFDocument.load(bytes);
  const drawing = again.context.enumerateIndirectObjects().map(([, o]) => o).find((o) => o instanceof PDFStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Form'));
  await redacted.assertCoveredAbsent(bytes, coveredWith());
  await assert.rejects(redacted.assertCoveredAbsent(bytes, coveredWith({ drawings: [drawing.contents] })), { name: 'RedactionCheckError' });
});

// ─── Titre et nom de fichier ───
test('un texte de page couvert ne reste pas dans le titre', async () => {
  const s = await scene((doc, [a], font) => a.drawText('Signataire : Camille Martin, le 12 mars', { x: 60, y: 335, size: 10, font }), {
    title: 'Dossier Martin Camille - pièces',
  });
  assert.equal(await titleOf(await compile(s)), 'Dossier - pièces');
  const view = await redactionSafeWorkspace(s);
  assert.equal(view.metadata.title, 'Dossier - pièces');
  assert.equal(view.metadata.author, '');
  const { exportWorkspaceToPptxBytes } = await import('../src/utils/presentationVideoExporter.ts');
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await exportWorkspaceToPptxBytes({ ...s, options: { mode: 'visual-fidelity', aspectPreset: 'match-first-page', includeSpeakerNotes: false } }));
  for (const [name, file] of Object.entries(zip.files)) {
    if (/\.(xml|rels)$/.test(name)) assert.doesNotMatch(await file.async('string'), /Camille|Martin/, name);
  }
});

test('seule la partie couverte d’une ligne compte', async () => {
  // « Agence Lilas » commence avant la zone, « Camille » est dessous.
  const s = await scene((doc, [a], font) => a.drawText('Agence Lilas                    Camille', { x: 5, y: 335, size: 10, font }), {
    title: 'Agence Lilas Camille',
    zone: { ...ZONE, x: 0.25 },
  });
  assert.equal(await titleOf(await compile(s)), 'Agence Lilas');
});

test('un titre n’est pas coupé au milieu d’un mot', () => {
  const clean = (title, ...values) => redacted.metadataWithout({ title }, new Set(values)).title;
  assert.equal(clean('Contrat de partenariat', 'art'), 'Contrat de partenariat');
  assert.equal(clean('Lot 1 du 21/12', '1'), 'Lot 1 du 21/12');
  assert.equal(clean('aabcbc', 'abc'), 'aabcbc');
  assert.equal(clean('Fiche jean_DUPONT', 'Jean  Dupont'), 'Fiche');
  assert.equal(clean('Dossier Zoe', 'Zoé'), 'Dossier');
  assert.equal(clean('Дело Бориса', 'Борис'), 'Дело');
  assert.equal(clean('张伟合同', '张伟'), '合同');
  assert.equal(clean('Relevé FR7630004000', 'FR76 3000 4000'), 'Relevé');
  assert.equal(clean('Oui', 'Oui'), '');
});

test('le nom de fichier proposé suit la même règle', () => {
  const name = (file, ...values) => redacted.fileNameWithout(file, new Set(values));
  assert.equal(name('Dossier-Camille-Martin-kaona.pdf', 'Camille Martin'), 'Dossier-kaona.pdf');
  assert.equal(name('Bail-H-l-ne-Andr-.pdf', 'Hélène André'), 'Bail.pdf');
  assert.equal(name('Camille Martin (caviardé).pdf', 'Camille Martin'), 'document (caviardé).pdf');
  assert.equal(name('Contrat-de-partenariat.pdf', 'art'), 'Contrat-de-partenariat.pdf');
  assert.equal(name('Camille.pdf', 'Camille'), 'document.pdf');
});

// ─── La même valeur, visible ailleurs ───
test('la page de chaque endroit où une valeur couverte reste visible est donnée', async () => {
  const { redactionReport } = await import('../src/utils/redactionReport.ts');
  const s = await scene((doc, [a, b], font) => {
    a.drawText('Nom : Camille Martin', { x: 60, y: 335, size: 10, font });
    a.drawText('Copie à Camille Martin', { x: 60, y: 200, size: 10, font });
    b.drawText('Vu par camille martin, puis par Camille Martin.', { x: 60, y: 200, size: 10, font });
    field(doc, b, 'signataire', 'Camille Martin', { y: 100 });
  }, { title: 'Bail Camille Martin' });
  s.annotations.push({ id: 't', type: 'text', pageId: s.pages[1].id, x: 0.1, y: 0.1, width: 0.3, height: 0.05, text: 'Camille Martin' });
  assert.deepEqual((await redactionReport(s)).visibleElsewhere, [1, 2, 2, 2, 2]);
  assert.equal((await redactionReport(s)).fileName('Bail-Camille-Martin.pdf'), 'Bail.pdf');
  await compile(s);
  const none = await redactionReport({ ...s, annotations: [] });
  assert.deepEqual(none.visibleElsewhere, []);
  assert.equal(none.fileName('Bail-Camille-Martin.pdf'), 'Bail-Camille-Martin.pdf');
});

test('un champ recouvert puis réécrit : son ancienne valeur compte aussi', async () => {
  const typed = await import('../src/utils/typedFormValues.ts');
  const { redactionReport } = await import('../src/utils/redactionReport.ts');
  const s = await scene(
    (doc, [p1, p2]) => {
      field(doc, p1, 'nom', 'Ancienne Valeur');
      field(doc, p2, 'rappel', 'Ancienne Valeur');
    },
    { title: 'Dossier Ancienne Valeur Nouvelle Saisie' }
  );
  typed.rememberTypedValue(s.sourceDocs[0].id, 'nom', 'Nouvelle Saisie');
  try {
    assert.doesNotMatch(await titleOf(await compile(s)), /Ancienne|Nouvelle/);
    const report = await redactionReport(s);
    assert.doesNotMatch(report.fileName('Ancienne Valeur Nouvelle Saisie bail.pdf'), /Ancienne|Nouvelle/);
    assert.deepEqual(report.visibleElsewhere, [2]);
  } finally {
    typed.forgetTypedValues(s.sourceDocs[0].id);
  }
});

test('une page exportée seule suit les zones posées sur l’autre document réuni', async () => {
  const a = await scene((doc, [p1]) => field(doc, p1, 'nom', 'Camille Martin'), { title: 'Bail Camille Martin' });
  const b = await scene(() => {});
  const all = { ...a, sourceDocs: [...a.sourceDocs, ...b.sourceDocs] };
  const bytes = await compile({ ...all, pages: [b.pages[1]] }, { workspacePages: [...a.pages, ...b.pages] });
  assert.doesNotMatch(await titleOf(bytes), /Camille|Martin/);
});

test('une page remplacée par son scan garde la règle du titre et des champs répétés', async () => {
  const { redactionReport } = await import('../src/utils/redactionReport.ts');
  const s = await scene(
    (doc, [p1, p2]) => {
      const nom = field(doc, p1, 'nom', 'Camille Martin');
      nom.addToPage(p2, { x: 60, y: 200, width: 120, height: 20 });
    },
    { title: 'Bail Camille Martin' }
  );
  const scan = await scene(() => {});
  const replaced = {
    ...s,
    sourceDocs: [...s.sourceDocs, ...scan.sourceDocs],
    pages: [{ ...scan.pages[0], id: s.pages[0].id, replaces: { page: s.pages[0], zones: s.annotations } }, s.pages[1]],
  };
  const bytes = await compile(replaced);
  assert.doesNotMatch(await titleOf(bytes), /Camille|Martin/);
  assert.deepEqual(await fieldsOf(bytes), {});
  const report = await redactionReport(replaced);
  assert.equal(report.fileName('Bail-Camille-Martin.pdf'), 'Bail.pdf');
  assert.equal(report.metadata({ title: 'Bail Camille Martin', author: 'Camille Martin' }).title, 'Bail');
});

test('une case recouverte est retirée du second exemplaire réuni', async () => {
  const build = (doc, [p1, p2]) => {
    const box = doc.getForm().createCheckBox('statut');
    for (const page of [p1, p2]) box.addToPage(page, { x: 60, y: 335, width: 15, height: 15 });
    box.check();
  };
  const [a, b] = [await scene(build), await scene(build)];
  const bytes = await compile({ ...a, sourceDocs: [...a.sourceDocs, ...b.sourceDocs], pages: [...a.pages, b.pages[1]] });
  assert.deepEqual(await fieldsOf(bytes, 2), {});
  assert.deepEqual(await fieldsOf(bytes, 3), {});
});

test('l’avis avant enregistrement donne le nombre d’endroits et nomme leurs pages, dans chaque langue', async () => {
  const { visibleElsewhereNotice } = await import('../src/i18n/safetyStrings.ts');
  const { MENTION_STRINGS } = await import('../src/i18n/mentionStrings.ts');
  const seen = new Set();
  for (const lang of Object.keys(MENTION_STRINGS)) {
    assert.equal(visibleElsewhereNotice(lang, []), '');
    const notice = visibleElsewhereNotice(lang, [3, 3, 17]);
    assert.match(notice, /3, 17/, lang);
    assert.doesNotMatch(notice, /\{|3, 3/, lang);
    seen.add(notice);
    // Une longue liste s'arrête à douze pages.
    assert.match(visibleElsewhereNotice(lang, Array.from({ length: 40 }, (_, i) => i + 1)), /11, 12…/, lang);
  }
  assert.equal(seen.size, Object.keys(MENTION_STRINGS).length);
});
