// node --test tests/shipped-addresses.test.mjs: a version that would refuse its own updates is never sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkShippedAddresses, refusedInstallers } from '../scripts/shipped-addresses.mjs';

const API = 'https://api.example.com';
const FILES = 'https://files.example.com';
const manifest = {
  files: [
    { kind: 'installer', url: `${FILES}/v1/updates/pdf/files/a.exe` },
    { kind: 'installer', url: `${FILES}/v1/updates/pdf/files/a.dmg` },
    { kind: 'extension-chrome', url: 'https://elsewhere.example.net/a.zip' },
  ],
};
const answer = (status, body) => async (url, options) => {
  assert.equal(url, `${API}/v1/updates/pdf/latest.json`);
  assert.equal(options.redirect, 'error');
  return { status, ok: status === 200, json: async () => body };
};
const check = (sources, fetchFn) => checkShippedAddresses(API, 'pdf', { sources, fetchFn });

test('the installers online must be accepted by the addresses shipped', async () => {
  assert.equal(refusedInstallers(manifest, [API]).length, 2);
  assert.deepEqual(refusedInstallers(manifest, [API, FILES]), []);
  await check([API, FILES], answer(200, manifest));
  await assert.rejects(check([API], answer(200, manifest)), /KAONA_UPDATE_FILES_URL/);
  await assert.rejects(check([], answer(200, manifest)), /KAONA_UPDATE_FILES_URL/);
});

test('an app never published passes, an unreadable manifest stops', async () => {
  await check([API], answer(404));
  await assert.rejects(check([API, FILES], answer(503)), /503/);
});

test('publish-release.mjs checks them before anything is sent', () => {
  const src = fs.readFileSync(new URL('../scripts/publish-release.mjs', import.meta.url), 'utf8');
  const at = src.indexOf('await checkShippedAddresses(TARGET.readBase, APP)');
  assert.ok(at > 0 && at < src.indexOf('for (const item of items) {\n  const sha256'.replace('\n', src.includes('\r\n') ? '\r\n' : '\n')));
});
