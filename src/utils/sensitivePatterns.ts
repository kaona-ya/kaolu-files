// Données personnelles reconnues à leur forme dans une ligne de texte. Sans regard en arrière dans
// les expressions : les anciens iPhone ne le connaissent pas, le caractère d'avant est vérifié à part.

export type SensitiveKind = 'email' | 'phone' | 'banking' | 'legal_id' | 'amount' | 'person_entity' | 'address_ip' | 'custom';

export interface SensitiveSpan {
  kind: SensitiveKind;
  start: number;
  end: number;
  /** Début possible d'un IBAN ou d'un SIRET : la suite est peut-être sur la ligne voisine. */
  partial?: boolean;
  /** Sa clé de contrôle est juste : elle l'emporte sur ce que ses morceaux ont l'air d'être. */
  sure?: boolean;
  /** Il a la longueur de son pays : il l'emporte aussi, entre deux lignes. */
  whole?: boolean;
}

/** Ce qui entoure la ligne : le mot « SIREN » ou « BIC » est souvent dans la cellule d'à côté. */
export interface LineSetting {
  near?: string;
  /** La page parle de banque. */
  bankPage?: boolean;
  custom?: RegExp[];
}

/** La place qui restait au bout de la première des deux lignes, si la colonne la montre. */
export type RoomLeft = 'none' | 'some' | 'enough';

const DIGIT = /\d/;
/** Ce qui prolonge un numéro : une lettre de A à Z ou un chiffre. Un mot d'une autre écriture peut le toucher. */
const IN_NUMBER = /[A-Za-z0-9]/;
/** Ce qui prolonge un mot en lettres latines, accents compris. */
const IN_LATIN_WORD = /[\p{Script=Latin}\u0300-\u036f0-9]/u;

const SCRIPTS = [
  /[\p{Script=Latin}\p{N}]/u,
  /\p{Script=Cyrillic}/u,
  /\p{Script=Greek}/u,
  /\p{Script=Arabic}/u,
  /\p{Script=Hebrew}/u,
  /\p{Script=Hangul}/u,
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,
];
const scriptOf = (char: string) => SCRIPTS.findIndex((script) => script.test(char));
const LETTER = /\p{L}/u;

/** Deux caractères voisins du même mot : même écriture, un chiffre comptant comme une lettre latine. */
export const isSameWord = (a = '', b = '') =>
  /[\p{L}\p{N}]/u.test(a) && /[\p{L}\p{N}]/u.test(b) && scriptOf(a) === scriptOf(b);

/** `before` : le caractère d'avant ; rien au début de la ligne ni juste après une donnée à la clé juste. */
type Judge = (match: RegExpExecArray, text: string, before: string) => Omit<SensitiveSpan, 'kind'> | boolean;
interface Rule {
  kind: SensitiveKind;
  regex: RegExp;
  /** Ce qui ne doit pas se trouver juste avant. */
  notAfter?: RegExp;
  judge?: Judge;
}

/** Les tirets que les polices et les traitements de texte emploient à la place du tiret ordinaire. */
const HYPHENS = /[\u00ad\u2010-\u2015\u2043\u2212\ufe58\ufe63]/g;
/** Les lettres, les chiffres et les signes à pleine chasse, dans l'ordre de l'ASCII. */
const FULL_WIDTH = /[\uff01-\uff5e]/g;
/** Ce qui ne se voit pas entre deux caractères : espace sans largeur, sens d'écriture. */
const UNSEEN = '\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff';
const TO_SHORTEN = new RegExp(`[${UNSEEN}]|\\s{2}`);

/** Le même texte, caractère pour caractère, en espaces, tirets et chiffres ordinaires. */
const withPlainCharacters = (text: string) =>
  text
    .replace(FULL_WIDTH, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(HYPHENS, '-')
    .replace(/[^\S\ufeff]/g, ' ');

/** Le texte tel qu'il est cherché, et la place de chacun de ses caractères dans le texte écrit. */
function plainReading(written: string): { text: string; at?: number[] } {
  const text = withPlainCharacters(written);
  if (!TO_SHORTEN.test(text)) return { text };
  const unseen = new RegExp(`[${UNSEEN}]`);
  const at: number[] = [];
  const kept: string[] = [];
  for (let i = 0; i < text.length; i++) {
    if (unseen.test(text[i]) || (text[i] === ' ' && kept[kept.length - 1] === ' ')) continue;
    kept.push(text[i]);
    at.push(i);
  }
  return { text: kept.join(''), at };
}

/** Un mot-clé écrit comme le texte où il est cherché. */
export const asSearched = (text: string) => plainReading(text).text;

const digitsOf = (text: string) => text.replace(/\D/g, '');

/** Clé de Luhn : cartes, SIREN. */
export function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const n = Number(digits[digits.length - 1 - i]) * (i % 2 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  }
  return digits.length > 0 && sum % 10 === 0;
}

