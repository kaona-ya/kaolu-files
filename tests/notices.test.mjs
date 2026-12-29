// Messages brefs, boîtes du partage local et page du téléphone : dans les quinze langues, et
// aucun texte écrit en dur à ces endroits.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { NOTICE_STRINGS, noticeString } from '../src/i18n/noticeStrings.ts';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const { NATIVE_LOCALES, STRINGS, COUNTED, nativeLocale, nativeString, countedString } = require('../electron/native-strings.cjs');
const slots = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();

/** Noms qui ne se traduisent pas. */
const NAMES = /Kaolu Files|Mobile Bridge|\b(PDF|Markdown|A4|QR|iPhone|iPad|Android|Mac)\b/g;
const hasWords = (text) => /\p{L}{3}/u.test(text.replace(NAMES, ''));

function parse(file) {
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : file.endsWith('cjs') ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  return ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, kind);
}
const walk = (node, visit) => {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
};

/** Les mots écrits dans le code que `node` montrerait tels quels. */
function hardCoded(node) {
  const found = [];
  const see = (text) => hasWords(text) && found.push(text);
  const value = (n) => {
    if (ts.isStringLiteralLike(n)) see(n.text);
    else if (ts.isTemplateExpression(n)) {
      see(n.head.text);
      for (const span of n.templateSpans) {
        value(span.expression);
        see(span.literal.text);
      }
    } else if (ts.isCallExpression(n) && n.expression.getText() === 'withNotice') {
      n.arguments.forEach(value);
    } else if (ts.isConditionalExpression(n)) {
      value(n.whenTrue);
      value(n.whenFalse);
    } else if (ts.isBinaryExpression(n)) {
      // « a || 'secours' », « a ?? `…` », « a + 'b' » ; pas les comparaisons.
      const op = n.operatorToken.kind;
      if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.PlusToken) {
        value(n.left);
        value(n.right);
      }
    } else if (ts.isParenthesizedExpression(n)) value(n.expression);
    else if (ts.isArrayLiteralExpression(n)) n.elements.forEach(value);
  };
  value(node);
  return found;
}

test('the notices and the native texts exist in the fifteen languages, with the same values', () => {
  assert.equal(Object.keys(NOTICE_STRINGS).length, 15);
  assert.deepEqual([...NATIVE_LOCALES].sort(), Object.keys(NOTICE_STRINGS).sort());
  for (const [lang, table] of Object.entries(NOTICE_STRINGS)) {
    for (const [key, en] of Object.entries(NOTICE_STRINGS.en)) {
      assert.ok(table[key]?.trim(), `${lang}.${key}`);
      assert.equal(slots(table[key]), slots(en), `${lang}.${key}`);
    }
  }
  for (const [key, row] of Object.entries(STRINGS)) {
    assert.equal(row.length, NATIVE_LOCALES.length, key);
    for (const text of row) assert.ok(text.trim() && slots(text) === slots(row[0]), `${key} : ${text}`);
  }
  for (const forms of Object.values(COUNTED)) {
    for (const lang of NATIVE_LOCALES) {
      for (const n of [0, 1, 2, 5, 11, 21, 101]) {
        const form = new Intl.PluralRules(lang).select(n);
        assert.ok(forms[lang][form] ?? forms[lang].other, `${lang} ${n}`);
      }
    }
  }
  assert.equal(countedString('en', 'files', 1), '1 file');
  assert.equal(countedString('fr-FR', 'folders', 2), '2 dossiers');
  assert.equal(nativeLocale('xx-XX'), 'en');
  assert.equal(nativeString('xx', 'send'), 'Send');
  assert.equal(noticeString('de', 'exported', { name: '{size}.pdf', size: '2 KB' }), 'Exportiert: {size}.pdf (2 KB)', 'un nom reste tel quel');
});

test('no notice is written in the code', () => {
  const src = path.join(root, 'src');
  const found = [];
  for (const file of fs.readdirSync(src, { recursive: true }).filter((f) => /\.tsx?$/.test(f))) {
    walk(parse(path.join(src, file)), (node) => {
      if (!ts.isCallExpression(node) || !node.arguments[0]) return;
      if (!/(^|\.)(showToast|onNotify|onToast|setOcrStatusText)$/.test(node.expression.getText())) return;
      found.push(...hardCoded(node.arguments[0]).map((text) => `${file} : ${text}`));
    });
  }
  assert.deepEqual(found, []);
});

test('no system dialog of the local sharing is written in the code', () => {
  const found = [];
  walk(parse(path.join(root, 'electron', 'lan-main.cjs')), (node) => {
    if (ts.isPropertyAssignment(node) && /^(title|message|detail|buttons|buttonLabel)$/.test(node.name.getText())) {
      found.push(...hardCoded(node.initializer));
    }
  });
  assert.deepEqual(found, []);
});

test('the page served to the phone reads in the window’s language', () => {
  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8').replace(/\r\n/g, '\n');
  const start = main.indexOf('function buildQrMobileWebHtml(');
  const end = main.indexOf('</html>`;\n}', start);
  assert.ok(start >= 0 && end > start);
  const source = main.slice(start, end + '</html>`;\n}'.length);
  const build = new Function('nativeString', 'nativeLocale', 'APP_NAME', `${source}; return buildQrMobileWebHtml;`)(nativeString, nativeLocale, 'Kaolu Files');

  // Dans le code : ni texte entre deux balises, ni libellé, ni message écrit en dur.
  const markup = source.slice(source.indexOf('<body>'), source.indexOf('<script src'));
  const between = [...markup.replace(/\$\{[^}]*\}/g, '').matchAll(/>([^<>]+)</g)].map((m) => m[1].trim());
  assert.deepEqual(between.filter(hasWords), []);
  const labels = [...source.matchAll(/(?:aria-label|placeholder|alt|title)="([^"$]*)"/g)].map((m) => m[1]);
  assert.deepEqual(labels.filter(hasWords), []);
  assert.deepEqual(source.match(/(?:showToast\(|textContent = )['"`][^'"`]*['"`]/g), null);

  for (const lang of NATIVE_LOCALES) {
    const html = build('token', lang);
    assert.ok(html.includes(`<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">`), lang);
    const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
    assert.doesNotThrow(() => new Function(script), `${lang} : script de la page`);
    assert.ok(html.includes(nativeString(lang, 'placeNote').replace(/&/g, '&amp;')), lang);
  }
});
