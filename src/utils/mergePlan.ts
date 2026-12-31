/** What a merge will make, before any file is read again: pages kept, blank pages, where each file starts. */

export interface MergeSource {
  id: string;
  name: string;
  pages: number;
  /** Pages asked for ("1-3, 7"); empty = all of them. */
  range: string;
}

export interface MergePart {
  id: string;
  name: string;
  /** Pages kept, from 0, in the order typed. */
  pages: number[];
  /** Page of the final document this file starts on, from 0. */
  start: number;
  blankAfter: boolean;
}

/** Pages of "1-3, 7" in the order typed, from 0; null when it says nothing usable. */
export function pagesOfRange(range: string, total: number): number[] | null {
  const text = range.trim();
  if (!text) return Array.from({ length: total }, (_, i) => i);
  const out: number[] = [];
  for (const part of text.split(/[,;\s]+(?![-–])/).filter(Boolean)) {
    const m = part.replace(/\s/g, '').match(/^(\d+)(?:[-–](\d*))?$/);
    if (!m) return null;
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : m[2] === '' ? total : Number(m[2]);
    if (from < 1 || to < 1 || from > total || to > total) return null;
    const step = to < from ? -1 : 1;
    for (let p = from; p !== to + step; p += step) out.push(p - 1);
  }
  return out.length ? out : null;
}

export function mergePlan(sources: MergeSource[], options: { contents: boolean; blankAfterOdd: boolean }): { parts: MergePart[]; total: number } | null {
  let at = options.contents ? contentsPages(sources.length) : 0;
  const parts: MergePart[] = [];
  for (const [i, s] of sources.entries()) {
    const pages = pagesOfRange(s.range, s.pages);
    if (!pages) return null;
    const blankAfter = options.blankAfterOdd && pages.length % 2 === 1 && i < sources.length - 1;
    parts.push({ id: s.id, name: s.name, pages, start: at, blankAfter });
    at += pages.length + (blankAfter ? 1 : 0);
  }
  return { parts, total: at };
}

export const CONTENTS_LINES = 26;
/** Pages taken by the contents. For two-sided printing nothing is added: it is one more sheet side. */
export function contentsPages(files: number): number {
  return Math.max(1, Math.ceil(files / CONTENTS_LINES));
}
