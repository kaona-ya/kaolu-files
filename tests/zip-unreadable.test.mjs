// Un fichier illisible pendant la création d'un ZIP (tenu par un autre programme) : une erreur
// qui le nomme, et aucune archive incomplète.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { runIsolated } from './helpers/isolated.mjs';

test('l’erreur de lecture nomme le fichier et ne laisse pas de ZIP', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-zip-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of ['a.txt', 'verrou.txt']) fs.writeFileSync(path.join(dir, name), name);
  const zip = path.join(dir, 'z.zip');
  // Processus à part : sans la correction, la promesse ne se termine jamais.
  const run = runIsolated(`
    const fs = require('fs');
    const { Readable } = require('stream');
    const real = fs.createReadStream;
    fs.createReadStream = (p, ...rest) => String(p).endsWith('verrou.txt')
      ? new Readable({ read() { this.destroy(Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' })); } })
      : real(p, ...rest);
    const { createZip } = require(REPO + 'electron/zip.cjs');
    createZip(${JSON.stringify(zip)}, ${JSON.stringify([path.join(dir, 'a.txt'), path.join(dir, 'verrou.txt')])}).then(
      () => console.log('written'),
      (err) => console.log(JSON.stringify([err.code, err.file]))
    );
  `);
  assert.equal(run.timedOut, false);
  assert.equal(run.out, JSON.stringify(['read-failed', 'verrou.txt']), run.err);
  assert.equal(fs.existsSync(zip), false);
});

test('un disque plein est annoncé comme tel, pas comme un fichier illisible', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-zip-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'gros.bin'), randomBytes(3_000_000));
  const zip = path.join(dir, 'z.zip');
  const run = runIsolated(`
    const fs = require('fs');
    const real = fs.promises.open;
    fs.promises.open = async (...args) => {
      const handle = await real(...args);
      const write = handle.write.bind(handle);
      let n = 0;
      handle.write = (...a) => ++n >= 5 ? Promise.reject(Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })) : write(...a);
      return handle;
    };
    const { createZip } = require(REPO + 'electron/zip.cjs');
    createZip(${JSON.stringify(zip)}, ${JSON.stringify([path.join(dir, 'gros.bin')])}).then(
      () => console.log('written'),
      (err) => console.log(JSON.stringify([err.code, err.file ?? null]))
    );
  `);
  assert.equal(run.timedOut, false);
  assert.equal(run.out, JSON.stringify(['ENOSPC', null]), run.err);
  assert.equal(fs.existsSync(zip), false);
});
