// Un PDF chiffré n'est jamais réécrit : ses flux ne se recopient pas sans le déchiffrement.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './helpers/app-loader.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt-lite';

const engine = await import('../src/utils/pdfEngine.ts');
const pro = await import('../src/utils/pdfProTools.ts');
const enterprise = await import('../src/utils/pdfEnterpriseTools.ts');

async function plainPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.setTitle('Releve invente');
  doc.addPage([300, 300]).drawText('Solde invente 42', { x: 20, y: 200, size: 12, font });
  return doc.save();
}
const restricted = async () => encryptPDF(await plainPdf(), '', { ownerPassword: 'proprio', allowModifying: false });
const locked = async () => encryptPDF(await plainPdf(), 'ouvre-moi', { ownerPassword: 'proprio' });

const exportOptions = (source) => ({
  sourceDocs: [source.sourceDoc],
  pages: source.pages,
  annotations: [],
  watermark: { enabled: false, text: '', opacity: 0.2, fontSize: 48, color: '#000000', angle: 0, position: 'diagonal' },
  metadata: source.metadata,
  exportSettings: { format: 'pdf', compressionPreset: 'lossless', imageQuality: 0.9, dpiScale: 2, flattenSignatures: false, pageNumbering: 'none' },
});

test('un PDF restreint s’ouvre pour la lecture, marqué protégé, sans titre illisible', async () => {
  const opened = await engine.inspectPdfBytes(await restricted(), 'releve.pdf');
  assert.equal(opened.sourceDoc.isProtected, true);
  assert.equal(opened.metadata.title, 'releve');
});

test('un PDF restreint n’est pas exporté', async () => {
  const opened = await engine.inspectPdfBytes(await restricted(), 'releve.pdf');
  await assert.rejects(engine.exportWorkspaceToPdfBytes(exportOptions(opened)), { name: 'ProtectedPdfError' });
});

test('un PDF à mot de passe d’ouverture n’est pas ouvert sans lui', async () => {
  const bytes = await locked();
  assert.equal(await pro.checkIfPdfRequiresPassword(bytes), true);
  await assert.rejects(engine.inspectPdfBytes(bytes, 'prive.pdf'), { name: 'ProtectedPdfError' });
});

test('mise en page, en-têtes et réparation refusent un PDF chiffré', async () => {
  const bytes = await restricted();
  for (const run of [
    () => engine.createTwoUpPdfBytes(bytes),
    () => pro.createFourUpPdfBytes(bytes),
    () => pro.createBookletPdfBytes(bytes),
    () => pro.sanitizeAndRepairPdfBytes(bytes, false),
    () => enterprise.applyLegalHeaderFooterAndBatesToPdfBytes(bytes, { enabled: true, batesEnabled: false, headerLeft: 'x', headerCenter: '', headerRight: '', footerLeft: '', footerCenter: '', footerRight: '' }, 't'),
  ]) {
    await assert.rejects(run(), { name: 'ProtectedPdfError' });
  }
});

test('aucun autre chargement de PDF ne passe outre le chiffrement', () => {
  const files = fs.readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter((f) => /\.tsx?$/.test(f));
  const skipping = files.filter((f) => fs.readFileSync(new URL(`../src/${f.replace(/\\/g, '/')}`, import.meta.url), 'utf8').includes('ignoreEncryption'));
  assert.deepEqual(skipping.map((f) => f.replace(/\\/g, '/')), ['utils/pdfProtection.ts']);
});

const textOf = async (bytes, password) => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: bytes.slice(), password, isEvalSupported: false }).promise;
  let out = '';
  for (let i = 1; i <= doc.numPages; i++) out += (await (await doc.getPage(i)).getTextContent()).items.map((t) => t.str).join(' ');
  return out;
};

test('un PDF ordinaire s’exporte avec son texte', async () => {
  const opened = await engine.inspectPdfBytes(await plainPdf(), 'releve.pdf');
  assert.match(await textOf(await engine.exportWorkspaceToPdfBytes(exportOptions(opened))), /Solde invente 42/);
});

test('une fusion qui contient un PDF restreint n’est pas écrite', async () => {
  const a = await engine.inspectPdfBytes(await plainPdf(), 'a.pdf');
  const b = await engine.inspectPdfBytes(await restricted(), 'b.pdf');
  const options = exportOptions(a);
  options.sourceDocs.push(b.sourceDoc);
  options.pages = [...a.pages, ...b.pages];
  await assert.rejects(engine.exportWorkspaceToPdfBytes(options), { name: 'ProtectedPdfError' });
});

test('export avec mot de passe et en-tête : le contenu reste lisible avec le mot de passe', async () => {
  const opened = await engine.inspectPdfBytes(await plainPdf(), 'releve.pdf');
  const options = exportOptions(opened);
  Object.assign(options.exportSettings, { passwordProtected: true, userPassword: 'mdp' });
  const header = { enabled: true, batesEnabled: false, headerLeft: 'ENTETE', headerCenter: '', headerRight: '', footerLeft: '', footerCenter: '', footerRight: '' };
  const out = await engine.exportWorkspaceToPdfBytes({
    ...options,
    postProcess: (bytes) => enterprise.applyLegalHeaderFooterAndBatesToPdfBytes(bytes, header, 't'),
  });
  assert.equal(await pro.checkIfPdfRequiresPassword(out), true);
  const text = await textOf(out, 'mdp');
  assert.match(text, /Solde invente 42/);
  assert.match(text, /ENTETE/);
});

for (const kind of ['rc4', 'aes256']) {
  test(`un PDF restreint à flux d’objets (${kind}) s’ouvre en lecture seule et ne s’exporte pas`, async () => {
    const bytes = new Uint8Array(fs.readFileSync(new URL(`./fixtures/restricted-object-streams-${kind}.pdf`, import.meta.url)));
    const opened = await engine.inspectPdfBytes(bytes, 'releve.pdf');
    assert.equal(opened.sourceDoc.isProtected, true);
    assert.deepEqual(opened.pages.map((p) => [p.width, p.height]), Array(3).fill([300, 300]));
    await assert.rejects(engine.exportWorkspaceToPdfBytes(exportOptions(opened)), { name: 'ProtectedPdfError' });
  });
}
