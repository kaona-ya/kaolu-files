// Drop Shelf, files to send, QR code link, cloud folders and the right-click menu, without Electron.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { FileTray } = require('../electron/file-tray.cjs');
const { createWifiShare } = require('../electron/wifi-share.cjs');
const { candidateFolders, findCloudFolders, copyInto } = require('../electron/cloud-folders.cjs');
const { shelfSize, placeShelf, cleanLook } = require('../electron/drop-shelf.cjs');
const menu = require('../electron/file-menu.cjs');
const strings = require('../electron/sharing-strings.cjs');
const { registerSharing, safeName } = require('../electron/sharing.cjs');

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const temp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaolu-sharing-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const put = (dir, name, text = name) => {
  const p = path.join(dir, name);
  fs.writeFileSync(p, text);
  return p;
};

test('the list keeps the order, skips doubles and refused paths, and never shows a path', (t) => {
  const dir = temp(t);
  const [a, b] = [put(dir, 'b.txt'), put(dir, 'a.txt')];
  let changes = 0;
  const tray = new FileTray({ isUnsafe: (p) => p.includes('refused'), onChange: () => (changes += 1) });
  assert.equal(tray.add([a, b, a, path.join(dir, 'missing'), 'relative.txt', put(dir, 'refused.txt'), 12]), 2);
  assert.deepEqual(tray.list().map((x) => x.name), ['b.txt', 'a.txt']);
  assert.ok(!JSON.stringify(tray.list()).includes(JSON.stringify(dir).slice(1, -1)));
  fs.rmSync(a);
  assert.deepEqual(tray.paths(), [b]);
  tray.remove(tray.list()[0].id);
  assert.deepEqual(tray.list(), []);
  assert.equal(changes, 3);
});

const get = (url, { method = 'GET', headers = {}, cut = false } = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers }, (res) => {
      if (cut) {
        res.destroy();
        return resolve({ status: res.statusCode });
      }
      const parts = [];
      res.on('data', (c) => parts.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts).toString() }));
    });
    req.on('error', reject);
    req.end();
  });
const loop = () => [{ ip: '127.0.0.1', netmask: '255.0.0.0' }];

