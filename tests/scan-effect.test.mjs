// Scan on a phone: the timeline of the effect, its settings, receipt or document, and what is read on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';

const { bloomFrame, BLOOM_MS, BLOOM_READY_MS } = await import('../src/utils/scanBloom.ts');
const { kindFromShape, looksLikeReceipt, readReceipt } = await import('../src/utils/receiptRead.ts');
const { SCAN_ROWS } = await import('../src/i18n/scanStrings.ts');
const lines = (text, confidence = 92) => text.trim().split('\n').map((t) => ({ text: t.trim(), confidence }));

const TICKET = lines(`CAFÉ SOLSTICE
8 rue des Tilleuls, Valmont
29/12/2026 09:42
Ticket n° 2231 Table 6
Café crème 3,20
Cappuccino 4,50
Croissant amandes 3,60
Eau pétillante 2,80
Total HT 12,82
TVA 10 % 1,28
TOTAL 14,10 €
Carte **** 0000 14,10
Merci et à bientôt`);

test('the light crosses the page, then the paper opens and nothing is left of it', () => {
  const page = { cy: 400, h: 500, tilt: -0.04 };
  const at = (t) => bloomFrame(t, page, 900);
  assert.equal(at(0).ring, 0);
  assert.ok(at(400).band < 200 && at(1800).band > 600 && at(1900).band > 1e4);
  assert.equal(at(2100).ring, 0);
  assert.equal(Math.round(at(BLOOM_READY_MS).ring), 900);
  assert.ok(at(BLOOM_MS).ringLight === 0 && at(BLOOM_MS).bandLight === 0);
  let last = 0;
  for (let t = 0; t <= BLOOM_MS; t += 16) {
    assert.ok(at(t).ring >= last);
    last = at(t).ring;
  }
});

test('receipt or document: the shape says it, or the text in between', () => {
  assert.equal(kindFromShape(800, 2000), 'receipt');
  assert.equal(kindFromShape(1414, 2000), 'document');
  assert.equal(kindFromShape(2000, 1414), 'document');
  assert.equal(kindFromShape(1100, 2000), 'unsure');
  assert.ok(looksLikeReceipt(TICKET));
  assert.ok(!looksLikeReceipt(lines('Nous certifions que la personne désignée est assurée\nTotal 12,00 €')));
});

test('a clear receipt gives its shop, its day and amounts that add up', () => {
  assert.deepEqual(readReceipt(TICKET), {
    merchant: 'CAFÉ SOLSTICE', date: '2026-12-29', time: '09:42', currency: 'EUR', net: 12.82, tax: 1.28, total: 14.1,
  });
  assert.equal(readReceipt(lines('CORNER SHOP\nSubtotal $1,200.00\nTax $96.00\nTotal $1,296.00')).total, 1296);
});

test('a doubt is left out', () => {
  assert.equal(readReceipt(lines('CAFÉ SOLSTICE\nTOTAL 14,10 €', 45)).total, null, 'badly read');
  assert.equal(readReceipt(lines('TOTAL 14,10 €\nNet à payer 19,10 €')).total, null, 'two totals');
  const off = readReceipt(lines('Total HT 12,82\nTVA 1,99\nTOTAL 14,10 €'));
  assert.deepEqual([off.net, off.tax, off.total], [null, null, 14.1], 'amounts that do not add up');
  assert.equal(readReceipt(lines('Total $5.00\n03/04/2026')).date, '', 'day or month first');
  assert.equal(readReceipt(lines('Total 5,00 €\n31/02/2026')).date, '');
  assert.equal(readReceipt(lines('Total articles 4\nTotal remise 2,00\nTOTAL 14,10')).total, 14.1);
  assert.equal(readReceipt([]).merchant, '');
});

test('the texts exist in the 15 languages', () => {
  for (const [key, row] of Object.entries(SCAN_ROWS)) {
    const all = row.split('|');
    assert.equal(all.length, 15, key);
    assert.ok(all.every((x) => x && x === x.trim()), key);
  }
});
