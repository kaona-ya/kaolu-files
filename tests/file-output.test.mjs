import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import './helpers/app-loader.mjs';

// L'appli du téléphone, imitée avant le chargement des modules : ils lisent la liste des plugins à ce moment.
const calls = [];
let copies = new Map();
let refuse = {};
let answers = {};
const app = {
  begin: ({ name }) => {
    const id = `copie-${copies.size + 1}`;
    copies.set(id, { name, bytes: Buffer.alloc(0) });
    return { id };
  },
  append: ({ id, offset, data }) => {
    const copy = copies.get(id);
    if (offset !== copy.bytes.length) throw Object.assign(new Error('Piece out of order.'), { code: 'BAD_CHUNK' });
    copy.bytes = Buffer.concat([copy.bytes, Buffer.from(data, 'base64')]);
    return { size: copy.bytes.length };
  },
  save: ({ id }) => answers.save ?? { saved: true, name: copies.get(id).name },
  share: () => answers.share ?? { opened: true },
  print: () => answers.print ?? { opened: true },
  discard: () => ({}),
};
const header = (...methods) => ({
  name: 'KaonaFileOutput',
  methods: methods.map((name) => ({ name, rtype: 'promise' })),
});
const ALL = Object.keys(app);
globalThis.Capacitor = {
  PluginHeaders: [header(...ALL)],
  nativePromise: async (plugin, method, options) => {
    assert.equal(plugin, 'KaonaFileOutput');
    calls.push({ method, options });
    if (refuse[method]) throw Object.assign(new Error('from the app'), { code: refuse[method] });
    return app[method](options);
  },
};

const { CHUNK_BYTES, OutputError, dataUrlBytes, outputName, saveFile, shareFiles } = await import(
  '../src/utils/fileOutput.ts'
);
const { hasNativePrint, printPdfNatively } = await import('../src/utils/nativePrint.ts');
const { refusalText } = await import('../src/utils/failureText.ts');

/** Repart d'une appli neuve, avec ces seules méthodes ; aucune : la page est dans un navigateur. */
const start = (...methods) => {
  calls.length = 0;
  copies = new Map();
  refuse = {};
  answers = {};
  globalThis.Capacitor.PluginHeaders = methods.length ? [header(...methods)] : [];
};
const made = () => calls.map((c) => c.method);
const quietly = async (run) => {
  const { error } = console;
  console.error = () => {};
  try {
    return await run();
  } finally {
    console.error = error;
  }
};
const withGlobals = async (values, run) => {
  const before = Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, value] of Object.entries(values)) Object.defineProperty(globalThis, k, { value, configurable: true });
  try {
    return await run();
  } finally {
    for (const [k, d] of before) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k];
  }
};

test('un gros fichier part par morceaux, dans l’ordre et sans une différence', async () => {
  start(...ALL);
  const bytes = new Uint8Array(CHUNK_BYTES * 2 + 1001).map((_, i) => (i * 31) % 251);
  assert.deepEqual(await saveFile(bytes, 'livre.pdf', 'application/pdf'), { saved: true, name: 'livre.pdf' });
  assert.deepEqual(made(), ['begin', 'append', 'append', 'append', 'save']);
  const pieces = calls.filter((c) => c.method === 'append').map((c) => c.options);
  assert.deepEqual(pieces.map((p) => p.offset), [0, CHUNK_BYTES, CHUNK_BYTES * 2]);
  for (const p of pieces) assert.ok(p.data.length <= (CHUNK_BYTES / 3) * 4, 'aucun morceau géant');
  assert.equal(calls.at(-1).options.size, bytes.length);
  assert.ok(copies.get('copie-1').bytes.equals(Buffer.from(bytes)));
});

test('le nom annoncé est celui que le fichier porte vraiment', async () => {
  start(...ALL);
  answers.save = { saved: true, name: 'livre (1).pdf' };
  assert.deepEqual(await saveFile(new Uint8Array(3), 'livre.pdf', 'application/pdf'), { saved: true, name: 'livre (1).pdf' });
});

test('fenêtre fermée : rien n’est enregistré, et ce n’est pas une erreur', async () => {
  start(...ALL);
  answers.save = { saved: false };
  assert.deepEqual(await saveFile(new Uint8Array(3), 'note.txt', 'text/plain'), { saved: false });
});

test('écriture refusée : une erreur avec un message pour la personne, jamais une réussite', async () => {
  for (const [method, code] of [['save', 'WRITE_FAILED'], ['append', 'NO_SPACE'], ['begin', 'BAD_NAME']]) {
    start(...ALL);
    refuse = { [method]: code };
    const err = await quietly(() => saveFile(new Uint8Array(3), 'note.txt', 'text/plain').then(() => null, (e) => e));
    assert.ok(err instanceof OutputError, method);
    assert.doesNotMatch(err.message, /from the app/);
    assert.equal(refusalText(err, 'fr'), err.message, 'le message s’affiche partout');
    if (method === 'append') assert.equal(made().at(-1), 'discard', 'la copie entamée est effacée');
  }
});

