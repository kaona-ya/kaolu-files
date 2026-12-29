// Fermer ou quitter avec un document modifié : la question passe d'abord, sans jamais retenir une
// appli qui ne répond plus ni un ordinateur qui s'éteint.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { ANSWER_MS, SESSION_END_MS, createCloseGuard } = createRequire(import.meta.url)('../electron/close-guard.cjs');

function setup({ reachable = true } = {}) {
  const log = { asked: [], left: [] };
  let clock = 0;
  let pending = null;
  const guard = createCloseGuard({
    ask: (quit) => { if (reachable) log.asked.push(quit); return reachable; },
    leave: (quit) => log.left.push(quit),
    now: () => clock,
    setTimer: (run, ms) => (pending = { run, at: clock + ms }),
    clearTimer: (timer) => { if (pending === timer) pending = null; },
  });
  const pass = (ms) => {
    clock += ms;
    if (pending && pending.at <= clock) { const { run } = pending; pending = null; run(); }
  };
  return { guard, log, pass };
}

test('rien à enregistrer : la fenêtre se ferme tout de suite', () => {
  const { guard, log } = setup();
  assert.equal(guard.holds(false), false);
  guard.setUnsaved(true);
  guard.setUnsaved(false);
  assert.equal(guard.holds(true), false);
  assert.deepEqual(log.asked, []);
});

test('un document modifié : la question, puis la réponse de la personne', () => {
  const { guard, log, pass } = setup();
  guard.setUnsaved(true);
  assert.equal(guard.holds(false), true);
  guard.asking();
  pass(ANSWER_MS * 100);
  assert.deepEqual(log.left, [], 'elle a tout son temps');
  assert.equal(guard.holds(true), true, 'une seconde demande la repose');
  guard.asking();
  guard.accept();
  assert.equal(guard.holds(true), false);
  assert.deepEqual(log.asked, [false, true]);
});

test('une page qui ne répond pas ne retient pas l’appli', () => {
  const { guard, log, pass } = setup();
  guard.setUnsaved(true);
  assert.equal(guard.holds(true), true);
  pass(ANSWER_MS - 1);
  assert.deepEqual(log.left, []);
  pass(1);
  assert.deepEqual(log.left, [true]);
  assert.equal(guard.holds(true), false);
  const gone = setup({ reachable: false });
  gone.guard.setUnsaved(true);
  assert.equal(gone.guard.holds(false), false);
});

test('l’ordinateur s’éteint : rien n’est demandé ni retenu', () => {
  const { guard, log, pass } = setup();
  guard.setUnsaved(true);
  assert.equal(guard.sessionIsEnding(), false);
  guard.sessionEnding();
  assert.equal(guard.sessionIsEnding(), true);
  assert.equal(guard.holds(true), false);
  assert.deepEqual(log.asked, []);
  pass(SESSION_END_MS);
  assert.equal(guard.sessionIsEnding(), false);
  assert.equal(guard.holds(true), true, 'arrêt annulé : la question revient');
});

test('fenêtre gardée en arrière-plan ou page rechargée : une ancienne réponse ne compte plus', () => {
  const { guard } = setup();
  guard.setUnsaved(true);
  guard.accept();
  guard.reset();
  assert.equal(guard.holds(false), true);
  guard.reset({ page: true });
  assert.equal(guard.holds(false), false);
});

test('le signal d’arrêt du système passe par la même porte', () => {
  const main = readFileSync(new URL('../electron/main.cjs', import.meta.url), 'utf8');
  assert.match(main, /process\.on\('SIGTERM', \(\) => \{\s*closeGuard\.sessionEnding\(\);\s*app\.quit\(\);/);
  assert.match(main, /powerMonitor\.on\('shutdown', \(\) => closeGuard\.sessionEnding\(\)\)/);
  for (const event of ['query-session-end', 'session-end']) assert.match(main, new RegExp(`'${event}', \\(\\) => closeGuard\\.sessionEnding\\(\\)`));
});
