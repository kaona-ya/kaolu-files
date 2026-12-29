// Le motif et les textes de la page d'empreinte, entiers dans chaque écriture.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';

const { fitText, wrapText } = await import('../src/utils/fitText.ts');
const { deviceHasAll } = await import('../src/utils/anyScriptText.ts');
const { renderCryptoSealCartoucheDataUrl, sealPdfWithCryptographicProof } = await import('../src/utils/pdfEnterpriseTools.ts');
const { MENTION_STRINGS } = await import('../src/i18n/mentionStrings.ts');
const { SEAL_STRINGS, SEAL_UI_STRINGS } = await import('../src/i18n/sealStrings.ts');
const { default: QRCode } = await import('qrcode');
const FALLBACK = MENTION_STRINGS.en.approved;
/** Le fichier de l'onglet, et l'empreinte que la personne peut comparer. */
const FILE = { name: 'Bail (copie 2).pdf', sha256: '0123456789abcdef'.repeat(4) };
/** Un motif long, dans la langue. */
const REASONS = Object.entries(MENTION_STRINGS).map(([lang, m]) => [lang, `${m.approved} — ${m.certified} — ${m.agreed}`]);
const pdfjs = await import('pdfjs-dist');

const byLetter = (text, size) => Array.from(text).length * size * 0.5;

test('un texte tient dans sa place sans perdre une lettre', () => {
  const place = { width: 100, height: 24 };
  assert.deepEqual(fitText('court', place, 10, byLetter), { size: 10, lines: ['court'] });
  for (const text of ['un texte bien plus long que la place prévue pour lui ici', 'x'.repeat(90), '確認の上、承認しました。原本と相違ありません。確認の上、承認しました']) {
    const { size, lines } = fitText(text, place, 10, byLetter);
    assert.equal(lines.join('').replace(/\s/g, ''), text.replace(/\s/g, ''));
    for (const line of lines) assert.ok(byLetter(line, size) <= 100.01, line);
    assert.ok(lines.length === 1 || lines.length * size * 1.2 <= 24.01);
  }
  assert.deepEqual(wrapText('un deux trois\nquatre', 40, 10, byLetter), ['un deux', 'trois', 'quatre']);
});

async function sealed(reason, more = {}, language = 'fr', file = FILE) {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const { sealedBytes } = await sealPdfWithCryptographicProof(
    await doc.save(),
    { enabled: true, signerFullName: 'Camille Exemple', signerEmail: '', signerOrganization: '', reason, location: 'Lyon', appendAuditCertificatePage: true, placeVisualSealBadgeOnLastPage: false, ...more },
    'Bail',
    1,
    language,
    file
  );
  const read = await pdfjs.getDocument({ data: sealedBytes.slice(), verbosity: 0 }).promise;
  const page = await read.getPage(2);
  const { items } = await page.getTextContent();
  const again = await PDFDocument.load(sealedBytes);
  const images = again.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')).length;
  return { items, images, text: items.map((i) => i.str).join(' ').replace(/\s+/g, ' ') };
}

test('le motif est entier sur la page de preuve dans les 15 langues', async () => {
  const plain = await sealed(REASONS[0][1]);
  for (const [lang, reason] of REASONS) {
    const { text, items, images } = await sealed(reason);
    const drawn = images > plain.images;
    const written = text.includes(reason) || text.includes(FALLBACK);
    assert.ok(drawn || written, `${lang} : ${text}`);
    if (!['ar', 'ja', 'ko', 'zh'].includes(lang)) assert.ok(text.includes(reason), lang);
    for (const item of items) assert.ok(item.transform[4] + item.width <= 595 - 40, `${lang} : ${item.str}`);
  }
});

test('nom, titre et lieu gardent leurs lettres', async () => {
  const { text } = await sealed('Zażółć gęślą jaźń', { signerFullName: 'Łucja Żółć', signerOrganization: 'Şirket Ğ', location: 'Санкт-Петербург' });
  for (const part of ['Zażółć gęślą jaźń', 'Łucja Żółć', 'Şirket Ğ', 'Санкт-Петербург']) assert.ok(text.includes(part), part);
});

test('une lettre absente de l’appareil est reconnue', () => {
  assert.equal(deviceHasAll('Bonjour'), true);
  assert.equal(deviceHasAll('Bonjour \u{E0FFE}'), false);
  assert.equal(deviceHasAll('Bonjour \u{10FFFE}'), false);
});

