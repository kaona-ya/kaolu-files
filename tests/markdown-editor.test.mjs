// Le texte tapé dans « Éditer .MD » compte comme une modification, et on n'enregistre pas
// des pages qui ne le contiennent pas encore.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './helpers/app-loader.mjs';

const { afterRender, editMarkdown, assertMarkdownRendered } = await import('../src/utils/markdownEdit.ts');
const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('taper du texte le garde et marque les pages en retard', () => {
  const next = editMarkdown({ rawText: 'avant', title: 't' }, 'après');
  assert.deepEqual(next, { rawText: 'après', title: 't', editedSinceRender: true });
  assert.equal(editMarkdown(null, 'x'), null);
});

test('un enregistrement refuse des pages en retard sur le texte', () => {
  assert.throws(() => assertMarkdownRendered({ editedSinceRender: true }), { name: 'StaleRenderError' });
  assertMarkdownRendered({ rawText: 'à jour' });
  assertMarkdownRendered(null);
});

test('l’éditeur marque le document modifié, et la préparation de l’enregistrement vérifie le rendu', () => {
  assert.match(app, /editMarkdown\(prev, nextVal\)[\s\S]{0,120}setActiveTabIsDirty\(true\)/);
  assert.match(app, /const compileCurrentPdfBytesForSave[\s\S]{0,200}assertMarkdownRendered\(markdownSource\)/);
});

test('le texte tapé pendant un rendu est gardé et reste à rendre', () => {
  const before = { rawText: 'a', title: 't' };
  assert.deepEqual(afterRender(before, before, { rawText: 'a', title: 't' }), { rawText: 'a', title: 't' });
  assert.deepEqual(afterRender({ rawText: 'ab', title: 't' }, before, { rawText: 'a', title: 't' }), { rawText: 'ab', title: 't', editedSinceRender: true });
});

test('« Actualiser le rendu » n’annonce la mise à jour que si elle a eu lieu', () => {
  assert.match(app, /const rendered = await handleUpdateMarkdownPresentation\([\s\S]{0,400}if \(rendered\) showToast\(/);
  assert.match(app, /Failed to re-render Markdown theme:', err\);\s*showToast\(safetyString\(language, 'renderFailed'\)\);\s*return false;/);
});
