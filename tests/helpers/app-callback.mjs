// Exécute une fonction de src/App.tsx, ou d'un autre composant, telle qu'elle est écrite, avec les états et les services que
// donne le test. Un nom que le test n'a pas prévu est une erreur, pas une valeur vide.
import fs from 'node:fs';
import ts from 'typescript';
import * as brand from '../../src/config/brand.ts';

const sources = new Map();
function sourceOf(file) {
  if (!sources.has(file)) {
    const text = fs.readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
    sources.set(file, ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX));
  }
  return sources.get(file);
}

/** La fonction donnée à `const name = useCallback(…)`, ou à `const name = (…) => …`. */
function callbackText(name, file) {
  let found;
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === name && node.initializer) {
      if (ts.isCallExpression(node.initializer)) found = node.initializer.arguments[0].getText();
      else if (ts.isArrowFunction(node.initializer)) found = node.initializer.getText();
    }
    if (!found) ts.forEachChild(node, visit);
  };
  visit(sourceOf(file));
  if (!found) throw new Error(`${file} : ${name} introuvable`);
  return found;
}

export function appCallback(name, scope, file = 'App.tsx') {
  const { outputText } = ts.transpileModule(`(${callbackText(name, file)})`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React },
  });
  const names = new Proxy(scope, {
    has: (target, key) => typeof key === 'string' && (key in target || !(key in globalThis)),
    get: (target, key) => {
      if (key === Symbol.unscopables) return undefined;
      if (!(key in target) && key in brand) return brand[key];
      if (!(key in target)) throw new ReferenceError(`${name} utilise « ${String(key)} », que le test ne donne pas`);
      return target[key];
    },
  });
  return new Function('names', `with (names) { return ${outputText} }`)(names);
}

/** Un état React : sa valeur, et la fonction qui la change. */
export function appState(scope, name, value) {
  scope[name] = value;
  scope[`set${name[0].toUpperCase()}${name.slice(1)}`] = (next) => {
    scope[name] = typeof next === 'function' ? next(scope[name]) : next;
  };
}