test('sans police coréenne, la mention coréenne est reconnue absente, les autres non', () => {
  // Comme dans l'appli : une lettre absente donne un carré, un signe réservé invisible ne donne rien.
  const proto = Object.getPrototypeOf(document.createElement('canvas').getContext('2d'));
  const { fillText } = proto;
  proto.fillText = function (text, x, y) {
    if (/\p{Default_Ignorable_Code_Point}/u.test(text)) return;
    if (/[\p{Script=Hangul}\p{Noncharacter_Code_Point}]/u.test(text)) this.fillRect(x, y, 12, 18);
    else fillText.call(this, text, x, y);
  };
  try {
    assert.equal(deviceHasAll(MENTION_STRINGS.ko.approved), false);
    for (const lang of ['fr', 'ru', 'pl', 'tr']) assert.equal(deviceHasAll(MENTION_STRINGS[lang].approved), true, lang);
  } finally {
    proto.fillText = fillText;
  }
});

test('le cartouche écrit tout le motif, à côté du QR code, dans les 15 langues', async () => {
  const proto = Object.getPrototypeOf(document.createElement('canvas').getContext('2d'));
  const { fillText } = proto;
  let written = [];
  proto.fillText = function (text, x, y) {
    const width = this.measureText(text).width;
    const right = this.textAlign === 'right';
    written.push({ text, x, y, start: right ? x - width : x, end: right ? x : x + width, direction: this.direction });
    return fillText.call(this, text, x, y);
  };
  const lines = async (reason, lang = 'fr') => {
    written = [];
    await renderCryptoSealCartoucheDataUrl({ enabled: true, signerFullName: 'Camille Exemple '.repeat(4).trim(), signerEmail: '', signerOrganization: 'Société Exemple', reason, location: 'Saint-Germain-en-Laye' }, FILE, 'id-1', lang);
    return written.filter((w) => w.x === (lang === 'ar' ? 760 - 22 : 22) && w.y > 60);
  };
  const joined = (list) => list.map((w) => w.text).join('').replace(/\s/g, '');
  try {
    for (const [lang, reason] of REASONS) {
      const list = await lines(reason, lang);
      const expected = deviceHasAll(reason) ? reason : FALLBACK;
      assert.ok(joined(list).includes(expected.replace(/\s/g, '')), lang);
      // En arabe le cartouche est en miroir : le QR code à gauche, le texte aligné à droite.
      for (const w of list) {
        if (lang === 'ar') assert.ok(w.start >= 185 && w.direction === 'rtl', `${lang} : ${w.text}`);
        else assert.ok(w.end <= 760 - 185 && w.direction === 'ltr', `${lang} : ${w.text}`);
      }
    }
    assert.ok(joined(await lines('Motif \u{E0FFE}')).includes(FALLBACK.replace(/\s/g, '')));
  } finally {
    proto.fillText = fillText;
  }
});

test('la page dit ce qu’elle est, dans chaque langue, et l’empreinte est celle du fichier nommé', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const before = await doc.save();
  const config = { enabled: true, signerFullName: '', signerEmail: '', signerOrganization: '', reason: '', location: '', appendAuditCertificatePage: true, placeVisualSealBadgeOnLastPage: true };
  for (const [lang, texts] of Object.entries(SEAL_STRINGS)) {
    const done = await sealPdfWithCryptographicProof(before.slice(), config, 'Bail', 0, lang, FILE);
    assert.deepEqual(Object.keys(done).sort(), ['auditUuid', 'sealedBytes']);
    const read = await pdfjs.getDocument({ data: done.sealedBytes.slice(), verbosity: 0 }).promise;
    const { items } = await (await read.getPage(2)).getTextContent();
    const text = items.map((i) => i.str).join(' ').replace(/\s+/g, ' ');
    assert.ok(text.includes(FILE.sha256.toUpperCase()), lang);
    assert.ok(text.replace(/\s/g, '').includes(FILE.name.replace(/\s/g, '')), lang);
    assert.doesNotMatch(text, /ECDSA|certifi|thumbprint|PAdES|\bsceau|\bseal/i, lang);
    if (!['ar', 'ja', 'ko', 'zh'].includes(lang)) {
      const flat = text.replace(/\s/g, '');
      for (const key of ['title', 'statement', 'details', 'fingerprint', 'date']) assert.ok(flat.includes(texts[key].replace('{file}', FILE.name).replace(/\s/g, '')), `${lang}.${key}`);
    }
    for (const item of items) assert.ok(item.transform[4] + item.width <= 595 - 40, `${lang} : ${item.str}`);
    const producer = (await PDFDocument.load(done.sealedBytes, { updateMetadata: false })).getProducer();
    const marker = JSON.parse(producer.match(/KAONA_CRYPTO_SEAL_JSON:(\{.*\})/)[1]);
    assert.deepEqual(Object.keys(marker), ['id', 'signer', 'org', 'reason', 'location', 'date']);
    assert.equal(marker.signer, '');
  }
});

