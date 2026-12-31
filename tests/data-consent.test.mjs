// L'accord demandé par Firefox avant qu'une donnée quitte l'extension ; ailleurs, rien à demander.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';

const { askToShare, mayShare } = await import('../src/utils/dataConsent.ts');

function runIn(protocol, permissions) {
  globalThis.window = { location: { protocol } };
  globalThis.browser = permissions && { permissions };
}

test('hors de Firefox, la réponse est oui sans rien demander', async () => {
  const never = () => assert.fail('aucune demande attendue');
  for (const protocol of ['chrome-extension:', 'app:', 'https:']) {
    runIn(protocol, { contains: never, request: never });
    assert.equal(await mayShare('websiteContent'), true);
    assert.equal(await askToShare('websiteContent'), true);
  }
});

test('dans Firefox, la réponse est celle de la personne', async () => {
  for (const answer of [true, false]) {
    const asked = [];
    const reply = async (what) => (asked.push(what), answer);
    runIn('moz-extension:', { contains: reply, request: reply });
    assert.equal(await mayShare('technicalAndInteraction'), answer);
    assert.equal(await askToShare('websiteContent'), answer);
    assert.deepEqual(asked, [{ data_collection: ['technicalAndInteraction'] }, { data_collection: ['websiteContent'] }]);
  }
});

test('dans Firefox, une erreur ou une interface absente vaut non', async () => {
  const fails = async () => { throw new Error('refusé'); };
  for (const permissions of [{ contains: fails, request: fails }, undefined]) {
    runIn('moz-extension:', permissions);
    assert.equal(await mayShare('websiteContent'), false);
    assert.equal(await askToShare('websiteContent'), false);
  }
});
