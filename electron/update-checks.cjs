// What an update offer must look like before anything is downloaded or started. No Electron here:
// tests/update-checks.test.mjs runs these functions on their own.
const crypto = require('node:crypto');
const fs = require('node:fs');

// Installers and their .sig are only downloaded from here, on a host of the update service.
const DOWNLOAD_PATH_PREFIX = '/v1/updates/pdf/files/';
const RELEASE_VERSION_RE = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const FILE_NAME_RE = /^[A-Za-z0-9._-]+$/;
const INSTALLER_EXTENSIONS = {
  win32: ['.exe'],
  darwin: ['.dmg', '.zip'],
  // A .deb install may be offered the AppImage when no .deb is published.
  linux: ['.AppImage', '.deb'],
};

/** Strict "x.y.z": the only form that goes into the signed message. */
function isReleaseVersion(version) {
  return typeof version === 'string' && RELEASE_VERSION_RE.test(version);
}

function hostOf(address) {
  try {
    return new URL(String(address || '')).hostname;
  } catch {
    return '';
  }
}

/**
 * The file name of https://<host of a source>/v1/updates/pdf/files/<name>, "" for any other
 * address. `sources`: the addresses of the update service (services.cjs, updateSources).
 */
function downloadName(rawUrl, sources) {
  let url;
  try {
    url = new URL(String(rawUrl || ''));
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' || !url.hostname) return '';
  if (!sources.some((source) => hostOf(source) === url.hostname)) return '';
  if (url.port || url.username || url.password || url.search || url.hash) return '';
  if (!url.pathname.startsWith(DOWNLOAD_PATH_PREFIX)) return '';
  const name = url.pathname.slice(DOWNLOAD_PATH_PREFIX.length);
  return FILE_NAME_RE.test(name) && !name.includes('..') ? name : '';
}

function isTrustedDownloadUrl(rawUrl, sources) {
  return downloadName(rawUrl, sources) !== '';
}

/** The installer extension of this platform that the file name ends with, "" otherwise. */
function installerExtension(rawUrl, sources, platform) {
  const name = downloadName(rawUrl, sources).toLowerCase();
  const found = (INSTALLER_EXTENSIONS[platform] || []).find((ext) => name.endsWith(ext.toLowerCase()));
  return found || '';
}

function fileSha256(file) {
  const hash = crypto.createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  try {
    let read;
    while ((read = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, read));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

/**
 * Calls `start(file)` only when the file on disk has the expected SHA-256. Everything is
 * synchronous: the file is read back and started without giving up the event loop.
 */
function startVerified(file, sha256Hex, start) {
  if (fileSha256(file) !== sha256Hex) {
    throw new Error('Empreinte du fichier téléchargé invalide : installation annulée.');
  }
  return start(file);
}

module.exports = {
  DOWNLOAD_PATH_PREFIX,
  isReleaseVersion,
  isTrustedDownloadUrl,
  installerExtension,
  fileSha256,
  startVerified,
};
