// node --test tests/services.test.mjs: service addresses come from the configuration, never from the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadServices, cleanUrl } = require('../electron/services.cjs');
const none = '/nonexistent/services.json';

test('without any value everything is empty: the features stay off', () => {
  assert.deepEqual(loadServices({ env: {}, file: none }), {
    api: '', site: '', approvePage: '', downloadsUrl: '', bugRelay: '',
  });
});

test('values from the environment, derived addresses built from the site', () => {
  const s = loadServices({
    env: {
      KAONA_API: 'https://api.example.com/',
      KAONA_SITE: 'https://www.example.com',
      KAONA_BUG_RELAY: 'https://relay.example.com/api/bug-report',
    },
    file: none,
  });
  assert.equal(s.api, 'https://api.example.com');
  assert.equal(s.approvePage, 'www.example.com/id/approve');
  assert.equal(s.downloadsUrl, 'https://www.example.com/downloads#kaona-files');
  assert.equal(s.bugRelay, 'https://relay.example.com/api/bug-report');
});

test('an unusable address is dropped, never widened', () => {
  for (const bad of ['http://api.example.com', 'ftp://api.example.com', 'https://u:p@api.example.com', 'not a url', '']) {
    assert.equal(cleanUrl(bad), '', bad);
  }
  assert.equal(cleanUrl('http://localhost:8080/'), 'http://localhost:8080');
});

test('services: a value left from an older configuration is ignored, the others still load', () => {
  const s = loadServices({
    env: { KAONA_SHARE_URL: 'https://share.example.com', KAONA_BUG_RELAY: 'https://relay.example.com/api/bug-report' },
    file: none,
  });
  assert.equal(JSON.stringify(s).includes('share.example.com'), false);
  assert.equal(s.bugRelay, 'https://relay.example.com/api/bug-report');
});

test('the installed app keeps the addresses of its build, whatever the environment says', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-services-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'services.local.json');
  fs.writeFileSync(file, JSON.stringify({ KAONA_API: 'https://api.example.com' }));
  const env = { KAONA_API: 'https://other.example.net', KAONA_SITE: 'https://other.example.net' };
  const s = loadServices({ env, file, packaged: true });
  assert.equal(s.api, 'https://api.example.com');
  assert.equal(s.site, '');
  assert.equal(loadServices({ env, file }).api, 'https://other.example.net', 'source checkout: environment first');
  const main = fs.readFileSync(new URL('../electron/main.cjs', import.meta.url), 'utf8');
  assert.match(main, /loadServices\(\{ packaged: app\.isPackaged \}\)/);
});
