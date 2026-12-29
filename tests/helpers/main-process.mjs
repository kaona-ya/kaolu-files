// Les vrais gestionnaires IPC de electron/main.cjs, Electron remplacé par une doublure : les
// boîtes de dialogue répondent ce que le test demande, rien de l'application ne démarre.
// Tout se passe dans un dossier jetable du dépôt (le dossier temporaire est un emplacement protégé).
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';

export function startMainProcess(test, { BrowserWindow = class {} } = {}) {
  const repo = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
  const base = fs.realpathSync(fs.mkdtempSync(path.join(repo, '.tmp-handlers-')));
  const home = path.join(base, 'home');
  const data = path.join(base, 'data');
  const temp = path.join(base, 'temp');
  for (const dir of [home, data, temp]) fs.mkdirSync(dir);
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  test.after(() => fs.rmSync(base, { recursive: true, force: true }));

  const handlers = new Map();
  const state = { savePath: '', openDir: '' };
  const noop = () => {};
  const electron = {
    app: {
      isPackaged: false,
      getPath: (name) => ({ userData: data, temp, home }[name] || path.join(home, name)),
      getAppPath: () => repo,
      getLocale: () => 'fr-FR',
      getVersion: () => '0.0.0',
      on: noop,
      once: noop,
      quit: noop,
      setName: noop,
      requestSingleInstanceLock: () => false,
      whenReady: () => new Promise(noop),
      commandLine: { appendSwitch: noop },
    },
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn), on: noop, removeHandler: noop },
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
      showSaveDialog: async () => ({ canceled: false, filePath: state.savePath }),
      showOpenDialog: async () => ({ canceled: false, filePaths: [state.openDir] }),
    },
    shell: { trashItem: noop, openPath: async () => '', showItemInFolder: noop },
    BrowserWindow,
    Menu: { setApplicationMenu: noop, buildFromTemplate: () => ({}) },
    safeStorage: { isEncryptionAvailable: () => false },
    nativeImage: {},
    protocol: { registerSchemesAsPrivileged: noop, handle: noop },
    session: {},
    net: {},
    Tray: class {},
    powerMonitor: { on: noop },
    utilityProcess: {},
    screen: {},
    clipboard: {},
  };

  const load = Module._load;
  Module._load = function (request, ...rest) {
    return request === 'electron' ? electron : load.call(this, request, ...rest);
  };
  const file = path.join(repo, 'electron', 'main.cjs');
  const main = new Module(file);
  main.filename = file;
  main.paths = Module._nodeModulePaths(path.dirname(file));
  main._compile(`${fs.readFileSync(file, 'utf8')}\nmodule.exports = (window) => { mainWindow = window; };\nmodule.exports.openFile = (p) => readSupportedFile(p, true);`, file);
  Module._load = load;

  const frame = { url: 'http://localhost:5173/' };
  const sender = { send: noop, isDestroyed: () => false, getURL: () => frame.url, mainFrame: frame };
  main.exports({ webContents: sender, isDestroyed: () => false });
  const call = (channel, ...args) => handlers.get(channel)({ sender, senderFrame: frame }, ...args);
  return { call, state, home, data, openFile: main.exports.openFile };
}
