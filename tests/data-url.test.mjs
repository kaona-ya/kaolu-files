import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('no screen reads an image in memory with fetch, which the rules of the page refuse', () => {
  const root = new URL('../src/', import.meta.url);
  const guilty = readdirSync(root, { recursive: true })
    .filter((name) => /\.tsx?$/.test(name))
    .filter((name) => /fetch\([\w.]*dataUrl\)/i.test(readFileSync(new URL(name.replaceAll('\\', '/'), root), 'utf8')));
  assert.deepEqual(guilty, []);
});
