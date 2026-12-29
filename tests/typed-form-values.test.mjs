// Une valeur saisie dans un formulaire se retrouve dans tout ce qui est produit à partir du
// document, quel que soit l'état de l'écran au moment de l'export.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';

const engine = await import('../src/utils/pdfEngine.ts');
const typed = await import('../src/utils/typedFormValues.ts');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

async function formDoc() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const form = doc.getForm();
  form.createTextField('nom').addToPage(page, { x: 20, y: 200, width: 200, height: 24 });
  form.createCheckBox('ok').addToPage(page, { x: 20, y: 150, width: 20, height: 20 });
  const list = form.createDropdown('ville');
  list.setOptions(['Rennes', 'Brest']);
  list.select('Brest');
  list.addToPage(page, { x: 20, y: 100, width: 100, height: 20 });
  return engine.inspectPdfBytes(await doc.save(), 'formulaire.pdf');
}
const exportOptions = (source) => ({
  sourceDocs: [source.sourceDoc],
  pages: source.pages,
  annotations: [],
  watermark: { enabled: false, text: '', opacity: 0.2, fontSize: 48, color: '#000000', angle: 0, position: 'diagonal' },
  metadata: source.metadata,
  exportSettings: { format: 'pdf', compressionPreset: 'lossless', imageQuality: 0.9, dpiScale: 2, flattenSignatures: false, pageNumbering: 'none' },
});
async function valuesOf(bytes) {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  const widgets = await (await doc.getPage(1)).getAnnotations();
  return Object.fromEntries(widgets.map((w) => [w.fieldName, w.fieldValue]));
}

test('la saisie est dans chaque export, même répété avec le document d’avant la saisie', async () => {
  const source = await formDoc();
  typed.rememberTypedValue(source.sourceDoc.id, 'nom', 'Zoé Cœur, 1 250 €');
  typed.rememberTypedValue(source.sourceDoc.id, 'ok', true);
  for (let i = 0; i < 2; i++) {
    const values = await valuesOf(await engine.exportWorkspaceToPdfBytes(exportOptions(source)));
    assert.equal(values.nom, 'Zoé Cœur, 1 250 €');
    assert.notEqual(values.ok, 'Off');
  }
});

test('polonais et russe se gardent, une liste vidée reste vide', async () => {
  const source = await formDoc();
  typed.rememberTypedValue(source.sourceDoc.id, 'nom', 'Łódź Жук');
  typed.rememberTypedValue(source.sourceDoc.id, 'ville', '');
  const values = await valuesOf(await engine.exportWorkspaceToPdfBytes(exportOptions(source)));
  assert.equal(values.nom, 'Łódź Жук');
  assert.deepEqual([].concat(values.ville ?? []).filter(Boolean), []);
});

test('un document déjà rempli n’est pas réécrit pour rien, une nouvelle saisie l’est', async () => {
  const { sourceDoc } = await formDoc();
  assert.equal((await typed.withTypedValues([sourceDoc]))[0], sourceDoc);
  typed.rememberTypedValue(sourceDoc.id, 'nom', 'un');
  const [filled] = await typed.withTypedValues([sourceDoc]);
  assert.notEqual(filled, sourceDoc);
  assert.equal((await typed.withTypedValues([filled]))[0], filled);
  typed.rememberTypedValue(sourceDoc.id, 'nom', 'deux');
  assert.notEqual((await typed.withTypedValues([filled]))[0], filled);
  typed.forgetTypedValues(sourceDoc.id);
  assert.equal((await typed.withTypedValues([sourceDoc]))[0], sourceDoc);
});

test('la saisie reste affichée quand les champs sont relus dans le document', () => {
  typed.rememberTypedValue('doc-x', 'nom', 'Ada');
  const fields = [{ sourceDocId: 'doc-x', name: 'nom', value: '' }, { sourceDocId: 'doc-x', name: 'rue', value: 'b' }];
  assert.deepEqual(typed.showTypedValues(fields).map((f) => f.value), ['Ada', 'b']);
});

test('une valeur impossible à écrire arrête l’export au lieu d’être oubliée', async () => {
  const doc = await PDFDocument.create();
  const field = doc.getForm().createTextField('code');
  field.setMaxLength(3);
  field.addToPage(doc.addPage([300, 300]), { x: 20, y: 200, width: 100, height: 24 });
  const source = await engine.inspectPdfBytes(await doc.save(), 'code.pdf');
  typed.rememberTypedValue(source.sourceDoc.id, 'code', '12345');
  await assert.rejects(engine.exportWorkspaceToPdfBytes(exportOptions(source)), { name: 'FormValueError', field: 'code' });
});

