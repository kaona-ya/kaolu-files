// Les redirections suivies par l'extension : la page de lecture et le service worker, avec les
// réponses que donne un navigateur (type « opaqueredirect », sans adresse) et ses évènements.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import './helpers/app-loader.mjs';

const EXT = 'chrome-extension://abcdefgh';
const PDF = new TextEncoder().encode('%PDF-1.7 essai');
let routes = {}; // adresse → adresse de redirection, octets, 'html', { locations, status } ou { fails }
let tellsWhere = true;
let calls = [];
const listeners = new Set(); // onBeforeRedirect (Chromium)
const headerListeners = new Set(); // onHeadersReceived
const errorListeners = new Set(); // onErrorOccurred
let firefox = false;
let forged = []; // évènements d'en-têtes d'autres requêtes, émis à chaque demande
const EXT_FF = 'moz-extension://abcdefgh';

const headers = (url, locations, tabId, originUrl, statusCode = 302) => ({
  url, tabId, originUrl, statusCode,
  responseHeaders: locations.map((value) => ({ name: 'Location', value })),
});

function browserFetch(tabId, initiator) {
  return async (url, init) => {
    calls.push({ url, tabId, redirect: init.redirect });
    const clean = url.split('#')[0];
    const route = routes[`${tabId} ${clean}`] ?? routes[clean];
    forged.forEach((f) => headerListeners.forEach((l) => l(f(clean, tabId))));
    if (route?.fails) {
      setTimeout(() => errorListeners.forEach((l) => l({ url: clean, tabId, initiator, error: route.fails })), 5);
      throw new TypeError('Failed to fetch');
    }
    if ((typeof route === 'string' && route !== 'html') || route?.locations) {
      assert.equal(init.redirect, 'manual');
      const locations = route.locations ?? [route];
      const originUrl = `${firefox ? EXT_FF : EXT}/index.html`;
      if (tellsWhere) {
        setTimeout(() => {
          headerListeners.forEach((l) => l(headers(clean, locations, tabId, originUrl, route.status)));
          if (!firefox) listeners.forEach((l) => l({ url: clean, redirectUrl: route, tabId, initiator }));
        }, 5);
      }
      return { type: 'opaqueredirect', status: 0, ok: false, url: clean, headers: new Headers() };
    }
    const html = route === 'html';
    const body = html ? new TextEncoder().encode('<html>connexion') : route;
    return {
      type: 'basic', status: 200, ok: true, url: clean,
      headers: new Headers({ 'content-type': html ? 'text/html' : 'application/pdf' }),
      arrayBuffer: async () => body.slice().buffer,
    };
  };
}

const event = () => ({ addListener() {}, removeListener() {} });
let onMessage;
const chrome = {
  runtime: { id: 'abcdefgh', getURL: (p) => `${EXT}/${p}`, onInstalled: event(), onStartup: event(), onMessage: { addListener: (l) => (onMessage = l) } },
  storage: { local: { get: async () => ({}), set: async () => {} }, session: { get: async () => ({}), set: async () => {} }, onChanged: event() },
  cookies: { getAll: async () => [] },
  declarativeNetRequest: { getSessionRules: async () => [], getDynamicRules: async () => [], updateSessionRules: async () => {}, updateDynamicRules: async () => {} },
  webRequest: {},
};
for (const [name, set] of [['onBeforeRedirect', listeners], ['onHeadersReceived', headerListeners], ['onErrorOccurred', errorListeners]])
  chrome.webRequest[name] = { addListener: (l) => set.add(l), removeListener: (l) => set.delete(l) };
const ffChrome = {
  ...chrome,
  runtime: { ...chrome.runtime, getBrowserInfo: async () => ({}), getURL: (p) => `${EXT_FF}/${p}` },
  tabs: { getCurrent: (done) => done({ id: 7 }) },
  // Firefox n'émet pas onBeforeRedirect pour une redirection non suivie
  webRequest: { ...chrome.webRequest, onBeforeRedirect: undefined },
};
const anyEvents = new Proxy({}, { get: () => event() });
const worker = { ...chrome, webRequest: new Proxy(chrome.webRequest, { get: (t, k) => t[k] ?? event() }), webNavigation: anyEvents, contextMenus: { onClicked: event(), removeAll: (f) => f?.(), create() {} }, tabs: anyEvents, action: anyEvents };
vm.runInNewContext(fs.readFileSync(new URL('../extension/background.js', import.meta.url), 'utf8'), {
  chrome: worker, fetch: browserFetch(-1), URL, setTimeout, clearTimeout, crypto, btoa, console, Uint8Array, TextEncoder,
});
chrome.runtime.sendMessage = (msg, done) => onMessage(msg, { id: 'abcdefgh', url: `${EXT}/index.html` }, done);

