// Un vrai canevas dans Node, pour dessiner et relire les pages. À importer avec app-loader.
import { createCanvas, Image as CanvasImage } from '@napi-rs/canvas';

function element() {
  const canvas = createCanvas(300, 150);
  const toDataURL = canvas.toDataURL.bind(canvas);
  canvas.style = {};
  // Qualité de 0 à 1 dans un navigateur, de 0 à 100 ici.
  canvas.toDataURL = (type = 'image/png', quality = 0.92) =>
    type === 'image/png' ? toDataURL(type) : toDataURL(type, Math.round(quality * 100));
  return canvas;
}

globalThis.document = {
  createElement: (tag) => (tag === 'canvas' ? element() : { style: {} }),
  baseURI: 'http://localhost/',
};
globalThis.Image = CanvasImage;
