// Plusieurs fichiers choisis ensemble : ceux à mot de passe sont demandés après, un par un,
// et sans remplacer ce qui vient de s'ouvrir.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './helpers/app-loader.mjs';

const { passwordQueue } = await import('../src/utils/openQueue.ts');
const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const locked = (mode) => ['a.pdf', 'b.pdf'].map((fileName) => ({ fileName, pdfBytes: new Uint8Array(), mode }));

test('un fichier à mot de passe ne remplace pas ceux qui viennent de s’ouvrir', () => {
  assert.deepEqual(passwordQueue(locked('replace'), true).map((r) => r.mode), ['new-tab', 'new-tab']);
  assert.deepEqual(passwordQueue(locked('replace'), false).map((r) => r.mode), ['replace', 'new-tab']);
  assert.deepEqual(passwordQueue(locked('merge'), true).map((r) => r.mode), ['merge', 'merge']);
});

test('l’ouverture continue après un fichier à mot de passe', () => {
  const start = app.indexOf('const handleFilesSelected = useCallback(');
  const body = app.slice(start, app.indexOf('// Instant Password Unlock Handler', start));
  assert.match(body, /locked\.push\(\{[\s\S]{0,200}?\}\);\s*continue;/);
  assert.match(body, /passwordQueue\(locked, newPages\.length > 0\)[\s\S]{0,200}if \(newPages\.length === 0\) return;/);
});
