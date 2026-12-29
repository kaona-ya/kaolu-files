// Electron glue of local network links, with fake ipcMain, dialogs and clipboard: a pasted link is read
// strictly, and nothing touches the network before the person says yes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import './helpers/loopback.mjs';

const require = createRequire(import.meta.url);
const { registerLan } = require('../electron/lan-main.cjs');
const link = require('../electron/lan/share-link.cjs');
const { LINK_ORIGIN, makeLocalLink, readLink } = require('../electron/lan-links.cjs');

// nothing here may go online: any request made through fetch is recorded and refused
const requests = [];
globalThis.fetch = async (url) => {
  requests.push(String(url));
  throw new Error('no request allowed');
};
test.afterEach(() => assert.deepEqual(requests, []));

function harness({ answers = [], opens = [] } = {}) {
  const handlers = new Map();
  const boxes = [];
  const events = [];
  let clip = '';
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-lanmain-'));
  // a window that is never shown: dialogs get it as parent, events are recorded
  const win = { isDestroyed: () => false, isMinimized: () => false, restore() {}, show() {}, focus() {}, webContents: { send: (_ch, ev) => events.push(ev) } };
  const deps = {
    app: { getPath: () => userData },
    ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) },
    dialog: {
      showMessageBox: async (_w, opts) => {
        boxes.push(opts || _w);
        return { response: answers.length ? answers.shift() : 0 };
      },
      showOpenDialog: async () => (opens.length ? { canceled: false, filePaths: [opens.shift()] } : { canceled: true, filePaths: [] }),
    },
    shell: { openPath: async () => '' },
    safeStorage: null,
    clipboard: { writeText: (t) => (clip = t), readText: () => clip, clear: () => (clip = '') },
    getMainWindow: () => win,
    isProtected: () => false,
  };
  const ctl = registerLan(deps);
  const call = (ch, payload) => handlers.get(ch)({}, payload);
  return { call, userData, boxes, events, ctl, clipboard: () => clip, setClipboard: (t) => (clip = t) };
}

const parts = (extra = {}) => ({ token: crypto.randomBytes(16), senderId: crypto.randomBytes(32), sha256: crypto.randomBytes(32), ...extra });

test('a link leads nowhere outside the local network, and a former online link is told apart', () => {
  assert.equal(new URL(LINK_ORIGIN).hostname.endsWith('.invalid'), true);
  const here = link.buildShareLink({ origin: LINK_ORIGIN, ...parts() });
  assert.equal(readLink(` ${here} `).link.token.length, 16);
  const online = link.buildShareLink({ base: `https://share.example.com/d/w${'A'.repeat(43)}`, ...parts() });
  assert.deepEqual(readLink(online), { error: 'online-link' });
  assert.deepEqual(readLink(online.split('#')[0]), { error: 'online-link' });
  for (const bad of ['', 'x', 'https://evil.example.net/d/x', `${here}&z=1`, here.split('#')[0], null]) assert.deepEqual(readLink(bad), { error: 'bad-link' }, String(bad));
});

test('receiving a link: refused when foreign, asked before any connection', async () => {
  const h = harness({ answers: [0] });
  try {
    assert.deepEqual(await h.call('kaona:lan-link-receive', { url: 'https://evil.example.net/d/x' }), { ok: false, error: 'bad-link' });
    const online = link.buildShareLink({ base: `https://share.example.com/d/w${'A'.repeat(43)}`, ...parts() });
    assert.deepEqual(await h.call('kaona:lan-link-receive', { url: online }), { ok: false, error: 'online-link' });
    assert.equal(h.boxes.length, 0, 'these ask nothing');
    const url = link.buildShareLink({ origin: LINK_ORIGIN, ...parts({ addresses: [{ host: '192.0.2.10', port: 40000 }] }) });
    assert.deepEqual(await h.call('kaona:lan-link-receive', { url }), { ok: false, error: 'canceled' });
    assert.equal(h.boxes.length, 1, 'one question, answered no: nothing else happened');
  } finally {
    await h.ctl.shutdown();
  }
});

