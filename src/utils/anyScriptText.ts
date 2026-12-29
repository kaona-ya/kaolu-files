// Écrire sur une page un texte dans n'importe quelle écriture : la police du document quand elle a
// toutes les lettres, sinon une image dessinée avec les polices de l'appareil.
import type { PDFDocument, PDFFont, PDFPage, RGB } from 'pdf-lib';
import { LINE_HEIGHT, fitText } from './fitText';

export const CANVAS_FONT = "Inter, system-ui, 'Segoe UI', Helvetica, Arial, sans-serif";

/** Une seule ligne, sans caractère de commande. */
export const plainLine = (text: string) => text.normalize('NFC').replace(/[\s\u0000-\u001f\u007f-\u009f]+/gu, ' ').trim();

export const fontHasAll = (font: PDFFont, text: string): boolean => {
  const known = new Set(font.getCharacterSet());
  return Array.from(text).every((ch) => known.has(ch.codePointAt(0)!));
};

/** Vrai si l'appareil a un dessin pour chaque lettre : une lettre absente y prend le même carré que `U+10FFFF`, qu'aucune police ne contient. */
export function deviceHasAll(text: string): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 40;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  const drawn = (ch: string) => {
    ctx.clearRect(0, 0, 40, 40);
    ctx.font = `24px ${CANVAS_FONT}`;
    ctx.textBaseline = 'top';
    ctx.fillText(ch, 6, 6);
    return ctx.getImageData(0, 0, 40, 40).data.join();
  };
  const absent = drawn('\u{10FFFF}');
  const blank = drawn(' ');
  // Un signe qui se pose sur une lettre peut être vide ou reprendre le carré : la lettre, elle, est contrôlée.
  return [...new Set(text.replace(/[\s\p{M}\p{Cf}]/gu, ''))].every((ch) => {
    const look = drawn(ch);
    return look !== blank && look !== absent;
  });
}

interface Place {
  x: number;
  /** Ligne de base du texte, quand il tient sur une ligne. */
  y: number;
  width: number;
  height: number;
  size: number;
  color: RGB;
  /** Le texte se lit de droite à gauche : aligné à droite, ponctuation à gauche. */
  rtl?: boolean;
}

/** Écrit `text` en entier dans la place donnée. Faux, et rien n'est écrit, si ses lettres manquent partout. */
export async function drawAnyScript(doc: PDFDocument, page: PDFPage, font: PDFFont, text: string, place: Place): Promise<boolean> {
  const line = plainLine(text);
  const { x, y, width, height, size, color, rtl } = place;
  if (fontHasAll(font, line)) {
    const fitted = fitText(line, place, size, (part, at) => font.widthOfTextAtSize(part, at));
    const step = fitted.size * LINE_HEIGHT;
    const top = y + ((fitted.lines.length - 1) * step) / 2;
    fitted.lines.forEach((part, i) =>
      page.drawText(part, { x: rtl ? x + width - font.widthOfTextAtSize(part, fitted.size) : x, y: top - i * step, size: fitted.size, font, color })
    );
    return true;
  }
  if (!deviceHasAll(line)) return false;

  const sharp = 5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * sharp);
  canvas.height = Math.ceil(height * sharp);
  const ctx = canvas.getContext('2d')!;
  const fontAt = (at: number) => `${at * sharp}px ${CANVAS_FONT}`;
  const fitted = fitText(line, place, size, (part, at) => {
    ctx.font = fontAt(at);
    return ctx.measureText(part).width / sharp;
  });
  ctx.font = fontAt(fitted.size);
  ctx.fillStyle = `rgb(${[color.red, color.green, color.blue].map((v) => Math.round(v * 255)).join(',')})`;
  ctx.textBaseline = 'middle';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  const step = fitted.size * LINE_HEIGHT * sharp;
  const first = canvas.height / 2 - ((fitted.lines.length - 1) * step) / 2;
  fitted.lines.forEach((part, i) => ctx.fillText(part, rtl ? canvas.width : 0, first + i * step));
  const image = await doc.embedPng(canvas.toDataURL('image/png'));
  page.drawImage(image, { x, y: y + size * 0.35 - height / 2, width, height });
  return true;
}
