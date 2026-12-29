// The user data folder follows the app's name: copied once from the earlier one, never lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { DATA_DIR_NAME, MARKER_FILE, legacyDirNames, resolveUserDataDir } = require('../electron/data-migration.cjs');

const quiet = async (t, fn) => {
  t.mock.method(console, 'error', () => {});
  return fn();
};

/** A fake appData with the given folders; "Local State" marks a folder an app really used. */
function appData(t, folders) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kao-data-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, files] of Object.entries(folders)) {
    fs.mkdirSync(path.join(dir, name), { recursive: true });
    for (const [file, text] of Object.entries(files)) {
      const at = path.join(dir, name, file);
      fs.mkdirSync(path.dirname(at), { recursive: true });
      fs.writeFileSync(at, text);
    }
  }
  return dir;
}
const at = (dir, ...p) => path.join(dir, ...p);
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const win = (appDataDir, more = {}) => resolveUserDataDir({ appDataDir, platform: 'win32', ...more });

const USED = {
  'Local State': '{"os_crypt":{"encrypted_key":"abc"}}',
  'kaona-pdf-settings.json': '{"theme":"dark"}',
  'kaona-signature-vault.json': 'sealed',
  'IndexedDB/file__0.indexeddb.leveldb/000003.log': 'db',
  'Local Storage/leveldb/000005.ldb': 'ls',
  'kaona-lan/Cache/peer.json': 'peer',
  'Cache/data_0': 'cache',
  'Code Cache/js/x': 'cache',
  'setup/quit-request': '',
};

test('settings, databases and the key of the sealed files are copied; the earlier folder stays', (t) => {
  const dir = appData(t, { 'Kaona Files': USED });
  assert.equal(win(dir), at(dir, DATA_DIR_NAME));
  for (const file of Object.keys(USED)) {
    const skipped = /^(Cache|Code Cache|setup)\//.test(file);
    assert.equal(fs.existsSync(at(dir, DATA_DIR_NAME, file)), !skipped, file);
    if (!skipped) assert.equal(read(dir, DATA_DIR_NAME, file), USED[file]);
    assert.equal(read(dir, 'Kaona Files', file), USED[file], 'the earlier folder is a backup');
  }
  assert.equal(JSON.parse(read(dir, DATA_DIR_NAME, MARKER_FILE)).from, 'Kaona Files');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['Kaolu Files', 'Kaona Files'], 'no working folder left behind');
});

test('copied once: later changes are not overwritten', (t) => {
  const dir = appData(t, { 'Kaona Files': USED });
  win(dir);
  fs.writeFileSync(at(dir, DATA_DIR_NAME, 'kaona-pdf-settings.json'), '{"theme":"light"}');
  assert.equal(win(dir), at(dir, DATA_DIR_NAME));
  assert.equal(read(dir, DATA_DIR_NAME, 'kaona-pdf-settings.json'), '{"theme":"light"}');
});

/** Gives the folder's "Local State" the date of its last run. */
const lastRun = (dir, name, day) => fs.utimesSync(at(dir, name, 'Local State'), new Date(day), new Date(day));

test('the names each build may have used, the most recent first', () => {
  assert.equal(DATA_DIR_NAME, 'Kaolu Files');
  assert.deepEqual(legacyDirNames({ platform: 'win32' }), ['Kao Files', 'Kaona Files', 'Kaona PDF']);
  // The Store, Mac and Linux builds used the package name before "Kao Files".
  assert.deepEqual(legacyDirNames({ platform: 'win32', windowsStore: true }), ['Kao Files', 'kaona-pdf']);
  assert.deepEqual(legacyDirNames({ platform: 'darwin' }), ['Kao Files', 'kaona-pdf']);
  assert.deepEqual(legacyDirNames({ platform: 'linux' }), ['Kao Files', 'kaona-pdf']);
});

test('a "Kao Files" folder is taken over whole, on every system', (t) => {
  for (const options of [{ platform: 'win32' }, { platform: 'win32', windowsStore: true }, { platform: 'darwin' }, { platform: 'linux' }]) {
    const dir = appData(t, { 'Kao Files': { ...USED, [MARKER_FILE]: '{"from":"Kaona Files"}' } });
    assert.equal(resolveUserDataDir({ appDataDir: dir, ...options }), at(dir, DATA_DIR_NAME));
    for (const file of ['Local State', 'kaona-pdf-settings.json', 'kaona-signature-vault.json', 'kaona-lan/Cache/peer.json']) {
      assert.equal(read(dir, DATA_DIR_NAME, file), USED[file]);
      assert.equal(read(dir, 'Kao Files', file), USED[file], 'the earlier folder is a backup');
    }
    assert.equal(JSON.parse(read(dir, DATA_DIR_NAME, MARKER_FILE)).from, 'Kao Files');
  }
});