test('a refused type or a missing file is never shared', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-lanlink-'));
  const node = { id: crypto.randomBytes(32), openShare: async () => assert.fail('nothing may be shared') };
  fs.writeFileSync(path.join(dir, 'tool.exe'), 'MZ');
  assert.deepEqual(await makeLocalLink(path.join(dir, 'tool.exe'), { node }), { ok: false, error: 'type_refused' });
  assert.deepEqual(await makeLocalLink(path.join(dir, 'absent.pdf'), { node }), { ok: false, error: 'not_found' });
});

test('what an earlier version kept on this computer is left as it is', async () => {
  const h = harness();
  const dir = path.join(h.userData, 'kaona-lan');
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['share-install.json', 'share-uploads.json']) fs.writeFileSync(path.join(dir, name), '{"kept":true}');
  try {
    assert.equal((await h.call('kaona:lan-status')).ok, true);
  } finally {
    await h.ctl.shutdown();
  }
  for (const name of ['share-install.json', 'share-uploads.json']) assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), '{"kept":true}');
});

test('the pairing link copied by the app leaves the clipboard when the window ends', async () => {
  const h = harness();
  try {
    assert.deepEqual(await h.call('kaona:lan-pair-copy', {}), { ok: false }, 'nothing to copy without a window');
  } finally {
    await h.ctl.shutdown();
  }
});

test(
  'a link made on one app is fetched by another through the real handlers, with one question per step',
  async () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-lanlink-'));
    const src = path.join(work, 'notes.txt');
    fs.writeFileSync(src, crypto.randomBytes(300 * 1024));
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-lanlink-dest-'));
    const A = harness({ opens: [src] });
    // B: yes to the link, yes to the file, then the folder
    const B = harness({ answers: [1, 1], opens: [dest] });
    try {
      const made = await A.call('kaona:lan-share-create', { withAddress: true });
      assert.equal(made.ok, true, JSON.stringify(made));
      assert.ok(made.url.startsWith(`${LINK_ORIGIN}/d/`));
      const st = await A.call('kaona:lan-status');
      assert.equal(st.shares.length, 1);
      assert.ok(st.listening.length > 0);
      for (const at of st.listening) assert.match(at, /^127\.0\.0\.1:\d+$/);

      const got = await B.call('kaona:lan-link-receive', { url: made.url });
      assert.deepEqual(got, { ok: true, destDir: dest });
      assert.equal(B.boxes.length, 2, 'the link question, then the file question: never twice');
      assert.match(B.boxes[1].message, /notes\.txt/);
      assert.deepEqual(fs.readFileSync(path.join(dest, 'notes.txt')), fs.readFileSync(src));

      // the sender stops answering once the share is closed
      await A.call('kaona:lan-share-close', { key: st.shares[0].key });
      assert.equal((await A.call('kaona:lan-status')).shares.length, 0);

      const C = harness({ answers: [1] });
      assert.deepEqual(await C.call('kaona:lan-link-receive', { url: made.url }), { ok: false, error: 'not_found' }, 'a closed share is not looked for anywhere else');
      await C.ctl.shutdown();
    } finally {
      await A.ctl.shutdown();
      await B.ctl.shutdown();
    }
  }
);

test(
  'the pairing link copied by the app is removed from the clipboard when pairing is cancelled',
  async () => {
    const h = harness();
    try {
      const started = await h.call('kaona:lan-pair-start', { mode: 'qr' });
      assert.ok(started, 'a pairing window opens');
      assert.deepEqual(await h.call('kaona:lan-pair-copy', {}), { ok: true });
      const copied = h.clipboard();
      assert.ok(copied.length > 20, 'the pairing link is on the clipboard');
      await h.call('kaona:lan-pair-cancel', {});
      assert.equal(h.clipboard(), '', 'and gone once the window ends');

      // something the person copied afterwards is left alone
      await h.call('kaona:lan-pair-start', { mode: 'qr' });
      await h.call('kaona:lan-pair-copy', {});
      h.setClipboard('something else');
      await h.call('kaona:lan-pair-cancel', {});
      assert.equal(h.clipboard(), 'something else');
    } finally {
      await h.ctl.shutdown();
    }
  }
);

test('a link that finds nothing says it may have been used or have expired', () => {
  const texts = fs.readFileSync(new URL('../src/components/LanTransferModal.tsx', import.meta.url), 'utf8').match(/not_found: .*/g);
  assert.equal(texts.length, 2);
  assert.match(texts[0], /déjà servi ou a expiré/);
  assert.match(texts[1], /already used or has expired/);
});
