// Faire tenir un texte dans une place donnée, d'après sa vraie largeur.

/** Largeur d'une ligne écrite en corps `size`. */
export type Measure = (line: string, size: number) => number;

const CJK = /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/u;

/** Là où une ligne peut être coupée : entre les mots, ou entre deux signes chinois ou japonais. */
function pieces(text: string): string[] {
  return (text.match(/\s+|\S+/gu) ?? []).flatMap((word) => (CJK.test(word) ? Array.from(word) : [word]));
}

/** Le texte en lignes d'au plus `maxWidth`. Un mot trop long pour une ligne entière est coupé. */
export function wrapText(text: string, maxWidth: number, size: number, measure: Measure): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    const fits = (candidate: string) => measure(candidate.trimEnd(), size) <= maxWidth;
    for (const piece of pieces(paragraph)) {
      if (!line && !piece.trim()) continue;
      if (fits(line + piece)) {
        line += piece;
        continue;
      }
      if (line) lines.push(line.trimEnd());
      line = '';
      for (const ch of piece.trim() ? Array.from(piece) : []) {
        if (line && !fits(line + ch)) {
          lines.push(line);
          line = '';
        }
        line += ch;
      }
    }
    return [...lines, line.trimEnd()];
  });
}

export const LINE_HEIGHT = 1.2;

/** Le plus grand corps, jusqu'à `size`, qui fait tenir tout le texte ; sur une ligne si c'est lisible. */
export function fitText(
  text: string,
  place: { width: number; height: number },
  size: number,
  measure: Measure
): { size: number; lines: string[] } {
  const flat = text.replace(/\s+/g, ' ').trim();
  const oneLine = (size * place.width) / Math.max(place.width, measure(flat, size));
  if (oneLine >= size * 0.75) return { size: oneLine, lines: [flat] };
  for (let tried = size; tried > 1; tried *= 0.94) {
    const lines = wrapText(flat, place.width, tried, measure);
    if (lines.length * tried * LINE_HEIGHT <= place.height) return { size: tried, lines };
  }
  return { size: oneLine, lines: [flat] };
}
