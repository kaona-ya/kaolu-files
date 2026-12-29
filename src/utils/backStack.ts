// "Back" of the phone: every open layer (a folder level, a sheet, the selection mode…) registers what
// going back means for it, and the swipe from the left edge runs the most recent one.

export type BackHandler = () => void;

const stack: Array<{ id: number; handler: BackHandler }> = [];
let nextId = 1;

/** Registers a layer; the returned function removes it (wherever it is in the stack). */
export function pushBack(handler: BackHandler): () => void {
  const id = nextId++;
  stack.push({ id, handler });
  return () => {
    const i = stack.findIndex((e) => e.id === id);
    if (i >= 0) stack.splice(i, 1);
  };
}

export function hasBack(): boolean {
  return stack.length > 0;
}

/** Runs the top layer's back; false when nothing is registered. */
export function runBack(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.handler();
  return true;
}

/** Test helper: forget every layer. */
export function resetBackStack(): void {
  stack.length = 0;
}

export interface EdgeSwipe {
  /** Horizontal travel since the touch started, in px. */
  dx: number;
  /** Vertical travel, in px. */
  dy: number;
  /** Duration of the gesture, in ms. */
  ms: number;
}

/** Edge width (px) where a swipe back may start, as on iOS. */
export const EDGE_WIDTH = 24;

/** A swipe counts once it is mostly horizontal and long enough, or short but quick. */
export function swipeCommits({ dx, dy, ms }: EdgeSwipe): boolean {
  if (dx <= 0 || Math.abs(dy) > dx) return false;
  if (dx >= 80) return true;
  return dx >= 36 && dx / Math.max(ms, 1) >= 0.45;
}
