// Calques d'un PDF : un calque masqué dans l'original le reste dans le fichier produit. L'état des
// calques est rangé dans le catalogue, que la copie de pages ne reprend pas : il est noté sur
// chaque calque avant la copie, puis réécrit dans le nouveau document.
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef } from 'pdf-lib';

const name = (key: string) => PDFName.of(key);
const STATE = name('KaonaLayerState');

const refsIn = (doc: PDFDocument, value: unknown): PDFRef[] => {
  const list = value instanceof PDFRef ? doc.context.lookup(value) : value;
  return list instanceof PDFArray ? list.asArray().filter((item): item is PDFRef => item instanceof PDFRef) : [];
};

/** Donne un contenu vide aux pages blanches qui n'en ont aucun : sans lui, elles ne peuvent pas être placées sur une feuille. */
export function fillEmptyPages(doc: PDFDocument): void {
  for (const page of doc.getPages()) {
    if (!page.node.Contents()) page.node.set(name('Contents'), doc.context.register(doc.context.stream('')));
  }
}

/** À appeler sur le document source avant d'en copier des pages. */
export function markLayers(doc: PDFDocument): void {
  const properties = doc.catalog.lookup(name('OCProperties'));
  if (!(properties instanceof PDFDict)) return;
  const config = properties.lookup(name('D'));
  const all = refsIn(doc, properties.get(name('OCGs')));
  const on = new Set(config instanceof PDFDict ? refsIn(doc, config.get(name('ON'))) : []);
  const off = new Set(config instanceof PDFDict ? refsIn(doc, config.get(name('OFF'))) : []);
  const offByDefault = config instanceof PDFDict && config.lookup(name('BaseState')) === name('OFF');
  for (const ref of all) {
    const layer = doc.context.lookup(ref);
    if (layer instanceof PDFDict) layer.set(STATE, name(off.has(ref) || (offByDefault && !on.has(ref)) ? 'Off' : 'On'));
  }
}

/** À appeler sur le document produit, une fois ses pages copiées. */
export function writeLayers(doc: PDFDocument): void {
  const all: PDFRef[] = [];
  const off: PDFRef[] = [];
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    const state = object instanceof PDFDict ? object.get(STATE) : undefined;
    if (!state) continue;
    (object as PDFDict).delete(STATE);
    all.push(ref);
    if (state === name('Off')) off.push(ref);
  }
  if (all.length === 0) return;
  doc.catalog.set(name('OCProperties'), doc.context.obj({ OCGs: all, D: { Order: all, OFF: off } }));
}
