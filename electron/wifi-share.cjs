'use strict';

// One file for a phone or a computer without the app: a link with this computer's local address and
// a long random code, shown as a QR code. The file goes straight from this computer to the other
// device. The server listens on the local address only, answers only the same network, and closes as
// soon as no link is left.
//
// The link is plain HTTP: a browser does not accept a certificate made for a local address. The page
// that shows the code says to keep it for a network you trust.

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { normalizeIp, sameSubnet } = require('./lan/interfaces.cjs');

const LIMITS = Object.freeze({
  ttlMs: 25 * 60 * 1000,
  maxDownloads: 3,
  maxConnections: 16,
  maxPerDevice: 6,
  headersTimeoutMs: 10 * 1000,
  checkEveryMs: 1000,
  idleTimeoutMs: 2 * 60 * 1000,
  maxDownloadMs: 30 * 60 * 1000,
});

const sameFile = (st, entry) => st.isFile() && ['dev', 'ino', 'birthtimeNs', 'mtimeNs', 'size'].every((k) => st[k] === entry.stat[k]);

/** Opens the shared file and checks it is still the one chosen, as it was then: same place on the disk, dates and size. */
function openPinned(entry) {
  const noFollow = process.platform !== 'win32' && fs.constants.O_NOFOLLOW ? fs.constants.O_NOFOLLOW : 0;
  let fd = null;
  try {
    fd = fs.openSync(entry.realPath, fs.constants.O_RDONLY | noFollow);
    const st = fs.fstatSync(fd, { bigint: true });
    if (!sameFile(st, entry)) throw new Error('changed');
    return { fd, size: Number(st.size) };
  } catch {
    if (fd !== null) fs.closeSync(fd);
    return null;
  }
}

/**
 * deps: { interfaces: () => [{ ip, netmask }], onChange?, now?, limits? }
 * share(filePath, { name?, onEnd? }) resolves { ok, url, expiresAt } or { ok: false, error }.
 */
