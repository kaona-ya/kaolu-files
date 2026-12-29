import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const swift = read('ios/App/App/KaonaFileOutputPlugin.swift');
const page = read('src/utils/fileOutput.ts');
const contract = page.slice(0, page.indexOf('*/'));

const declared = [...swift.matchAll(/CAPPluginMethod\(name: "(\w+)"/g)].map((m) => m[1]);
const body = (name) => {
  const from = swift.indexOf(`@objc func ${name}(`);
  assert.notEqual(from, -1, `${name} manque dans le module iPhone`);
  return swift.slice(from, swift.indexOf('\n    }\n', from));
};

test('module iPhone : même nom et mêmes méthodes que le contrat de la page', () => {
  assert.equal(swift.match(/jsName = "(\w+)"/)[1], page.match(/const PLUGIN = '(\w+)'/)[1]);
  const required = [...contract.matchAll(/^ \*\s{2}(\w+)\(\{.*$/gm)].filter((m) => !m[0].includes('(optional method)'));
  assert.deepEqual([...declared].sort(), required.map((m) => m[1]).sort());
  for (const name of declared) body(name);
});

test('module iPhone : ne répond que par des codes du contrat', () => {
  const known = [...contract.slice(contract.indexOf('Errors:')).matchAll(/^ \*\s+([A-Z]+(?:_[A-Z]+)*) {2,}/gm)].map((m) => m[1]);
  const used = [...swift.matchAll(/"([A-Z]+(?:_[A-Z]+)*)"/g)].map((m) => m[1]);
  assert.ok(known.length >= 8 && used.length >= 6);
  assert.deepEqual(used.filter((code) => !known.includes(code)), []);
});

test('module iPhone : la taille d’un morceau est celle de la page', () => {
  assert.equal(swift.match(/maxPieceBytes = ([\d *]+)/)[1].trim(), page.match(/CHUNK_BYTES = ([\d *]+);/)[1].trim());
});

test('module iPhone : « enregistré » ne vient que de la réponse du système', () => {
  assert.equal(swift.split('"saved": true').length, 2);
  const from = swift.indexOf('didPickDocumentsAt');
  assert.ok(swift.indexOf('"saved": true') > from && swift.indexOf('"saved": true') < swift.indexOf('\n    }\n', from));
  assert.ok(!body('save').includes('resolve'), 'save répond avant la fin de la fenêtre');
});

test('module iPhone : compris dans l’appli et lancé avec elle', () => {
  const project = read('ios/App/App.xcodeproj/project.pbxproj');
  assert.equal(project.split('KaonaFileOutputPlugin.swift in Sources').length - 1, 2);
  assert.ok(read('ios/App/App/SceneDelegate.swift').includes('registerPluginInstance(KaonaFileOutputPlugin())'));
});
