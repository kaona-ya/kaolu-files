// Le manifeste construit pour Firefox, à partir de celui de l'extension.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { firefoxManifest } from '../scripts/firefox-manifest.mjs';

test('Firefox reçoit un script de fond, le manifeste d’origine ne change pas', () => {
  const source = JSON.parse(fs.readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
  const before = structuredClone(source);
  const built = firefoxManifest(source);
  assert.deepEqual(built.background, { scripts: ['background.js'] });
  assert.equal(built.browser_specific_settings.gecko.strict_min_version, '140.0');
  assert.deepEqual(built.browser_specific_settings.gecko.data_collection_permissions, {
    required: ['none'],
    optional: ['technicalAndInteraction', 'personallyIdentifyingInfo', 'websiteContent'],
  });
  assert.deepEqual(source, before);
  assert.deepEqual(source.background, { service_worker: 'background.js' });
});
