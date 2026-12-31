'use strict';

// Electron glue for kaona-lan/1 (phase 1, desktop). Everything a person decides goes
// through NATIVE dialogs owned by the main process (pairing code, consent sheet, destination
// folder): the renderer can ask to start things, never to accept a pairing or an offer.
//
// Nothing runs at startup: the node is created on the first IPC call,
// listens only while "Be visible", a pairing window or a share link is open (private addresses,
// random port), and the mDNS announcement stops by itself (10 minutes, or the share's end).
//
// Share links work on the local network only (lan-links.cjs), while this app stays open. Opening a
// pasted link asks first, before any connection.

const { appName: APP_NAME } = require('./brand.json');
const fs = require('fs');
const path = require('path');
const { LanNode } = require('./lan/node.cjs');
const { loadIdentity, PeerStore } = require('./lan/store.cjs');
const { deviceIdShort } = require('./lan/x509.cjs');
const { parseAddress } = require('./lan/pairing.cjs');
const { displaySafe } = require('./lan/paths.cjs');
const mdns = require('./lan/mdns.cjs');
const lanInterfaces = require('./lan/interfaces.cjs');
const shareLink = require('./lan/share-link.cjs');
const { nativeString, countedString, nativeLocale } = require('./native-strings.cjs');
const { makeLocalLink, readLink, linkAddresses } = require('./lan-links.cjs');

const PLATFORM = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform] || 'unknown';
/** Noms de plateformes : ceux à traduire portent une clé de native-strings.cjs. */
const PLATFORM_NAME = { macos: 'Mac', ios: 'iPhone / iPad', android: 'Android' };
const PLATFORM_KEY = { windows: 'devicePc', linux: 'deviceLinux' };
const VISIBLE_MS = 10 * 60 * 1000;