const COUNTRIES = new Set(
  ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI ' +
    'CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ ' +
    'GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT ' +
    'LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG ' +
    'PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK ' +
    'TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW').split(' ')
);

const IBAN_LENGTHS: Record<string, number> = {
  AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22, CH: 21, CI: 28, CY: 28, CZ: 24, DE: 22, DK: 18,
  EE: 20, ES: 24, FI: 18, FR: 27, GB: 22, GE: 22, GI: 23, GR: 27, HR: 21, HU: 28, IE: 22, IL: 23, IS: 26, IT: 27, KW: 30,
  LB: 28, LI: 21, LT: 20, LU: 20, LV: 21, MA: 28, MC: 27, MD: 24, ME: 22, MK: 19, MT: 31, NL: 18, NO: 15, PL: 28, PT: 25,
  QA: 29, RO: 24, RS: 22, SA: 24, SE: 24, SI: 19, SK: 24, SM: 27, SN: 28, TN: 24, TR: 26, UA: 29,
};

function passesIbanKey(iban: string): boolean {
  let rest = 0;
  for (const ch of (iban.slice(4) + iban.slice(0, 4)).toUpperCase()) {
    const value = parseInt(ch, 36);
    rest = (rest * (value > 9 ? 100 : 10) + value) % 97;
  }
  return rest === 1;
}

/** Clé d'un numéro de TVA français. */
function passesVatKey(vat: string): boolean {
  const digits = digitsOf(vat);
  return digits.length === 11 && (12 + 3 * (Number(digits.slice(2)) % 97)) % 97 === Number(digits.slice(0, 2));
}

const IBAN = /[A-Z]{2}\d{2}(?:[\s.-]{0,2}[A-Z0-9]){8,32}/gi;
const FRENCH_IBAN = /^FR\d{12}[A-Z0-9]{11}\d{2}$/i;
const VAT_NUMBER = /^FR\s?[0-9A-Z]{2}\s?\d{3}\s?\d{3}\s?\d{3}(?!\d)/i;

/** La longueur de l'IBAN du pays écrit en `start`, si sa clé est juste. */
function keyedIban(text: string, start: number): number {
  const letters = text.slice(start, start + 110).replace(/[^A-Za-z0-9]/g, '');
  const size = IBAN_LENGTHS[letters.slice(0, 2).toUpperCase()] ?? 0;
  return size > 0 && letters.length >= size && passesIbanKey(letters.slice(0, size)) ? size : 0;
}

/**
 * La longueur d'un IBAN dépend du pays : les mots qui le suivent n'en font pas partie. Collé à une lettre
 * ou à un chiffre qui le précède, il n'est retenu que si sa clé est juste.
 */
