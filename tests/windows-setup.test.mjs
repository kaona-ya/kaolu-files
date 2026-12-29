// Windows setup and running app: closed before a file is replaced, opened again after an update.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const setup = require('../electron/windows-setup.cjs');
const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test('each quit request is heard once, an old one is forgotten', async () => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-setup-'));
  const file = path.join(userDataDir, 'setup', setup.QUIT_REQUEST_FILE);
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, '');
  let asked = 0;
  const watcher = setup.watchSetupQuitRequest({ userDataDir, onQuit: () => { asked += 1; }, platform: 'win32' });
  const until = async (n) => { for (let i = 0; i < 60 && asked < n; i++) await pause(10); await pause(60); return asked; };
  try {
    assert.equal(fs.existsSync(file), false);
    assert.equal(await until(1), 0);
    fs.writeFileSync(file, '');
    assert.equal(await until(1), 1);
    fs.rmSync(file);
    await pause(60);
    fs.writeFileSync(file, '');
    assert.equal(await until(2), 2);
  } finally {
    watcher.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
  assert.equal(setup.watchSetupQuitRequest({ userDataDir, onQuit() {}, platform: 'darwin' }), null);
});

test('only the setups downloaded by an update are removed', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-setup-'));
  try {
    for (const name of [`${setup.UPDATE_DIR_PREFIX}abc`, 'kaona-other', 'documents']) {
      fs.mkdirSync(path.join(tmp, name));
      fs.writeFileSync(path.join(tmp, name, 'file.bin'), 'x');
    }
    setup.removeOldUpdateDownloads(tmp, 'darwin');
    assert.equal(fs.readdirSync(tmp).length, 3);
    setup.removeOldUpdateDownloads(tmp, 'win32');
    assert.deepEqual(fs.readdirSync(tmp).sort(), ['documents', 'kaona-other']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the setup waits for the app before it replaces or removes a file', () => {
  const script = read('scripts/build-windows-installer.mjs');
  const close = script.indexOf('      Call CloseRunningApp');
  assert.ok(close > 0 && close < script.indexOf('RMDir /r "$INSTDIR') && close < script.indexOf('File /r "'));
  assert.match(script, /Section "Uninstall"\n  StrCpy \$R8 "\$INSTDIR\\\\\$\{APP_NAME\}\.exe"\n  Call un\.CloseRunningApp/);
  assert.equal(script.match(/LangString CloseAppText/g).length, 15);
  assert.doesNotMatch(script, /taskkill/i);
});

test('the app opens again only after an update asked from the app', () => {
  assert.match(read('electron/main.cjs'), /spawn\(file, \['\/S', '\/REOPEN'\]/);
  const script = read('scripts/build-windows-installer.mjs');
  assert.equal(script.match(/^\s*Exec /gm).length, 1);
  assert.match(script, /"\/REOPEN" \$0\n  IfErrors reopen_done\n    Exec /);
});