test('Ctrl+S qui passe par « Enregistrer sous » réutilise les octets déjà préparés', () => {
  const start = app.indexOf('const handleSaveInPlaceOrPrompt');
  const body = app.slice(app.indexOf('compileCurrentPdfBytesForSave(\'document\', true)', start), app.indexOf('const handleExportNow', start));
  const calls = [...body.matchAll(/handleSaveAsPdf\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(calls.length >= 3);
  assert.ok(calls.every((args) => args.startsWith('pdfBytes')), calls.join(' | '));
});

test('deux exemplaires du même formulaire gardent chacun leur saisie', async () => {
  const [first, second] = [await formDoc(), await formDoc()];
  typed.rememberTypedValue(second.sourceDoc.id, 'nom', 'Second');
  const both = { ...exportOptions(first), sourceDocs: [first.sourceDoc, second.sourceDoc], pages: [...first.pages, ...second.pages] };
  const doc = await pdfjs.getDocument({ data: (await engine.exportWorkspaceToPdfBytes(both)).slice(), isEvalSupported: false }).promise;
  const names = [];
  for (const n of [1, 2]) names.push((await (await doc.getPage(n)).getAnnotations()).find((w) => w.fieldName.endsWith('nom')).fieldValue);
  assert.deepEqual(names, ['', 'Second']);
  const fields = [{ sourceDocId: first.sourceDoc.id, name: 'nom', value: 'lu' }];
  const shown = typed.shownValuesByDoc(both.sourceDocs, fields);
  assert.equal(shown[first.sourceDoc.id].nom, 'lu');
  assert.equal(shown[second.sourceDoc.id].nom, 'Second');
  const handler = app.slice(app.indexOf('const handleInlineFormWidgetChange'), app.indexOf('const commitInlineFormsToSourceDocs'));
  assert.match(handler, /rememberTypedValue\(sourceDocId, fieldName, value\)/);
});

/** Un champ « nom », et une liste ou un texte construit par `build`. */
async function withField(build) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const form = doc.getForm();
  form.createTextField('nom').addToPage(page, { x: 20, y: 200, width: 200, height: 24 });
  build(form, page, doc.context);
  return engine.inspectPdfBytes(await doc.save({ updateFieldAppearances: false }), 'champs.pdf');
}
const listOf = (...options) => (form, page, context) => {
  const list = form.createDropdown('ville');
  list.addToPage(page, { x: 20, y: 100, width: 100, height: 20 });
  list.acroField.dict.set(PDFName.of('Opt'), context.obj(options));
};

for (const [label, options, choice, written] of [
  ['polonaise', [PDFHexString.fromText('Łódź'), PDFString.of('Brest')], 'Łódź', 'Łódź'],
  ['russe', [PDFHexString.fromText('Казань'), PDFString.of('Brest')], 'Казань', 'Казань'],
  ['terminée par une espace', [PDFString.of('Rennes '), PDFString.of('Brest')], 'Rennes', 'Rennes '],
]) {
  test(`option de liste ${label}`, async () => {
    const source = await withField(listOf(...options));
    typed.rememberTypedValue(source.sourceDoc.id, 'ville', choice);
    typed.rememberTypedValue(source.sourceDoc.id, 'nom', 'Ada');
    const values = await valuesOf(await engine.exportWorkspaceToPdfBytes(exportOptions(source)));
    assert.deepEqual([].concat(values.ville), [written]);
    assert.equal(values.nom, 'Ada');
  });
}

test('un champ russe déjà rempli et sans dessin garde sa valeur', async () => {
  const source = await withField((form, page) => {
    const field = form.createTextField('ville');
    field.addToPage(page, { x: 20, y: 100, width: 100, height: 20 });
    field.acroField.dict.set(PDFName.of('V'), PDFHexString.fromText('Москва'));
    for (const w of field.acroField.getWidgets()) w.dict.delete(PDFName.of('AP'));
  });
  typed.rememberTypedValue(source.sourceDoc.id, 'nom', 'Ada');
  for (const flattenSignatures of [false, true]) {
    const options = exportOptions(source);
    options.exportSettings.flattenSignatures = flattenSignatures;
    const bytes = await engine.exportWorkspaceToPdfBytes(options);
    if (!flattenSignatures) assert.deepEqual(await valuesOf(bytes), { nom: 'Ada', ville: 'Москва' });
  }
});

test('la page propose les options telles qu’elles sont dans le document', async () => {
  const { extractPageInteractiveNativeData } = await import('../src/utils/pdfInteractivePageLayer.ts');
  const source = await withField(listOf(PDFString.of('Rennes '), PDFString.of('Brest')));
  const native = await extractPageInteractiveNativeData(source.sourceDoc, source.pages[0]);
  const list = Object.values(native).flat().find((w) => w?.fieldName === 'ville');
  assert.deepEqual(list.options, ['Rennes ', 'Brest']);
});

test('un PDF produit par l’appli, rouvert, se remplit et s’enregistre encore', async () => {
  const doc = await PDFDocument.create();
  const pages = [doc.addPage([300, 300]), doc.addPage([300, 300])];
  const form = doc.getForm();
  const name = form.createTextField('identite.nom');
  const radio = form.createRadioGroup('choix');
  const ok = form.createCheckBox('ok');
  const list = form.createDropdown('ville');
  list.setOptions(['Rennes', 'Brest']);
  pages.forEach((page, i) => {
    name.addToPage(page, { x: 20, y: 200, width: 200, height: 24 });
    radio.addOptionToPage(`option ${i + 1}`, page, { x: 20, y: 50, width: 15, height: 15 });
  });
  ok.addToPage(pages[0], { x: 20, y: 150, width: 20, height: 20 });
  list.addToPage(pages[1], { x: 20, y: 100, width: 100, height: 20 });
  let bytes = await doc.save();
  const typedValues = [['Ada', 'option 1'], ['Łucja', 'option 2'], ['Bea', 'option 1'], ['', 'option 2']];
  for (const [who, option] of typedValues) {
    const source = await engine.inspectPdfBytes(bytes, 'rouvert.pdf');
    const { formFields } = await (await import('../src/utils/pdfEnterpriseTools.ts')).verifyPdfDigitalSignaturesAndForms(bytes, 'x');
    assert.deepEqual(formFields.map((f) => f.name).sort(), ['choix', 'identite.nom', 'ok', 'ville']);
    typed.rememberTypedValue(source.sourceDoc.id, 'identite.nom', who);
    typed.rememberTypedValue(source.sourceDoc.id, 'choix', option);
    typed.rememberTypedValue(source.sourceDoc.id, 'ok', true);
    typed.rememberTypedValue(source.sourceDoc.id, 'ville', 'Brest');
    bytes = await engine.exportWorkspaceToPdfBytes(exportOptions(source));
    const out = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 }).promise;
    for (let i = 1; i <= 2; i++) {
      const widgets = await (await out.getPage(i)).getAnnotations();
      const value = (field) => widgets.find((w) => w.fieldName === field)?.fieldValue;
      assert.equal(value('identite.nom') ?? '', who, `page ${i}`);
      if (/^[a-z]+$/i.test(who)) {
        const drawn = await (await out.getPage(i)).getOperatorList();
        const glyphs = drawn.argsArray.flat(3).map((g) => g?.unicode ?? '').join('');
        assert.ok(glyphs.includes(who), `dessin de la page ${i}`);
      }
      if (i === 1) assert.notEqual(value('ok'), 'Off');
      else assert.deepEqual([].concat(value('ville')), ['Brest']);
      const button = widgets.find((w) => w.radioButton);
      assert.equal(button.fieldValue === button.buttonValue, option === `option ${i}`, `bouton de la page ${i}`);
    }
  }
});