const judgeIban: Judge = (match, text, before) => {
  const start = match.index;
  const ends: number[] = [];
  for (let i = 0; i < match[0].length; i++) if (IN_NUMBER.test(match[0][i])) ends.push(start + i + 1);
  const letters = match[0].replace(/[^A-Za-z0-9]/g, '');
  const country = letters.slice(0, 2).toUpperCase();
  const known = IBAN_LENGTHS[country];
  // Après un numéro de TVA ou une référence qui lui ressemble, le véritable IBAN commence plus loin.
  let next = [...match[0].matchAll(/[A-Z]{2}\d{2}/gi)].find(({ index }) => index > 0 && keyedIban(text, start + index))?.index;
  const vat = VAT_NUMBER.exec(text.slice(start, start + 20))?.[0];
  const keyed = keyedIban(text, start) > 0 && (!vat || FRENCH_IBAN.test(letters.slice(0, 27)));
  const alone = vat !== undefined && !IN_NUMBER.test(text[start + vat.length] ?? '');
  if (vat && (passesVatKey(vat) || (alone && (!keyed || next !== undefined)))) return false;
  if (keyed) next = undefined;
  else if (IN_NUMBER.test(before)) return false;
  // Un pays sans longueur connue : celle que donne la clé.
  const lengths = COUNTRIES.has(country) ? Array.from({ length: 20 }, (_, i) => 34 - i) : [];
  const sizes = known ? [known] : lengths.filter((n) => passesIbanKey(letters.slice(0, n)));
  const size = next === undefined ? sizes.find((n) => n <= ends.length) : undefined;
  if (size && digitsOf(letters.slice(0, size)).length >= 10) {
    let end = ends[size - 1];
    const hasKey = passesIbanKey(letters.slice(0, size));
    // Un pays connu, le bon nombre de caractères et rien de collé après : il est entier, même si sa clé est fausse.
    const whole = Boolean(known) && !IN_NUMBER.test(text[end] ?? '');
    if (!hasKey) while (end < text.length && IN_NUMBER.test(text[end])) end++;
    return { start, end, sure: Boolean(known) && hasKey, whole };
  }
  const begun = /^[A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]{4}){2,7}(?:[\s-]?[A-Z0-9]{1,3})?(?![A-Za-z0-9])/.exec(text.slice(start, start + (next ?? 110)).replace(/\W*IBAN\W*$/i, ''));
  return begun ? { start, end: start + begun[0].length, partial: true } : false;
};

/** Clé du numéro de sécurité sociale ; 2A et 2B comptent pour 19 et 18. */
function passesNirKey(nir: string): boolean {
  const plain = nir.replace(/[\s.-]/g, '').toUpperCase().replace('2A', '19').replace('2B', '18');
  return plain.length === 15 && 97 - (Number(plain.slice(0, 13)) % 97) === Number(plain.slice(13));
}

/** Collé à une lettre, un numéro écrit d'un seul tenant peut être un morceau de référence : sa clé tranche. */
const judgeNir: Judge = (match, text, before) => {
  const end = match.index + match[0].length;
  const [glued, followed] = [before, text[end] ?? ''].map((char) => IN_NUMBER.test(char));
  const sure = passesNirKey(match[0]);
  if ((glued || (followed && /^\w+$/.test(match[0]))) && !sure) return false;
  // Sans sa clé, il continue peut-être sur la ligne d'après.
  return { start: match.index, end, sure, partial: digitsOf(match[0]).length < 14 };
};

const judgeVat: Judge = (match, text, before) => {
  const end = match.index + match[0].length;
  const sure = passesVatKey(match[0]);
  // Collé à une lettre, sa clé tranche.
  const glued = [before, text[end] ?? ''].some((char) => IN_NUMBER.test(char));
  return (sure || !glued) && { start: match.index, end, sure };
};

const NEAR_COUNTRIES = /^(?:FR|BE|LU|MC|CH|DE|AT|ES|PT|IT|NL|IE|GB)$/;

/** Terminaisons courantes d'une adresse, en plus des pays. */
const ENDINGS = new Set('com net org info biz name pro edu gov mil int app dev eu uk online site shop store cloud email tech'.split(' '));
/** Celles qu'on lit au bout d'une adresse de site écrite seule. */
const WEB_ENDINGS = new Set([...ENDINGS, ...'fr be ch lu ca us de at es pt it nl pl tr ru se dk no fi ie jp kr cn br io co me tv ai'.split(' ')]);
const isEnding = (label: string) => ENDINGS.has(label.toLowerCase()) || COUNTRIES.has(label.toUpperCase());

const NEXT_DOMAIN = /@[\p{L}\p{M}\p{N}.-]{1,255}\.[\p{L}\p{M}]{2,64}/uy;

/**
 * Une adresse collée à un mot d'une autre écriture s'arrête à ce mot. Deux adresses que rien ne sépare
 * sont prises ensemble : le milieu appartient à l'une ou à l'autre.
 */