globalThis.window = { location: { protocol: 'chrome-extension:', origin: EXT, search: '', hash: '' } };
globalThis.chrome = chrome;
globalThis.fetch = browserFetch(7, EXT);
const { fetchExtensionSourceDocument } = await import('../src/utils/browserExtensionBridge.ts');

async function open(url, table, answer = false, where = true) {
  routes = table;
  tellsWhere = where;
  calls = [];
  const questions = [];
  const res = await fetchExtensionSourceDocument({ sourceUrl: url }, (from, to) => (questions.push([from, to]), answer));
  assert.equal(listeners.size + headerListeners.size + errorListeners.size, 0);
  assert.ok(calls.every((c) => c.redirect === 'manual'));
  return { res, questions, asked: calls.map((c) => c.url) };
}
const A = 'https://a.example.com';
const B = 'https://b.example.com';

test('une redirection dans le même site est suivie sans question', async () => {
  const { res, questions } = await open(`${A}/lien#p2`, { [`${A}/lien`]: `${A}/facture.pdf`, [`${A}/facture.pdf`]: PDF });
  assert.ok(res.ok);
  assert.equal(res.fileName, 'facture.pdf');
  assert.equal(questions.length, 0);
});

test('vers un autre site, la question vient avant toute demande à ce site', async () => {
  const table = { [`${A}/1`]: `${A}/2`, [`${A}/2`]: `${B}/doc.pdf`, [`${B}/doc.pdf`]: PDF };
  const no = await open(`${A}/1`, table);
  assert.equal(no.res.errorCode, 'REDIRECT_DECLINED');
  assert.deepEqual(no.questions, [[`${A}/2`, `${B}/doc.pdf`]]);
  assert.deepEqual(no.asked, [`${A}/1`, `${A}/2`]);
  const yes = await open(`${A}/1`, table, true);
  assert.ok(yes.res.ok);
  assert.equal(yes.questions.length, 1);
});

test('un autre port ou un autre protocole est un autre site', async () => {
  for (const to of ['https://a.example.com:8443/d.pdf', 'http://a.example.com/d.pdf'])
    assert.equal((await open(`${A}/1`, { [`${A}/1`]: to, [to]: PDF })).questions.length, 1);
});

test('le même hôte en https, avec ou sans « www. », est le même site', async () => {
  const hops = [
    ['http://example.com', 'https://example.com'],
    ['https://example.com', 'https://www.example.com'],
    ['https://www.example.com', 'https://example.com'],
    ['http://example.com', 'https://www.example.com'],
    ['http://www.example.com:8080', 'http://example.com:8080'],
  ];
  for (const [from, to] of hops) {
    const { res, questions } = await open(`${from}/1`, { [`${from}/1`]: `${to}/d.pdf`, [`${to}/d.pdf`]: PDF });
    assert.ok(res.ok, `${from} → ${to}`);
    assert.equal(questions.length, 0);
    // La même règle quand la demande passe par le service worker.
    const worker = await open(`${from}/1`, { [`7 ${from}/1`]: 'html', [`-1 ${from}/1`]: `${to}/d.pdf`, [`${to}/d.pdf`]: PDF });
    assert.ok(worker.res.ok, `service worker, ${from} → ${to}`);
    assert.equal(worker.questions.length, 0);
  }
});

test('un nom qui ressemble, un autre port ou un retour en http reste un autre site', async () => {
  const hops = [
    ['https://example.com', 'https://www2.example.com'],
    ['https://example.com', 'https://docs.example.com'],
    ['https://example.com', 'https://www.example.org'],
    ['https://example.com', 'https://wwwexample.com'],
    ['https://www.example.com', 'http://example.com'],
    ['http://example.com:8080', 'https://example.com'],
    ['http://example.com', 'https://example.com:8443'],
  ];
  for (const [from, to] of hops) {
    const { res, questions } = await open(`${from}/1`, { [`${from}/1`]: `${to}/d.pdf`, [`${to}/d.pdf`]: PDF });
    assert.equal(res.errorCode, 'REDIRECT_DECLINED', `${from} → ${to}`);
    assert.equal(questions.length, 1);
  }
  const [http, https] = ['http://example.com', 'https://example.com'];
  const back = await open(`${http}/1`, { [`${http}/1`]: `${https}/2`, [`${https}/2`]: `${http}/d.pdf`, [`${http}/d.pdf`]: PDF });
  assert.deepEqual(back.questions, [[`${https}/2`, `${http}/d.pdf`]]);
  assert.equal(back.res.errorCode, 'REDIRECT_DECLINED');
});

