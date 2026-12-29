// Updating the Linux AppImage: the running file is replaced where it is, then the app opens again
// once it has quit. No Electron here: tests/appimage-update.test.mjs runs these functions on their own.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { startVerified } = require('./update-checks.cjs');

/** Past this delay after an update, closing the app no longer opens it again. */
const REOPEN_WITHIN_MS = 2 * 60 * 1000;
/**
 * Closes the files inherited from the app (they would keep its AppImage mounted), waits for the app
 * to end (60 s at most; an ended process nobody collected counts as ended), then becomes the command.
 */
const WAIT_THEN_RUN = `
for fd in /proc/$$/fd/*; do fd=\${fd##*/}; [ "$fd" -gt 2 ] && eval "exec $fd>&-"; done
running() { [ -e "/proc/$1/status" ] && ! grep -q '^State:[[:space:]]*Z' "/proc/$1/status"; }
n=0; while running "$1" && [ "$n" -lt 300 ]; do n=$((n+1)); sleep 0.2; done
shift; exec "$@"`;

function isInside(dir, file) {
  const rel = path.relative(dir, file);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * The AppImage file this app runs from, "" otherwise. APPIMAGE alone is not enough: a program
 * started from another AppImage (a terminal, a file manager) inherits that one's variables.
 */
function runningAppImage({ platform = process.platform, env = process.env, execPath = process.execPath } = {}) {
  if (platform !== 'linux' || !env.APPIMAGE || !env.APPDIR || !path.isAbsolute(env.APPIMAGE)) return '';
  try {
    const file = fs.realpathSync(env.APPIMAGE);
    if (!isInside(fs.realpathSync(env.APPDIR), fs.realpathSync(execPath))) return '';
    return fs.statSync(file).isFile() ? file : '';
  } catch {
    return '';
  }
}

/** True when a new file can take the place of `appImage`: its folder must accept files. */
function canReplace(appImage) {
  try {
    fs.accessSync(path.dirname(appImage), fs.constants.W_OK | fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Puts the downloaded package in the place of `appImage`, under the same name. The copy waits next
 * to it, not executable, until its SHA-256 (the signed one) has been read back; the swap is a rename,
 * so `appImage` is always a whole package, the earlier one or the new one.
 */
function replaceAppImage({ downloaded, sha256Hex, appImage }) {
  const staged = path.join(path.dirname(appImage), `.${path.basename(appImage)}.${crypto.randomBytes(6).toString('hex')}.new`);
  try {
    fs.copyFileSync(downloaded, staged, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(staged, 0o600);
    const fd = fs.openSync(staged, 'r+');
    try {
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    const mode = (fs.statSync(appImage).mode & 0o777) | 0o500;
    startVerified(staged, sha256Hex, (file) => {
      fs.chmodSync(file, mode);
      fs.renameSync(file, appImage);
    });
  } catch (err) {
    fs.rmSync(staged, { force: true });
    throw err;
  }
}

/** The environment without what the running AppImage added for itself. */
function cleanEnv(env) {
  const out = { ...env };
  const root = env.APPDIR;
  for (const name of ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD']) delete out[name];
  if (!root) return out;
  for (const name of ['PATH', 'LD_LIBRARY_PATH', 'XDG_DATA_DIRS', 'GSETTINGS_SCHEMA_DIR']) {
    if (!out[name]) continue;
    const kept = out[name].split(':').filter((dir) => dir !== root && !dir.startsWith(`${root}/`));
    if (kept.some(Boolean)) out[name] = kept.join(':');
    else delete out[name];
  }
  return out;
}

/** Opens `appImage` once this process has ended: two copies never run at the same time. */
function reopenAfterExit({ appImage, args = [], env = process.env, pid = process.pid, cwd = '/', spawnFn = spawn }) {
  const child = spawnFn('/usr/bin/env', ['bash', '-c', WAIT_THEN_RUN, 'bash', String(pid), appImage, ...args], {
    cwd,
    env: cleanEnv(env),
    detached: true,
    stdio: 'ignore',
  });
  child.on('error', () => {});
  child.unref();
}

module.exports = { REOPEN_WITHIN_MS, runningAppImage, canReplace, replaceAppImage, cleanEnv, reopenAfterExit };