const judgeEmail: Judge = ({ 0: value, index }, text) => {
  const at = value.indexOf('@');
  let start = at;
  for (let i = at - 1, script = ''; i >= 0; i--) {
    if (LETTER.test(value[i])) {
      const own = String(scriptOf(value[i]));
      if (script && own !== script) break;
      script = own;
    }
    start = i;
  }
  let end = value.length;
  for (let i = at + 2, last = at + 1; i < value.length; i++) {
    if (!LETTER.test(value[i])) continue;
    const label = /\.([\p{L}\p{M}]{2,})(\.?)$/u.exec(value.slice(at + 1, i));
    if (label && LETTER.test(value[last]) && scriptOf(value[last]) !== scriptOf(value[i]) && (!label[2] || isEnding(label[1]))) {
      end = i - label[2].length;
      break;
    }
    last = i;
  }
  while (end >= value.length && text[index + end] === '@') {
    NEXT_DOMAIN.lastIndex = index + end;
    const more = NEXT_DOMAIN.exec(text);
    if (!more) break;
    end += more[0].length;
  }
  return { start: index + start, end: index + end };
};

const SEP = '[\\s.-]?';
const END_DIGIT = '(?!\\d)';
const END_NUMBER = '(?![A-Za-z0-9])';
const SUM = "(?:\\d{1,3}(?:[\\s.,'’]\\d{3}){1,6}|\\d{1,40})(?:[.,]\\d{1,2})?";
const CURRENCY = '(?:EUR|USD|GBP|CHF|euros?)(?![A-Za-z])';
const END_LATIN = `(?!${IN_LATIN_WORD.source})`;

const anyCase = (words: string) => words.split(' ').flatMap((word) => [word, word[0].toUpperCase() + word.slice(1), word.toUpperCase()]).join('|');
const CIVILITY = '(?:M\\.|(?:Mme|MME|Mlle|MLLE|Mr|MR|Mrs|Ms|Dr|DR|Pr)\\.?|Monsieur|MONSIEUR|Madame|MADAME|Mademoiselle|MADEMOISELLE|Ma[îi]tre|MA[ÎI]TRE)';
/** Un nom, composé ou non : « Lefevre-Durand », « D'Ormesson », « DUPONT ». */
const IN_NAME = "[\\p{Script=Latin}\\p{M}'’]";
const NAME = `(?:d['’])?\\p{Lu}${IN_NAME}+(?:-${IN_NAME}+)*`;
const PARTICLES = anyCase('de du des da do dos das di del della van von der den ter ten zu zum zur el y ben bin ibn');
const ARTICLES = anyCase('la le les');
/** « le Maire » n'est pas un nom : juste après la civilité, « le » et « la » ont une majuscule ou suivent « de ». */
const FIRST_NAME = `(?:(?:${PARTICLES})\\s(?:(?:${PARTICLES}|${ARTICLES})\\s)?|(?:La|LA|Le|LE|Les|LES)\\s)?${NAME}`;
const NEXT_NAME = `(?:(?:${PARTICLES}|La|LA|Le|LE|Les|LES)\\s(?:(?:${PARTICLES}|${ARTICLES})\\s)?)?${NAME}`;

/** Vrai si la ligne ou sa voisine porte ce mot ; cherché une fois, au premier numéro qui en dépend. */
function mention(word: RegExp, near: string): (text: string) => boolean {
  let seen: boolean | undefined;
  return (text) => (seen ??= word.test(text) || word.test(near));
}