test('sans adresse connue, hors du web ou en boucle : le document n’est pas chargé', async () => {
  const blocked = async (...args) => (await open(...args)).res.errorCode;
  assert.equal(await blocked(`${A}/1`, { [`${A}/1`]: `${B}/d.pdf` }, true, false), 'REDIRECT_BLOCKED');
  assert.equal(await blocked(`${A}/1`, { [`${A}/1`]: 'file:///home/user/note.pdf' }, true), 'REDIRECT_BLOCKED');
  assert.equal(await blocked(`${A}/1`, { [`${A}/1`]: `${A}/1` }, true), 'REDIRECT_BLOCKED');
});

test('le service worker rend la main à chaque redirection, avec la même question', async () => {
  const table = { [`7 ${A}/1`]: 'html', [`-1 ${A}/1`]: `${A}/2`, [`-1 ${A}/2`]: `${B}/doc.pdf`, [`${B}/doc.pdf`]: PDF };
  const no = await open(`${A}/1`, table);
  assert.equal(no.res.errorCode, 'REDIRECT_DECLINED');
  assert.ok(!no.asked.some((url) => url.startsWith(B)));
  const yes = await open(`${A}/1`, table, true);
  assert.ok(yes.res.ok);
  assert.deepEqual(yes.res.bytes, PDF);
  assert.equal(yes.res.fileName, 'doc.pdf');
});

// ---------- Firefox : la destination vient des en-têtes de la réponse 3xx
const workerFirefox = () => {
  const events = new Proxy(ffChrome.webRequest, { get: (t, k) => t[k] ?? (k === 'onBeforeRedirect' ? undefined : event()) });
  let handler;
  vm.runInNewContext(fs.readFileSync(new URL('../extension/background.js', import.meta.url), 'utf8'), {
    chrome: { ...worker, runtime: { ...ffChrome.runtime, onMessage: { addListener: (l) => (handler = l) } }, webRequest: events },
    fetch: browserFetch(-1, undefined), URL, setTimeout, clearTimeout, crypto, btoa, console, Uint8Array, TextEncoder,
  });
  return handler;
};

async function inFirefox(run) {
  const handler = workerFirefox();
  const before = { chrome: globalThis.chrome, window: globalThis.window, onMessage };
  firefox = true;
  onMessage = handler;
  globalThis.chrome = { ...ffChrome, runtime: { ...ffChrome.runtime, sendMessage: (msg, done) => handler(msg, { id: 'abcdefgh', url: `${EXT_FF}/index.html` }, done) } };
  globalThis.window = { location: { protocol: 'moz-extension:', origin: EXT_FF, search: '', hash: '' } };
  try {
    await run();
  } finally {
    firefox = false;
    forged = [];
    onMessage = before.onMessage;
    globalThis.chrome = before.chrome;
    globalThis.window = before.window;
  }
}

test('Firefox : redirection suivie dans le site, question avant un autre site', () => inFirefox(async () => {
  const same = await open(`${A}/1`, { [`${A}/1`]: { locations: ['/d.pdf'] }, [`${A}/d.pdf`]: PDF });
  assert.ok(same.res.ok);
  assert.equal(same.questions.length, 0);
  const no = await open(`${A}/1`, { [`${A}/1`]: `${B}/d.pdf`, [`${B}/d.pdf`]: PDF });
  assert.equal(no.res.errorCode, 'REDIRECT_DECLINED');
  assert.deepEqual(no.asked, [`${A}/1`]);
  const relay = await open(`${A}/1`, { [`7 ${A}/1`]: 'html', [`-1 ${A}/1`]: `${B}/d.pdf`, [`${B}/d.pdf`]: PDF });
  assert.equal(relay.res.errorCode, 'REDIRECT_DECLINED');
  assert.ok(!relay.asked.some((url) => url.startsWith(B)));
  const yes = await open(`${A}/1`, { [`7 ${A}/1`]: 'html', [`-1 ${A}/1`]: `${B}/d.pdf`, [`${B}/d.pdf`]: PDF }, true);
  assert.ok(yes.res.ok);
}));

