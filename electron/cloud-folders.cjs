'use strict';

// Folders that a cloud service keeps on this computer. The app only copies a file into one: the
// service sends it with the account the person already has. Nothing here goes online.

const fs = require('node:fs');
const path = require('node:path');

const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const listDir = (p) => {
  try {
    return fs.readdirSync(p);
  } catch {
    return [];
  }
};
const readJson = (p) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};

/** Places where the usual services keep their folder. env: { platform, home, vars, drives? } */
function candidateFolders({ platform, home, vars = {}, drives = [] }) {
  const out = [];
  if (platform === 'win32') {
    out.push(vars.OneDriveConsumer, vars.OneDriveCommercial, vars.OneDrive, path.join(home, 'iCloudDrive'), path.join(home, 'My Drive'));
    for (const d of drives) out.push(path.join(d, 'My Drive'));
  }
  if (platform === 'darwin') {
    out.push(path.join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs'));
    const stores = path.join(home, 'Library', 'CloudStorage');
    for (const name of listDir(stores)) if (!name.startsWith('.')) out.push(path.join(stores, name));
  }
  const infos = platform === 'win32' ? [vars.APPDATA, vars.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, 'Dropbox', 'info.json')) : [path.join(home, '.dropbox', 'info.json')];
  for (const file of infos) {
    const info = readJson(file);
    for (const account of Object.values(info && typeof info === 'object' ? info : {})) if (account && typeof account.path === 'string') out.push(account.path);
  }
  out.push(path.join(home, 'Nextcloud'), path.join(home, 'Proton Drive'));
  return out.filter((p) => typeof p === 'string' && path.isAbsolute(p));
}

/** The folders that exist, once each, with the free space of their disk. */
async function findCloudFolders(env, { added = [], isAllowed = () => true } = {}) {
  const seen = new Set();
  const found = [];
  for (const [p, own] of [...candidateFolders(env).map((x) => [x, false]), ...added.map((x) => [x, true])]) {
    const full = path.resolve(p);
    const key = env.platform === 'linux' ? full : full.toLowerCase();
    if (seen.has(key) || !isDir(full) || !isAllowed(full)) continue;
    seen.add(key);
    let free = null;
    try {
      const st = await fs.promises.statfs(full);
      free = Number(st.bavail) * Number(st.bsize);
    } catch {
      // unknown: the row says nothing about it
    }
    const base = path.basename(full);
    found.push({ path: full, name: base === 'com~apple~CloudDocs' ? 'iCloud Drive' : base, free, added: own });
  }
  return found;
}

/** Copies files and folders into `dir`; a name already taken gets a number, nothing is replaced. */
async function copyInto(dir, paths) {
  const made = [];
  for (const from of paths) {
    const ext = path.extname(from);
    const stem = path.basename(from, ext);
    const folder = fs.statSync(from).isDirectory();
    const inside = path.relative(from, dir);
    if (folder && (!inside || (!inside.startsWith('..') && !path.isAbsolute(inside)))) throw Object.assign(new Error('inside'), { code: 'inside' });
    let done = false;
    for (let n = 1; n < 1000 && !done; n += 1) {
      const to = path.join(dir, n === 1 ? path.basename(from) : folder ? `${path.basename(from)} (${n})` : `${stem} (${n})${ext}`);
      if (fs.existsSync(to)) continue;
      try {
        if (folder) await fs.promises.cp(from, to, { recursive: true, errorOnExist: true, force: false });
        else await fs.promises.copyFile(from, to, fs.constants.COPYFILE_EXCL);
        made.push(to);
        done = true;
      } catch (err) {
        if (!err || (err.code !== 'EEXIST' && err.code !== 'ERR_FS_CP_EEXIST')) throw err;
      }
    }
  }
  return made;
}

module.exports = { candidateFolders, findCloudFolders, copyInto };
