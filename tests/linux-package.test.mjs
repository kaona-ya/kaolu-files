import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// On Ubuntu 24.04 `libasound2` is a virtual name: listed first, apt may pick another sound
// library, and the app does not start.
test('the .deb asks for the real ALSA library first', () => {
  const sound = pkg.build.deb.depends.filter((d) => d.includes('libasound2'));
  assert.deepEqual(sound, ['libasound2t64 | libasound2']);
});
