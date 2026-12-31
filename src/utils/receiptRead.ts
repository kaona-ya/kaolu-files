/** What a receipt says, only when it is written plainly: a doubt leaves the line out, it never guesses. */

export interface ReadLine {
  text: string;
  /** 0 to 100, from the reader. */
  confidence: number;
}

export interface ReceiptFacts {
  merchant: string;
  /** YYYY-MM-DD */
  date: string;
  time: string;
  currency: 'EUR' | 'USD' | 'GBP' | 'CHF' | '';
  net: number | null;
  tax: number | null;
  total: number | null;
}

export type ScanKind = 'receipt' | 'document';

/** From its shape alone: a long strip is a receipt, a sheet is a document, in between only the text says. */
export function kindFromShape(width: number, height: number): ScanKind | 'unsure' {
  const long = height / Math.max(1, width);
  if (long >= 1.95) return 'receipt';
  return long > 1.62 ? 'unsure' : 'document';
}

const SURE = 70;
const MONEY = /(?<![\d.,])(\d{1,3}(?:[ .,\u00a0\u202f]\d{3})*|\d+)[.,](\d{2})(?![\d.,]*\d)/g;
const TOTAL = /^\W*(?:total(?!\s*(?:h\.?\s?t|tva|tax|items?|articles?|remise))|net\s*[àa]\s*payer|montant\s*(?:ttc|d[uû])|[àa]\s*payer|amount\s*due|grand\s*total|balance\s*due|summe|gesamt|importe\s*total|totale)/i;
const NET = /^\W*(?:total\s*h\.?\s?t|montant\s*h\.?\s?t|sous[- ]?total|sub-?total|netto|base\s*h\.?\s?t)/i;
const TAX = /^\W*(?:(?:total|montant|dont)\s*)?(?:t\.?v\.?a|vat|sales\s*tax|tax|mwst|iva)\b/i;
const NOT_A_NAME = /ticket|receipt|re[çc]u|facture|invoice|duplicata|client|bienvenue|welcome|merci|thank|date|tel|t[ée]l|siret|www|http|@|total|\d{4,}/i;

function lastMoney(text: string): number | null {
  const all = [...text.replace(/\b\d{1,2}[.,]\d{1,2}\s*%/g, ' ').matchAll(MONEY)];
  const m = all[all.length - 1];
  return m ? Number(`${m[1].replace(/\D/g, '')}.${m[2]}`) : null;
}

function dateOf(text: string, american: boolean): string {
  const ok = (y: number, m: number, d: number) => {
    const at = new Date(Date.UTC(y, m - 1, d));
    return y >= 2000 && y <= 2100 && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : '';
  };
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) return ok(+iso[1], +iso[2], +iso[3]);
  const m = text.match(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2}|\d{2})(?!\d)/);
  if (!m) return '';
  const [a, b, y] = [+m[1], +m[2], +m[3] < 100 ? 2000 + +m[3] : +m[3]];
  if (a > 12) return ok(y, b, a);
  if (b > 12) return ok(y, a, b);
  // 03/04: the day or the month first, only the country says.
  return american ? '' : ok(y, b, a);
}

export function readReceipt(lines: ReadLine[]): ReceiptFacts {
  const sure = lines.filter((l) => l.confidence >= SURE && l.text.trim());
  const text = lines.map((l) => l.text).join('\n');
  const currency = /€|\bEUR\b/i.test(text) ? 'EUR' : /£|\bGBP\b/i.test(text) ? 'GBP' : /\bCHF\b/i.test(text) ? 'CHF' : /\$|\bUSD\b/i.test(text) ? 'USD' : '';
  const pick = (what: RegExp) => {
    const found = sure.filter((l) => what.test(l.text)).map((l) => lastMoney(l.text));
    return found.filter((n): n is number => n !== null && n > 0);
  };
  const totals = pick(TOTAL);
  // Several different totals on the same paper: none is sure.
  const total = totals.length && totals.every((n) => n === totals[0]) ? totals[0] : null;
  let net: number | null = pick(NET)[0] ?? null;
  const taxes = pick(TAX);
  let tax: number | null = taxes.length === 1 ? taxes[0] : null;
  // The three must add up, or only the total is kept.
  if (net !== null && tax !== null && (total === null || Math.abs(net + tax - total) > 0.011)) net = tax = null;
  if (total === null || (net !== null && net > total) || (tax !== null && tax >= total)) net = tax = null;
  const top = sure.slice(0, 4).find((l) => l.confidence >= 80 && (l.text.match(/\p{L}/gu)?.length ?? 0) >= 3 && !NOT_A_NAME.test(l.text));
  const day = sure.map((l) => dateOf(l.text, currency === 'USD' || currency === '')).find(Boolean) ?? '';
  const time = day ? (sure.map((l) => l.text.match(/(?<![\d:])([01]?\d|2[0-3])[:h]([0-5]\d)(?!\d)/)).find(Boolean) ?? null) : null;
  return {
    merchant: top ? top.text.trim().replace(/\s+/g, ' ').replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, '') : '',
    date: day,
    time: time ? `${time[1].padStart(2, '0')}:${time[2]}` : '',
    currency,
    net,
    tax,
    total,
  };
}

/** Does the text read like a receipt: a total, and prices down the page. */
export function looksLikeReceipt(lines: ReadLine[]): boolean {
  const prices = lines.filter((l) => lastMoney(l.text) !== null).length;
  const words = lines.reduce((n, l) => n + l.text.trim().split(/\s+/).length, 0);
  return lines.some((l) => TOTAL.test(l.text) && lastMoney(l.text) !== null) && prices >= 3 && words / Math.max(1, lines.length) < 6;
}
