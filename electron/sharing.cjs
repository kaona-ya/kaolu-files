'use strict';

// What leaves this window: the Drop Shelf, the list of files to send, the QR code link, the copy in
// a cloud folder and the share window of the system. The page asks for actions by id; it never
// names a path of its own here.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharePolicy = require('./lan/share-policy.cjs');
const lanInterfaces = require('./lan/interfaces.cjs');
const zipLib = require('./zip.cjs');
const { FileTray } = require('./file-tray.cjs');
const { createDropShelf } = require('./drop-shelf.cjs');
const { createWifiShare } = require('./wifi-share.cjs');
const { findCloudFolders, copyInto } = require('./cloud-folders.cjs');
const { shelfTexts } = require('./sharing-strings.cjs');

const TEMP_PREFIX = 'kaolu-files-share-';
const MAX_READ_BYTES = 1024 * 1024 * 1024;
const LINK_ACTIONS = ['compress', 'merge', 'convert', 'protect'];

/** Names of prepared files: one level, no character a system refuses, no name used twice. */
function safeName(name, taken) {
  const clean = path.basename(String(name || '').replace(/\\/g, '/')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 180) || 'file';
  const ext = path.extname(clean);
  let out = clean;
  for (let n = 2; taken.has(out.toLowerCase()); n += 1) out = `${clean.slice(0, clean.length - ext.length)} (${n})${ext}`;
  taken.add(out.toLowerCase());
  return out;
}

/**
 * deps: { app, ipcMain, dialog, shell, screen, nativeImage, clipboard, BrowserWindow, ShareMenu, secureWebPreferences,
 *         getMainWindow, showMainWindow, isUnsafe, sameKey, resolveLibraryPath, isProtected, getLocale }
 */