function createWifiShare({ interfaces, onChange = () => {}, now = Date.now, limits = {} }) {
  const L = { ...LIMITS, ...limits };
  let server = null;
  let host = null; // { ip, netmask }
  let port = 0;
  let current = null; // one link at a time
  let timer = null;
  let asked = 0; // the last share or stop asked for: an older one still starting gives up

  /** `gently` lets what is already written reach the other device. */
  function end(reason, gently = false) {
    const entry = current;
    current = null;
    clearTimeout(timer);
    timer = null;
    if (server) {
      const srv = server;
      server = null;
      srv.close();
      if (!gently) srv.closeAllConnections();
    }
    if (entry) {
      try {
        entry.onEnd(reason);
      } catch {
        // the caller's cleanup never breaks the server
      }
      onChange();
    }
  }

  const over = (entry) => entry.expiresAt <= now() || entry.downloads >= L.maxDownloads;

  function handle(req, res) {
    const fail = (code, text) => {
      if (!res.headersSent) res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Connection: 'close' });
      res.end(text);
    };
    req.resume();
    const from = normalizeIp(req.socket && req.socket.remoteAddress);
    if (!host || !sameSubnet(from, host.ip, host.netmask) || String(req.headers.host || '') !== `${host.ip}:${port}`) return fail(404, 'Not Found');
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405, 'Method Not Allowed');
    const entry = current;
    const token = (/^\/dl\/([0-9a-f]{32})(?:[/?]|$)/.exec(String(req.url || '')) || [])[1];
    if (!entry || !token || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(entry.token))) return fail(404, 'Not Found');
    if (over(entry)) {
      fail(410, 'Link expired');
      if (!entry.active) end('expired');
      return undefined;
    }
    // Downloads under way count too; one cut short gives its place back.
    if (req.method === 'GET' && entry.downloads + entry.active >= L.maxDownloads) return fail(429, 'Too Many Downloads');
    const opened = openPinned(entry);
    if (!opened) {
      fail(410, 'Link expired');
      return end('changed');
    }
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(opened.size),
      'Content-Disposition': `attachment; filename*=UTF-8''${entry.encoded.replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    if (req.method === 'HEAD') {
      fs.closeSync(opened.fd);
      return res.end();
    }
    entry.active += 1;
    // Never more than the size announced, even when the file grows meanwhile.
    const stream = fs.createReadStream(null, { fd: opened.fd, autoClose: true, start: 0, end: Math.max(0, opened.size - 1) });
    const deadline = setTimeout(() => res.destroy(), L.maxDownloadMs);
    let settled = false;
    const settle = (complete) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      if (!complete) stream.destroy();
      entry.active -= 1;
      if (complete) entry.downloads += 1;
      if (entry !== current) return;
      if (!entry.active && over(entry)) end(entry.downloads >= L.maxDownloads ? 'done' : 'expired', complete);
      else onChange();
    };
    stream.on('error', () => res.destroy());
    res.on('finish', () => settle(true));
    res.on('close', () => settle(false));
    // A file cut meanwhile is a download cut short, not a complete one.
    stream.on('end', () => (stream.bytesRead === opened.size ? res.end() : res.destroy()));
    stream.pipe(res, { end: false });
    return undefined;
  }

  /** Only this network is heard, and one device cannot take every place. */
  function admit(target) {
    const perDevice = new Map();
    return (socket) => {
      const from = normalizeIp(socket.remoteAddress);
      const held = perDevice.get(from) || 0;
      if (!sameSubnet(from, target.ip, target.netmask) || held >= L.maxPerDevice) return socket.destroy();
      perDevice.set(from, held + 1);
      return socket.once('close', () => {
        const left = perDevice.get(from) - 1;
        if (left > 0) perDevice.set(from, left);
        else perDevice.delete(from);
      });
    };
  }

  function listen(target) {
    return new Promise((resolve, reject) => {
      const srv = http.createServer({ connectionsCheckingInterval: L.checkEveryMs }, (req, res) => {
        try {
          handle(req, res);
        } catch {
          res.destroy(); // one request never stops the app
        }
      });
      srv.on('connection', admit(target));
      srv.maxConnections = L.maxConnections;
      srv.headersTimeout = L.headersTimeoutMs;
      srv.requestTimeout = L.headersTimeoutMs * 3;
      srv.setTimeout(L.idleTimeoutMs, (socket) => socket.destroy());
      srv.on('clientError', (_err, socket) => socket.destroy());
      srv.once('error', reject);
      srv.listen(0, target.ip, () => resolve(srv));
    });
  }

  async function share(filePath, { name, onEnd = () => {} } = {}) {
    const mine = (asked += 1);
    end('replaced');
    const target = interfaces()[0];
    if (!target) return { ok: false, error: 'no-lan' };
    let realPath;
    let st;
    try {
      realPath = fs.realpathSync(filePath);
      st = fs.lstatSync(realPath, { bigint: true });
    } catch {
      return { ok: false, error: 'not_found' };
    }
    if (!st.isFile()) return { ok: false, error: 'not_found' };
    // A system can keep a name that is not valid text; the link needs one that is.
    const shown = path.basename(name || filePath).toWellFormed();
    let srv;
    try {
      srv = await listen(target);
    } catch {
      return { ok: false, error: 'unavailable' };
    }
    if (mine !== asked) {
      srv.close();
      srv.closeAllConnections();
      return { ok: false, error: 'stopped' };
    }
    server = srv;
    host = target;
    port = srv.address().port;
    current = { token: crypto.randomBytes(16).toString('hex'), realPath, stat: st, name: shown, encoded: encodeURIComponent(shown), expiresAt: now() + L.ttlMs, downloads: 0, active: 0, onEnd };
    timer = setTimeout(() => {
      if (!current) return;
      // A download that started in time is allowed to finish; it ends the link itself.
      if (current.active) current.expiresAt = 0;
      else end('expired');
    }, L.ttlMs);
    if (timer.unref) timer.unref();
    onChange();
    return { ok: true, ...status() };
  }

  function status() {
    if (!current) return { active: false };
    return {
      active: true,
      url: `http://${host.ip}:${port}/dl/${current.token}/${current.encoded}`,
      name: current.name,
      expiresAt: current.expiresAt,
      downloads: current.downloads,
      maxDownloads: L.maxDownloads,
    };
  }

  function stop() {
    asked += 1;
    end('stopped');
  }

  return { share, status, stop };
}

module.exports = { createWifiShare, LIMITS };