test('une session enregistrée puis reprise garde la saisie', async () => {
  const { forgetTypedValues, rememberTypedValue, restoreTypedValues, showTypedValues, typedValuesOf } = typed;
  rememberTypedValue('doc-a', 'nom', 'Zoé');
  rememberTypedValue('doc-a', 'accord', true);
  rememberTypedValue('doc-b', 'nom', 'Autre onglet');
  // Ce que la base du navigateur conserve : une copie, sans lien avec la mémoire de l'appli.
  const saved = structuredClone(typedValuesOf([{ id: 'doc-a' }, { id: 'doc-sans-saisie' }]));
  assert.deepEqual(Object.keys(saved), ['doc-a']);
  forgetTypedValues('doc-a');
  restoreTypedValues(saved);
  const shown = showTypedValues([
    { sourceDocId: 'doc-a', name: 'nom', value: '' },
    { sourceDocId: 'doc-a', name: 'accord', value: false },
  ]);
  assert.deepEqual(shown.map((f) => f.value), ['Zoé', true]);
  restoreTypedValues(undefined);
  forgetTypedValues('doc-a');
  forgetTypedValues('doc-b');
});

test('la session enregistrée par l’appli porte la saisie et la rend', async () => {
  const app = (await import('node:fs')).readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const between = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
  const save = between('Debounced background session auto-save', 'const resumableSessionInfo');
  assert.match(save, /typedValues: typedValuesOf\(tb\.sourceDocs\)/);
  assert.match(save, /\[tabs, activeTabId, typedCount, writtenCount\]/);
  assert.match(between('const handleResumeSavedSession', 'handleDismissSavedSession'), /restoreTypedValues\(tb\.typedValues\)/);
});
