// The user data folder follows the app's name. An app that finds none under the current name copies
// the folder of the earlier name, once, and leaves that folder as it was.
//
// Pure file work: paths come in as arguments, main.cjs calls it before anything reads userData.
const fs = require('node:fs');
const path = require('node:path');
const { appName: DATA_DIR_NAME, earlierAppNames: EARLIER_APP_NAMES } = require('./brand.json');

const MARKER_FILE = 'migrated-from.json';

// Top-level entries rebuilt by the app, or tied to the running process: not copied.
const SKIPPED = new Set([
  'Cache',
  'Code Cache',
  'GPUCache',
  'GPUPersistentCache',
  'GrShaderCache',
  'GraphiteDawnCache',
  'DawnCache',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
  'ShaderCache',
  'Crashpad',
  'setup',
  'lockfile',
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'DevToolsActivePort',
]);

/** Names of the earlier folders, the most recent first. */
function legacyDirNames({ platform = process.platform, windowsStore = false } = {}) {
  if (platform === 'win32' && !windowsStore) return EARLIER_APP_NAMES;
  // Before 'Kao Files', the Store, Mac and Linux builds used the package name.
  return [EARLIER_APP_NAMES[0], 'kaona-pdf'];
}

const exists = (p) => {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
};

/** "Local State" is written by every completed start: a folder without it was never used. */
const wasUsed = (dir) => exists(path.join(dir, 'Local State'));

/** When the folder was last used: the app writes "Local State" again on every run. */
function lastUsed(dir) {
  try {
    return fs.statSync(path.join(dir, 'Local State')).mtimeMs;
  } catch {
    return 0;
  }
}

/** True while an app still runs on this folder: its databases must not be copied. */
function isDataDirBusy(dir, platform = process.platform) {
  if (platform === 'win32') {
    const lock = path.join(dir, 'lockfile');
    if (!exists(lock)) return false;
    try {
      // Held open by the running app; left behind by a crash, it can be opened.
      fs.closeSync(fs.openSync(lock, 'r+'));
      return false;
    } catch {
      return true;
    }
  }
  try {
    // "<host>-<pid>"
    const pid = Number(/-(\d+)$/.exec(fs.readlinkSync(path.join(dir, 'SingletonLock')))?.[1]);
    if (!pid) return false;
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

/**
 * The user data folder to run on: `<appData>/<current name>`, filled from the earlier folder the first
 * time. When the copy cannot be made now (the earlier app is running, disk full…), the earlier folder
 * itself, so that nothing seems lost; the next start tries again.
 * With several earlier folders, the one used last holds the person's current data: an earlier name may
 * have been tried, then left for the one before. The others stay where they are.
 */
function resolveUserDataDir({ appDataDir, platform = process.platform, windowsStore = false, copy = fs.cpSync }) {
  const target = path.join(appDataDir, DATA_DIR_NAME);
  if (exists(path.join(target, MARKER_FILE)) || wasUsed(target)) return target;

  const legacy = legacyDirNames({ platform, windowsStore })
    .map((name) => path.join(appDataDir, name))
    .filter(wasUsed)
    // Same date (a copy that was never run since): the most recent name, listed first, stays first.
    .sort((a, b) => lastUsed(b) - lastUsed(a))[0];
  if (!legacy) return target;
  if (isDataDirBusy(legacy, platform)) return legacy;

  const staging = `${target}.migration-${process.pid}`;
  try {
    fs.rmSync(staging, { recursive: true, force: true });
    copy(legacy, staging, {
      recursive: true,
      preserveTimestamps: true,
      filter: (src) => path.dirname(src) !== legacy || !SKIPPED.has(path.basename(src)),
    });
    fs.writeFileSync(
      path.join(staging, MARKER_FILE),
      JSON.stringify({ from: path.basename(legacy), at: new Date().toISOString() }, null, 2),
      'utf8'
    );
    // A folder that was never used may already be there (made by Electron or by the setup): it is
    // set aside, never deleted when it holds something else than what is skipped above.
    if (exists(target)) {
      if (fs.readdirSync(target).every((name) => SKIPPED.has(name))) fs.rmSync(target, { recursive: true, force: true });
      else fs.renameSync(target, `${target}.${Date.now()}.bak`);
    }
    fs.renameSync(staging, target);
    return target;
  } catch (err) {
    console.error('User data not copied yet:', err && err.message ? err.message : err);
    try {
      fs.rmSync(staging, { recursive: true, force: true });
    } catch {
      // Left for the next start
    }
    // Another start may have finished the same copy meanwhile.
    return exists(path.join(target, MARKER_FILE)) ? target : legacy;
  }
}

module.exports = { DATA_DIR_NAME, MARKER_FILE, legacyDirNames, isDataDirBusy, resolveUserDataDir };
