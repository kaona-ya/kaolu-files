// Détails de l'interface : fenêtre et raccourcis d'un Mac, mentions et noms dans la langue choisie,
// questions posées dans une fenêtre de l'appli.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import './helpers/app-loader.mjs';

const { shortcutLabel, shortcutParts } = await import('../src/utils/shortcutLabel.ts');
const { findConflict } = await import('../src/core/userShortcuts.ts');
const { MENTION_STRINGS, doneAtMention, mentionString, snippetText } = await import('../src/i18n/mentionStrings.ts');
const { LAYER_STRINGS, LAYER_TOOL_KEYS, layerName } = await import('../src/i18n/layerStrings.ts');
const { translateKey } = await import('../src/i18n/translations.ts');
const { viewerString } = await import('../src/i18n/viewerStrings.ts');
const { QUESTION_STRINGS, questionString } = await import('../src/i18n/questionStrings.ts');
const { askQuestion, isQuestionOpen, questionKey, registerQuestionHost } = await import('../src/utils/askQuestion.ts');

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const LANGS = ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv', 'ja', 'ko', 'zh'];

test('sur un Mac, les boutons de fenêtre sont à gauche et le rouge vient en premier', () => {
  const controls = read('src/components/shell/WindowControls.tsx');
  const order = [...controls.matchAll(/k-wc__dot k-wc__dot--([ryg])"/g)].map((m) => m[1]);
  assert.deepEqual(order, ['r', 'y', 'g']);
  assert.match(read('src/shell.css'), /\.k-wc--mac \{\s*position: fixed;\s*top: 18px;\s*inset-inline-start: 16px;/);
  assert.match(read('electron/main.cjs'), /process\.platform === 'darwin'\) mainWindow\.setWindowButtonVisibility\(false\);/);
});

test('un raccourci cité dans un texte suit le clavier', () => {
  const mac = (s) => shortcutLabel(s, true);
  assert.equal(mac('Annuler (Ctrl+Z)'), 'Annuler (⌘Z)');
  assert.equal(mac('Enregistrer (Ctrl+S) | Sous : Ctrl+Shift+S'), 'Enregistrer (⌘S) | Sous : ⇧⌘S');
  assert.equal(mac('Zoomer (Ctrl++) (Ctrl+-) (Ctrl+,)'), 'Zoomer (⌘+) (⌘-) (⌘,)');
  assert.equal(mac('Nebeneinander (Strg+\\)'), 'Nebeneinander (⌘\\)');
  assert.equal(mac('Ctrl + K'), '⌘K');
  assert.equal(mac('Sans raccourci, Ctrl seul'), 'Sans raccourci, Ctrl seul');
  assert.equal(shortcutLabel('Annuler (Ctrl+Z)', false), 'Annuler (Ctrl+Z)');
});

test('un raccourci dessiné touche par touche suit le clavier', () => {
  assert.deepEqual(shortcutParts('Ctrl+Shift+S', false), ['Ctrl', 'Shift', 'S']);
  assert.deepEqual(shortcutParts('Ctrl+Shift+S', true), ['⇧', '⌘', 'S']);
  assert.deepEqual(shortcutParts('Ctrl O', true), ['⌘', 'O']);
  assert.deepEqual(shortcutParts('⌃+⌘+K', true), ['⌃', '⌘', 'K']);
});

test('sur un Mac, un raccourci de l’appli ne peut pas être repris avec ⌘', () => {
  assert.equal(findConflict('Meta+S', 'x', [], {}, true)?.kind, 'app');
  assert.equal(findConflict('Ctrl+S', 'x', [], {}, true)?.kind, 'app');
  assert.equal(findConflict('Meta+S', 'x', [], {}, false), null);
});

test('chaque raccourci écrit dans une page passe par l’affichage du clavier', () => {
  const dir = new URL('../src/components/', import.meta.url);
  const files = ['src/App.tsx', ...readdirSync(dir).filter((f) => f.endsWith('.tsx')).map((f) => `src/components/${f}`)];
  for (const file of files) {
    const raw = read(file).match(/>\s*Ctrl ?\+ ?\S+\s*<|title=\{`[^`]*(?<!shortcutLabel\(')Ctrl\+/g);
    assert.equal(raw, null, file);
  }
});

test('les mentions proposées suivent la langue, celles de l’utilisateur ne changent pas', () => {
  assert.equal(snippetText('en', { id: 'sn_lu', value: 'Lu et approuvé' }), 'Read and approved');
  assert.equal(snippetText('fr', { id: 'sn_lu', value: 'Lu et approuvé' }), 'Lu et approuvé');
  assert.equal(snippetText('en', { id: 'sn_1700000000000_ab12', value: 'Lu et approuvé' }), 'Lu et approuvé');
  assert.equal(doneAtMention('fr', 'Lyon', '03/03/2026'), 'Fait à Lyon, le 03/03/2026');
  assert.equal(doneAtMention('fr', ' ', '03/03/2026'), 'Le 03/03/2026');
  assert.equal(doneAtMention('en', 'Lyon', '03/03/2026'), 'Signed in Lyon, on 03/03/2026');
  for (const lang of LANGS) {
    const dict = MENTION_STRINGS[lang];
    for (const [key, text] of Object.entries(dict)) assert.ok(text.trim(), `${lang}.${key}`);
    assert.match(dict.doneAt, /\{city\}/, lang);
    assert.match(dict.doneAt, /\{date\}/, lang);
    if (lang !== 'fr') assert.notEqual(dict.approved, MENTION_STRINGS.fr.approved, lang);
  }
});

test('un élément posé porte un nom dans la langue de l’interface', () => {
  const name = (lang, type) => layerName(lang, (key) => translateKey(lang, key), type);
  assert.equal(name('fr', 'redact'), 'Caviardage');
  assert.equal(name('en', 'redact'), 'Redaction');
  assert.equal(name('fr', 'stamp'), 'Tampon');
  for (const lang of LANGS) {
    for (const type of [...Object.keys(LAYER_STRINGS.en), ...Object.keys(LAYER_TOOL_KEYS)]) {
      assert.ok(name(lang, type)?.trim(), `${lang}.${type}`);
    }
  }
});

test('coordonnées et mot de passe : mots simples, dits une fois', () => {
  assert.equal(translateKey('fr', 'autofill.title'), 'Coordonnées et mentions');
  assert.equal(translateKey('fr', 'autofill.privacyBadge'), 'Sur cet appareil');
  const titles = new Set(LANGS.map((lang) => translateKey(lang, 'autofill.title')));
  assert.equal(titles.size, LANGS.length);
  const prompt = read('src/components/PasswordPromptModal.tsx');
  assert.equal(prompt.match(/sur cet appareil/g)?.length, 1);
  assert.doesNotMatch(prompt, /sur cet ordinateur|sur votre appareil/);
});

test('les exemples des champs restent courts', () => {
  for (const lang of LANGS) {
    for (const key of ['fullName', 'role', 'company', 'email', 'city', 'phone']) {
      assert.ok(viewerString(lang, key).length <= 17, `${lang}.${key}`);
    }
  }
  assert.doesNotMatch(read('src/components/PdfPageEditor.tsx'), /ex : CONFIDENTIEL/);
});

test('une question attend sa réponse ; sans fenêtre, ou si une autre attend, c’est non', async () => {
  const q = { title: 'a', body: 'b', confirm: 'c' };
  assert.equal(await askQuestion(q), false);
  let reply;
  const unregister = registerQuestionHost((_question, answer) => { reply = answer; });
  const first = askQuestion(q);
  assert.equal(await askQuestion(q), false);
  reply(true);
  assert.equal(await first, true);
  const second = askQuestion(q);
  reply(false);
  assert.equal(await second, false);
  unregister();
  assert.equal(await askQuestion(q), false);
});

test('remplacer un fichier, exporter sans pièces jointes, retirer une source : la fenêtre de l’appli', () => {
  const app = read('src/App.tsx');
  assert.match(app, /const saveAs = await askQuestion\(/);
  assert.match(app, /<QuestionHost /);
  for (const f of ['SmartStudioModal', 'SourcesPanel']) assert.doesNotMatch(read(`src/components/${f}.tsx`), /window\.confirm/);
});

test('chaque question est écrite en entier dans les 15 langues', () => {
  const app = read('src/App.tsx');
  assert.deepEqual(Object.keys(QUESTION_STRINGS).sort(), [...LANGS].sort());
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const lang of LANGS) {
    for (const [key, text] of Object.entries(QUESTION_STRINGS.en)) {
      const own = QUESTION_STRINGS[lang][key];
      assert.ok(own?.trim(), `${lang}.${key}`);
      assert.deepEqual(holes(own), holes(text), `${lang}.${key}`);
      if (lang !== 'en') assert.notEqual(own, text, `${lang}.${key}`);
    }
  }
  assert.match(questionString('de', 'lossWarning', { name: 'a.pdf', list: 'x' }), /„a\.pdf“ geht verloren: x\./);
  for (const block of app.match(/askQuestion\(\{[\s\S]*?\}\);/g)) assert.doesNotMatch(block, /safetyString|tx`/);
});

test('pendant une question, une touche n’agit que sur la question', () => {
  const key = (name, extra = {}) => questionKey({ key: name, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...extra });
  for (const name of ['Delete', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'v', 't', 'e', 'S', '[', '?', 'F1', 'F5', 'F11']) {
    assert.equal(key(name), 'nothing', name);
  }
  for (const name of ['r', 'q', 's', 'z', 'w', 'Enter', 'Tab']) {
    assert.equal(key(name, { metaKey: true }), 'nothing', `⌘${name}`);
    assert.equal(key(name, { ctrlKey: true }), 'nothing', `Ctrl+${name}`);
  }
  assert.equal(key('Tab'), 'next');
  assert.equal(key('Tab', { shiftKey: true }), 'previous');
  assert.equal(key('Enter'), 'press');
  assert.equal(key(' '), 'press');
  assert.equal(key('Enter', { repeat: true }), 'nothing');
  assert.equal(key('Escape'), 'cancel');

  const app = read('src/App.tsx');
  assert.equal(app.match(/Boolean\(unsavedPrompt\) \|\|\s*questionOpen;/g)?.length, 2);
  assert.match(read('src/components/shell/ShortcutsHost.tsx'), /recordId \|\| isQuestionOpen\(\)/);
  assert.match(read('electron/main.cjs'), /setIgnoreMenuShortcuts\(held === true\)/);
  assert.match(read('electron/main.cjs'), /'did-navigate', 'render-process-gone'\]\) \{[\s\S]{0,120}freeShortcuts\(\);/);
  assert.match(read('electron/main.cjs'), /on\('unresponsive', freeShortcuts\)/);
});

test('la question est ouverte jusqu’à sa réponse', async () => {
  let reply;
  const unregister = registerQuestionHost((_question, answer) => { reply = answer; });
  const asked = askQuestion({ title: 'a', body: 'b', confirm: 'c' });
  assert.equal(isQuestionOpen(), true);
  reply(false);
  await asked;
  assert.equal(isQuestionOpen(), false);
  unregister();
});

test('l’intitulé proposé du tampon suit la langue et tient entre ses bords', async () => {
  await import('./helpers/canvas-dom.mjs');
  const { renderStampBadge } = await import('../src/utils/signatureRenderer.ts');
  const modal = read('src/components/AutoParapheurModal.tsx');
  assert.doesNotMatch(modal, /BON POUR ACCORD/);
  assert.match(modal, /agreedStamp = mentionString\(language, 'agreed'\)\.toLocaleUpperCase\(language\)/);
  assert.equal(mentionString('fr', 'agreed').toLocaleUpperCase('fr'), 'BON POUR ACCORD');
  assert.equal(mentionString('tr', 'agreed').toLocaleUpperCase('tr'), 'KABUL EDİLMİŞTİR');

  const written = [];
  const proto = Object.getPrototypeOf(document.createElement('canvas').getContext('2d'));
  const { fillText } = proto;
  proto.fillText = function (text, ...at) {
    written.push([text, this.measureText(text).width]);
    return fillText.call(this, text, ...at);
  };
  try {
    for (const lang of LANGS) {
      renderStampBadge({ label: mentionString(lang, 'agreed').toLocaleUpperCase(lang), subtext: 'SAINT-GERMAIN-EN-LAYE • 22/12/2026', color: '#1d4ed8', includeDate: false });
    }
    renderStampBadge({ label: 'Un intitulé bien plus long que la largeur du tampon', color: '#1d4ed8' });
  } finally {
    proto.fillText = fillText;
  }
  assert.equal(written.length, LANGS.length * 2 + 2);
  for (const [text, width] of written) assert.ok(width <= 600.5, `${text} : ${width}`);
});

test('le résultat d’une lecture de scan reste affiché jusqu’à ce que la personne ferme', () => {
  const modal = read('src/components/SearchableOcrModal.tsx').replace(/\r\n/g, '\n');
  const effects = [...modal.matchAll(/useEffect\(\(\) => \{\n([\s\S]*?)\n  \}, \[([^\]]*)\]\);/g)];
  const resets = effects.filter(([, body]) => body.includes('setLastResult(null)'));
  assert.deepEqual(resets.map(([, , deps]) => deps), ['isOpen']);
});