test('Firefox : sans destination sûre venant de notre requête, rien n’est demandé ailleurs', () => inFirefox(async () => {
  const cases = [
    ['autre onglet', (url) => headers(url, [`${B}/x`], 8, `${EXT_FF}/index.html`)],
    ['page web', (url, tab) => headers(url, [`${B}/x`], tab, `${A}/page`)],
    ['autre extension', (url, tab) => headers(url, [`${B}/x`], tab, 'moz-extension://autre/index.html')],
    ['origine inconnue', (url, tab) => headers(url, [`${B}/x`], tab, undefined)],
    ['autre adresse', (url, tab) => headers(`${url}?autre`, [`${B}/x`], tab, `${EXT_FF}/index.html`)],
    ['réponse 200', (url, tab) => headers(url, [`${B}/x`], tab, `${EXT_FF}/index.html`, 200)],
  ];
  for (const [name, event] of cases) {
    forged = [event];
    const { res, questions, asked } = await open(`${A}/1`, { [`${A}/1`]: `${B}/d.pdf` }, true, false);
    assert.equal(res.errorCode, 'REDIRECT_BLOCKED', name);
    assert.equal(questions.length, 0, name);
    assert.deepEqual(asked, [`${A}/1`], name);
  }
  // La même règle pour les demandes du service worker (onglet -1).
  const background = `${EXT_FF}/_generated_background_page.html`;
  const workerCases = [
    ['onglet', (url) => headers(url, [`${B}/x`], 7, background)],
    ['page web', (url) => headers(url, [`${B}/x`], -1, `${A}/page`)],
    ['autre extension', (url) => headers(url, [`${B}/x`], -1, 'moz-extension://autre/page.html')],
    ['autre adresse', (url) => headers(`${url}?autre`, [`${B}/x`], -1, background)],
    ['réponse 200', (url) => headers(url, [`${B}/x`], -1, background, 200)],
  ];
  for (const [name, event] of workerCases) {
    forged = [(url, tab) => (tab === -1 ? event(url) : headers('', [], -2))];
    const { res, questions, asked } = await open(`${A}/1`, { [`7 ${A}/1`]: 'html', [`-1 ${A}/1`]: `${B}/d.pdf` }, true, false);
    assert.equal(res.errorCode, 'REDIRECT_BLOCKED', `service worker, ${name}`);
    assert.equal(questions.length, 0, name);
    assert.ok(!asked.some((url) => url.startsWith(B)), name);
  }
  forged = [];
  const workerTwice = await open(`${A}/1`, { [`7 ${A}/1`]: 'html', [`-1 ${A}/1`]: { locations: [`${A}/d.pdf`, `${B}/d.pdf`] } }, true);
  assert.equal(workerTwice.res.errorCode, 'REDIRECT_BLOCKED');
  assert.ok(!workerTwice.asked.some((url) => url.startsWith(B)));
  const twice = await open(`${A}/1`, { [`${A}/1`]: { locations: [`${A}/d.pdf`, `${B}/d.pdf`] } }, true);
  assert.equal(twice.res.errorCode, 'REDIRECT_BLOCKED');
  assert.deepEqual(twice.asked, [`${A}/1`]);
}));

test('Chromium : un en-tête d’un autre évènement ne change pas la destination', async () => {
  forged = [(url, tab) => headers(url, [`${B}/x`], tab, `${EXT}/index.html`)];
  const { res, questions } = await open(`${A}/1`, { [`${A}/1`]: `${A}/d.pdf`, [`${A}/d.pdf`]: PDF });
  forged = [];
  assert.ok(res.ok);
  assert.equal(questions.length, 0);
});

// ---------- messages
test('redirection hors du web : adresse non vérifiable, pas une erreur réseau', async () => {
  const fails = { fails: 'net::ERR_UNSAFE_REDIRECT' };
  assert.equal((await open(`${A}/1`, { [`${A}/1`]: fails })).res.errorCode, 'REDIRECT_BLOCKED');
  assert.equal((await open(`${A}/1`, { [`7 ${A}/1`]: 'html', [`-1 ${A}/1`]: fails })).res.errorCode, 'REDIRECT_BLOCKED');
  await inFirefox(async () => {
    const res = await open(`${A}/1`, { [`${A}/1`]: 'ftp://files.example.com/d.pdf' }, true);
    assert.equal(res.res.errorCode, 'REDIRECT_BLOCKED');
  });
});

