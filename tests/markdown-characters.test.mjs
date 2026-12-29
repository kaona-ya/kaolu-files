// Markdown, texte, EPUB et FB2 passent par ce convertisseur : aucun caractère ne disparaît,
// et ce qui ne peut pas être écrit est signalé dans le document.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';

const { convertMarkdownOrTextToPdfBytes } = await import('../src/utils/pdfProTools.ts');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

async function textOf(bytes) {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  let out = '';
  for (let i = 1; i <= doc.numPages; i++) out += ' ' + (await (await doc.getPage(i)).getTextContent()).items.map((t) => t.str).join('');
  return out.replace(/\s+/g, ' ');
}
const convert = async (md) => textOf(await convertMarkdownOrTextToPdfBytes(md, 'Essai'));

test('œ, €, l’espace fine des milliers et la ponctuation restent', async () => {
  const text = await convert('# Cœur, 1 250 €\n\nMa sœur paie 40 € à Œuvre — « l’été »…');
  assert.ok(text.includes('Cœur, 1 250 €'), text);
  assert.ok(text.includes('Ma sœur paie 40 € à Œuvre — « l’été »…'), text);
});

test('polonais, russe et grec s’écrivent, dans le titre comme dans le code', async () => {
  const text = await convert('# Łódź\n\nДоговор и Αθήνα\n\n- **Łąka** et `Ключ`\n\n```\nζ = Жук\n```\n\n| Żak |\n|---|\n| Ωμέγα |');
  for (const word of ['Łódź', 'Договор', 'Αθήνα', 'Łąka', 'Ключ', 'ζ = Жук', 'Żak', 'Ωμέγα']) assert.ok(text.includes(word), `${word} : ${text}`);
  assert.ok(!text.includes('□'));
});

test('ce qui ne peut pas être écrit est marqué et annoncé', async () => {
  const text = await convert('# Contrat 合同\n\nSigné.');
  assert.ok(text.includes('Contrat □□'), text);
  assert.match(text, /2 caractère\(s\) non pris en charge/);
  assert.match(text, /2 unsupported character\(s\)/);
});

test('une très longue suite sans espace passe à la ligne au lieu de sortir de la page', async () => {
  const bytes = await convertMarkdownOrTextToPdfBytes('a'.repeat(400), 'Essai');
  const doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  const page = await doc.getPage(1);
  for (const item of (await page.getTextContent()).items) assert.ok(item.transform[4] + item.width <= page.view[2], item.str);
});

async function operatorsOf(md) {
  const doc = await pdfjs.getDocument({ data: await convertMarkdownOrTextToPdfBytes(md, 'Essai'), isEvalSupported: false }).promise;
  return JSON.stringify((await (await doc.getPage(1)).getOperatorList()).fnArray);
}

test('une croix ou une coche en tête de liste ne devient pas une case cochée', async () => {
  const bullet = await operatorsOf('- Livraison');
  for (const mark of ['❌', '✖️', '✗', '☒', '✅', '✓', '✔️', '☑']) {
    assert.equal(await operatorsOf(`- ${mark} Livraison`), bullet, mark);
  }
  for (const no of ['❌', '✖️', '✗', '✘', '☒']) assert.match(await convert(`- ${no} Livraison`), /\(X\)\s+Livraison/);
  for (const yes of ['✅', '✓', '✔️', '☑']) assert.match(await convert(`- ${yes} Livraison`), /\[OK\]\s+Livraison/);
});

test('une case vide reste une case vide', async () => {
  assert.equal(await operatorsOf('- ☐ Livraison'), await operatorsOf('- [ ] Livraison'));
});

test('une tabulation ou un retour chariot seul n’empêche pas la conversion', async () => {
  assert.match(await convert('- lait\t2 litres\n\n**a\tb** et `c\td`\n\n# Titre\tsuite\n\n| x\ty | z |\n\nun\rdeux'), /lait\s+2 litres.*a\s+b.*c\s+d.*Titre\s+suite.*x\s+y.*un.*deux/);
  await convertMarkdownOrTextToPdfBytes('texte', 'Titre\tcollé\nici');
});

test('un long texte se convertit en temps linéaire', async () => {
  const words = ['однажды', 'история', 'вымышленный', 'глава', 'долгая', 'зима'];
  let text = '';
  for (let i = 0; text.length < 300_000; i++) text += words[i % words.length] + (i % 80 === 79 ? '\n\n' : ' ');
  await convert('Ж');
  const start = performance.now();
  await convertMarkdownOrTextToPdfBytes(text, 'Essai');
  const seconds = (performance.now() - start) / 1000;
  assert.ok(seconds < 1.8, `${seconds.toFixed(1)} s`);
});
