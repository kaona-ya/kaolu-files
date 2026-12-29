// Écritures par-dessus un fichier : rien n'est détruit par un échec, un homonyme ou un coffre
// de signatures illisible.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startMainProcess } from './helpers/main-process.mjs';

const app = startMainProcess(test);
const read = (file) => fs.readFileSync(file, 'utf8');

/** Disque plein au milieu de l'écriture, le temps de `run`. */
async function withFullDisk(run) {
  const real = fs.writeFileSync;
  fs.writeFileSync = (target, data, ...rest) => {
    real(target, Buffer.from(data).subarray(0, 3), ...rest);
    throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
  };
  try {
    return await run();
  } finally {
    fs.writeFileSync = real;
  }
}

test('« Enregistrer sous » qui échoue laisse l’ancien fichier entier et aucun reste', async () => {
  const dir = path.join(app.home, 'sous');
  fs.mkdirSync(dir);
  app.state.savePath = path.join(dir, 'ancien.pdf');
  fs.writeFileSync(app.state.savePath, 'ancien contenu');
  await withFullDisk(() => assert.rejects(async () => app.call('kaona:save-pdf', { buffer: Buffer.from('nouveau contenu') })));
  assert.equal(read(app.state.savePath), 'ancien contenu');
  assert.deepEqual(fs.readdirSync(dir), ['ancien.pdf']);
});

test('le lot vers un dossier ne remplace pas un fichier du même nom', async () => {
  const dir = path.join(app.home, 'lot');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'facture_kaona.pdf'), 'retouché à la main');
  app.state.openDir = dir;
  await app.call('kaona:choose-directory');
  const res = await app.call('kaona:write-output-file', { dirPath: dir, fileName: 'facture_kaona.pdf', buffer: Buffer.from('lot') });
  assert.equal(res.ok, true, res.error);
  assert.equal(path.basename(res.filePath), 'facture_kaona (2).pdf');
  assert.equal(read(path.join(dir, 'facture_kaona.pdf')), 'retouché à la main');
  assert.equal(read(res.filePath), 'lot');
  assert.equal(fs.readdirSync(dir).length, 2);
});

const signature = [{ id: 's1', name: 'Essai' }];

test('le coffre s’enregistre, et reste entier si le disque est plein', async () => {
  const saved = await app.call('kaona:save-vault', signature);
  assert.equal(saved.ok, true);
  assert.equal((await withFullDisk(() => app.call('kaona:save-vault', [...signature, ...signature]))).ok, false);
  assert.deepEqual(await app.call('kaona:load-vault'), signature);
});

test('un coffre illisible est signalé et jamais remplacé', async () => {
  const { path: vault } = await app.call('kaona:save-vault', signature);
  fs.writeFileSync(vault, '[{"id":');
  assert.equal((await app.call('kaona:load-vault')).unreadable, true);
  const res = await app.call('kaona:save-vault', [{ id: 's2' }]);
  assert.deepEqual([res.ok, res.code], [false, 'unreadable']);
  assert.equal(read(vault), '[{"id":');
});

/** Remplace une fonction de fs le temps de `run`. */
async function withFs(name, replacement, run) {
  const real = fs[name];
  fs[name] = (...args) => replacement(real, ...args);
  try {
    return await run();
  } finally {
    fs[name] = real;
  }
}
const failWith = (code) => () => {
  throw Object.assign(new Error(`${code}: refused`), { code });
};
async function batchFolder(name) {
  const dir = path.join(app.home, name);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'z.pdf'), 'fichier de la personne');
  app.state.openDir = dir;
  await app.call('kaona:choose-directory');
  return dir;
}
const writeBatch = (dir) => app.call('kaona:write-output-file', { dirPath: dir, fileName: 'z.pdf', buffer: Buffer.from('lot') });

test('une écriture refusée ne supprime pas le fichier déjà présent', async () => {
  const dir = await batchFolder('occupe');
  await withFs('linkSync', failWith('EPERM'), () =>
    withFs('copyFileSync', failWith('EBUSY'), () =>
      withFs('openSync', (real, file, ...rest) => (String(file).endsWith('z.pdf') ? failWith('EPERM')() : real(file, ...rest)), () => writeBatch(dir))));
  assert.equal(read(path.join(dir, 'z.pdf')), 'fichier de la personne');
});

test('sans liens (clé USB), le lot écrit « (2) » et une écriture ratée ne laisse rien', async () => {
  const dir = await batchFolder('usb');
  await withFs('linkSync', failWith('ENOSYS'), async () => {
    const res = await writeBatch(dir);
    assert.equal(path.basename(res.filePath), 'z (2).pdf', res.error);
    assert.equal(read(res.filePath), 'lot');
    let writes = 0;
    const failed = await withFs('writeFileSync', (real, ...args) => (++writes === 2 ? failWith('ENOSPC')() : real(...args)), () => writeBatch(dir));
    assert.equal(failed.ok, false);
  });
  assert.deepEqual(fs.readdirSync(dir).sort(), ['z (2).pdf', 'z.pdf']);
});

test('un fichier temporaire verrouillé n’annonce pas d’erreur quand le fichier est écrit', async () => {
  const dir = await batchFolder('verrou');
  const res = await withFs('rmSync', (real, file, ...rest) => (String(file).includes('.kaona_tmp_') ? failWith('EBUSY')() : real(file, ...rest)), () => writeBatch(dir));
  assert.equal(res.ok, true, res.error);
  assert.equal(read(path.join(dir, 'z (2).pdf')), 'lot');
  await new Promise((done) => setTimeout(done, 1500));
  assert.deepEqual(fs.readdirSync(dir).sort(), ['z (2).pdf', 'z.pdf'], 'le temporaire est retiré ensuite');
});

test('un nom définitif n’est jamais effacé plus tard', async () => {
  const dir = path.join(app.home, 'differe');
  fs.mkdirSync(dir);
  const { createRequire } = await import('node:module');
  const { writeNewFile } = createRequire(import.meta.url)('../electron/safe-write.cjs');
  const target = path.join(dir, 'facture.pdf');
  const real = { link: fs.linkSync, write: fs.writeFileSync, rm: fs.rmSync, timer: globalThis.setTimeout };
  const later = [];
  let writes = 0;
  fs.linkSync = () => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); };
  fs.writeFileSync = (...args) => {
    if (++writes === 2) throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
    return real.write(...args);
  };
  fs.rmSync = () => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); };
  globalThis.setTimeout = (run) => (later.push(run), { unref() {} });
  try {
    assert.throws(() => writeNewFile(target, Buffer.from('lot')), { code: 'ENOSPC' });
  } finally {
    Object.assign(fs, { linkSync: real.link, writeFileSync: real.write, rmSync: real.rm });
    globalThis.setTimeout = real.timer;
  }
  // Entre-temps, la personne enregistre un autre fichier sous ce nom.
  fs.writeFileSync(target, 'fichier de la personne');
  later.forEach((run) => run());
  assert.equal(read(target), 'fichier de la personne');
  assert.deepEqual(fs.readdirSync(dir), ['facture.pdf']);
});
