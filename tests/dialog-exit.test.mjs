// Fermer une fenêtre : Échap quitte d'abord le champ, et rien de saisi ou lancé n'est perdu sans question.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTypedText, dialogExit, isTypingField } from '../src/utils/typedText.ts';
import { LEAVE_STRINGS, unsavedQuitQuestion, unsavedTabQuestion } from '../src/i18n/leaveStrings.ts';

const dir = fileURLToPath(new URL('../src/components/', import.meta.url));
const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
const field = (value, tagName = 'INPUT', type = 'text') => ({ value, tagName, type, isConnected: true });
const opening = (name) => read(name).match(/<DialogOverlay onDismiss=[\s\S]*?className=/)[0];

function type(typed, el, value) {
  typed.before(el);
  el.value = value;
  typed.after(el);
}

// Les cinq saisies : le premier Échap quitte le champ, puis toute sortie pose la question.
for (const [name, el, text] of [
  ['notes Markdown', field('# Titre', 'TEXTAREA', 'textarea'), '# Titre\nMes notes'],
  ['rapport de bug', field('', 'TEXTAREA', 'textarea'), 'Le bouton ne répond pas'],
  ['nom d’un signataire', field(''), 'Camille Exemple'],
  ['destinataire du filigrane', field(''), 'Agence Exemple'],
]) {
  test(`${name} : quitter le champ, puis demander`, () => {
    const typed = createTypedText();
    typed.before(el);
    assert.equal(dialogExit(typed.any(), isTypingField(el)), 'leave-field');
    assert.equal(dialogExit(typed.any()), 'close', 'rien de tapé');
    const start = el.value;
    type(typed, el, text);
    assert.equal(dialogExit(typed.any(), isTypingField(el)), 'leave-field');
    assert.equal(dialogExit(typed.any()), 'ask');
    type(typed, el, start);
    assert.equal(dialogExit(typed.any()), 'close', 'texte remis comme au départ');
  });
}

test('signature tracée : la fenêtre signale son tracé', () => {
  assert.match(opening('SignatureModal.tsx'), /unsaved=\{strokes\.length > 0\}/);
  assert.equal(dialogExit(true), 'ask');
});

test('compression et autres opérations en cours : la fenêtre les signale', () => {
  assert.match(opening('MediaCompressorModal.tsx'), /unsaved=\{isCompressingBatch \|\| isBuildingPdf\}/);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('Modal.tsx') && read(n).includes('<DialogOverlay'))) {
    // Le mot de passe s'ouvre en un instant : sa fenêtre attend la réponse.
    if (f === 'PasswordPromptModal.tsx') continue;
    const work = read(f).match(/const \[(is(?:Running|Processing|Exporting|Compressing|Building|Recording|Applying|Generating|Consolidating|Sending|Splitting|Extracting|LlmThinking)\w*|printing|padesBusy|busy),/g) ?? [];
    for (const flag of work.map((w) => w.slice(7, -1))) {
      assert.match(opening(f).match(/unsaved=\{(.*?)\}(?: |\n|\r)/)?.[1] ?? '', new RegExp(`\\b${flag}\\b`), `${f} : ${flag}`);
    }
  }
});

test('un champ retiré de l’écran compte encore, un champ vidé après l’envoi ne compte plus', () => {
  const typed = createTypedText();
  const el = field('');
  type(typed, el, 'texte');
  el.isConnected = false;
  el.value = '';
  assert.equal(typed.any(), true);
  el.isConnected = true;
  assert.equal(typed.any(), false);
});

test('un texte arrivé sans frappe ne compte pas ; cases et curseurs ne sont pas des champs', () => {
  const typed = createTypedText();
  const el = field('');
  typed.before(el);
  el.value = 'texte lu dans le document';
  assert.equal(typed.any(), false);
  for (const kind of ['checkbox', 'range', 'file', 'color']) assert.equal(isTypingField(field('', 'INPUT', kind)), false);
  assert.equal(isTypingField(null), false);
});

test('chaque fenêtre à croix passe par la même question', () => {
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('Modal.tsx') && read(n).includes('<DialogOverlay'))) {
    const crosses = (read(f).match(/<button\b(?:(?!<\/button>)[\s\S])*?<\/button>/g) ?? []).filter(
      (b) => /onClick=\{(?:onClose|handleClose)\}/.test(b) && /<X\b/.test(b)
    );
    for (const cross of crosses) assert.match(cross, /data-dialog-close/, f);
  }
});

test('Échap traité par une fenêtre ne change pas l’outil', () => {
  const app = fs.readFileSync(path.join(dir, '../App.tsx'), 'utf8');
  assert.match(app, /e\.key === 'Escape' && !e\.defaultPrevented/);
});

test('questions de fermeture : 15 langues, une phrase entière par nombre', () => {
  const langs = Object.keys(LEAVE_STRINGS);
  assert.equal(langs.length, 15);
  const keys = Object.keys(LEAVE_STRINGS.en).sort();
  for (const lang of langs) {
    const dict = LEAVE_STRINGS[lang];
    assert.deepEqual(Object.keys(dict).sort(), keys, lang);
    for (const key of keys) {
      assert.ok(dict[key].trim(), `${lang} : ${key}`);
      if (lang !== 'en') assert.notEqual(dict[key], LEAVE_STRINGS.en[key], `${lang} : ${key}`);
    }
    assert.match(unsavedQuitQuestion(lang, 3), /3/);
    assert.match(unsavedTabQuestion(lang, 'Bail $& 2'), /Bail \$& 2/);
    assert.doesNotMatch(unsavedQuitQuestion(lang, 3) + unsavedTabQuestion(lang, 'x'), /[{}]/);
  }
  assert.equal(
    unsavedQuitQuestion('en', 2),
    '2 tabs have unsaved changes. Save the active tab before quitting?'
  );
});

test('palette : un mot accentué retrouve son action', async () => {
  const { fold } = await import('../src/utils/libraryModel.ts');
  const app = fs.readFileSync(path.join(dir, '../App.tsx'), 'utf8');
  const split = app.match(/id: 'split-view',[\s\S]*?keywords: '([^']*)'/)[1];
  assert.ok(fold(split).includes(fold('Scindée')));
  assert.match(read('CommandPaletteModal.tsx'), /const q = fold\(query/);
});

test('toute signature posée arrive dans la partie visible de la page', () => {
  const app = fs.readFileSync(path.join(dir, '../App.tsx'), 'utf8');
  assert.equal(app.match(/visibleMiddleOfActivePage\(\) \?\?/g).length, 4);
  assert.doesNotMatch(app, /\r?\n\s*(?:sig|item)\.category === 'initials' \? 0\.84/);
});
