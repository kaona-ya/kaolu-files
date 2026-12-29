// D'autres façons de lire une ligne de la page : lettres espacées une à une, écriture de droite à gauche.
import type { GroupedTextLine } from './pdfPrecisionTools';

export interface LineReading {
  text: string;
  /** Pour chaque caractère lu, son rang dans la ligne. */
  at: number[];
}

const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;

/** Des lettres arabes qu'une police dessine pareil, et que le PDF rend donc l'une pour l'autre. */
const TWINS: Record<string, string> = { ی: 'ي', ى: 'ي', ې: 'ي', ک: 'ك', ھ: 'ه', ہ: 'ه', ە: 'ه' };

/** Une lettre telle qu'on la tape : forme isolée, sans voyelle ni trait d'allongement. */
const typed = (char: string) =>
  Array.from(char.normalize('NFKC'), (c) => (/[\u0640\u064b-\u0652\u0670]/.test(c) ? '' : (TWINS[c] ?? c))).join('');

/** Un mot-clé arabe ou hébreu, écrit comme le sont les lignes relues ; les autres sont rendus tels quels. */
export const asTyped = (text: string): string => (RIGHT_TO_LEFT.test(text) ? Array.from(text, typed).join('') : text);

const MIRRORED: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' };

// Après des lettres arabes, un tiret ou une devise ne tient pas au nombre voisin.
const AFTER_ARABIC = '\\d+(?:[.,:/]\\d+)*';
const AFTER_HEBREW = '[€$£%#]*\\d+(?:[-+.,:/]\\d+)*[€$£%#]*';

/**
 * Les morceaux d'un passage écrit de gauche à droite, qui se suivent à l'envers dans une phrase arabe ou
 * hébraïque : une suite de mots, un nombre, ou un caractère seul. Rend le début et la fin de chacun.
 */
function piecesOf(text: string, number: string, withNumbers: boolean): Array<[number, number]> {
  const pieces: Array<[number, number]> = [];
  let words: [number, number] | null = null;
  for (const { 0: token, index } of text.matchAll(/\S+/g)) {
    const spaces = pieces.length > 0 ? pieces[pieces.length - 1][1] : 0;
    if (words && (withNumbers ? /[\p{L}\p{N}]/u : /\p{L}/u).test(token)) {
      words[1] = index + token.length;
      continue;
    }
    words = null;
    for (let at = spaces; at < index; at++) pieces.push([at, at + 1]);
    if (/\p{L}/u.test(token)) pieces.push((words = [index, index + token.length]));
    else for (const part of token.matchAll(new RegExp(`${number}|.`, 'gu'))) pieces.push([index + part.index, index + part.index + part[0].length]);
  }
  for (let at = pieces.length > 0 ? pieces[pieces.length - 1][1] : 0; at < text.length; at++) pieces.push([at, at + 1]);
  return pieces;
}

function readBackwards({ text, letters }: GroupedTextLine, withNumbers: boolean): LineReading {
  const number = /\p{Script=Arabic}/u.test(text) ? AFTER_ARABIC : AFTER_HEBREW;
  const ranks = (from: number, length: number) => Array.from({ length }, (_, i) => from + i);
  const pieces: number[][] = [];
  for (let from = 0; from < text.length; ) {
    const item = letters[from]?.item;
    let to = from + 1;
    if (item && RIGHT_TO_LEFT.test(item.str ?? '')) {
      while (to < text.length && letters[to]?.item === item) to++;
      pieces.push(ranks(from, to - from));
    } else {
      while (to < text.length && !RIGHT_TO_LEFT.test(letters[to]?.item.str ?? '')) to++;
      for (const [start, end] of piecesOf(text.slice(from, to), number, withNumbers)) pieces.push(ranks(from + start, end - start));
    }
    from = to;
  }
  const reading: LineReading = { text: '', at: [] };
  for (const piece of pieces.reverse()) {
    for (const rank of piece) {
      const char = piece.length === 1 ? (MIRRORED[text[rank]] ?? text[rank]) : text[rank];
      for (const unit of typed(char).split('')) {
        reading.text += unit;
        reading.at.push(rank);
      }
    }
  }
  return reading;
}

/**
 * La ligne lue de droite à gauche. pdf.js rend chaque passage dans l'ordre de lecture, mais les passages
 * et les nombres d'une phrase arabe ou hébraïque sont rangés de gauche à droite, comme ils se voient. Un
 * nombre à droite d'un mot latin se lit après lui (« FR76 3000 ») ou avant (« 14 rue ») : deux lectures.
 */
export function rightToLeft(line: GroupedTextLine): LineReading[] {
  if (!RIGHT_TO_LEFT.test(line.text)) return [];
  const [together, apart] = [readBackwards(line, true), readBackwards(line, false)];
  return together.text === apart.text ? [together] : [together, apart];
}

/** Au moins neuf caractères seuls à la suite : le plus court numéro reconnu. */
const SPACED_OUT = /(?:^|\s)(\S(?:\s\S){8,})(?!\S)/g;

/** Les passages aux lettres espacées, relus sans leurs espaces. */
export function spacedOut({ text }: Pick<GroupedTextLine, 'text'>): LineReading[] {
  return [...text.matchAll(SPACED_OUT)].map((run) => {
    const start = run.index + run[0].length - run[1].length;
    return { text: run[1].replace(/\s/g, ''), at: Array.from({ length: (run[1].length + 1) / 2 }, (_, i) => start + 2 * i) };
  });
}
