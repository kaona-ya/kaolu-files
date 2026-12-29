// kaona:print-pdf : la vraie fenêtre d'impression est remplacée par une doublure qui note ce
// qu'on lui demande. Rien n'est imprimé.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startMainProcess } from './helpers/main-process.mjs';

let states = [];
let printed = null;
let outcome = [true, ''];
const windows = [];

class BrowserWindow {
  constructor(options) {
    this.options = options;
    this.closed = false;
    windows.push(this);
    this.webContents = {
      setWindowOpenHandler: (fn) => (this.openHandler = fn),
      mainFrame: {
        framesInSubtree: [
          { url: 'file:///print_job.pdf' },
          {
            url: 'chrome-extension://viewer/index.html',
            executeJavaScript: async () => (states.length > 1 ? states.shift() : states[0]),
          },
        ],
      },
      print: (options, done) => {
        printed = { options, bytes: fs.readFileSync(this.file) };
        done(...outcome);
      },
    };
  }
  hide() {}
  async loadFile(file) {
    this.file = file;
  }
  isDestroyed() {
    return this.closed;
  }
  close() {
    this.closed = true;
  }
}

const app = startMainProcess(test, { BrowserWindow });
const pdf = new Uint8Array(Buffer.from('%PDF-1.7\nessai'));
const print = (payload, viewerStates, result = [true, '']) => {
  states = viewerStates;
  outcome = result;
  printed = null;
  windows.length = 0;
  return app.call('kaona:print-pdf', payload);
};

test('le PDF est imprimé tel quel, une fois lu en entier par la visionneuse', async () => {
  const res = await print({ data: pdf, copies: 3 }, [undefined, 'loading', 'success']);
  assert.equal(res.ok, true);
  assert.deepEqual(new Uint8Array(printed.bytes), pdf);
  assert.equal(printed.options.silent, false);
  assert.equal(printed.options.copies, 3);
  const [win] = windows;
  assert.equal(win.options.show, false);
  const prefs = win.options.webPreferences;
  assert.deepEqual(
    [prefs.sandbox, prefs.contextIsolation, prefs.nodeIntegration, prefs.preload],
    [true, true, false, undefined]
  );
  assert.deepEqual(win.openHandler(), { action: 'deny' });
  assert.equal(win.closed, true);
  assert.equal(fs.existsSync(path.dirname(win.file)), false);
});

test('une visionneuse qui échoue rend la main aux pages en images, sans rien imprimer', async () => {
  const res = await print({ data: pdf }, ['loading', 'failed']);
  assert.deepEqual([res.ok, res.code], [false, 'viewer-unavailable']);
  assert.equal(printed, null);
  assert.equal(windows[0].closed, true);
  assert.equal(fs.existsSync(path.dirname(windows[0].file)), false);
});

test('fermer la boîte de dialogue est une annulation, pas un repli', async () => {
  const res = await print({ data: pdf }, ['success'], [false, 'Print job canceled']);
  assert.deepEqual([res.ok, res.canceled, res.code], [false, true, undefined]);
});

test('autre chose qu’un PDF est refusé sans ouvrir de fenêtre', async () => {
  for (const data of [undefined, 'chemin.pdf', new Uint8Array(Buffer.from('<html>'))]) {
    assert.equal((await print({ data }, ['success'])).ok, false);
    assert.equal(windows.length, 0);
  }
});