test('the QR code link gives the file three times, then closes', async (t) => {
  const file = put(temp(t), 'Été 1.txt', 'hello');
  const ends = [];
  const wifi = createWifiShare({ interfaces: loop });
  t.after(() => wifi.stop());
  const made = await wifi.share(file, { onEnd: (why) => ends.push(why) });
  assert.equal(made.ok, true);
  assert.match(made.url, /^http:\/\/127\.0\.0\.1:\d+\/dl\/[0-9a-f]{32}\//);
  assert.ok(Math.abs(made.expiresAt - Date.now() - 25 * 60 * 1000) < 5000);
  assert.equal(made.maxDownloads, 3);
  assert.equal((await get(made.url, { method: 'HEAD' })).status, 200);
  for (let i = 0; i < 3; i += 1) {
    const res = await get(made.url);
    assert.equal(res.body, 'hello');
    assert.match(res.headers['content-disposition'], /^attachment; filename\*=UTF-8''%C3%89t%C3%A9%201\.txt$/);
  }
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(ends, ['done']);
  assert.equal(wifi.status().active, false);
  await assert.rejects(get(made.url));
});

test('a wrong code, another host name or another method gets nothing', async (t) => {
  const wifi = createWifiShare({ interfaces: loop });
  t.after(() => wifi.stop());
  const { url } = await wifi.share(put(temp(t), 'a.txt'));
  const at = new URL(url);
  assert.equal((await get(url.replace(/[0-9a-f]{32}/, '0'.repeat(32)))).status, 404);
  assert.equal((await get(`${at.origin}/`)).status, 404);
  assert.equal((await get(url, { headers: { Host: 'example.com' } })).status, 404);
  assert.equal((await get(url, { method: 'POST' })).status, 405);
  assert.equal(wifi.status().downloads, 0);
});

/** The servers opened while a test runs, to talk to them as another device would. */
const watchServers = (t) => {
  const made = [];
  const create = http.createServer;
  http.createServer = (...args) => {
    const srv = create(...args);
    made.push(srv);
    return srv;
  };
  t.after(() => (http.createServer = create));
  return made;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test('only a device of the same network is heard, and without a network there is no link', async (t) => {
  const file = put(temp(t), 'a.txt');
  const servers = watchServers(t);
  const wifi = createWifiShare({ interfaces: loop });
  t.after(() => wifi.stop());
  const { url } = await wifi.share(file);
  const at = new URL(url);
  const askFrom = (remoteAddress) => {
    let status = 0;
    const res = { headersSent: false, writeHead: (code) => (status = code), end() {}, destroy() {}, on() {} };
    servers[0].emit('request', { method: 'HEAD', url: at.pathname, headers: { host: at.host }, socket: { remoteAddress }, resume() {} }, res);
    return status;
  };
  assert.equal(askFrom('127.0.0.1'), 200);
  assert.equal(askFrom('::ffff:127.0.0.1'), 200);
  for (const other of ['192.0.2.10', '::ffff:192.0.2.10', '2001:db8::1', undefined]) {
    assert.equal(askFrom(other), 404, String(other));
    let closed = false;
    servers[0].listeners('connection').at(-1)({ remoteAddress: other, destroy: () => (closed = true), once() {} });
    assert.equal(closed, true, String(other));
  }
  assert.equal((await createWifiShare({ interfaces: () => [] }).share(file)).error, 'no-lan');
});

test('the link ends with its time, when it is stopped, and when the file is replaced', async (t) => {
  const dir = temp(t);
  const ends = [];
  const wifi = createWifiShare({ interfaces: loop, limits: { ttlMs: 40 } });
  await wifi.share(put(dir, 'a.txt'), { onEnd: (why) => ends.push(why) });
  await new Promise((r) => setTimeout(r, 90));
  const long = createWifiShare({ interfaces: loop });
  const { url } = await long.share(put(dir, 'b.txt'), { onEnd: (why) => ends.push(why) });
  fs.rmSync(path.join(dir, 'b.txt'));
  put(dir, 'keep.txt');
  put(dir, 'b.txt', 'another file');
  assert.equal((await get(url)).status, 410);
  await long.share(put(dir, 'c.txt'), { onEnd: (why) => ends.push(why) });
  long.stop();
  assert.deepEqual(ends, ['expired', 'changed', 'stopped']);
});

test('only a code of the right form is compared, and any name travels', async (t) => {
  const wifi = createWifiShare({ interfaces: loop });
  t.after(() => wifi.stop());
  const { url } = await wifi.share(put(temp(t), 'a.txt', 'hello'), { name: 'odd\ud800 name.txt' });
  assert.equal(decodeURIComponent(new URL(url).pathname.split('/').pop()), 'odd\ufffd name.txt');
  assert.equal((await get(url)).body, 'hello');
  const code = url.match(/[0-9a-f]{32}/)[0];
  for (const other of [code.toUpperCase().replace(/\d/g, 'A'), code.slice(1), `${code}0`, '%C3%A9'.repeat(32), `x/${code}`]) {
    assert.equal((await get(url.replace(code, other))).status, 404, other);
  }
  assert.equal(wifi.status().downloads, 1);
});

test('a stop or a newer file wins over a link still starting', async (t) => {
  const dir = temp(t);
  const servers = watchServers(t);
  const wifi = createWifiShare({ interfaces: loop });
  const [first, second] = await Promise.all([wifi.share(put(dir, '1.txt')), wifi.share(put(dir, '2.txt', 'two'))]);
  assert.equal(first.error, 'stopped');
  assert.equal((await get(second.url)).body, 'two');
  const starting = wifi.share(put(dir, '3.txt'));
  wifi.stop();
  assert.equal((await starting).error, 'stopped');
  assert.equal(wifi.status().active, false);
  assert.equal(servers.length, 3);
  assert.deepEqual(servers.map((s) => s.listening), [false, false, false]);
});

test('the file sent is the one chosen, as it was then', async (t) => {
  const dir = temp(t);
  const ends = [];
  const wifi = createWifiShare({ interfaces: loop });
  t.after(() => wifi.stop());
  const { url } = await wifi.share(put(dir, 'a.txt', 'first'), { onEnd: (why) => ends.push(why) });
  put(dir, 'a.txt', 'first, then more');
  assert.equal((await get(url)).status, 410);
  assert.deepEqual(ends, ['changed']);
  const empty = await wifi.share(put(dir, 'empty.txt', ''));
  assert.deepEqual([(await get(empty.url)).body, wifi.status().downloads], ['', 1]);
  // Cut while it is being sent: the other device sees a failure, and the download does not count.
  const file = put(dir, 'long.bin', crypto.randomBytes(12 * 1024 * 1024));
  const long = await wifi.share(file);
  const complete = await new Promise((resolve) => {
    http.get(long.url, (res) => {
      res.pause();
      setTimeout(() => {
        fs.truncateSync(file, 10);
        res.resume();
      }, 100);
      res.on('error', () => {});
      res.on('close', () => resolve(res.complete));
    });
  });
  assert.equal(complete, false);
  assert.equal(wifi.status().downloads, 0);
});

test('silent connections of one device leave room for the others, and do not stay', async (t) => {
  const servers = watchServers(t);
  const wifi = createWifiShare({ interfaces: loop, limits: { headersTimeoutMs: 200, checkEveryMs: 50 } });
  t.after(() => wifi.stop());
  const { url } = await wifi.share(put(temp(t), 'a.txt', 'hello'));
  const quiet = Array.from({ length: 12 }, () => net.connect(new URL(url).port, '127.0.0.1').on('error', () => {}));
  t.after(() => quiet.forEach((s) => s.destroy()));
  await pause(100);
  assert.equal(await new Promise((r) => servers[0].getConnections((_e, n) => r(n))), 6);
  await pause(500);
  assert.equal((await get(url)).body, 'hello');
});

test('the link follows the list of files, and leaves no copy behind', async (t) => {
  const dir = temp(t);
  const work = temp(t);
  const interfaces = require('../electron/lan/interfaces.cjs');
  const real = interfaces.listListenAddresses;
  interfaces.listListenAddresses = loop;
  t.after(() => (interfaces.listListenAddresses = real));
  const channels = {};
  const sharing = registerSharing({
    app: { getPath: () => work },
    ipcMain: { handle: (name, fn) => (channels[name] = (payload) => fn({}, payload)) },
    getMainWindow: () => null,
    getLocale: () => 'en',
    isUnsafe: () => false,
    sameKey: (p) => p,
  });
  const active = async () => (await channels['kaona:sharing-state']()).link.active;
  const copies = () => fs.readdirSync(work).filter((n) => n.startsWith('kaolu-files-share-')).length;
  const big = put(dir, 'big.bin', crypto.randomBytes(12 * 1024 * 1024));
  const files = [big, put(dir, 'b.txt')];

  await channels['kaona:send-dropped'](files);
  const first = await channels['kaona:link-start']();
  assert.equal(first.name, 'Kaolu Files.zip');
  assert.equal(copies(), 1);
  const [one] = (await channels['kaona:sharing-state']()).send;
  await channels['kaona:send-remove'](one.id);
  assert.equal(await active(), false);
  await assert.rejects(get(first.url));

  await channels['kaona:link-start']();
  await channels['kaona:send-clear']();
  assert.equal(await active(), false);

  await channels['kaona:send-dropped'](files);
  const starting = channels['kaona:link-start']();
  await channels['kaona:link-stop']();
  assert.equal((await starting).error, 'stopped');
  assert.equal(await active(), false);

  // Stopped in the middle of a download: the copy goes too.
  const last = await channels['kaona:link-start']();
  const slow = http.get(last.url, (res) => res.pause());
  slow.on('error', () => {});
  await pause(100);
  assert.equal((await channels['kaona:sharing-state']()).link.downloads, 0);
  sharing.stopLink();
  for (let i = 0; i < 40 && copies(); i += 1) await pause(50);
  assert.equal(copies(), 0);
});

test('no link of the app names a web server of its author', () => {
  for (const f of ['electron/wifi-share.cjs', 'electron/sharing.cjs', 'electron/cloud-folders.cjs']) assert.doesNotMatch(read(f), /https:\/\/|SERVICES/, f);
});

test('cloud folders are found on the disk only, and a copy never replaces a file', async (t) => {
  const home = temp(t);
  const cloud = path.join(home, 'Drive');
  fs.mkdirSync(cloud);
  fs.mkdirSync(path.join(home, '.dropbox'));
  fs.writeFileSync(path.join(home, '.dropbox', 'info.json'), JSON.stringify({ personal: { path: cloud } }));
  const env = { platform: 'linux', home };
  assert.ok(candidateFolders(env).includes(cloud));
  const found = await findCloudFolders(env, { added: [cloud, path.join(home, 'gone')] });
  assert.deepEqual(found.map((x) => x.name), ['Drive']);
  assert.ok(found[0].free > 0);
  assert.deepEqual(await findCloudFolders(env, { isAllowed: () => false }), []);

  const file = put(home, 'a.txt', 'new');
  put(cloud, 'a.txt', 'old');
  assert.deepEqual(await copyInto(cloud, [file]), [path.join(cloud, 'a (2).txt')]);
  assert.equal(fs.readFileSync(path.join(cloud, 'a.txt'), 'utf8'), 'old');
  await assert.rejects(copyInto(cloud, [home]), { code: 'inside' });
});

test('the shelf stays on the screen and grows from its top right corner', () => {
  const area = { x: 0, y: 0, width: 1000, height: 700 };
  const small = placeShelf(shelfSize({ count: 0, folded: false }), area, null);
  const big = placeShelf(shelfSize({ count: 40, folded: false }), area, small);
  assert.equal(big.x + big.width, small.x + small.width);
  assert.ok(big.y + big.height <= 700);
  assert.equal(shelfSize({ count: 6, folded: false }).height, shelfSize({ count: 60, folded: false }).height);
  const out = placeShelf(shelfSize({ count: 3, folded: false }), area, { x: 5000, y: -90, width: 296, height: 100 });
  assert.equal(out.x + out.width, 1000);
  assert.equal(out.y, 0);
});

test('only plain colours reach the page of the shelf', () => {
  assert.deepEqual(cleanLook({ '--ku-fg': '#fff', '--ku-line': 'rgba(1, 2, 3, 0.4)', color: 'red', '--ku-x': 'url(http://a)', '--ku-y': 'a;b', '--ku-z': 3 }), { '--ku-fg': '#fff', '--ku-line': 'rgba(1, 2, 3, 0.4)' });
  assert.match(read('electron/shelf/index.html'), /default-src 'none'/);
});

test('every word of the shelf and of the menu exists in the fifteen languages', () => {
  for (const rows of [strings.SHELF, strings.MENU]) for (const [key, row] of Object.entries(rows)) {
    const words = row.split('|');
    assert.equal(words.length, strings.LANGS.length, key);
    assert.ok(words.every((w) => w.trim() && !w.includes('—')), key);
    if (row.includes('{n}')) assert.ok(words.every((w) => w.includes('{n}')), key);
  }
  assert.equal(strings.shelfTexts('ar-EG').dir, 'rtl');
  assert.equal(strings.menuLabels('fr', 'win32').merge, 'Fusionner en un PDF');
  assert.equal(strings.menuLabels('en', 'darwin').compress, 'Kaolu Files: Compress');
});

test('Windows menu: only what each kind of file can do, and nothing left when it is switched off', () => {
  const labels = strings.menuLabels('en', 'win32');
  const exePath = 'C:\\Apps\\Kaolu Files.exe';
  const reg = menu.windowsRegFile({ exePath, actions: menu.ACTIONS, labels });
  const has = (kind, action) => new RegExp(`kaolu-files\\.Menu\\.${kind}\\\\shell\\\\\\d${action}\\]`).test(reg);
  for (const kind of ['pdf', 'image']) for (const a of menu.ACTIONS) assert.ok(has(kind, a), `${kind} ${a}`);
  assert.ok(has('video', 'compress') && !has('video', 'merge') && !has('video', 'protect'));
  assert.ok(has('sound', 'convert') && !has('sound', 'compress'));
  assert.ok(has('other', 'send') && has('other', 'shelf') && !has('other', 'convert'));
  assert.ok(reg.includes('@="\\"C:\\\\Apps\\\\Kaolu Files.exe\\" --tool=merge \\"%1\\""'));
  assert.ok(reg.includes('System.FileExtension:=\\".pdf\\"'));
  const keys = [...reg.matchAll(/^\[(-?)(.+)\]$/gm)];
  assert.ok(keys.every(([, , key]) => key.startsWith('HKEY_CURRENT_USER\\Software\\Classes\\') && key.includes('kaolu-files')));
  const off = menu.windowsRegFile({ exePath, actions: [], labels });
  assert.ok([...off.matchAll(/^\[(.)/gm)].every(([, sign]) => sign === '-'));
  assert.equal([...off.matchAll(/^\[-/gm)].length, menu.windowsKeys().length);
  assert.match(read('scripts/build-windows-installer.mjs'), /windowsKeys\(\)/);
});

test('Mac Quick Actions: one bundle per action, with the name of the app', () => {
  const made = menu.macQuickActions({ bundleId: 'com.example.app', actions: ['shelf', 'compress', 'unknown'], labels: strings.menuLabels('en', 'darwin') });
  assert.deepEqual(made.map((x) => x.folder), ['kaolu-files-compress.workflow', 'kaolu-files-shelf.workflow']);
  assert.ok(made.every((x) => menu.MAC_FOLDERS.includes(x.folder)));
  const [info, flow] = made[0].files.map((f) => f.text);
  assert.match(info, /<string>Kaolu Files: Compress<\/string>/);
  assert.match(flow, /open -n -b 'com\.example\.app' --args --tool=compress &quot;\$@&quot;/);
  for (const text of [info, flow]) for (const tag of ['dict', 'array', 'string']) assert.equal(text.split(`<${tag}>`).length, text.split(`</${tag}>`).length, tag);
});

test('the command line of the menu is read strictly', () => {
  assert.deepEqual(menu.readMenuCommand(['app', '--flag', '--tool=merge', 'C:\\a b.pdf']), { action: 'merge', paths: ['C:\\a b.pdf'] });
  // A second start can receive its switches first, or after the files.
  assert.deepEqual(menu.readMenuCommand(['app', 'C:\\a.pdf', '--other', '--tool=shelf']), { action: 'shelf', paths: ['C:\\a.pdf'] });
  assert.deepEqual(menu.readMenuCommand(['app', '--tool=shelf', '--other', 'C:\\a.pdf']), { action: 'shelf', paths: ['C:\\a.pdf'] });
  assert.equal(menu.readMenuCommand(['app', '--tool=format', 'x']), null);
  assert.equal(menu.readMenuCommand(['app', 'x.pdf']), null);
});

test('files chosen together arrive once, in the order of the explorer', async () => {
  const got = [];
  const batch = menu.createBatch({ waitMs: 20, onReady: (action, paths) => got.push([action, paths]) });
  for (const n of [10, 2, 1, 2]) batch.push('merge', [`Page ${n}.pdf`]);
  batch.push('send', ['z.txt', 'a.txt']);
  await new Promise((r) => setTimeout(r, 70));
  assert.deepEqual(got, [['merge', ['Page 1.pdf', 'Page 2.pdf', 'Page 10.pdf']], ['send', ['z.txt', 'a.txt']]]);
});

test('prepared files keep one plain name each', () => {
  const taken = new Set();
  assert.equal(safeName('../a:b.pdf', taken), 'a_b.pdf');
  assert.equal(safeName('a_b.PDF', taken), 'a_b (2).PDF');
  assert.equal(safeName('...', taken), 'file');
});
