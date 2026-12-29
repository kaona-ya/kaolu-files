// What the app and its Windows setup agree on. The setup never kills a process: it drops a
// "quit-request" file, the running app sees it and quits by itself, and the setup waits until the
// program file is free. Unsaved documents keep the app open: the setup then asks the user.
const fs = require('node:fs');
const path = require('node:path');

const QUIT_REQUEST_FILE = 'quit-request';
const UPDATE_DIR_PREFIX = 'kaona-pdf-update-';

/**
 * Calls `onQuit` once for each request dropped in `<userData>/setup`. A request left by an earlier
 * setup is removed first, so a fresh launch never quits on it. Returns the watcher, or null.
 */
function watchSetupQuitRequest({ userDataDir, onQuit, platform = process.platform }) {
  if (platform !== 'win32' || !userDataDir) return null;
  const dir = path.join(userDataDir, 'setup');
  const requestPath = path.join(dir, QUIT_REQUEST_FILE);
  let seen = false;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.rmSync(requestPath, { force: true });
    const watcher = fs.watch(dir, (_event, name) => {
      if (String(name || '') !== QUIT_REQUEST_FILE) return;
      const there = fs.existsSync(requestPath);
      if (there && !seen) onQuit();
      seen = there;
    });
    watcher.on('error', () => watcher.close());
    return watcher;
  } catch {
    return null;
  }
}

/** Removes the setups downloaded by earlier updates. One still running is left for the next start. */
function removeOldUpdateDownloads(tmpDir, platform = process.platform) {
  if (platform !== 'win32') return;
  let names = [];
  try {
    names = fs.readdirSync(tmpDir);
  } catch {
    return;
  }
  for (const name of names) {
    if (!name.startsWith(UPDATE_DIR_PREFIX)) continue;
    try {
      fs.rmSync(path.join(tmpDir, name), { recursive: true, force: true });
    } catch {
      // Still in use
    }
  }
}

module.exports = { watchSetupQuitRequest, removeOldUpdateDownloads, QUIT_REQUEST_FILE, UPDATE_DIR_PREFIX };
