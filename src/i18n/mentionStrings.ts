import type { AppLanguageCode } from './translations';

/** Mentions proposées, à poser sur un document. {city} et {date} sont remplis au moment de la pose. */
const EN = {
  approved: 'Read and approved',
  agreed: 'Agreed',
  doneAt: 'Signed in {city}, on {date}',
  dated: 'On {date}',
  certified: 'Certified true to the original',
};
export type MentionKey = keyof typeof EN;
type Dict = Record<MentionKey, string>;

const FR: Dict = {
  approved: 'Lu et approuvé', agreed: 'Bon pour accord', doneAt: 'Fait à {city}, le {date}', dated: 'Le {date}',
  certified: 'Certifié conforme à l’original',
};
const ES: Dict = {
  approved: 'Leído y aprobado', agreed: 'Conforme', doneAt: 'En {city}, a {date}', dated: 'A {date}',
  certified: 'Es copia fiel del original',
};
const DE: Dict = {
  approved: 'Gelesen und genehmigt', agreed: 'Einverstanden', doneAt: '{city}, den {date}', dated: 'Den {date}',
  certified: 'Mit dem Original übereinstimmend',
};
const IT: Dict = {
  approved: 'Letto e approvato', agreed: 'Per accettazione', doneAt: '{city}, {date}', dated: 'Data: {date}',
  certified: 'Copia conforme all’originale',
};
const PT: Dict = {
  approved: 'Lido e aprovado', agreed: 'De acordo', doneAt: '{city}, {date}', dated: 'Data: {date}',
  certified: 'Conforme o original',
};
const NL: Dict = {
  approved: 'Gelezen en goedgekeurd', agreed: 'Akkoord', doneAt: 'Opgemaakt te {city}, op {date}', dated: 'Op {date}',
  certified: 'Eensluidend met het origineel',
};
const PL: Dict = {
  approved: 'Przeczytano i zatwierdzono', agreed: 'Wyrażam zgodę', doneAt: '{city}, dnia {date}', dated: 'Dnia {date}',
  certified: 'Za zgodność z oryginałem',
};
const TR: Dict = {
  approved: 'Okundu ve onaylandı', agreed: 'Kabul edilmiştir', doneAt: '{city}, {date}', dated: 'Tarih: {date}',
  certified: 'Aslı gibidir',
};
const RU: Dict = {
  approved: 'Прочитано и одобрено', agreed: 'Согласовано', doneAt: '{city}, {date}', dated: 'Дата: {date}',
  certified: 'Копия верна',
};
const AR: Dict = {
  approved: 'قُرئ ووُوفق عليه', agreed: 'موافق', doneAt: 'حُرر في {city} بتاريخ {date}', dated: 'بتاريخ {date}',
  certified: 'نسخة مطابقة للأصل',
};
const SV: Dict = {
  approved: 'Läst och godkänt', agreed: 'Godkännes', doneAt: '{city} den {date}', dated: 'Den {date}',
  certified: 'Överensstämmer med originalet',
};
const JA: Dict = {
  approved: '確認の上、承認しました', agreed: '同意します', doneAt: '{city}、{date}', dated: '{date}',
  certified: '原本と相違ありません',
};
const KO: Dict = {
  approved: '확인 후 승인함', agreed: '동의합니다', doneAt: '{city}, {date}', dated: '{date}',
  certified: '원본과 같음',
};
const ZH: Dict = {
  approved: '已阅并同意', agreed: '同意', doneAt: '{date} 于 {city}', dated: '{date}',
  certified: '与原件一致',
};

export const MENTION_STRINGS: Record<AppLanguageCode, Dict> = {
  en: EN, fr: FR, es: ES, de: DE, it: IT, pt: PT, nl: NL, pl: PL, tr: TR, ru: RU, ar: AR,
  sv: SV, ja: JA, ko: KO, zh: ZH,
};

export function mentionString(lang: AppLanguageCode, key: MentionKey): string {
  return MENTION_STRINGS[lang]?.[key] ?? EN[key];
}

/** « Fait à Paris, le 3 mars », ou la date seule sans lieu. */
export function doneAtMention(lang: AppLanguageCode, city: string, date: string): string {
  const place = city.trim();
  return mentionString(lang, place ? 'doneAt' : 'dated').replace(/\{(city|date)\}/g, (_m, name) => (name === 'city' ? place : date));
}

/** Mentions livrées avec l'appli, gardées par identifiant dans les coordonnées de l'utilisateur. */
const BUILT_IN = new Map<string, MentionKey>([
  ['sn_lu', 'approved'], ['sn_accord', 'agreed'], ['sn_fait', 'doneAt'], ['sn_conforme', 'certified'],
]);

/** Le texte d'une mention enregistrée : celles livrées suivent la langue, celles de l'utilisateur restent telles quelles. */
export function snippetText(lang: AppLanguageCode, snippet: { id: string; value: string }): string {
  const key = BUILT_IN.get(snippet.id);
  return key ? mentionString(lang, key) : snippet.value;
}
