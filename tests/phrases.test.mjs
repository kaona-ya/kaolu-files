// Textes tx`…` de l'interface : chacun a son anglais, avec les mêmes valeurs insérées.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { brandToken } from '../src/config/brand.ts';
import { ENGLISH, setPhraseLanguage, tx } from '../src/i18n/phrases.ts';

const src = fileURLToPath(new URL('../src/', import.meta.url));
const files = fs
  .readdirSync(src, { recursive: true })
  .filter((f) => /\.tsx?$/.test(f))
  .map((f) => path.join(src, f));

function phrasesOf(file) {
  const code = fs.readFileSync(file, 'utf8');
  if (!code.includes('tx`')) return [];
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, kind);
  const found = [];
  const visit = (node) => {
    if (ts.isTaggedTemplateExpression(node) && node.tag.getText() === 'tx') {
      const t = node.template;
      found.push(
        ts.isNoSubstitutionTemplateLiteral(t)
          ? t.text
          : t.templateSpans.reduce((text, span, i) => `${text}{${i}}${span.literal.text}`, t.head.text)
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

const slots = (text) => [...new Set(text.match(/\{\d+\}/g) ?? [])].sort();

test('every interface phrase has an English text with the same values', () => {
  const phrases = new Set(files.flatMap(phrasesOf));
  assert.ok(phrases.size > 1000);
  const missing = [...phrases].filter((p) => /\p{L}{2}/u.test(p.replace(/\{\d+\}/g, '')) && !ENGLISH[p]);
  assert.deepEqual(missing, []);
  const uneven = [...phrases].filter((p) => ENGLISH[p] && slots(p).join() !== slots(ENGLISH[p]).join());
  assert.deepEqual(uneven, []);
});

/** Morceaux de texte bruts insérés dans une phrase : ils resteraient dans la langue du code. */
function rawPieces(file) {
  const code = fs.readFileSync(file, 'utf8');
  if (!code.includes('tx`')) return [];
  const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const value = (node) => {
    if (ts.isParenthesizedExpression(node)) value(node.expression);
    else if (ts.isConditionalExpression(node)) [node.whenTrue, node.whenFalse].forEach(value);
    else if (ts.isBinaryExpression(node)) {
      if (node.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) value(node.left);
      value(node.right);
    } else if (ts.isStringLiteralLike(node) && /\p{L}/u.test(node.text)) {
      found.push(`${path.basename(file)} : « ${node.text} »`);
    } else if (ts.isTemplateExpression(node)) {
      const text = [node.head, ...node.templateSpans.map((s) => s.literal)].map((l) => l.text).join('');
      if (/\p{L}/u.test(text)) found.push(`${path.basename(file)} : « ${text} »`);
      node.templateSpans.forEach((s) => value(s.expression));
    }
  };
  const visit = (node) => {
    if (ts.isTaggedTemplateExpression(node) && node.tag.getText() === 'tx' && ts.isTemplateExpression(node.template)) {
      node.template.templateSpans.forEach((s) => value(s.expression));
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

test('no phrase receives a raw piece of French', () => {
  // Même mot dans les deux langues.
  const same = /« (?:Document|cm) »$/;
  assert.deepEqual(files.flatMap(rawPieces).filter((p) => !same.test(p)), []);
});

test('French stays French, the other languages get English, plurals follow the number', () => {
  setPhraseLanguage('fr');
  assert.equal(tx`Page ${3} supprimée`, 'Page 3 supprimée');
  setPhraseLanguage('de');
  assert.equal(tx`Page ${3} supprimée`, 'Page 3 deleted');
  setPhraseLanguage('fr');
  assert.match(tx`${1} occurrence(s) trouvée(s) dans le document`, /^1 occurrence trouvée /);
  assert.match(tx`${2} occurrence(s) trouvée(s) dans le document`, /^2 occurrences trouvées /);
  assert.equal(tx`${1} page(s) scannée(s) sans texte sélectionnable, sur ${10}.`, '1 page scannée sans texte sélectionnable, sur 10.');
  setPhraseLanguage('en');
  assert.equal(tx`${1} page(s) scannée(s) sans texte sélectionnable, sur ${10}.`, '1 scanned page without selectable text, out of 10.');
  assert.equal(tx`${3} page(s) scannée(s) sans texte sélectionnable, sur ${10}.`, '3 scanned pages without selectable text, out of 10.');
  assert.equal(tx`${3} p. ciblée(s)`, '3 p. selected');
  assert.equal(tx`Rendre cherchable (${1} page(s))`, 'Make searchable (1 page)');
  assert.equal(tx`Rendre cherchable (${3} page(s))`, 'Make searchable (3 pages)');
  setPhraseLanguage('fr');
});

test('tool windows share the frame that handles Escape, Tab and focus', () => {
  const own = /ArchiveModal|BookMeta|Cleanup|ConvertModal|DiskMap|Duplicates|HashCheck|PhotoMeta|PresentationStage|RenameModal|TagEditor/;
  const without = files.filter(
    (f) => /Modal\.tsx$/.test(f) && !own.test(f) && /fixed inset-0/.test(fs.readFileSync(f, 'utf8')) &&
      !/<DialogOverlay onDismiss=/.test(fs.readFileSync(f, 'utf8'))
  );
  assert.deepEqual(without.map((f) => path.basename(f)), []);
});

test('no French word gets an English plural added by hand', () => {
  // Un s ajouté à la main ne va qu'aux mots qui le prennent dans les deux langues ; sinon : « (s) » dans la phrase.
  const same = new Set(['page', 'feuille', 'doublon']);
  const glued = files.flatMap((f) =>
    [...fs.readFileSync(f, 'utf8').matchAll(/tx`([^`]*)`\}\s*\{[^{}]*\? *'s' *: *''\}/g)]
      .map((m) => m[1])
      .filter((word) => !same.has(word))
  );
  assert.deepEqual(glued, []);
});

test('the names of the brand are filled in, never shown as a placeholder', () => {
  // The variables of the page headers and footers are explained to the user as they are typed.
  const typed = new Set(['{page}', '{total}', '{date}', '{title}', '{bates}']);
  const tokens = (text) => (text.match(/\{[a-zA-Z]+\}/g) ?? []).filter((token) => !typed.has(token)).sort();
  for (const [fr, en] of Object.entries(ENGLISH)) {
    assert.deepEqual(tokens(en), tokens(fr), fr);
    for (const token of tokens(fr)) assert.ok(brandToken(token.slice(1, -1)), `${token} in « ${fr} »`);
  }
  for (const p of new Set(files.flatMap(phrasesOf))) for (const token of tokens(p)) assert.ok(brandToken(token.slice(1, -1)), `${token} in « ${p} »`);
});

test('the default stamp and QR Code captions follow the interface language', async () => {
  const { STAMP_PRESETS } = await import('../src/types/pdf.ts');
  setPhraseLanguage('en');
  assert.deepEqual(STAMP_PRESETS.filter((p) => /[ÉÈ]|VÉRIFI|APPROUV/.test(`${p.label} ${p.subtext}`)), []);
  assert.equal(STAMP_PRESETS[0].subtext, 'VERIFIED BY KAOLU FILES');
  assert.equal(tx`VÉRIFIÉ {brandNameCaps}`, 'VERIFIED BY KAOLU');
  setPhraseLanguage('fr');
  assert.equal(STAMP_PRESETS[0].subtext, 'VÉRIFIÉ KAOLU FILES');
});
