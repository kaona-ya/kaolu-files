'use strict';

// Links to one file, for the local network only: the link names this computer's share, and a Kaolu
// app on the same network fetches the file directly while this app stays open. Nothing goes online.
//
// The link keeps the shape read by lan/share-link.cjs. Its host is a reserved name that no server
// can have: opened in a browser, it leads nowhere.

const path = require('path');
const shareLink = require('./lan/share-link.cjs');
const sharePolicy = require('./lan/share-policy.cjs');

const LINK_ORIGIN = 'https://kaona-local.invalid';

/**
 * A link for one file. opts: { node, single?, addresses?, ttlMs?, maxFetches? }.
 * Resolves { ok: true, url, direct: { key, expiresAt } } or { ok: false, error }.
 */
async function makeLocalLink(filePath, { node, single = false, addresses = [], ttlMs, maxFetches }) {
  if (typeof filePath !== 'string' || !filePath) return { ok: false, error: 'not_found' };
  // the receiver applies the same rule: said here, before anything is shared
  const refused = await sharePolicy.vetFile(filePath, path.basename(filePath));
  if (refused) return { ok: false, error: refused === 'unreadable' ? 'not_found' : 'type_refused' };
  let share;
  try {
    share = await node.openShare(filePath, { single: Boolean(single), ttlMs, maxFetches });
  } catch (err) {
    return { ok: false, error: err && err.code === 'not-a-file' ? 'not_found' : 'unavailable' };
  }
  const url = shareLink.buildShareLink({
    base: null,
    origin: LINK_ORIGIN,
    token: share.token,
    senderId: node.id,
    sha256: share.sha256,
    addresses,
  });
  return { ok: true, url, direct: { key: share.key, expiresAt: share.expiresAt } };
}

/** Reads a pasted link: { link } or { error }. A link that names a web server gets its own message. */
function readLink(raw) {
  const text = String(raw || '').trim();
  const link = shareLink.parseShareLink(text, { origin: LINK_ORIGIN });
  if (link) return { link };
  const online = /^https:\/\/[^/\s]+\/d\/([A-Za-z0-9_-]+)(?:[#?]|$)/.exec(text);
  return { error: online && shareLink.LINK_ID.test(online[1]) && !text.startsWith(`${LINK_ORIGIN}/`) ? 'online-link' : 'bad-link' };
}

/**
 * Where to look for the author of a link: its own addresses that pass share-link.filterAddresses,
 * then the mDNS answers for its share. Called only after the person said yes.
 */
async function linkAddresses(link, { locals, browse, allowLoopback = false }) {
  const own = shareLink.filterAddresses(link.addresses, locals, { allowLoopback });
  if (own.length) return own;
  if (!browse) return [];
  const found = await browse({ tag: shareLink.discoveryTag(link.token) });
  return shareLink.filterAddresses(found, locals, { allowLoopback });
}

module.exports = { LINK_ORIGIN, makeLocalLink, readLink, linkAddresses };