test('un second appui pendant l’enregistrement n’ouvre pas une seconde fenêtre', async () => {
  start(...ALL);
  const both = await Promise.all([1, 2].map(() => saveFile(new Uint8Array(3), 'a.pdf', 'application/pdf')));
  assert.deepEqual(both.map((r) => r.saved), [true, false]);
  assert.equal(made().filter((m) => m === 'save').length, 1);
});

test('les noms de fichier sont nettoyés avant de partir', () => {
  assert.equal(outputName('Contrat 12.pdf'), 'Contrat 12.pdf');
  assert.equal(outputName('عقد الإيجار.pdf'), 'عقد الإيجار.pdf');
  for (const name of ['../../etc/passwd', 'a/b\\c.pdf', '..', '.cache', 'a\u0000b\n.pdf', ' ', 'x'.repeat(400) + '.pdf']) {
    const plain = outputName(name);
    assert.ok(plain.length > 0, name);
    // eslint-disable-next-line no-control-regex
    assert.doesNotMatch(plain, /[/\\\u0000-\u001f]|^\./, name);
    assert.ok(Buffer.byteLength(plain) <= 255, name);
  }
  assert.match(outputName('x'.repeat(400) + '.pdf'), /\.pdf$/);
});

const two = [
  { name: 'un.pdf', bytes: new Uint8Array([1]), mimeType: 'application/pdf' },
  { name: 'deux.epub', bytes: new Uint8Array([2, 3]), mimeType: 'application/epub+zip' },
];

test('partager : tous les fichiers vont à la fenêtre du système', async () => {
  start(...ALL);
  assert.equal(await shareFiles(two, 'Mes livres'), 'shared');
  assert.deepEqual(calls.at(-1), { method: 'share', options: { ids: ['copie-1', 'copie-2'], title: 'Mes livres' } });
  assert.deepEqual([...copies.values()].map((c) => [c.name, c.bytes.length]), [['un.pdf', 1], ['deux.epub', 2]]);

  start(...ALL);
  answers.share = { opened: true, completed: false };
  assert.equal(await shareFiles(two), 'cancelled');

  start(...ALL);
  refuse = { share: 'UNAVAILABLE' };
  await quietly(() => assert.rejects(shareFiles(two), OutputError));
  assert.deepEqual(made().slice(-2), ['discard', 'discard'], 'les copies inutiles sont effacées');
});

test('appli qui n’offre pas de partage : celui du navigateur, comme sans appli', async () => {
  for (const methods of [[], ['begin', 'append', 'save', 'discard']]) {
    start(...methods);
    const shared = [];
    const share = async (data) => void shared.push(data);
    await withGlobals({ navigator: { share, canShare: () => true } }, async () => {
      assert.equal(await shareFiles(two, 'Mes livres'), 'shared');
    });
    assert.equal(shared[0].title, 'Mes livres');
    assert.deepEqual(shared[0].files.map((f) => [f.name, f.type, f.size]), [
      ['un.pdf', 'application/pdf', 1],
      ['deux.epub', 'application/epub+zip', 2],
    ]);
    const cancel = async () => { throw new DOMException('fermé', 'AbortError'); };
    await withGlobals({ navigator: { share: cancel } }, async () => assert.equal(await shareFiles(two), 'cancelled'));
    await withGlobals({ navigator: {} }, async () => assert.equal(await shareFiles(two), 'unavailable'));
    assert.deepEqual(calls, []);
  }
});

test('sans appli autour, enregistrer reste un lien de téléchargement', async () => {
  start();
  let blob;
  const links = [];
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = (b) => ((blob = b), 'blob:essai');
  URL.revokeObjectURL = () => {};
  const document = {
    createElement: (tag) => ({ tag, click() { links.push([this.href, this.download]); }, remove() {} }),
    body: { appendChild() {} },
  };
  try {
    await withGlobals({ document }, async () => {
      const result = await saveFile(new Uint8Array([7, 8]), 'essai.pdf', 'application/pdf');
      assert.deepEqual(result, { saved: true, name: 'essai.pdf' });
    });
  } finally {
    Object.assign(URL, { createObjectURL, revokeObjectURL });
  }
  assert.deepEqual(links, [['blob:essai', 'essai.pdf']]);
  assert.equal(blob.type, 'application/pdf');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [7, 8]);
  assert.deepEqual(calls, []);
});

test('imprimer passe par l’appli, avec toutes les pages de chaque exemplaire', async () => {
  start(...ALL.filter((m) => m !== 'print'));
  assert.equal(hasNativePrint(), false);
  start(...ALL);
  assert.equal(hasNativePrint(), true);

  const pdf = await PDFDocument.create();
  pdf.addPage([288, 432]).drawText('un');
  pdf.addPage([595, 842]).drawText('deux');
  const bytes = await pdf.save();
  assert.equal(await printPdfNatively(bytes, 'Contrat', 1), true);
  assert.deepEqual(made(), ['begin', 'append', 'print']);
  assert.equal(copies.get('copie-1').name, 'Contrat.pdf');
  assert.ok(copies.get('copie-1').bytes.equals(Buffer.from(bytes)), 'un seul exemplaire : le PDF tel quel');

  await printPdfNatively(bytes, 'Contrat.pdf', 3);
  const sent = await PDFDocument.load(copies.get('copie-2').bytes);
  assert.deepEqual(sent.getPages().map((p) => p.getWidth()), [288, 595, 288, 595, 288, 595]);
  for (const page of sent.getPages()) assert.ok(page.node.Contents(), 'aucune page vide');
  assert.equal(copies.get('copie-2').name, 'Contrat.pdf');

  answers.print = { opened: true, completed: false };
  assert.equal(await printPdfNatively(bytes, 'Contrat', 1), false);
});

