// Filigrane anti-usurpation : la mention écrite sur le document suit la langue de l'interface.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './helpers/app-loader.mjs';
import './helpers/canvas-dom.mjs';

const { setPhraseLanguage } = await import('../src/i18n/phrases.ts');
const { ANTI_USURPATION_PRESETS, buildAntiUsurpationStatement } = await import('../src/utils/antiUsurpationEngine.ts');

const FRENCH = /[À-ÿ]|\b(?:destin|uniquement|usurpation|copie|interdite|dossier|location)/i;
const empty = { recipient: '', purpose: '', dateStr: '01/02/2027' };

test('en anglais, aucune mention ne reste en français', () => {
  setPhraseLanguage('en');
  try {
    const statements = [
      buildAntiUsurpationStatement(empty),
      ...ANTI_USURPATION_PRESETS.map((p) =>
        buildAntiUsurpationStatement({ ...empty, recipient: 'Example Homes', purpose: p.defaultPurpose })
      ),
    ];
    assert.equal(statements.length, 7);
    for (const { primaryLine, secondaryLine } of statements) {
      assert.doesNotMatch(primaryLine, FRENCH);
      assert.doesNotMatch(secondaryLine, FRENCH);
    }
    assert.equal(statements[1].primaryLine, 'DOCUMENT ONLY FOR: EXAMPLE HOMES — 01/02/2027');
  } finally {
    setPhraseLanguage('fr');
  }
});

test('en français, la mention ne change pas', () => {
  setPhraseLanguage('fr');
  const { primaryLine, secondaryLine } = buildAntiUsurpationStatement({
    ...empty, recipient: 'Maisons Exemple', purpose: ANTI_USURPATION_PRESETS[0].defaultPurpose,
  });
  assert.equal(primaryLine, 'DOCUMENT EXCLUSIVEMENT DESTINÉ À : MAISONS EXEMPLE — LE 01/02/2027');
  assert.equal(secondaryLine, "Dossier de candidature location uniquement • Copie protégée contre l'usurpation d'identité");
});

test('un élément sélectionné suit le doigt, et un geste repris par le défilement le remet en place', () => {
  const editor = fs.readFileSync(new URL('../src/components/PdfPageEditor.tsx', import.meta.url), 'utf8');
  assert.match(editor, /touchAction: isSelected && activeTool !== 'pan' \? 'none' : undefined/);
  assert.match(editor, /addEventListener\('pointercancel', handlePointerCancel\)/);
});
