import test from 'node:test';
import assert from 'node:assert/strict';
import { hasBack, pushBack, resetBackStack, runBack, swipeCommits } from '../src/utils/backStack.ts';

test('the most recent layer goes back first, and a removed layer is skipped', () => {
  resetBackStack();
  const calls = [];
  const offA = pushBack(() => calls.push('a'));
  const offB = pushBack(() => calls.push('b'));
  const offC = pushBack(() => calls.push('c'));
  offB();
  assert.equal(runBack(), true);
  offC();
  assert.equal(runBack(), true);
  offA();
  assert.equal(runBack(), false);
  assert.equal(hasBack(), false);
  assert.deepEqual(calls, ['c', 'a']);
});

test('a swipe commits when long, or short and quick, and mostly horizontal', () => {
  assert.equal(swipeCommits({ dx: 90, dy: 10, ms: 600 }), true);
  assert.equal(swipeCommits({ dx: 40, dy: 5, ms: 60 }), true);
  assert.equal(swipeCommits({ dx: 40, dy: 5, ms: 400 }), false);
  assert.equal(swipeCommits({ dx: 90, dy: 120, ms: 200 }), false);
  assert.equal(swipeCommits({ dx: -90, dy: 0, ms: 100 }), false);
});