function registerSharing(deps) {
  const { app, ipcMain, dialog, shell, getMainWindow, getLocale } = deps;
  const win = () => {
    const w = getMainWindow();
    return w && !w.isDestroyed() ? w : null;
  };
  const emit = (channel, payload) => win() && win().webContents.send(channel, payload);

  let shelf = null;
  const trayOptions = { isUnsafe: deps.isUnsafe, sameKey: deps.sameKey };
  const shelfFiles = new FileTray({ ...trayOptions, onChange: () => shelf && shelf.refresh() });
  // The link gives the files of the list as it was: another list ends it, and the page makes a new code.
  const outgoing = new FileTray({
    ...trayOptions,
    onChange: () => {
      stopLink();
      tell();
    },
  });
  const handed = new FileTray(trayOptions);

  // ---- Drop Shelf ------------------------------------------------------------------------------
  async function dragIcon(file) {
    try {
      const own = await app.getFileIcon(file, { size: 'normal' });
      if (!own.isEmpty()) return own;
    } catch {
      // the app's own icon below
    }
    return deps.nativeImage.createFromPath(path.join(__dirname, '../build/icon.png')).resize({ width: 32, height: 32 });
  }
  shelf = createDropShelf({
    BrowserWindow: deps.BrowserWindow,
    screen: deps.screen,
    tray: shelfFiles,
    secureWebPreferences: deps.secureWebPreferences,
    dragIcon,
    texts: () => shelfTexts(getLocale()),
    onSend: () => {
      sendPaths(shelfFiles.paths());
      openPage('send');
    },
    onState: () => tell(),
  });

  const state = () => ({ shelf: shelf.summary(), send: outgoing.list(), link: wifi.status() });
  function tell() {
    emit('kaona:sharing', state());
  }

  // ---- Pages asked for from outside the window (right-click menu, Drop Shelf) ------------------
  let waiting = null;
  function openPage(tool, files = []) {
    const had = win();
    waiting = { tool, files };
    deps.showMainWindow();
    if (had) emit('kaona:open-tool', null);
  }
  function sendPaths(paths) {
    outgoing.clear();
    outgoing.add(paths);
  }
  /** An action of the right-click menu, with its files. */
  function runMenuAction(action, paths) {
    if (action === 'shelf') {
      shelfFiles.add(paths);
      shelf.open();
    } else if (action === 'send') {
      sendPaths(paths);
      openPage('send');
    } else if (LINK_ACTIONS.includes(action)) {
      handed.clear();
      handed.add(paths);
      openPage(action, handed.items.filter((x) => !x.folder).map((x) => ({ id: x.id, name: x.name, path: x.path, size: x.size })));
    }
  }

  // ---- QR code ---------------------------------------------------------------------------------
  const temps = new Set();
  function makeTemp() {
    const dir = fs.mkdtempSync(path.join(app.getPath('temp'), TEMP_PREFIX));
    temps.add(dir);
    return dir;
  }
  function dropTemp(dir) {
    temps.delete(dir);
    // A download just cut can hold its file for a moment.
    fs.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }, () => {});
  }
  const wifi = createWifiShare({ interfaces: () => lanInterfaces.listListenAddresses(), onChange: () => tell() });

  let linkAsked = 0; // the last start or stop asked for: an older start gives up
  function stopLink() {
    linkAsked += 1;
    wifi.stop();
  }
  async function startLink() {
    const paths = outgoing.paths();
    stopLink();
    if (!paths.length) return { ok: false, error: 'nothing-to-send' };
    const mine = linkAsked;
    const givenUp = () => mine !== linkAsked;
    let file = paths[0];
    let temp = null;
    // Several files, or a folder, travel as one zip.
    if (paths.length > 1 || fs.statSync(file).isDirectory()) {
      temp = makeTemp();
      const stem = paths.length > 1 ? 'Kaolu Files' : path.basename(file);
      file = path.join(temp, `${stem}.zip`);
      try {
        await zipLib.createZip(file, uniqueNames(paths) ? paths : gather(temp, paths), { shouldStop: givenUp });
      } catch {
        dropTemp(temp);
        return { ok: false, error: givenUp() ? 'stopped' : 'unavailable' };
      }
    }
    const refused = await sharePolicy.vetFile(file, path.basename(file));
    if (refused || givenUp()) {
      if (temp) dropTemp(temp);
      return { ok: false, error: givenUp() ? 'stopped' : refused === 'unreadable' ? 'not_found' : 'type_refused' };
    }
    const made = await wifi.share(file, { onEnd: () => temp && dropTemp(temp) });
    if (!made.ok && temp) dropTemp(temp);
    return made;
  }
  const uniqueNames = (paths) => new Set(paths.map((p) => path.basename(p).toLowerCase())).size === paths.length;
  /** Files of the same name from two folders: each in a numbered folder of the archive. */
  function gather(temp, paths) {
    return paths.map((p, i) => {
      const dir = path.join(temp, String(i + 1));
      fs.mkdirSync(dir);
      fs.cpSync(p, path.join(dir, path.basename(p)), { recursive: true });
      return dir;
    });
  }

  // ---- Cloud folders ---------------------------------------------------------------------------
  const addedFile = () => path.join(app.getPath('userData'), 'cloud-folders.json');
  const readAdded = () => {
    try {
      const list = JSON.parse(fs.readFileSync(addedFile(), 'utf8'));
      return Array.isArray(list) ? list.filter((p) => typeof p === 'string').slice(0, 20) : [];
    } catch {
      return [];
    }
  };
  let clouds = [];
  const copied = new Map();
  async function listClouds() {
    const drives = process.platform === 'win32' ? [...'DEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `${l}:\\`).filter((d) => fs.existsSync(d)) : [];
    clouds = await findCloudFolders({ platform: process.platform, home: os.homedir(), vars: process.env, drives }, { added: readAdded(), isAllowed: (p) => !deps.isProtected(p) });
    // Two folders of the same name: where each one is says which is which.
    const same = (name) => clouds.filter((c) => c.name === name).length > 1;
    const nameOf = (c) => (same(c.name) ? `${c.name} (${path.dirname(c.path).replace(/[\\/]+$/, '')})` : c.name);
    return clouds.map((c, i) => ({ id: i, name: nameOf(c), free: c.free, copied: copied.has(c.path) }));
  }

  // ---- By e-mail or message --------------------------------------------------------------------
  /** Files made ready by the page: written in a folder of their own, in one zip when asked. */
  async function prepare(files, zip) {
    const dir = makeTemp();
    const taken = new Set();
    const made = [];
    for (const f of files) {
      const to = path.join(dir, safeName(f.name, taken));
      if (typeof f.id === 'string') {
        const from = outgoing.pathOf(f.id);
        if (!from) continue;
        await fs.promises.cp(from, to, { recursive: true });
      } else if (f.bytes instanceof Uint8Array) await fs.promises.writeFile(to, f.bytes, { flag: 'wx' });
      else continue;
      made.push(to);
    }
    if (!made.length) {
      dropTemp(dir);
      return [];
    }
    if (!zip) return made;
    const out = path.join(dir, safeName('Kaolu Files.zip', taken));
    await zipLib.createZip(out, made);
    return [out];
  }

  // ---- Channels --------------------------------------------------------------------------------
  const handle = (channel, fn) =>
    ipcMain.handle(channel, async (_event, payload) => {
      try {
        return await fn(payload);
      } catch (err) {
        return { ok: false, error: String((err && err.code) || 'failed').slice(0, 60) };
      }
    });
  handle('kaona:sharing-state', () => state());
  handle('kaona:open-tool-take', () => {
    const asked = waiting;
    waiting = null;
    return asked;
  });
  handle('kaona:handed-read', async (id) => {
    const file = handed.pathOf(String(id || ''));
    if (!file) return { ok: false, error: 'not-allowed' };
    const st = await fs.promises.stat(file);
    if (st.size > MAX_READ_BYTES) return { ok: false, error: 'too-large' };
    return { ok: true, name: path.basename(file), bytes: new Uint8Array(await fs.promises.readFile(file)) };
  });

  handle('kaona:shelf-toggle', () => shelf.toggle());
  handle('kaona:shelf-look', (look) => shelf.setLook(look));
  handle('kaona:shelf-drag', (on) => (on ? shelf.open({ drag: true }) : shelf.dragEnded()));
  handle('kaona:shelf-add', async (paths) => {
    shelfFiles.add(await allowed(paths));
    shelf.open();
  });
  async function allowed(paths) {
    const out = [];
    for (const p of Array.isArray(paths) ? paths.slice(0, 200) : []) {
      const real = await deps.resolveLibraryPath(p);
      if (real) out.push(real);
    }
    return out;
  }
  // Files dragged out of the Files page, to the shelf or to another app.
  ipcMain.handle('kaona:files-drag', async (event, paths) => {
    const files = await allowed(paths);
    if (files.length) event.sender.startDrag({ file: files[0], files, icon: await dragIcon(files[0]) });
  });

  handle('kaona:send-pick', async (kind) => {
    const pick = await dialog.showOpenDialog(win(), { properties: kind === 'folder' ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'] });
    if (!pick.canceled) outgoing.add(pick.filePaths);
  });
  handle('kaona:send-dropped', (paths) => outgoing.add(paths));
  handle('kaona:send-library', async (paths) => sendPaths(await allowed(paths)));
  handle('kaona:send-shelf', () => outgoing.add(shelfFiles.paths()));
  handle('kaona:send-remove', (id) => outgoing.remove(String(id || '')));
  handle('kaona:send-clear', () => outgoing.clear());
  handle('kaona:send-read', async (id) => {
    const file = outgoing.pathOf(String(id || ''));
    if (!file) return { ok: false, error: 'not-allowed' };
    const st = await fs.promises.stat(file);
    if (!st.isFile()) return { ok: false, error: 'folder' };
    if (st.size > MAX_READ_BYTES) return { ok: false, error: 'too-large' };
    return { ok: true, name: path.basename(file), bytes: new Uint8Array(await fs.promises.readFile(file)) };
  });

  handle('kaona:link-start', () => startLink());
  handle('kaona:link-stop', () => stopLink());
  handle('kaona:link-copy', () => {
    const now = wifi.status();
    if (now.active) deps.clipboard.writeText(now.url);
    return { ok: now.active };
  });

  handle('kaona:cloud-list', () => listClouds());
  handle('kaona:cloud-add', async () => {
    const pick = await dialog.showOpenDialog(win(), { properties: ['openDirectory', 'createDirectory'] });
    const dir = !pick.canceled && pick.filePaths[0];
    if (dir && !deps.isProtected(dir)) fs.writeFileSync(addedFile(), JSON.stringify([...new Set([...readAdded(), dir])]));
    return listClouds();
  });
  handle('kaona:cloud-copy', async (id) => {
    const cloud = clouds[id];
    const paths = outgoing.paths();
    if (!cloud || !paths.length) return { ok: false, error: 'nothing-to-send' };
    copied.set(cloud.path, await copyInto(cloud.path, paths));
    return { ok: true };
  });
  handle('kaona:cloud-show', (id) => {
    const made = clouds[id] && copied.get(clouds[id].path);
    if (made && made[0]) shell.showItemInFolder(made[0]);
  });

  handle('kaona:share-ready', async (payload) => {
    const files = await prepare(Array.isArray(payload && payload.files) ? payload.files.slice(0, 200) : [], Boolean(payload && payload.zip));
    if (!files.length) return { ok: false, error: 'nothing-to-send' };
    if (process.platform === 'darwin' && deps.ShareMenu) {
      new deps.ShareMenu({ filePaths: files }).popup({ window: win() });
      return { ok: true, way: 'system' };
    }
    // No share window here: the files wait on the shelf, ready to be dragged into the message.
    shelfFiles.add(files);
    shelf.open();
    return { ok: true, way: 'shelf' };
  });

  return {
    runMenuAction,
    outgoingPaths: () => outgoing.paths(),
    localeChanged: () => shelf.refresh(),
    stopLink,
    closeShelf: () => shelf.close(),
    shutdown() {
      stopLink();
      shelf.close();
      for (const dir of temps) {
        try {
          fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
        } catch {
          // still held: removed at the next start
        }
      }
      temps.clear();
    },
  };
}

/** Copies made to be shared and left by a crash. */
function sweepShares(tempRoot) {
  try {
    for (const entry of fs.readdirSync(tempRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith(TEMP_PREFIX)) fs.rmSync(path.join(tempRoot, entry.name), { recursive: true, force: true });
    }
  } catch {
    // in use: tried again at the next start
  }
}

module.exports = { registerSharing, sweepShares, safeName };