/** Les règles d'une ligne : à refaire pour chacune. */
function rulesFor({ near = '', bankPage = false, custom = [] }: LineSetting): Rule[] {
  const sirenNear = mention(/\b(?:SIRENE?|SIRET|RCS|R\.C\.S)\b/i, near);
  const bicNear = mention(/\b(?:BIC|SWIFT)\b/i, near);
  return [
    ...custom.map((regex): Rule => ({ kind: 'custom', regex })),
    {
      kind: 'email',
      regex: /[\p{L}\p{M}\p{N}._%+'’-]{1,128}@[\p{L}\p{M}\p{N}.-]{1,255}\.[\p{L}\p{M}]{2,64}/gu,
      judge: judgeEmail,
    },
    { kind: 'banking', regex: IBAN, judge: judgeIban },
    // Numéro de TVA français.
    { kind: 'legal_id', regex: new RegExp(`FR\\s?[0-9A-Z]{2}\\s?\\d{3}\\s?\\d{3}\\s?\\d{3}${END_DIGIT}`, 'gi'), judge: judgeVat },
    // RIB : banque, guichet, compte, clé.
    {
      kind: 'banking',
      regex: new RegExp(`\\d{5}[\\s.-]{0,3}\\d{5}[\\s.-]{0,3}[A-Z0-9](?:\\s?[A-Z0-9]){10}[\\s.-]{0,3}\\d{2}${END_NUMBER}`, 'gi'),
      notAfter: IN_NUMBER,
    },
    // NIR, avec ou sans clé ; 2A et 2B pour la Corse.
    {
      kind: 'legal_id',
      regex: new RegExp(
        `[12]${SEP}\\d{2}${SEP}(?:0[1-9]|1[0-2])${SEP}(?:\\d{2}|2[AB])${SEP}\\d{3}${SEP}\\d{3}(?:${SEP}\\d{2})?${END_DIGIT}`,
        'gi'
      ),
      notAfter: DIGIT,
      judge: judgeNir,
    },
    // SIRET : le numéro de l'établissement commence par un zéro, un code postal rarement. Ce numéro écrit en
    // deux morceaux ressemble à une ligne de tableau : il faut une clé, ses trois zéros ou le mot à côté.
    {
      kind: 'legal_id',
      regex: new RegExp(`\\d{3}${SEP}\\d{3}${SEP}\\d{3}${SEP}\\d{3}${SEP}\\d{2}${END_DIGIT}`, 'gu'),
      notAfter: DIGIT,
      judge: ({ 0: value, index }, text) => {
        const digits = digitsOf(value);
        const known = /\d{5}$/.test(value) || digits.startsWith('000', 9) || passesLuhn(digits) || passesLuhn(digits.slice(0, 9)) || sirenNear(text);
        return known && { start: index, end: index + value.length, sure: digits[9] === '0' && passesLuhn(digits) };
      },
    },
    // SIREN : neuf chiffres, reconnus à leur clé ou au mot écrit à côté.
    {
      kind: 'legal_id',
      regex: new RegExp(`\\d{3}([\\s.]?)\\d{3}\\1\\d{3}${END_DIGIT}`, 'gu'),
      notAfter: DIGIT,
      judge: (m, text) =>
        (passesLuhn(digitsOf(m[0])) || sirenNear(text)) &&
        { start: m.index, end: m.index + m[0].length, partial: true },
    },
    {
      kind: 'phone',
      regex:
        /(?:(?:\+|00)33[\s.-]?(?:\(0\)[\s.-]?)?[1-9](?:[\s.-]?\d{2}){4}|0[1-9](?:[\s.-]?\d{2}){4}(?!\d)|\+[1-9]\d{0,2}[\s.-]?(?:\(0\)[\s.-]?)?\(?\d{2,4}\)?(?:[\s.-]?\d{2,4}){2,3})/g,
      judge: (m, text, before) => {
        const digits = digitsOf(m[0].replace('(0)', ''));
        // Le « + » suffit à séparer un numéro de celui qui le précède ; « 0033 » aussi, si rien ne le suit.
        const opens = m[0][0] === '+' || (/^0033/.test(m[0]) && !DIGIT.test(text[m.index + m[0].length] ?? ''));
        return digits.length >= 9 && digits.length <= 14 && (opens || !DIGIT.test(before));
      },
    },
    // Cartes : quatre fois quatre chiffres (et la suite), puis les formats de 15 et 14, puis d'un seul tenant.
    { kind: 'banking', regex: new RegExp(`\\d{4}([\\s.-]?)\\d{4}\\1\\d{4}\\1\\d{4}(?:\\1\\d{1,3})?${END_DIGIT}`, 'gu'), notAfter: DIGIT },
    // Des séparateurs mêlés (« 2019-2020 2021-2022 ») : la clé tranche.
    { kind: 'banking', regex: new RegExp(`(?:\\d{4}[\\s.-]){3}\\d{4}${END_DIGIT}`, 'gu'), notAfter: DIGIT, judge: (m) => passesLuhn(digitsOf(m[0])) },
    { kind: 'banking', regex: new RegExp(`3\\d{3}([\\s.-]?)\\d{6}\\1\\d{4,5}${END_DIGIT}`, 'gu'), notAfter: DIGIT },
    { kind: 'banking', regex: new RegExp(`\\d{13,19}${END_DIGIT}`, 'gu'), notAfter: DIGIT, judge: (m) => passesLuhn(m[0]) },
    // BIC : un mot de huit ou onze lettres en a parfois la forme, il faut un indice de plus.
    {
      kind: 'banking',
      regex: new RegExp(`[A-Z]{4}([A-Z]{2})[A-Z0-9]{2}(?:[A-Z0-9]{3})?${END_LATIN}`, 'gu'),
      notAfter: IN_LATIN_WORD,
      judge: (m, text) =>
        COUNTRIES.has(m[1]) &&
        (/\d|XXX$/.test(m[0]) || bicNear(text) || (bankPage && NEAR_COUNTRIES.test(m[1]))),
    },
    {
      kind: 'banking',
      regex: new RegExp(`(?:BIC|SWIFT)[\\s:/.()-]*([A-Z]{4}([A-Z]{2})[A-Z0-9]{2}(?:[A-Z0-9]{3})?)${END_LATIN}`, 'giu'),
      notAfter: IN_LATIN_WORD,
      judge: (m) => COUNTRIES.has(m[2].toUpperCase()) && { start: m.index + m[0].length - m[1].length, end: m.index + m[0].length },
    },
    {
      kind: 'amount',
      // Un nombre collé après le symbole en fait partie : « 12€50 », ou la somme de la colonne d'à côté.
      regex: new RegExp(
        `${SUM}\\s{0,3}(?:(?:k|M|Md)?[€$£](?:${SUM}(?:\\s{0,3}(?:€|${CURRENCY}))?)?|${CURRENCY})|(?:[€$£]|EUR|USD|GBP|CHF)\\s{0,3}${SUM}`,
        'gi'
      ),
      // « eur 12 » dans « chauffeur 12 » n'est pas une somme ; un symbole peut suivre la somme d'avant.
      judge: (m, _, before) => /^[€$£]/.test(m[0]) || !(DIGIT.test(m[0][0]) ? DIGIT : IN_LATIN_WORD).test(before),
    },
    {
      kind: 'person_entity',
      regex: new RegExp(`${CIVILITY}\\s${FIRST_NAME}(?:\\s${NEXT_NAME}){0,2}`, 'gu'),
      notAfter: IN_LATIN_WORD,
    },
    {
      kind: 'address_ip',
      regex:
        /\b(?:\d{1,4}(?:\s*(?:bis|ter))?\s+(?:rue|avenue|av\.|boulevard|bd|impasse|allée|place|chemin|route|quai)\s+[A-Za-zÀ-ÿ0-9' -]{3,34}|(?:0[1-9]|[1-8]\d|9[0-5]|97[1-6])\d{3}\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿ' -]{2,26}|(?:\d{1,3}\.){3}\d{1,3})\b/gi,
    },
  ];
}

const isWithin = (spans: SensitiveSpan[], start: number, end: number) => spans.some((s) => s.start <= start && end <= s.end);

function scan(written: string, setting: LineSetting, keep: (span: SensitiveSpan) => boolean): SensitiveSpan[] {
  const { text: plain, at } = plainReading(written);
  const found: SensitiveSpan[] = [];
  // Pour chaque caractère cherché, la fin de la donnée à la clé juste qui le contient : rien d'autre n'y
  // commence, et un numéro peut la suivre sans espace.
  const sureEnd = new Uint32Array(plain.length + 1);
  // Pour chaque caractère écrit, la fin la plus lointaine d'une donnée déjà trouvée qui le contient.
  const reach = new Uint32Array(written.length);
  // Le motif d'une personne peut nommer un tiret précis : il est aussi cherché dans la ligne telle qu'elle est écrite.
  const passes = rulesFor(setting).flatMap((rule) => (rule.kind === 'custom' && written !== plain ? [{ ...rule, text: written, places: undefined }, { ...rule, text: plain, places: at }] : [{ ...rule, text: plain, places: at }]));
  for (const { kind, regex, notAfter, judge, text, places } of passes) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const from = match.index;
      if (!match[0].trim()) {
        regex.lastIndex = Math.max(regex.lastIndex, from + 1);
        continue;
      }
      if (sureEnd[from] > from) {
        regex.lastIndex = sureEnd[from];
        continue;
      }
      const before = from === 0 || sureEnd[from - 1] === from ? '' : text[from - 1];
      const verdict = notAfter?.test(before) ? false : judge ? judge(match, text, before) : true;
      if (!verdict) {
        // Une donnée peut commencer plus loin, dans ce qui vient d'être écarté.
        regex.lastIndex = from + 1;
        continue;
      }
      const read = { kind, ...(verdict === true ? { start: from, end: from + match[0].length } : verdict) };
      regex.lastIndex = Math.max(from + 1, read.end);
      if (read.sure) sureEnd.fill(read.end, read.start, read.end);
      const span: SensitiveSpan = places ? { ...read, start: places[read.start], end: places[read.end - 1] + 1 } : read;
      if (!keep(span) || reach[span.start] >= span.end) continue;
      found.push(span);
      for (let i = span.start; i < span.end; i++) reach[i] = Math.max(reach[i], span.end);
    }
  }
  return found;
}