test('une panne réseau donne une phrase traduite, pas le texte du navigateur', async () => {
  const { res } = await open(`${A}/1`, { [`${A}/1`]: { fails: 'net::ERR_CONNECTION_REFUSED' } });
  assert.equal(res.errorCode, 'NETWORK_ERROR');
  assert.notEqual(res.message, 'Failed to fetch');
});

test('fichier vide : le message le dit', async () => {
  const { res } = await open(`${A}/1`, { [`${A}/1`]: new Uint8Array(0) });
  assert.equal(res.errorCode, 'EMPTY_FILE');
});

test('trop gros pour le relais : le message le dit', async () => {
  const big = new Uint8Array(47 * 1024 * 1024 + 1);
  big.set(PDF);
  const { res } = await open(`${A}/1`, { [`7 ${A}/1`]: 'html', [`-1 ${A}/1`]: big });
  assert.equal(res.errorCode, 'TOO_LARGE');
});

/** Une page affichée après un envoi de formulaire, dont l'adresse répond ensuite selon `table`. */
async function afterPost(table) {
  let posted;
  let handler;
  const moved = [];
  routes = table;
  tellsWhere = true;
  calls = [];
  vm.runInNewContext(fs.readFileSync(new URL('../extension/background.js', import.meta.url), 'utf8'), {
    chrome: {
      ...worker,
      tabs: { ...event(), update: async (_, { url }) => moved.push(url), onRemoved: event(), onUpdated: event() },
      webRequest: new Proxy({ ...chrome.webRequest, onBeforeRequest: { addListener: (l) => (posted = l) } }, { get: (t, k) => t[k] ?? event() }),
      runtime: { ...chrome.runtime, onMessage: { addListener: (l) => (handler = l) } },
    },
    fetch: browserFetch(-1), URL, setTimeout, clearTimeout, crypto, btoa, console, Uint8Array, TextEncoder,
  });
  posted({ type: 'main_frame', tabId: 3, method: 'POST', url: `${A}/post` });
  const answer = await new Promise((done) =>
    handler({ type: 'KAONA_INTERCEPT_FALLBACK_PDF_DOC', url: `${A}/post` }, { id: 'abcdefgh', frameId: 0, url: `${A}/post`, tab: { id: 3 } }, done)
  );
  assert.equal(listeners.size + headerListeners.size + errorListeners.size, 0);
  assert.ok(calls.every((c) => c.redirect === 'manual'));
  // La réponse vient d'un autre contexte : recopiée pour être comparée.
  return { answer: { ...answer }, asked: calls.map((c) => c.url), moved };
}

test('après un envoi de formulaire, une redirection n’est pas suivie : le document reste où il est', async () => {
  for (const to of [`${B}/doc.pdf`, `${A}/doc.pdf`, { fails: 'net::ERR_UNSAFE_REDIRECT' }]) {
    const { answer, asked, moved } = await afterPost({ [`${A}/post`]: to, [`${B}/doc.pdf`]: PDF, [`${A}/doc.pdf`]: PDF });
    assert.deepEqual(answer, { ok: false, reason: 'post-only' });
    assert.deepEqual(asked, [`${A}/post`]);
    assert.deepEqual(moved, []);
  }
});

test('après un envoi de formulaire, une adresse qui rend le PDF s’ouvre ; une page ou une panne, non', async () => {
  const pdf = await afterPost({ [`${A}/post`]: PDF });
  assert.equal(pdf.answer.ok, true);
  assert.equal(pdf.moved.length, 1);
  assert.deepEqual((await afterPost({ [`${A}/post`]: 'html' })).answer, { ok: false, reason: 'post-only' });
  assert.deepEqual((await afterPost({ [`${A}/post`]: { fails: 'net::ERR_CONNECTION_REFUSED' } })).answer, { ok: false, reason: 'post-error' });
});

test('un site accepté une fois ne repose pas la question pour le même document', async () => {
  const { res, questions } = await open(`${A}/1`, { [`${A}/1`]: `${B}/x`, [`7 ${B}/x`]: 'html', [`-1 ${B}/x`]: PDF }, true);
  assert.ok(res.ok);
  assert.equal(questions.length, 1);
});
