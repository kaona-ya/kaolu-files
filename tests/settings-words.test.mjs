// Les réglages d'export : des mots dans la langue choisie, et des lettres entières.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './helpers/app-loader.mjs';

const { TRANSLATION_DICTIONARIES } = await import('../src/i18n/translations.ts');
const read = (file) => fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');

test('les réglages d’export n’ont plus de mots français écrits hors des traductions', () => {
  const settings = read('components/SettingsExportModal.tsx');
  for (const words of ['Format d’exportation', 'WebP Moderne', 'Couleurs originales']) assert.ok(!settings.includes(words), words);
  for (const key of ['export.format', 'export.color.normal']) {
    assert.ok(settings.includes(`t('${key}')`), key);
    for (const [lang, dict] of Object.entries(TRANSLATION_DICTIONARIES)) assert.ok(dict[key], `${lang}.${key}`);
  }
});

test('un bouton qui coupe son propre texte garde de la place sous les lettres', () => {
  // La boîte d'un bouton s'arrête au pied des lettres : sans marge intérieure, `truncate` rogne p et g.
  const className = {
    'components/ShortcutsSettingsSection.tsx': /<button\s+type="button"\s+className="([^"]*\btruncate\b[^"]*)"/,
  };
  for (const [file, pattern] of Object.entries(className)) assert.match(read(file).match(pattern)[1], /(?:^| )py-1(?: |$)/, file);
  const sort = read('desk/desk.css').match(/\n\.desk-fx__sort \{[^}]*\}/)[0];
  assert.match(sort, /text-overflow: ellipsis/);
  assert.match(sort, /padding-block: 4px/);
});