test('une image gardée en adresse data: redevient ses octets', () => {
  assert.deepEqual([...dataUrlBytes('data:image/png;base64,iVBORw==')], [0x89, 0x50, 0x4e, 0x47]);
});

// ─── Ce que le code ne doit pas redevenir ───
const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const sources = readdirSync(new URL('src/', root), { recursive: true })
  .map((f) => `src/${String(f).replaceAll('\\', '/')}`)
  .filter((f) => /\.tsx?$/.test(f));

test('aucune sortie de fichier hors de la fonction commune', () => {
  const outside = /\.download\s*=[^=]|\sdownload(?:=[{"'])|setAttribute\(\s*['"]download|\bnavigator\s*(?:\?\.|\.|\[['"])(?:share|canShare)\b/;
  const code = (path) => read(path).replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '$1');
  assert.ok(sources.length > 100);
  assert.deepEqual(sources.filter((f) => outside.test(code(f))), ['src/utils/fileOutput.ts']);
});

test('aucune réussite annoncée sans avoir lu la réponse de l’enregistrement', () => {
  const ignored =
    /^[ \t]*(?:await |void )?(?:on)?(?:saveBytesToDisk|savePdfToDisk|saveThenTell|saveFile)\((?:(?!\);)[\s\S])*\);\s*(?:onNotify|onShowToast|showToast|setSummaryMsg|playKaonaSound)\(/gim;
  for (const f of sources) assert.deepEqual(read(f).match(ignored), null, f);
  // Sur ordinateur, annuler la fenêtre est aussi une réponse.
  for (const f of sources) assert.doesNotMatch(read(f), /^\s*await window\.kaonaDesktop\??\.savePdf\(/m, f);
  assert.match(read('src/App.tsx'), /\(await saveBytesToDisk\(bytes, name, mimeType, ext, redacted\)\) !== false,\r?\n/);
});

test('l’onglet n’est « enregistré » qu’une fois le fichier écrit', () => {
  const app = read('src/App.tsx');
  const body = app.slice(app.indexOf('const saveBytesToDisk = useCallback'), app.indexOf('const saveThenTell'));
  const steps = ['await saveFile(', 'if (!result.saved) return false;', 'setActiveTabIsDirty(false)', "'exported'"];
  const from = body.indexOf(steps[0]);
  const places = steps.map((s) => body.indexOf(s, from));
  assert.ok(places.every((p) => p >= 0), String(places));
  assert.deepEqual(places, [...places].sort((a, b) => a - b));
  const share = app.slice(app.indexOf('const handleMobileSharePdf'), app.indexOf('const handleExtractPagesToPdf'));
  assert.doesNotMatch(share, /setActiveTabIsDirty/, 'partager n’est pas enregistrer');
});

test('Android : un fichier ouvert depuis une autre appli n’arrive qu’une fois', () => {
  const java = read('android/app/src/main/java/fr/lucasmoreau/kaona/files/MainActivity.java');
  assert.equal(java.match(/^\s*handleIncomingIntent\(/gm).length, 1);
  assert.match(java, /onNewIntent\(Intent intent\) \{[^}]*handleIncomingIntent\(intent\);/);
});

test('l’appli Android tient le contrat écrit en tête de fileOutput.ts', () => {
  const dir = 'android/app/src/main/java/fr/lucasmoreau/kaona/files/';
  const java = read(`${dir}KaonaFileOutputPlugin.java`);
  const contract = read('src/utils/fileOutput.ts');
  assert.match(read(`${dir}MainActivity.java`), /registerPlugin\(KaonaFileOutputPlugin\.class\)/);
  assert.match(java, /@CapacitorPlugin\(name = "KaonaFileOutput"\)/);
  for (const method of ALL) assert.match(java, new RegExp(`@PluginMethod\\s+public void ${method}\\(PluginCall`), method);
  const codes = new Set([...java.matchAll(/"([A-Z]+(?:_[A-Z]+)*)"/g)].map((m) => m[1]).filter((c) => c !== 'KaonaFileOutput'));
  assert.ok(codes.size >= 7, [...codes].join());
  for (const code of codes) assert.match(contract, new RegExp(`\\* +${code} `), code);
  const permissions = [...read('android/app/src/main/AndroidManifest.xml').matchAll(/uses-permission[^>]*name="([^"]+)"/g)];
  assert.deepEqual(permissions.filter(([, name]) => /STORAGE|MEDIA/.test(name)), [], 'aucune autorisation de stockage');
});
