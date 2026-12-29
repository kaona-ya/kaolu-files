// Permet aux tests de charger les vrais modules de src/ : imports sans extension, fichiers
// « ?url » de Vite et version Node de pdf.js. À importer avant tout `await import('../src/…')`.
import { register } from 'node:module';

const hooks = `
export async function resolve(specifier, context, next) {
  if (specifier.endsWith('?inline')) {
    const found = await next(specifier.slice(0, -7), context);
    const { readFileSync } = await import('node:fs');
    const data = 'data:font/ttf;base64,' + readFileSync(new URL(found.url)).toString('base64');
    return { url: 'data:text/javascript,' + encodeURIComponent('export default ' + JSON.stringify(data)), shortCircuit: true };
  }
  if (specifier.endsWith('?url')) {
    const target = specifier.slice(0, -4).replace('pdfjs-dist/build/', 'pdfjs-dist/legacy/build/');
    const found = await next(target, context);
    return { url: 'data:text/javascript,' + encodeURIComponent('export default ' + JSON.stringify(found.url)), shortCircuit: true };
  }
  if (specifier === 'pdfjs-dist') return next('pdfjs-dist/legacy/build/pdf.mjs', context);
  if (specifier.startsWith('.') && context.parentURL?.includes('/src/') && !/\\.[cm]?[jt]sx?$|\\.json$/.test(specifier)) {
    return next(specifier + '.ts', context);
  }
  return next(specifier, context);
}
`;
register('data:text/javascript,' + encodeURIComponent(hooks));
