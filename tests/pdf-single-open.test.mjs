// Un PDF affiché par beaucoup de pages et de vignettes à la fois n'est ouvert qu'une fois.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';

const { clearPdfjsCache, createBlankPagePdfBytes, getPdfjsProxy } = await import('../src/utils/pdfEngine.ts');
const source = async (id) => ({ id, name: `${id}.pdf`, bytes: await createBlankPagePdfBytes(), pageCount: 1 });

test('des demandes simultanées partagent le même document', async () => {
  const src = await source('simultanees');
  const docs = await Promise.all(Array.from({ length: 12 }, () => getPdfjsProxy(src)));
  assert.equal(new Set(docs).size, 1);
  assert.equal(await getPdfjsProxy(src), docs[0]);
  assert.notEqual(await getPdfjsProxy(await source('autre')), docs[0]);
  clearPdfjsCache();
});

test('une source oubliée est rouverte, les autres restent', async () => {
  const [a, b] = [await source('a'), await source('b')];
  const [docA, docB] = [await getPdfjsProxy(a), await getPdfjsProxy(b)];
  clearPdfjsCache('a');
  assert.equal(docA.loadingTask.destroyed, true);
  assert.notEqual(await getPdfjsProxy(a), docA);
  assert.equal(await getPdfjsProxy(b), docB);
  clearPdfjsCache();
});

test('un oubli pendant l’ouverture ne coupe pas celui qui attend, et ne garde rien', async () => {
  const src = await source('en-route');
  const waiting = getPdfjsProxy(src);
  clearPdfjsCache();
  const again = getPdfjsProxy(src);
  const [first, second] = await Promise.all([waiting, again]);
  assert.notEqual(first, second);
  assert.equal((await first.getPage(1)).pageNumber, 1);
  assert.equal(await getPdfjsProxy(src), second);
  clearPdfjsCache('en-route');
  assert.deepEqual([first.loadingTask.destroyed, second.loadingTask.destroyed], [true, true]);
});

test('une ouverture ratée peut être retentée', async () => {
  const broken = { ...(await source('abimee')), bytes: new Uint8Array([1, 2, 3]) };
  await assert.rejects(Promise.all([getPdfjsProxy(broken), getPdfjsProxy(broken)]));
  const repaired = await source('abimee');
  assert.equal((await getPdfjsProxy(repaired)).numPages, 1);
  clearPdfjsCache();
});