test('sans fichier à comparer, la page le dit et ne donne aucune empreinte', async () => {
  for (const [lang, texts] of Object.entries(SEAL_STRINGS)) {
    if (['ar', 'ja', 'ko', 'zh'].includes(lang)) continue;
    const { text } = await sealed('Essai', {}, lang, null);
    assert.ok(text.replace(/\s/g, '').includes(texts.noFile.replace(/\s/g, '')), lang);
    assert.doesNotMatch(text, /[0-9A-F]{64}/i, lang);
  }
});

test('le QR code contient l’empreinte entière, ou aucune', async () => {
  const { toDataURL } = QRCode;
  const read = async (file) => {
    let payload;
    QRCode.toDataURL = (text, options) => ((payload = JSON.parse(text)), toDataURL.call(QRCode, text, options));
    await renderCryptoSealCartoucheDataUrl({ signerFullName: 'Camille Exemple', signerOrganization: '', reason: '', location: '' }, file, 'id-1', 'fr');
    return payload;
  };
  try {
    assert.equal((await read(FILE)).sha256, FILE.sha256);
    assert.equal('sha256' in (await read(null)), false);
  } finally {
    QRCode.toDataURL = toDataURL;
  }
});

test('en arabe, la page se lit de droite à gauche', async () => {
  const proto = Object.getPrototypeOf(document.createElement('canvas').getContext('2d'));
  const { fillText } = proto;
  const written = [];
  proto.fillText = function (text, x, y) {
    if (this.canvas.width > 100) written.push({ text, x, width: this.canvas.width, align: this.textAlign, direction: this.direction });
    return fillText.call(this, text, x, y);
  };
  try {
    const { items } = await sealed('Essai', {}, 'ar');
    const onPage = written.filter((w) => /\p{Script=Arabic}/u.test(w.text) && w.width !== 1520);
    assert.ok(onPage.length > 8);
    for (const w of onPage) assert.deepEqual([w.align, w.direction, w.x], ['right', 'rtl', w.width], w.text);
    // Une valeur en lettres latines s'aligne sur le bord droit de sa colonne, à gauche des libellés.
    const title = items.find((i) => i.str === 'Bail');
    assert.ok(Math.abs(title.transform[4] + title.width - (595.28 - 215)) < 1);
  } finally {
    proto.fillText = fillText;
  }
});

test('les textes de l’empreinte existent dans chaque langue', () => {
  assert.deepEqual(Object.keys(SEAL_STRINGS).sort(), Object.keys(MENTION_STRINGS).sort());
  for (const [lang, texts] of Object.entries(SEAL_UI_STRINGS)) {
    assert.deepEqual(Object.keys(texts), Object.keys(SEAL_UI_STRINGS.en), lang);
    for (const key of ['exported', 'exportedNone']) assert.match(texts[key], /\{id\}/, `${lang}.${key}`);
    assert.match(texts.placed, /\{page\}/, lang);
  }
  for (const [lang, texts] of Object.entries(SEAL_STRINGS)) {
    for (const key of ['statement', 'fingerprint']) assert.match(texts[key], /\{file\}/, `${lang}.${key}`);
    assert.deepEqual(Object.keys(texts), Object.keys(SEAL_STRINGS.en), lang);
    assert.match(texts.reference, /\{id\}/, lang);
    for (const [key, text] of Object.entries(texts)) if (lang !== 'en' && text.length > 40) assert.notEqual(text, SEAL_STRINGS.en[key], `${lang}.${key}`);
  }
});
