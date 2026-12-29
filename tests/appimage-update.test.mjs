// node --test tests/appimage-update.test.mjs: the AppImage update, without Electron.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const update = require('../electron/appimage-update.cjs');
const main = fs.readFileSync(new URL('../electron/main.cjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const linux = process.platform === 'linux' ? {} : { skip: 'Linux only' };
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

function folder(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'appimage-update-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('only the AppImage this app runs from, never the one of the program that started it', (t) => {
  const dir = folder(t);
  const appImage = path.join(dir, 'Example.AppImage');
  const mount = path.join(dir, 'mount');
  const inside = path.join(mount, 'app');
  const outside = path.join(dir, 'installed-app');
  fs.mkdirSync(mount);
  for (const file of [appImage, inside, outside]) fs.writeFileSync(file, 'x');
  const env = { APPIMAGE: appImage, APPDIR: mount };
  const at = (over) => update.runningAppImage({ platform: 'linux', env, execPath: inside, ...over });
  assert.equal(at({}), appImage);
  assert.equal(at({ execPath: outside }), '', 'variables inherited from another AppImage');
  assert.equal(at({ env: {} }), '');
  assert.equal(at({ env: { APPIMAGE: appImage } }), '');
  assert.equal(at({ env: { ...env, APPIMAGE: 'Example.AppImage' } }), '');
  assert.equal(at({ env: { ...env, APPIMAGE: mount } }), '', 'a folder');
  assert.equal(at({ env: { ...env, APPIMAGE: path.join(dir, 'gone') } }), '');
  assert.equal(at({ platform: 'win32' }), '');
});

test('the new package takes the place of the running file; a wrong one changes nothing', (t) => {
  const dir = folder(t);
  const appImage = path.join(dir, 'Example_1.0.0.AppImage');
  const downloaded = path.join(folder(t), 'setup.AppImage');
  const next = crypto.randomBytes(200_000);
  fs.writeFileSync(appImage, 'earlier', { mode: 0o700 });
  fs.writeFileSync(downloaded, next, { mode: 0o644 });

  assert.throws(() => update.replaceAppImage({ downloaded, sha256Hex: sha256('other'), appImage }), /Empreinte/);
  assert.equal(fs.readFileSync(appImage, 'utf8'), 'earlier');
  assert.deepEqual(fs.readdirSync(dir), ['Example_1.0.0.AppImage'], 'no copy left behind');

  update.replaceAppImage({ downloaded, sha256Hex: sha256(next), appImage });
  assert.equal(sha256(fs.readFileSync(appImage)), sha256(next));
  assert.deepEqual(fs.readdirSync(dir), ['Example_1.0.0.AppImage'], 'same name, one file');
});

test('the copy is executable once in place, never while its digest is unknown', linux, (t) => {
  const dir = folder(t);
  const appImage = path.join(dir, 'Example.AppImage');
  const downloaded = path.join(dir, 'setup');
  fs.writeFileSync(appImage, 'earlier');
  fs.chmodSync(appImage, 0o755);
  fs.writeFileSync(downloaded, 'next');
  const modes = [];
  const chmod = fs.chmodSync;
  t.after(() => (fs.chmodSync = chmod));
  fs.chmodSync = (file, mode) => (modes.push(mode), chmod(file, mode));
  assert.throws(() => update.replaceAppImage({ downloaded, sha256Hex: sha256('other'), appImage }));
  assert.deepEqual(modes, [0o600], 'refused before it could run');
  update.replaceAppImage({ downloaded, sha256Hex: sha256('next'), appImage });
  assert.equal(fs.statSync(appImage).mode & 0o777, 0o755);
});

test('a folder that refuses files is known before anything is downloaded', linux, (t) => {
  const dir = folder(t);
  assert.equal(update.canReplace(path.join(dir, 'a.AppImage')), true);
  assert.equal(update.canReplace(path.join(dir, 'gone', 'a.AppImage')), false);
  if (process.getuid() === 0) return;
  fs.chmodSync(dir, 0o500);
  assert.equal(update.canReplace(path.join(dir, 'a.AppImage')), false);
  fs.chmodSync(dir, 0o700);
});

test('the new copy starts without the variables of the earlier one', () => {
  const env = {
    HOME: '/home/user', APPIMAGE: '/a/x.AppImage', APPDIR: '/tmp/.mount_x', ARGV0: 'x', OWD: '/',
    PATH: '/tmp/.mount_x:/tmp/.mount_x/usr/sbin:/usr/bin', LD_LIBRARY_PATH: '/tmp/.mount_x/usr/lib:',
    XDG_DATA_DIRS: '/tmp/.mount_x/usr/share:/usr/share', APPIMAGE_EXTRACT_AND_RUN: '1',
  };
  assert.deepEqual(update.cleanEnv(env), { HOME: '/home/user', PATH: '/usr/bin', XDG_DATA_DIRS: '/usr/share', APPIMAGE_EXTRACT_AND_RUN: '1' });
});

test('the new copy waits for the earlier one to end', linux, async (t) => {
  const dir = folder(t);
  const appImage = path.join(dir, "it's here.sh");
  const out = path.join(dir, 'out');
  fs.writeFileSync(appImage, `#!/bin/sh\nls -l /proc/$$/fd > '${out}.fds'\necho "$@" > '${out}'\n`, { mode: 0o755 });
  const earlier = spawn('sleep', ['1']);
  const ended = new Promise((resolve) => earlier.on('exit', resolve));
  // Files the app holds open without close-on-exec, as Electron's own are.
  const held = fs.openSync(path.join(dir, 'held'), 'w');
  t.after(() => fs.closeSync(held));
  const spawnFn = (file, args, options) => spawn(file, args, { ...options, stdio: ['ignore', 'ignore', 'ignore', ...Array(9).fill('ignore'), held] });
  update.reopenAfterExit({ appImage, args: ['--flag', 'a b'], pid: earlier.pid, cwd: dir, spawnFn });
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal(fs.existsSync(out), false, 'started while the earlier copy was running');
  await ended;
  for (let i = 0; i < 40 && !fs.existsSync(out); i++) spawnSync('sleep', ['0.1']);
  assert.equal(fs.readFileSync(out, 'utf8'), '--flag a b\n');
  assert.ok(!fs.readFileSync(`${out}.fds`, 'utf8').includes('held'), 'files of the earlier copy stay open');
});

test('an ended process that nobody collected does not hold the new copy', linux, async (t) => {
  const dir = folder(t);
  const appImage = path.join(dir, 'app.sh');
  const out = path.join(dir, 'out');
  fs.writeFileSync(appImage, `#!/bin/sh\ntouch '${out}'\n`, { mode: 0o755 });
  // The parent never waits for its child: "sleep 0" stays listed as ended.
  const parent = spawn('bash', ['-c', 'sleep 0 & echo $!; exec sleep 20'], { stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => parent.kill());
  const pid = Number(await new Promise((resolve) => parent.stdout.once('data', (d) => resolve(String(d)))));
  spawnSync('sleep', ['0.5']);
  assert.match(fs.readFileSync(`/proc/${pid}/status`, 'utf8'), /^State:\s*Z/m);
  update.reopenAfterExit({ appImage, pid, cwd: dir });
  for (let i = 0; i < 30 && !fs.existsSync(out); i++) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(fs.existsSync(out));
});

test('main.cjs replaces the AppImage inside the verified step and lets the page ask about unsaved work', () => {
  const handler = main.slice(main.indexOf("ipcMain.handle('kaona:install-update'"), main.indexOf("ipcMain.handle('kaona:consume-startup-files'"));
  const at = (text) => {
    const i = handler.indexOf(text);
    assert.ok(i > 0, text);
    return i;
  };
  assert.ok(at('canReplace(') < at('https'), 'folder checked before the download');
  assert.ok(at('startVerified(tempFile, offer.digest') < at('replaceAppImage({ downloaded: file, sha256Hex: offer.digest'));
  const after = handler.slice(at('fs.rmSync(tempDir, { recursive: true, force: true });\n    // Unsaved'));
  assert.ok(after.includes('app.quit();') && !after.includes('quitNow('), 'unsaved documents are not dropped');
  assert.ok(after.includes('sessionIsEnding()'), 'not opened again while the system shuts down');
  assert.ok(after.indexOf("once('will-quit'") < after.indexOf('app.quit();'));
});
