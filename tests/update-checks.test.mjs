// node --test tests/update-checks.test.mjs: what an update offer must look like, without Electron.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isReleaseVersion, isTrustedDownloadUrl, installerExtension, fileSha256, startVerified } = require('../electron/update-checks.cjs');
const { loadServices } = require('../electron/services.cjs');

const API = 'https://api.example.com';
const SOURCES = [API];
const FILES = `${API}/v1/updates/pdf/files`;

test('a release version is strictly x.y.z', () => {
  assert.equal(isReleaseVersion('2.7.0'), true);
  for (const bad of ['2.7', '2.7.0.1', 'v2.7.0', '2.7.0-beta', '2.7.0 ', '2.7.0:sha256:00', '', null, undefined, 270, ['2.7.0']]) {
    assert.equal(isReleaseVersion(bad), false, String(bad));
  }
});

test('downloads come from the update service only, under its files folder, with a plain name', () => {
  assert.equal(isTrustedDownloadUrl(`${FILES}/KaoluFiles_2.11.0_windows-x86_64.exe`, SOURCES), true);
  assert.equal(isTrustedDownloadUrl(`${FILES}/KaonaFiles_2.7.0_windows-x86_64.exe.sig`, SOURCES), true);
  assert.equal(isTrustedDownloadUrl('https://API.EXAMPLE.COM:443/v1/updates/pdf/files/a.exe', [`${API}/`]), true);
  for (const bad of [
    'http://api.example.com/v1/updates/pdf/files/a.exe',
    'https://dl.api.example.com/v1/updates/pdf/files/a.exe',
    'https://example.com/v1/updates/pdf/files/a.exe',
    'https://api.example.com.example.net/v1/updates/pdf/files/a.exe',
    'https://api.example.com:8443/v1/updates/pdf/files/a.exe',
    'https://user@api.example.com/v1/updates/pdf/files/a.exe',
    'https://user:pass@api.example.com/v1/updates/pdf/files/a.exe',
    `${API}/a.exe`,
    `${FILES}/a.exe?x=1`,
    `${FILES}/a.exe#x`,
    `${API}/v1/updates/other/files/a.exe`,
    `${FILES}/`,
    `${FILES}/sub/a.exe`,
    `${FILES}/../../a.exe`,
    `${FILES}/%2e%2e/a.exe`,
    `${FILES}/..%2fa.exe`,
    `${FILES}/a%20b.exe`,
    `${FILES}/a..exe`,
    'not an address',
    '',
  ]) {
    assert.equal(isTrustedDownloadUrl(bad, SOURCES), false, bad);
  }
  assert.equal(isTrustedDownloadUrl(`${FILES}/a.exe`, []), false, 'no service configured');
});

test('only the installers of the current platform', () => {
  const ext = (name, platform) => installerExtension(`${FILES}/${name}`, SOURCES, platform);
  assert.equal(ext('a.exe', 'win32'), '.exe');
  assert.equal(ext('a.EXE', 'win32'), '.exe');
  assert.equal(ext('a.dmg', 'darwin'), '.dmg');
  assert.equal(ext('a.zip', 'darwin'), '.zip');
  assert.equal(ext('a.AppImage', 'linux'), '.AppImage');
  assert.equal(ext('a.deb', 'linux'), '.deb');
  for (const [name, platform] of [
    ['a.msi', 'win32'],
    ['a.zip', 'win32'],
    ['a.deb', 'win32'],
    ['a.exe', 'darwin'],
    ['a.exe', 'linux'],
    ['a.dmg', 'linux'],
    ['a.exe.sig', 'win32'],
    ['a', 'win32'],
    ['a.exe', 'freebsd'],
  ]) {
    assert.equal(ext(name, platform), '', `${name} on ${platform}`);
  }
  assert.equal(installerExtension('https://other.example.net/v1/updates/pdf/files/a.exe', SOURCES, 'win32'), '');
});

test('a service with two addresses: files from either one, and from nowhere else', () => {
  const { updateSources } = loadServices({
    env: { KAONA_API: API, KAONA_UPDATE_FILES_URL: 'https://files.example.com' },
    file: '/nonexistent/services.json',
  });
  const at = (host) => `https://${host}/v1/updates/pdf/files/a.exe`;
  for (const host of ['api.example.com', 'files.example.com']) {
    assert.equal(installerExtension(at(host), updateSources, 'win32'), '.exe', host);
    assert.equal(isTrustedDownloadUrl(`${at(host)}.sig`, updateSources), true, host);
  }
  for (const host of ['example.com', 'other.example.com', 'files.example.com.example.net', 'files.example.com:8443']) {
    assert.equal(isTrustedDownloadUrl(at(host), updateSources), false, host);
  }
  assert.equal(isTrustedDownloadUrl('http://files.example.com/v1/updates/pdf/files/a.exe', updateSources), false);
  assert.equal(isTrustedDownloadUrl('https://files.example.com/a.exe', updateSources), false);
  assert.equal(isTrustedDownloadUrl(at('files.example.com'), SOURCES), false, 'not configured: refused');
  assert.equal(isTrustedDownloadUrl(at('api.example.com'), ['', undefined, 'not an address']), false);
});

test('the desktop app checks its downloads against both addresses', () => {
  const main = fs.readFileSync(new URL('../electron/main.cjs', import.meta.url), 'utf8');
  assert.equal((main.match(/(isTrustedDownloadUrl|installerExtension)\([^)]*SERVICES\.updateSources/g) || []).length, 3);
  assert.doesNotMatch(main, /(isTrustedDownloadUrl|installerExtension)\([^)]*(SERVICES\.api|apiBase)/);
});

test('the file is read back and only started with the expected digest', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-update-checks-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'setup.bin');
  const bytes = crypto.randomBytes(3 * 1024 * 1024 + 7);
  fs.writeFileSync(file, bytes);
  const digest = crypto.createHash('sha256').update(bytes).digest('hex');
  assert.equal(fileSha256(file), digest);

  const started = [];
  startVerified(file, digest, (f) => started.push(f));
  assert.deepEqual(started, [file]);

  fs.appendFileSync(file, 'x');
  assert.throws(() => startVerified(file, digest, (f) => started.push(f)), /Empreinte/);
  fs.rmSync(file);
  assert.throws(() => startVerified(file, digest, (f) => started.push(f)));
  assert.equal(started.length, 1);
});