test('several earlier folders: the one used last, the others stay', (t) => {
  const folders = {
    'Kao Files': { 'Local State': 'kao' },
    'Kaona Files': { 'Local State': 'kaona' },
    'Kaona PDF': { 'Local State': 'pdf' },
    'kaona-pdf': { 'Local State': 'package' },
  };
  const days = (dir, kao, kaona) => {
    lastRun(dir, 'Kao Files', kao);
    lastRun(dir, 'Kaona Files', kaona);
    lastRun(dir, 'Kaona PDF', '2026-01-01');
    lastRun(dir, 'kaona-pdf', kaona);
  };
  const newer = appData(t, folders);
  days(newer, '2026-12-28', '2026-12-20');
  assert.equal(read(win(newer), 'Local State'), 'kao');
  assert.equal(read(newer, 'Kaona Files', 'Local State'), 'kaona');

  // "Kao Files" was tried, then left: the documents of the last days are under the name before.
  const older = appData(t, folders);
  days(older, '2026-12-20', '2026-12-28');
  assert.equal(read(win(older), 'Local State'), 'kaona');
  assert.equal(read(older, 'Kao Files', 'Local State'), 'kao');
  fs.rmSync(at(older, DATA_DIR_NAME), { recursive: true });
  assert.equal(read(win(older, { windowsStore: true }), 'Local State'), 'package');

  // A copy keeps the dates: never run since, it is as good as its source.
  const same = appData(t, folders);
  days(same, '2026-12-20', '2026-12-20');
  assert.equal(read(win(same), 'Local State'), 'kao');
});

test('nothing to copy: the current name, and nothing is created', (t) => {
  const dir = appData(t, { 'Kaona Files': { 'setup/quit-request': '' } });
  assert.equal(win(dir), at(dir, DATA_DIR_NAME));
  assert.equal(fs.existsSync(at(dir, DATA_DIR_NAME)), false);
});

test('a folder already used under the current name is never touched', (t) => {
  const dir = appData(t, { 'Kaona Files': USED, [DATA_DIR_NAME]: { 'Local State': 'mine' } });
  assert.equal(win(dir), at(dir, DATA_DIR_NAME));
  assert.equal(read(dir, DATA_DIR_NAME, 'Local State'), 'mine');
  assert.equal(fs.existsSync(at(dir, DATA_DIR_NAME, 'kaona-pdf-settings.json')), false);
});

test('an empty folder made by the setup does not hide the earlier data', (t) => {
  const dir = appData(t, { 'Kaona Files': USED, [DATA_DIR_NAME]: { 'setup/quit-request': '' } });
  assert.equal(read(win(dir), 'kaona-signature-vault.json'), 'sealed');
});

test('unknown files already there are set aside, not deleted', (t) => {
  const dir = appData(t, { 'Kaona Files': USED, [DATA_DIR_NAME]: { 'note.txt': 'keep' } });
  assert.equal(read(win(dir), 'kaona-signature-vault.json'), 'sealed');
  const aside = fs.readdirSync(dir).find((n) => n.endsWith('.bak'));
  assert.equal(read(dir, aside, 'note.txt'), 'keep');
});

test('a copy that fails runs on the earlier folder and is tried again', (t) => quiet(t, () => {
  const dir = appData(t, { 'Kaona Files': USED });
  const copy = (from, to) => {
    fs.mkdirSync(to);
    fs.writeFileSync(path.join(to, 'Local State'), 'half');
    throw new Error('ENOSPC');
  };
  assert.equal(win(dir, { copy }), at(dir, 'Kaona Files'));
  assert.deepEqual(fs.readdirSync(dir), ['Kaona Files']);
  assert.equal(win(dir), at(dir, DATA_DIR_NAME));
}));

test('the earlier app is still running: its own folder, so the start is handed over to it', { skip: process.platform === 'win32' }, (t) => {
  const dir = appData(t, { 'kaona-pdf': { 'Local State': 'x' } });
  const lock = at(dir, 'kaona-pdf', 'SingletonLock');
  fs.symlinkSync(`host-${process.pid}`, lock);
  assert.equal(resolveUserDataDir({ appDataDir: dir, platform: 'linux' }), at(dir, 'kaona-pdf'));
  fs.rmSync(lock);
  fs.symlinkSync('host-2147483000', lock);
  assert.equal(resolveUserDataDir({ appDataDir: dir, platform: 'linux' }), at(dir, DATA_DIR_NAME));
});
