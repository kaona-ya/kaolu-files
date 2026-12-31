import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { DESK_NAV_CATALOG, DESK_TOOLS } from '../src/desk/deskModel.ts';
import { mergePlan, pagesOfRange } from '../src/utils/mergePlan.ts';

const root = new URL('../', import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, root), 'utf8');
const bytes = (file) => fs.readFileSync(new URL(file, root));

test('the shared kit is one copy, untouched, without dependency or address', () => {
  assert.deepEqual(fs.readdirSync(new URL('vendor/kaolu-ui/', root)), ['1.0.1']);
  const js = read('vendor/kaolu-ui/1.0.1/kaolu-ui.js');
  const css = read('vendor/kaolu-ui/1.0.1/kaolu-ui.css');
  assert.ok(!/^\s*import\s|\brequire\(/m.test(js));
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(js + css));
  assert.ok(read('.gitattributes').includes('vendor/kaolu-ui/** -text'));
  const main = read('src/main.tsx');
  for (const f of ['kaolu-ui.js', 'kaolu-ui.css']) assert.ok(main.includes(`vendor/kaolu-ui/1.0.1/${f}`), f);
  assert.ok(main.includes('window.KaoluUI.tips();'));
  // Every function its types announce exists.
  const node = () => ({ style: {}, dataset: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {} } });
  const win = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  const document = { documentElement: node(), head: node(), body: node(), createElement: node, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
  vm.runInNewContext(js, { window: win, document, matchMedia: win.matchMedia, setTimeout, clearTimeout, navigator: { platform: 'Win32', userAgent: '' } });
  for (const name of ['windowStyle', 'wheel', 'themeChip', 'accents', 'sidebar', 'foot', 'guide', 'guideKey', 'code', 'tips']) assert.equal(typeof win.KaoluUI[name], 'function', name);
});

test('every tool of the catalogue has a place on a computer', () => {
  const app = read('src/App.tsx');
  const from = app.indexOf('const toolsCatalog');
  const block = app.slice(from, app.indexOf("id: 'view-zen-mode'", from));
  const ids = [...block.matchAll(/^\s+id: '([^']+)',/gm)].map((m) => m[1]);
  assert.ok(ids.length >= 38, `${ids.length} tools read`);
  const placed = new Set([...DESK_TOOLS.map((t) => t.catalog), ...Object.keys(DESK_NAV_CATALOG)]);
  assert.deepEqual(ids.filter((id) => !placed.has(id)), []);
  // And nothing points to a tool that is gone.
  assert.deepEqual([...placed].filter((id) => id && !ids.includes(id)), []);
  assert.equal(new Set(DESK_TOOLS.map((t) => t.id)).size, DESK_TOOLS.length);
});

test('a row of tabs is hidden only where every tab has its own entry', () => {
  const app = read('src/App.tsx');
  const ids = new Set(DESK_TOOLS.map((t) => t.id));
  for (const [file, map] of [['UtilitiesModal', 'utilityPages'], ['SmartStudioModal', 'studioPages'], ['EnterpriseSuiteModal', 'enterprisePages']]) {
    assert.equal(read(`src/components/${file}.tsx`).match(/data-tool-tabs/g)?.length, 1, file);
    const from = app.indexOf(`const ${map}:`);
    const pages = [...app.slice(from, app.indexOf('};', from)).matchAll(/\[([^\]]+)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));
    assert.ok(pages.length >= 4, map);
    assert.deepEqual(pages.filter((id) => !ids.has(id)), [], map);
  }
});

test('the document screen keeps what the two old bars offered', () => {
  const app = read('src/App.tsx');
  const screen = read('src/desk/DocScreen.tsx');
  const panel = app.slice(app.indexOf('<DocPanel'), app.indexOf('/>\n        )}', app.indexOf('<DocPanel')));
  for (const prop of ['onSigners', 'onCertificate', 'onInitials', 'onBlackWhite', 'onImage', 'onOffice', 'onMoreExport', 'onCoverAlone', 'onTheme', 'onMoreTools', 'details']) assert.ok(panel.includes(`${prop}=`), prop);
  for (const call of ['onSave', 'onPrint', 'onUndo', 'onRedo', 'onTurn', 'onGrid', 'onBlank', 'onMerge', 'onCopyAll']) assert.ok(screen.includes(call), call);
  // An export password stays in memory: the two calls that carry it do not save.
  assert.match(screen, /set\(\{ passwordProtected: on, userPassword: on \? s\.userPassword : '' \}, false\)/);
  assert.match(screen, /set\(\{ userPassword: e\.target\.value \}, false\)/);
});

test('one key opens one help: "?" belongs to the guide on a computer', () => {
  const app = read('src/App.tsx');
  const hits = app.match(/e\.key === '\?'[^)]*/g);
  assert.equal(hits.length, 2);
  for (const h of hits) assert.match(h, /!deskLayout/);
});

test('Store package: rounded icons on nothing, and the forms without a plate', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.build.appx.backgroundColor, 'transparent');
  assert.equal(pkg.description, 'Kaolu Files');
  const files = fs.readdirSync(new URL('build/appx/', root)).filter((f) => f.endsWith('.png'));
  for (const f of files) assert.equal(bytes(`build/appx/${f}`)[25], 6, `${f}: no transparency`);
  for (const size of [16, 24, 32, 48, 256])
    for (const form of ['', '_altform-unplated', '_altform-lightunplated']) assert.ok(files.includes(`Square44x44Logo.targetsize-${size}${form}.png`), `${size}${form}`);
});

test('Mac menu bar: the drawing of the kit', () => {
  for (const x of ['', '@2x']) assert.ok(bytes(`electron/tray/trayTemplate${x}.png`).equals(bytes(`vendor/kaolu-ui/1.0.1/mac-menu-icons/filesTemplate${x}.png`)));
});

test('pages asked for, in the order typed', () => {
  assert.deepEqual(pagesOfRange('', 3), [0, 1, 2]);
  assert.deepEqual(pagesOfRange('3, 1-2', 3), [2, 0, 1]);
  assert.deepEqual(pagesOfRange('3-1', 3), [2, 1, 0]);
  assert.deepEqual(pagesOfRange('2-', 4), [1, 2, 3]);
  for (const bad of ['0', '4', 'a', '1-9', '-']) assert.equal(pagesOfRange(bad, 3), null, bad);
});

test('merge plan: contents first, a blank page after an odd file but not after the last', () => {
  const files = [{ id: 'a', name: 'A', pages: 3, range: '' }, { id: 'b', name: 'B', pages: 5, range: '1-2' }, { id: 'c', name: 'C', pages: 1, range: '' }];
  const plan = mergePlan(files, { contents: true, blankAfterOdd: true });
  assert.deepEqual(plan.parts.map((p) => [p.start, p.pages.length, p.blankAfter]), [[1, 3, true], [5, 2, false], [7, 1, false]]);
  assert.equal(plan.total, 8);
  assert.equal(mergePlan([{ ...files[0], range: '9' }], { contents: false, blankAfterOdd: false }), null);
});