/** Les données d'une ligne. Une donnée comprise dans une autre n'est pas répétée. */
export const findSensitive = (text: string, setting: LineSetting = {}): SensitiveSpan[] => scan(text, setting, () => true);

/**
 * Les données d'un passage aux lettres espacées, relu sans ses espaces. Un tableau de chiffres isolés lui
 * ressemble : un numéro doit y avoir sa clé, un téléphone des chiffres variés.
 */
export const findSpacedOut = (text: string, setting: LineSetting = {}): SensitiveSpan[] =>
  findSensitive(text, setting).filter(({ kind, start, end, sure }) => {
    const digits = digitsOf(withPlainCharacters(text.slice(start, end)));
    if (kind === 'phone') return new Set(digits).size >= 5 && !'0123456789'.includes(digits);
    if (kind === 'banking' || kind === 'legal_id') return sure || (digits.length >= 13 && passesLuhn(digits));
    return kind === 'email' || kind === 'custom';
  });

/** Vrai si un IBAN à la clé juste se lit dans la ligne. */
export function showsIban(line: string): boolean {
  const text = asSearched(line);
  return [...text.matchAll(/[A-Z]{2}\d{2}/gi)].some(({ index }) => keyedIban(text, index) > 0);
}

export interface SplitSpan {
  kind: SensitiveKind;
  text: string;
  /** La part de chaque ligne. */
  first: { start: number; end: number };
  second: { start: number; end: number };
}