function formatBytes(n, locale) {
  const french = locale === 'fr';
  if (n < 1024) return `${n} ${french ? 'o' : 'B'}`;
  const units = french ? ['Ko', 'Mo', 'Go', 'To'] : ['KB', 'MB', 'GB', 'TB'];
  let v = n;
  let i = -1;
  do {
    v /= 1024;
    i += 1;
  } while (v >= 1024 && i < units.length - 1);
  const digits = v < 10 ? 1 : 0;
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }).format(v)} ${units[i]}`;
}

const groupCode = (code) => code.replace(/(\d{3})(?=\d)/g, '$1 ');

/**
 * deps: { app, ipcMain, dialog, shell, safeStorage, clipboard?, getMainWindow, isProtected(dir) }
 * Returns { shutdown() } for before-quit.
 */
function registerLan({ app, ipcMain, dialog, shell, safeStorage, clipboard, getMainWindow, isProtected, getLocale = () => 'fr', outgoing = () => [] }) {
  // La langue de la fenêtre, lue à chaque boîte.
  const locale = () => nativeLocale(getLocale());
  const say = (key, vars) => nativeString(locale(), key, vars);
  const platformName = (platform, fallback) =>
    PLATFORM_NAME[platform] || (PLATFORM_KEY[platform] ? say(PLATFORM_KEY[platform]) : say(fallback));
  let node = null;
  let shareAdvertiser = null;
  let shareAdvertisedTags = '';
  let shareTimer = null;
  let copiedPairUri = null;
  let pairUri = null; // the link of the open QR pairing window
  let nodePromise = null;
  let advertiser = null;
  let visibleUntil = null;
  let visibleTimer = null;
  const receivedDirs = new Set();
  let sending = 0;

  const win = () => {
    const w = getMainWindow();
    return w && !w.isDestroyed() ? w : null;
  };
  const emit = (payload) => {
    const w = win();
    if (w) w.webContents.send('kaona:lan-event', payload);
  };
  const front = () => {
    const w = win();
    if (w) {
      if (w.isMinimized()) w.restore();
      w.show();
      w.focus();
    }
    return w;
  };
  const box = (opts) => {
    const w = front();
    return w ? dialog.showMessageBox(w, opts) : dialog.showMessageBox(opts);
  };

  async function secretStore() {
    let available = false;
    try {
      available = Boolean(safeStorage && (await safeStorage.isAsyncEncryptionAvailable()));
    } catch {
      available = false;
    }
    return {
      available,
      protect: (text) => safeStorage.encryptStringAsync(text),
      unprotect: async (buf) => (await safeStorage.decryptStringAsync(buf)).result,
    };
  }

  function getNode() {
    if (node) return Promise.resolve(node);
    if (!nodePromise) {
      nodePromise = (async () => {
        const dir = path.join(app.getPath('userData'), 'kaona-lan');
        const identity = await loadIdentity(path.join(dir, 'identity.json'), await secretStore());
        const peers = new PeerStore(path.join(dir, 'peers.json'));
        node = new LanNode({
          identity,
          peers,
          // no host name on the wire: whoever connects during a pairing window would learn it,
          // and the peer never uses it anyway (the nickname is chosen locally)
          deviceName: APP_NAME,
          platform: PLATFORM,
          hooks: { confirmPairing, consentOffer, isProtected },
        });
        node.on('peers-changed', () => emit({ kind: 'status' }));
        node.on('pairing-changed', () => {
          emit({ kind: 'status' });
          // a pairing that ended (done, cancelled or expired) no longer needs the port, nor its
          // link in the clipboard
          if (!node.pairingOpen()) {
            clearCopiedPairUri();
            maybeStopListening();
          }
        });
        node.on('receive-progress', (p) => emit({ kind: 'receive-progress', doneBytes: p.doneBytes, totalBytes: p.totalBytes }));
        node.on('received', (r) => {
          if (r.destDir) receivedDirs.add(r.destDir);
          emit({ kind: 'received', files: r.files ? r.files.length : 0, destDir: r.destDir || null, error: r.error || r.reason || null, accepted: Boolean(r.accepted) });
          maybeStopListening();
        });
        node.on('shares-changed', () => {
          refreshShares();
          emit({ kind: 'status' });
        });
        node.on('share-fetched', () => emit({ kind: 'share-fetched' }));
        node.on('error', () => {});
        return node;
      })();
    }
    return nodePromise;
  }

  // ---- human decisions (native dialogs) --------------------------------------------------------
  async function confirmPairing(req) {
    // the platform is what the peer claims, shown for context only: the code is the check
    const named = `${say('announcedType', { type: platformName(req.platform, 'unknownDevice') })}\n`;
    const how =
      say(req.mode === 'code' ? 'compareCode' : 'sameCode');
    const r = await box({
      type: 'question',
      buttons: [say('refuse'), say('pair')],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      title: APP_NAME,
      message: say('pairQuestion', { id: req.peerShortId }),
      detail: `${named}\n${say('code', { code: groupCode(req.code) })}\n\n${how}\n\n${say('pairedNote')}`,
    });
    if (r.response !== 1) return { accept: false };
    // LAN: the name shown later is chosen here, never the one the peer sent
    return { accept: true, nickname: `${platformName(req.platform, 'device')} ${req.peerShortId}` };
  }

  async function consentOffer(s) {
    const parts = [s.files ? countedString(locale(), 'files', s.files) : null, s.dirs ? countedString(locale(), 'folders', s.dirs) : null].filter(Boolean);
    const what = parts.length > 1 ? say('and', { a: parts[0], b: parts[1] }) : parts[0] || '';
    const more = s.count > s.names.length ? `\n${say('more', { count: s.count - s.names.length })}` : '';
    const r = await box({
      type: 'question',
      buttons: [say('refuse'), say('chooseAccept')],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      title: APP_NAME,
      message: say('offer', { name: s.peer.nickname, what, size: formatBytes(s.totalBytes, locale()) }),
      detail: `${s.names.join('\n')}${more}\n\n${say('offerNote', { id: s.peer.shortId })}`,
    });
    if (r.response !== 1) return { accept: false };
    const w = front();
    const pick = await (w ? dialog.showOpenDialog(w, pickOpts()) : dialog.showOpenDialog(pickOpts()));
    if (pick.canceled || !pick.filePaths || !pick.filePaths[0]) return { accept: false };
    return { accept: true, destDir: pick.filePaths[0] };
  }
  const pickOpts = () => ({
    title: say('receiveFolder'),
    defaultPath: app.getPath('downloads'),
    properties: ['openDirectory', 'createDirectory'],
    buttonLabel: say('receiveHere'),
  });

  // ---- visibility (listening + mDNS) -----------------------------------------------------------
  async function ensureListening() {
    const n = await getNode();
    if (n.addresses.length) return n;
    const targets = lanInterfaces.listListenAddresses();
    if (!targets.length) throw Object.assign(new Error('no-lan'), { code: 'no-lan' });
    await n.listen(targets.map((t) => t.ip));
    return n;
  }

  function maybeStopListening() {
    if (!node || visibleUntil || node.pairingOpen() || node.receivingFrom.size || node.activeShares().length) return;
    node.stopListening().catch(() => {});
    emit({ kind: 'status' });
  }

  function stopVisible(reason) {
    if (advertiser) advertiser.stop(reason);
    advertiser = null;
    visibleUntil = null;
    clearTimeout(visibleTimer);
    visibleTimer = null;
    maybeStopListening();
    emit({ kind: 'status', visibleEnded: reason || 'stopped' });
  }

  async function startVisible() {
    const n = await ensureListening();
    if (advertiser) return;
    // each interface with its own netmask: the responder answers only its own link
    const nets = lanInterfaces.listPrivateLanInterfaces();
    const ips = [...new Set(n.addresses.map((a) => a.host))].map((ip) => ({ ip, netmask: (nets.find((x) => x.ip === ip) || {}).netmask }));
    advertiser = new mdns.Advertiser({ ips, port: n.addresses[0].port, maxMs: VISIBLE_MS, onStop: () => {} });
    await advertiser.start();
    visibleUntil = Date.now() + VISIBLE_MS;
    visibleTimer = setTimeout(() => stopVisible('timeout'), VISIBLE_MS);
    if (visibleTimer.unref) visibleTimer.unref();
  }

  /** Visible again for the whole time, as long as the Send page is open. */
  async function renewVisible() {
    if (visibleUntil && visibleUntil - Date.now() > VISIBLE_MS / 2) return;
    if (advertiser) advertiser.stop('renewed');
    advertiser = null;
    clearTimeout(visibleTimer);
    await startVisible();
  }

  // ---- Send page: who can see this computer ----------------------------------------------------
  // "all": a new device may also ask to pair; both people still compare the code in a system dialog.
  let codeWindowEnds = 0;
  async function nearby({ open, who }) {
    const mine = node && node.pairingOpen() && codeWindowEnds > Date.now();
    if (!open || who !== 'all') {
      if (mine) node.closePairing();
      codeWindowEnds = 0;
    }
    if (who === 'off') {
      if (visibleUntil) stopVisible('stopped');
      return;
    }
    if (!open) return; // still visible until the ten minutes are over
    await renewVisible();
    if (who === 'all' && !node.pairingOpen() && codeWindowEnds <= Date.now()) codeWindowEnds = node.openPairing('code').expiresAt;
  }

  /** Devices that answer now: the paired ones by their key, the others by address only. */
  async function around() {
    const n = await getNode();
    const ips = lanInterfaces.listListenAddresses().map((t) => t.ip);
    if (!ips.length) return { ok: false, error: 'no-lan' };
    const own = new Set(n.addresses.map((a) => `${a.host}:${a.port}`));
    const found = (await mdns.browse({ ips, ms: 1800 })).filter((a) => !own.has(`${a.host}:${a.port}`)).slice(0, 24);
    const known = new Set();
    const near = [];
    await Promise.all(
      n.peers.list().flatMap((p) =>
        found.map(async (a) => {
          if (!(await n.ping(p.id, [a]))) return;
          known.add(a);
          if (!near.some((x) => x.id === p.id)) near.push({ id: p.id, address: `${a.host}:${a.port}` });
        })
      )
    );
    return { ok: true, near, others: found.filter((a) => !known.has(a)).map((a) => `${a.host}:${a.port}`) };
  }

  // ---- share links: the sender ---------------------------------------------------------------
  function stopShareAdvert() {
    if (shareAdvertiser) shareAdvertiser.stop('share-ended');
    shareAdvertiser = null;
    shareAdvertisedTags = '';
  }

  /** Keeps the port and the mDNS record (one tag per open share) while shares are open. */
  function refreshShares() {
    if (!node) return;
    const shares = node.activeShares();
    if (!shares.length) {
      clearInterval(shareTimer);
      shareTimer = null;
      stopShareAdvert();
      maybeStopListening();
      return;
    }
    if (!shareTimer) {
      // expiry is checked as time passes, not only when someone asks
      shareTimer = setInterval(() => {
        refreshShares();
        emit({ kind: 'status' });
      }, 30 * 1000);
      if (shareTimer.unref) shareTimer.unref();
    }
    const newest = shares.slice().sort((a, b) => b.expiresAt - a.expiresAt).slice(0, 16);
    const tags = newest.map((sh) => shareLink.discoveryTag(sh.token));
    const key = tags.slice().sort().join(',');
    if (key === shareAdvertisedTags || !node.addresses.length) return;
    stopShareAdvert();
    const nets = lanInterfaces.listPrivateLanInterfaces();
    const ips = [...new Set(node.addresses.map((a) => a.host))].map((ip) => ({ ip, netmask: (nets.find((x) => x.ip === ip) || {}).netmask }));
    shareAdvertiser = new mdns.Advertiser({ ips, port: node.addresses[0].port, tags, maxMs: Math.max(1000, newest[0].expiresAt - Date.now()) });
    shareAdvertisedTags = key;
    shareAdvertiser.start().catch(() => {});
  }

  // ---- share links: the receiver -------------------------------------------------------------
  /** Name and size shown, then the folder: { accept, destDir }. */
  async function confirmLinkFile({ name, size }) {
    const r = await box({
      type: 'question',
      buttons: [say('refuse'), say('chooseFolder')],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      title: APP_NAME,
      message: say('linkQuestion', { name: displaySafe(name, 120), size: formatBytes(size, locale()) }),
      detail: say('linkNote'),
    });
    if (r.response !== 1) return { accept: false };
    const w = front();
    const pick = await (w ? dialog.showOpenDialog(w, pickOpts()) : dialog.showOpenDialog(pickOpts()));
    if (pick.canceled || !pick.filePaths || !pick.filePaths[0]) return { accept: false };
    if (isProtected(pick.filePaths[0])) return { accept: false };
    return { accept: true, destDir: pick.filePaths[0] };
  }

  function clearCopiedPairUri() {
    if (!copiedPairUri || !clipboard) return;
    try {
      if (clipboard.readText() === copiedPairUri) clipboard.clear();
    } catch {
      // nothing to clear
    }
    copiedPairUri = null;
  }

  async function status() {
    const n = await getNode();
    const info = n.info();
    return {
      ok: true,
      device: { idText: info.idText, shortId: info.shortId, persistent: info.persistent, unreadable: Boolean(n.identity.unreadable), name: n.deviceName },
      listening: info.listening.map((a) => `${a.host}:${a.port}`),
      visibleUntil,
      pairing: info.pairing,
      shares: n.listShares().map((sh) => ({ key: sh.key, name: displaySafe(sh.name, 120), size: sh.size, expiresAt: sh.expiresAt, remaining: sh.remaining, single: sh.single, fetched: sh.fetches.length })),
      peers: n.peers.list().map((p) => ({
        id: p.id,
        nickname: p.nickname,
        platform: p.platform,
        pairedAt: p.pairedAt,
        shortId: deviceIdShort(Buffer.from(p.id, 'hex')),
        autoAccept: p.autoAccept,
      })),
    };
  }

  const fail = (err) => ({ ok: false, error: String((err && (err.code || err.message)) || err).slice(0, 80) });
  const handle = (channel, fn) =>
    ipcMain.handle(channel, async (_event, payload = {}) => {
      try {
        return await fn(payload && typeof payload === 'object' ? payload : {});
      } catch (err) {
        return fail(err);
      }
    });

  handle('kaona:lan-status', () => status());

  handle('kaona:lan-visible', async ({ on }) => {
    if (on) await startVisible();
    else stopVisible('stopped');
    return status();
  });

  handle('kaona:lan-nearby', async ({ open, who }) => {
    await nearby({ open: open === true, who: ['pair', 'all'].includes(who) ? who : 'off' });
    return status();
  });

  handle('kaona:lan-around', () => around());

  handle('kaona:lan-pair-start', async ({ mode }) => {
    const n = await ensureListening();
    const w = n.openPairing(mode === 'code' ? 'code' : 'qr');
    pairUri = w.uri || null;
    setTimeout(() => {
      if (!n.pairingOpen()) maybeStopListening();
    }, w.expiresAt - Date.now() + 500).unref?.();
    return { ok: true, mode: w.mode, uri: w.uri || null, expiresAt: w.expiresAt, addresses: n.addresses.map((a) => `${a.host}:${a.port}`) };
  });

  handle('kaona:lan-pair-cancel', async () => {
    const n = await getNode();
    n.closePairing();
    maybeStopListening();
    return status();
  });

  handle('kaona:lan-pair-uri', async ({ uri }) => {
    const n = await getNode();
    const peer = await n.pairFromUri(String(uri || '').trim());
    return { ok: true, peerId: peer.id };
  });

  handle('kaona:lan-pair-code', async ({ address }) => {
    const n = await getNode();
    const addr = parseAddress(String(address || '').trim());
    if (!addr) return { ok: false, error: 'bad-address' };
    const peer = await n.pairWithCode(addr);
    return { ok: true, peerId: peer.id };
  });

  handle('kaona:lan-discover', async () => {
    const ips = lanInterfaces.listListenAddresses().map((t) => t.ip);
    if (!ips.length) return { ok: false, error: 'no-lan' };
    const found = await mdns.browse({ ips, ms: 2500 });
    return { ok: true, addresses: found.map((a) => `${a.host}:${a.port}`) };
  });

  handle('kaona:lan-send', async ({ peerId, kind, address, items }) => {
    const n = await getNode();
    const peer = n.peers.get(String(peerId || ''));
    if (!peer) return { ok: false, error: 'not-paired' };
    const w = items === true ? null : front();
    const opts = {
      title: say('sendTo', { name: peer.nickname }),
      properties: kind === 'folder' ? ['openDirectory'] : ['openFile', 'multiSelections'],
      buttonLabel: say('send'),
    };
    // the list of the Send page, or a picker
    const pick = items === true ? { filePaths: outgoing() } : await (w ? dialog.showOpenDialog(w, opts) : dialog.showOpenDialog(opts));
    if (pick.canceled || !pick.filePaths || !pick.filePaths.length) return { ok: false, error: items === true ? 'nothing-to-send' : 'canceled' };
    // candidate addresses: typed by the person, last known, then mDNS. None is trusted: the
    // peer's key decides.
    const candidates = [];
    const typed = parseAddress(String(address || '').trim());
    if (typed) candidates.push(typed);
    const last = peer.lastAddress && parseAddress(peer.lastAddress);
    if (last) candidates.push(last);
    const ips = lanInterfaces.listListenAddresses().map((t) => t.ip);
    if (ips.length) candidates.push(...(await mdns.browse({ ips, ms: 2000 })));
    const seen = new Set();
    const unique = candidates.filter((c) => {
      const k = `${c.host}:${c.port}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (!unique.length) return { ok: false, error: 'peer-not-found' };
    sending += 1;
    try {
      const r = await n.send(peer.id, unique, pick.filePaths, {
        onProgress: (p) => emit({ kind: 'send-progress', peerId: peer.id, doneBytes: p.doneBytes, totalBytes: p.totalBytes }),
      });
      return { ok: true, accepted: r.accepted, rejected: r.rejected || null, sent: r.sent.length, skipped: r.skipped.length };
    } finally {
      sending -= 1;
    }
  });

  // The pairing link is copied by the main process, which removes it from the clipboard once the
  // pairing window ends.
  handle('kaona:lan-pair-copy', async () => {
    const n = await getNode();
    const uri = n.pairingOpen() && n.pairingWindow && n.pairingWindow.mode === 'qr' ? pairUri : null;
    if (!uri || !clipboard) return { ok: false };
    clipboard.writeText(uri);
    copiedPairUri = uri;
    return { ok: true };
  });

  handle('kaona:lan-share-create', async ({ single, withAddress }) => {
    const w = front();
    const opts = { title: say('shareTitle'), properties: ['openFile'], buttonLabel: say('createLink') };
    const pick = await (w ? dialog.showOpenDialog(w, opts) : dialog.showOpenDialog(opts));
    if (pick.canceled || !pick.filePaths || !pick.filePaths[0]) return { ok: false, error: 'canceled' };
    const n = await ensureListening();
    const res = await makeLocalLink(pick.filePaths[0], {
      node: n,
      single: single === true,
      // only when the person asks: for networks where discovery is blocked
      addresses: withAddress === true ? n.addresses : [],
    });
    refreshShares();
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, url: res.url, directExpiresAt: res.direct.expiresAt };
  });

  handle('kaona:lan-share-close', async ({ key }) => {
    const n = await getNode();
    n.closeShare(String(key || ''));
    refreshShares();
    return status();
  });

  handle('kaona:lan-link-receive', async ({ url }) => {
    const { link: parsed, error } = readLink(url);
    if (!parsed) return { ok: false, error };
    // the link comes from someone else: nothing is looked up on the network before a yes
    const ask = await box({
      type: 'question',
      buttons: [say('cancel'), say('fetch')],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      title: APP_NAME,
      message: say('fetchQuestion'),
      detail:
        say('fetchNote'),
    });
    if (ask.response !== 1) return { ok: false, error: 'canceled' };

    const listen = lanInterfaces.listListenAddresses();
    const locals = listen.map((t) => ({ ip: t.ip, netmask: t.netmask }));
    if (!locals.length) return { ok: false, error: 'no-lan' };
    const where = await linkAddresses(parsed, { locals, browse: ({ tag }) => mdns.browse({ ips: locals.map((l) => l.ip), ms: 2500, tag }) });
    if (!where.length) return { ok: false, error: 'not_found' };
    const n = await getNode();
    let answer = null;
    const confirm = async (req) => {
      answer = await confirmLinkFile(req);
      return answer;
    };
    try {
      const got = await n.fetchShare(parsed, where, {
        locals,
        confirm,
        onProgress: (p) => emit({ kind: 'receive-progress', doneBytes: p.doneBytes, totalBytes: p.totalBytes }),
      });
      const destDir = path.dirname(got.file);
      receivedDirs.add(destDir);
      emit({ kind: 'received', files: 1, destDir, error: null, accepted: true });
      return { ok: true, destDir };
    } catch (err) {
      const code = err && err.code;
      if (code === 'link-hash-mismatch' || code === 'type-refused') return { ok: false, error: code };
      if (answer && answer.accept !== true) return { ok: false, error: 'canceled' };
      return { ok: false, error: answer ? 'interrupted' : 'not_found' };
    }
  });

  handle('kaona:lan-rename', async ({ peerId, nickname }) => {
    const n = await getNode();
    const name = displaySafe(String(nickname || '').trim(), 60);
    if (!name || !n.peers.update(String(peerId || ''), { nickname: name })) return { ok: false, error: 'not-found' };
    return status();
  });

  handle('kaona:lan-revoke', async ({ peerId }) => {
    const n = await getNode();
    const peer = n.peers.get(String(peerId || ''));
    if (!peer) return { ok: false, error: 'not-found' };
    const r = await box({
      type: 'warning',
      buttons: [say('cancel'), say('revoke')],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      title: APP_NAME,
      message: say('revokeQuestion', { name: peer.nickname }),
      detail: say('revokeNote'),
    });
    if (r.response !== 1) return status();
    n.revoke(peer.id);
    return status();
  });

  handle('kaona:lan-auto-accept', async ({ peerId, enabled }) => {
    const n = await getNode();
    const peer = n.peers.get(String(peerId || ''));
    if (!peer) return { ok: false, error: 'not-found' };
    if (!enabled) {
      n.peers.update(peer.id, { autoAccept: { enabled: false, dir: null } });
      return status();
    }
    const w = front();
    const pick = await (w ? dialog.showOpenDialog(w, pickOpts()) : dialog.showOpenDialog(pickOpts()));
    if (pick.canceled || !pick.filePaths || !pick.filePaths[0]) return status();
    const dir = pick.filePaths[0];
    if (isProtected(dir)) return { ok: false, error: 'protected' };
    const r = await box({
      type: 'warning',
      buttons: [say('cancel'), say('autoAccept')],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      title: APP_NAME,
      message: say('autoQuestion', { name: peer.nickname }),
      detail: say('autoNote', { dir }),
    });
    if (r.response === 1) n.peers.update(peer.id, { autoAccept: { enabled: true, dir } });
    return status();
  });

  handle('kaona:lan-open-received', async ({ destDir }) => {
    // only a folder this session actually received into
    if (typeof destDir !== 'string' || !receivedDirs.has(destDir)) return { ok: false };
    await shell.openPath(destDir);
    return { ok: true };
  });

  return {
    async shutdown() {
      stopVisible('quit');
      clearInterval(shareTimer);
      stopShareAdvert();
      clearCopiedPairUri();
      if (node) await node.close().catch(() => {});
    },
    get busy() {
      return sending > 0;
    },
  };
}

module.exports = { registerLan, formatBytes };
