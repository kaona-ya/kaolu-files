'use strict';

// A short list of files kept by the main process: the Drop Shelf and the files to send. The page
// sees an id, a name and a size; the paths stay here, and only a picker of the system, a real drop
// or a folder already allowed in Files can add one.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_ITEMS = 200;

class FileTray {
  constructor({ max = MAX_ITEMS, isUnsafe = () => false, onChange = () => {}, sameKey = (p) => p } = {}) {
    this.max = max;
    this.isUnsafe = isUnsafe;
    this.onChange = onChange;
    this.sameKey = sameKey;
    this.items = [];
  }

  /** Adds the files and folders that exist, in the order given; one already there stays where it is. */
  add(paths) {
    let added = 0;
    for (const raw of Array.isArray(paths) ? paths : []) {
      if (this.items.length >= this.max) break;
      if (typeof raw !== 'string' || !raw || this.isUnsafe(raw) || !path.isAbsolute(raw)) continue;
      const full = path.resolve(raw);
      const key = this.sameKey(full);
      if (this.items.some((x) => x.key === key)) continue;
      let st;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      if (!st.isFile() && !st.isDirectory()) continue;
      this.items.push({ id: crypto.randomUUID(), key, path: full, name: path.basename(full) || full, size: st.isFile() ? st.size : 0, folder: st.isDirectory() });
      added += 1;
    }
    if (added) this.onChange();
    return added;
  }

  remove(id) {
    const before = this.items.length;
    this.items = this.items.filter((x) => x.id !== id);
    if (this.items.length !== before) this.onChange();
  }

  clear() {
    if (!this.items.length) return;
    this.items = [];
    this.onChange();
  }

  /** Paths still on the disk; those that left it are dropped from the list. */
  paths(ids) {
    const wanted = Array.isArray(ids) ? new Set(ids) : null;
    const alive = this.items.filter((x) => fs.existsSync(x.path));
    if (alive.length !== this.items.length) {
      this.items = alive;
      this.onChange();
    }
    return alive.filter((x) => !wanted || wanted.has(x.id)).map((x) => x.path);
  }

  pathOf(id) {
    const item = this.items.find((x) => x.id === id);
    return item ? item.path : null;
  }

  /** What a page may know. */
  list() {
    return this.items.map(({ id, name, size, folder }) => ({ id, name, size, folder }));
  }
}

module.exports = { FileTray, MAX_ITEMS };
