import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allSelected,
  nextFavoriteState,
  pruneSelected,
  shareFileName,
  toggleAll,
  toggleSelected,
} from '../src/utils/librarySelection.ts';

test('toggleSelected adds then removes an entry', () => {
  const a = toggleSelected(new Set(), 'x');
  assert.deepEqual([...a], ['x']);
  const b = toggleSelected(a, 'x');
  assert.equal(b.size, 0);
  assert.equal(a.size, 1, 'the input set is not modified');
});

test('toggleAll selects every visible entry, then clears', () => {
  const visible = ['a', 'b', 'c'];
  const all = toggleAll(new Set(['a']), visible);
  assert.deepEqual([...all].sort(), visible);
  assert.equal(allSelected(all, visible), true);
  assert.equal(toggleAll(all, visible).size, 0);
  assert.equal(allSelected(new Set(), []), false, 'an empty list is never « all selected »');
});

test('pruneSelected drops removed entries and keeps the same set when nothing changed', () => {
  const s = new Set(['a', 'b']);
  assert.equal(pruneSelected(s, ['a', 'b', 'c']), s);
  assert.deepEqual([...pruneSelected(s, ['b'])], ['b']);
});

test('nextFavoriteState removes only when every selected entry is a favourite', () => {
  const entries = [
    { id: 'a', isFavorite: true },
    { id: 'b', isFavorite: false },
    { id: 'c', isFavorite: true },
  ];
  assert.equal(nextFavoriteState(new Set(['a', 'c']), entries), false);
  assert.equal(nextFavoriteState(new Set(['a', 'b']), entries), true);
  assert.equal(nextFavoriteState(new Set(), entries), true);
});

test('shareFileName adds the extension once', () => {
  assert.equal(shareFileName({ name: 'Contrat', ext: 'pdf' }), 'Contrat.pdf');
  assert.equal(shareFileName({ name: 'Livre.EPUB', ext: 'epub' }), 'Livre.EPUB');
  assert.equal(shareFileName({ title: '', ext: '' }), 'document');
});
