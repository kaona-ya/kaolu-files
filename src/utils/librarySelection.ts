// Multiple selection of the phone library: pure helpers, kept apart from the view so they can be tested.

/** Adds the entry when it is absent, removes it when present. */
export function toggleSelected(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** True when every visible entry is selected (and there is at least one). */
export function allSelected(selected: ReadonlySet<string>, visibleIds: readonly string[]): boolean {
  return visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
}

/** « Select all » selects every visible entry; pressed again when all are selected, it clears. */
export function toggleAll(selected: ReadonlySet<string>, visibleIds: readonly string[]): Set<string> {
  return allSelected(selected, visibleIds) ? new Set() : new Set(visibleIds);
}

/** Drops the ids that no longer exist (entry removed elsewhere). Returns the same set when unchanged. */
export function pruneSelected(selected: Set<string>, existingIds: readonly string[]): Set<string> {
  const exists = new Set(existingIds);
  let changed = false;
  const next = new Set<string>();
  for (const id of selected) {
    if (exists.has(id)) next.add(id);
    else changed = true;
  }
  return changed ? next : selected;
}

/** Favourite action: when every selected entry already is a favourite it removes them, else it adds. */
export function nextFavoriteState(
  selected: ReadonlySet<string>,
  entries: ReadonlyArray<{ id: string; isFavorite?: boolean }>
): boolean {
  const chosen = entries.filter((e) => selected.has(e.id));
  return !(chosen.length > 0 && chosen.every((e) => e.isFavorite));
}

/** Share file name of an entry: its name, with the extension added when missing. */
export function shareFileName(entry: { name?: string; title?: string; ext?: string }): string {
  const ext = (entry.ext || '').toLowerCase().replace(/^\./, '');
  const base = (entry.name || entry.title || 'document').trim() || 'document';
  if (!ext || base.toLowerCase().endsWith(`.${ext}`)) return base;
  return `${base}.${ext}`;
}
