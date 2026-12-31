'use strict';

// The Drop Shelf: a small window above the others where files wait. Its page has its own preload
// and its own channels: it can read the list, change it and start a drag, nothing else.

const path = require('node:path');

const WIDTH = 296; // the panel is 264 wide, the rest is the room of its shadow
const FOLDED = 222;
const HEAD = 44;
const ROW = 48;
const FOOT = 58;
const EDGE = 16;
const MAX_ROWS = 6;

/** Size of the window for what it shows. */
function shelfSize({ count, folded }) {
  if (folded) return { width: FOLDED, height: HEAD + 2 * EDGE };
  const body = count ? Math.min(count, MAX_ROWS) * ROW + 8 + FOOT : 132;
  return { width: WIDTH, height: HEAD + body + 2 * EDGE };
}

/** Keeps the top right corner where it was, inside the screen. */
function placeShelf(size, area, from) {
  const right = from ? from.x + from.width : area.x + area.width - 24;
  const top = from ? from.y : area.y + Math.round(area.height * 0.2);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  return { ...size, x: clamp(right - size.width, area.x, area.x + area.width - size.width), y: clamp(top, area.y, area.y + area.height - size.height) };
}

const LOOK_KEY = /^--ku-[a-z0-9-]{1,30}$/;
const LOOK_VALUE = /^[#\w\s(),.%/+-]{1,120}$/;
/** Colours of the current theme, sent by the main window; anything else is left out. */
function cleanLook(look) {
  const out = {};
  for (const [key, value] of Object.entries(look && typeof look === 'object' ? look : {}).slice(0, 40)) {
    if (LOOK_KEY.test(key) && typeof value === 'string' && LOOK_VALUE.test(value) && !/url|var|expression/i.test(value)) out[key] = value;
  }
  return out;
}

/**
 * deps: { BrowserWindow, screen, tray (FileTray), secureWebPreferences, dragIcon(path) => Promise<NativeImage>,
 *         texts() => { locale, dir, words }, onSend(), onState(state) }
 */
function createDropShelf({ BrowserWindow, screen, tray, secureWebPreferences, dragIcon, texts, onSend, onState = () => {} }) {
  let win = null;
  let folded = false;
  let look = {};
  let byDrag = false; // opened by a drag: it leaves again when nothing was put on it
  let last = null;
  const alive = () => Boolean(win && !win.isDestroyed());

  const summary = () => ({ open: alive() && win.isVisible(), folded, count: tray.list().length });
  const state = () => ({ files: tray.list(), folded, look, ...texts() });

  function fit() {
    const from = alive() ? win.getBounds() : last;
    const near = from ? { x: from.x + Math.round(from.width / 2), y: from.y } : screen.getCursorScreenPoint();
    return placeShelf(shelfSize({ count: tray.list().length, folded }), screen.getDisplayNearestPoint(near).workArea, from);
  }

  function refresh() {
    if (alive()) {
      win.setBounds(fit());
      win.webContents.send('shelf:state', state());
    }
    onState(summary());
  }

  function build() {
    win = new BrowserWindow({
      ...fit(),
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      title: 'Drop Shelf',
      hiddenInMissionControl: true,
      webPreferences: secureWebPreferences(path.join(__dirname, 'shelf', 'preload.cjs')),
    });
    win.setAlwaysOnTop(true, 'floating', 1);
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    // These channels exist for this window only.
    const { ipc } = win.webContents;
    const on = (channel, fn) => ipc.handle(channel, (event, ...args) => (event.senderFrame && !event.senderFrame.parent ? fn(...args) : null));
    on('shelf:get', () => state());
    on('shelf:add', (paths) => {
      byDrag = false;
      tray.add(Array.isArray(paths) ? paths.slice(0, 500) : []);
    });
    on('shelf:remove', (id) => tray.remove(String(id || '')));
    on('shelf:clear', () => tray.clear());
    on('shelf:fold', (value) => {
      folded = value === true;
      refresh();
    });
    on('shelf:close', () => close());
    on('shelf:send', () => onSend());
    on('shelf:drag', async (ids) => {
      const paths = tray.paths(Array.isArray(ids) ? ids.map(String) : undefined);
      if (!paths.length || !alive()) return;
      const icon = await dragIcon(paths[0]);
      if (alive()) win.webContents.startDrag({ file: paths[0], files: paths, icon });
    });
    win.on('moved', () => alive() && (last = win.getBounds()));
    win.on('closed', () => {
      win = null;
      byDrag = false;
      onState(summary());
    });
    return win.loadFile(path.join(__dirname, 'shelf', 'index.html')).then(
      () => {
        if (!alive()) return;
        win.showInactive();
        onState(summary());
      },
      () => {} // closed before it was ready
    );
  }

  /** Resolves when the shelf is on the screen. */
  function open({ drag = false } = {}) {
    if (alive()) {
      folded = false;
      if (!win.isVisible()) win.showInactive();
      return refresh();
    }
    byDrag = drag;
    folded = false;
    return build();
  }

  function close() {
    if (alive()) {
      last = win.getBounds();
      win.close();
    }
  }

  return {
    open,
    close,
    toggle: () => (alive() && win.isVisible() && !folded ? close() : open()),
    refresh,
    /** The drag that opened the shelf is over. */
    dragEnded: () => byDrag && !tray.list().length && close(),
    setLook(next) {
      look = cleanLook(next);
      refresh();
    },
    summary,
  };
}

module.exports = { createDropShelf, shelfSize, placeShelf, cleanLook };