/** Vrai si l'adresse e-mail qui ouvre une ligne paraît commencer au bout de la ligne d'avant. */
function emailStartsAbove(line: string, next: string, room?: RoomLeft): boolean {
  const word = /\S*$/.exec(line)![0];
  if (!/\p{L}/u.test(word) || !/[\p{L}\p{M}\p{N}._+%-]$/u.test(word) || word.includes('@')) return false;
  if (/^[._+%-][\p{L}\p{N}]/u.test(next)) return true;
  // Une adresse de site ou un sigle au-dessus d'une adresse e-mail n'en est pas le début.
  if (/^(?:https?:|www\.)/i.test(word) || /^(?:\p{Lu}\.)+\p{Lu}?$/u.test(word)) return false;
  const label = /[\p{L}\p{N}]\.(\p{L}{2,})$/u.exec(word)?.[1] ?? '';
  if (WEB_ENDINGS.has(label.toLowerCase()) || (isEnding(label) && next.toLowerCase().includes(`@${word.toLowerCase()}`))) return false;
  if (/[\p{L}\p{N}][._+][\p{L}\p{N}]/u.test(word)) return true;
  // « Merci. » finit une phrase, « sophie. » peut commencer une adresse.
  if (/^\p{Lu}[\p{Ll}\p{M}]+\.$/u.test(word) && /^\p{Ll}/u.test(next)) return false;
  // Une ligne peut passer à la suivante après un point ou un tiret, si le mot d'après n'y tenait pas.
  if (/[._+%-]$/.test(word)) return room !== 'enough';
  return room === 'none' && word === line.trim() && !/^\p{Lu}[\p{Ll}\p{M}]+$/u.test(word);
}

