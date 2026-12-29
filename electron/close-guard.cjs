// Closing or quitting with unsaved documents: the page asks the person first, whatever the way in
// (title bar, Alt+F4, taskbar, Cmd+Q, tray). Never in the way of a page that does not answer, nor
// of the system shutting down.

/** How long the page has to say it is asking; past it, the window closes. */
const ANSWER_MS = 5000;
/** A shutdown another app cancelled is forgotten after this. */
const SESSION_END_MS = 2 * 60 * 1000;

/**
 * `ask(quit)` sends the request to the page and returns false when it cannot be reached.
 * `leave(quit)` closes the window, or quits.
 */
function createCloseGuard({ ask, leave, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let unsaved = false;
  let accepted = false;
  let sessionEndAt = -Infinity;
  let timer = null;

  const stopWaiting = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  const sessionIsEnding = () => now() - sessionEndAt < SESSION_END_MS;

  return {
    /** True while the system is shutting down or logging out. */
    sessionIsEnding,
    /** The page has, or no longer has, unsaved documents. */
    setUnsaved(value) {
      unsaved = value === true;
    },
    /** The person chose, or nothing is left to ask: the next close goes through. */
    accept() {
      stopWaiting();
      accepted = true;
    },
    /** The page is showing the question: it answers when the person does. */
    asking() {
      stopWaiting();
    },
    /** The system is shutting down or logging out. */
    sessionEnding() {
      sessionEndAt = now();
      stopWaiting();
    },
    /** New page, new window, or a window kept in the background: earlier answers no longer count. */
    reset({ page = false } = {}) {
      stopWaiting();
      accepted = false;
      if (page) unsaved = false;
    },
    /** True when the close must wait for the person's answer. */
    holds(quit) {
      if (!unsaved || accepted || sessionIsEnding()) return false;
      if (!ask(quit)) return false;
      stopWaiting();
      timer = setTimer(() => {
        timer = null;
        accepted = true;
        leave(quit);
      }, ANSWER_MS);
      return true;
    },
  };
}

module.exports = { ANSWER_MS, SESSION_END_MS, createCloseGuard };