/** Vrai si l'adresse e-mail entière qui finit une ligne paraît continuer sur la suivante. */
function emailGoesOn(email: string, next: string): boolean {
  const label = /[^.@]*$/.exec(email)![0];
  const word = /^[\p{L}\p{M}\p{N}.-]*/u.exec(next)![0].replace(/\.$/, '');
  if (/^\.\p{L}{2,}/u.test(word)) return true;
  const ending = /\.(\p{L}{2,})$/u.exec(word)?.[1] ?? '';
  if (word.startsWith('-')) return isEnding(ending);
  return !isEnding(label) && !/^www\./i.test(word) && (isEnding(ending) || isEnding(label + word));
}

/** Vrai si la donnée entière qui finit la ligne `a` en `start` paraît continuer sur la suivante. */
function goesOn(kind: SensitiveKind, a: string, start: number, b: string, room?: RoomLeft): boolean {
  const value = a.slice(start);
  switch (kind) {
    case 'email':
      return emailGoesOn(value, b);
    case 'phone':
      // Hors de France, la longueur ne dit pas si le numéro est fini.
      return /^\+(?!33)/.test(value) && digitsOf(value).length <= 10 && /^\d{1,4}(?!\d)/.test(b);
    case 'person_entity':
      // Un nom d'un seul mot, au bout d'une phrase qui passe à la ligne.
      return start > 0 && value.trim().split(/\s+/).length === 2 && room !== 'enough';
    case 'address_ip':
      return /\s(?:de|des|du|la|le|les|aux?|sainte?)$/i.test(value);
    case 'amount':
      return /^[.,]\d/.test(b);
    default:
      return false;
  }
}

/** Vrai si la somme qui ouvre la ligne `b` paraît commencer au bout de la ligne d'avant. */
const sumStartsAbove = (a: string, b: string, room?: RoomLeft) =>
  /\d[.,]$/.test(a) || (/(?:^|[^\d.,])\d{1,3}(?:[\s.]\d{3})*$/.test(a) && /^\d{3}(?!\d)/.test(b) && (room === 'none' || room === 'some'));

/**
 * Les données coupées entre deux lignes voisines, lues bout à bout avec puis sans espace. Une donnée
 * déjà entière dans l'une des deux n'est pas prolongée par le début de l'autre, sauf si la coupure se
 * voit : une moitié d'adresse e-mail a souvent la forme d'une adresse entière.
 */
export function findSplit(
  above: string,
  below: string,
  inA: SensitiveSpan[],
  inB: SensitiveSpan[],
  setting: LineSetting & { room?: RoomLeft } = {}
): SplitSpan[] {
  const [a, b] = [above, below].map(withPlainCharacters);
  const hyphen = /\p{L}-$/u.test(a);
  // Le bout de la ligne suffit à dire si une donnée y commence.
  const [tail, head] = [a.slice(-400), b.slice(0, 400)];
  const startsInA = { email: emailStartsAbove(tail, head, setting.room), amount: sumStartsAbove(tail, head, setting.room) } as Record<SensitiveKind, boolean>;
  const found: SplitSpan[] = [];
  for (const glue of [' ', '']) {
    const cut = a.length;
    const next = cut + glue.length;
    const crossing = scan(above + glue + below, glue ? setting : { ...setting, custom: [] }, ({ kind, start, end, sure, whole }) => {
      if (start >= cut || end <= next) return false;
      const certain = sure || whole;
      // Ce qui passe pour une donnée entière : un numéro à clé, ou un groupe de téléphone pris pour une adresse IP, n'arrête pas la lecture.
      const wholeIn = (spans: SensitiveSpan[]) =>
        spans.filter((s) => !s.partial && (certain ? s.sure || s.whole : kind !== 'phone' || s.kind !== 'address_ip'));
      if (isWithin(wholeIn(inA), start, cut) && (certain || (!hyphen && !goesOn(kind, a, start, b, setting.room)))) return false;
      return !isWithin(wholeIn(inB), 0, end - next) || (!certain && startsInA[kind]);
    });
    for (const { kind, start, end } of crossing) {
      const second = { start: 0, end: end - next };
      if (found.some((f) => f.first.start <= start && f.second.end >= second.end)) continue;
      found.push({ kind, text: above.slice(start) + glue + below.slice(0, second.end), first: { start, end: cut }, second });
    }
  }
  return found;
}
