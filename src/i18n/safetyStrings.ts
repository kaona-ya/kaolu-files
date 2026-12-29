import { plainFact } from './plainFactStrings';
import type { AppLanguageCode } from './translations';

/** Messages affichés quand un fichier ne peut pas être écrit sans perte. */
const EN = {
  protectedOpen: '{name} is protected by its author: read only. The original is not changed.',
  protectedWrite: 'Nothing was written. This PDF is protected and cannot be rewritten without losing its content. The original is not changed.',
  unlockedCopy: '{name}: unlocked copy, pages are images. The original is not changed.',
  mergeProtected: 'Merge cancelled: {name} is protected. Nothing was written.',
  originalKept: 'Saved. The original was kept as “{name}”.',
  saveFailed: 'The file was not replaced: {reason}',
  vaultUnreadable: 'Your saved signatures cannot be read. The file is kept as it is: {path}',
  vaultNotSaved: 'Your signatures were not saved. The existing file is unchanged.',
  cannotOpen: '“{name}” could not be opened. It may be password protected.',
  signNoPassword: 'Not signed: a signed PDF cannot also be password protected. Turn off the export password, then sign.',
  zipUnreadable: 'The archive was not created: “{name}” could not be read. Is it open in another program?',
  zipNoSpace: 'The archive was not created: there is not enough free space on this disk.',
  redactedSaveAs: 'The original still holds the redacted content: save the redacted version under another name. The original is not changed.',
  renderFailed: 'The pages could not be updated from your text. The text is kept in the editor.',
  redactionStopped: 'Nothing was written: a redacted page could not be rebuilt reliably. The original is not changed.',
  redactionMoved: 'Nothing was written: a page changed after it was redacted, and an area no longer covers the same place. Move the area back over the content, then try again.',
  redactionMovedAt: 'Nothing was written: on page {page}, redacted area {zone} no longer covers the same place. Move it back over the content, then try again.',
  redactionCut: 'Nothing was written: the wider page frame now shows the rest of a redacted word. Enlarge the area to cover the whole word, then try again.',
  redactionCutAt: 'Nothing was written: on page {page}, the wider frame now shows the rest of a word under redacted area {zone}. Enlarge the area to cover the whole word, then try again.',
  redactionPagesKept: 'The pages were not redrawn: their redacted areas would be lost. Remove the areas first to change the layout.',
  coveredPassage: 'Redacted passage',
  attachmentsLeftOutNote: 'This document is redacted: its original attached files are left out.',
  attachmentsLeftOutDone: 'PDF exported without its original attached files.',
  formValue: 'Nothing was written: the field “{name}” does not accept the value you typed (too long?).',
  staleRender: 'Nothing was saved: your text is not in the pages yet. Click “Actualiser le rendu” in the editor, then save.',
};

export type SafetyStringKey = keyof typeof EN;
type Dict = Record<SafetyStringKey, string>;

const FR: Dict = {
  protectedOpen: '{name} est protégé par son auteur : lecture seule. L’original n’est pas modifié.',
  protectedWrite: 'Rien n’a été écrit. Ce PDF est protégé et ne peut pas être réécrit sans perdre son contenu. L’original n’est pas modifié.',
  unlockedCopy: '{name} : copie déverrouillée, les pages sont des images. L’original n’est pas modifié.',
  mergeProtected: 'Fusion annulée : {name} est protégé. Rien n’a été écrit.',
  originalKept: 'Enregistré. L’original est gardé sous « {name} ».',
  saveFailed: 'Le fichier n’a pas été remplacé : {reason}',
  vaultUnreadable: 'Vos signatures enregistrées sont illisibles. Le fichier est gardé tel quel : {path}',
  vaultNotSaved: 'Vos signatures n’ont pas été enregistrées. Le fichier existant n’est pas modifié.',
  cannotOpen: 'Impossible d’ouvrir « {name} ». Il est peut-être protégé par mot de passe.',
  signNoPassword: 'Rien n’a été signé : un PDF signé ne peut pas aussi être protégé par mot de passe. Désactivez le mot de passe d’export, puis signez.',
  zipUnreadable: 'L’archive n’a pas été créée : « {name} » est illisible. Est-il ouvert dans un autre programme ?',
  zipNoSpace: 'L’archive n’a pas été créée : il n’y a pas assez de place libre sur ce disque.',
  redactedSaveAs: 'L’original contient encore ce qui est caviardé : enregistrez la version caviardée sous un autre nom. L’original n’est pas modifié.',
  renderFailed: 'Les pages n’ont pas pu être mises à jour depuis votre texte. Le texte est gardé dans l’éditeur.',
  redactionStopped: 'Rien n’a été écrit : une page caviardée n’a pas pu être recomposée de façon sûre. L’original n’est pas modifié.',
  redactionMoved: 'Rien n’a été écrit : une page a changé après son caviardage, et une zone ne couvre plus le même endroit. Replacez la zone sur le contenu, puis recommencez.',
  redactionMovedAt: 'Rien n’a été écrit : page {page}, la zone caviardée {zone} ne couvre plus le même endroit. Replacez-la sur le contenu, puis recommencez.',
  redactionCut: 'Rien n’a été écrit : le cadre élargi de la page montre maintenant la suite d’un mot caviardé. Agrandissez la zone pour couvrir tout le mot, puis recommencez.',
  redactionCutAt: 'Rien n’a été écrit : page {page}, le cadre élargi montre maintenant la suite d’un mot sous la zone caviardée {zone}. Agrandissez la zone pour couvrir tout le mot, puis recommencez.',
  redactionPagesKept: 'Les pages n’ont pas été redessinées : leurs zones caviardées seraient perdues. Retirez d’abord les zones pour changer la mise en page.',
  coveredPassage: 'Passage caviardé',
  attachmentsLeftOutNote: 'Ce document est caviardé : ses pièces jointes d’origine ne sont pas reprises.',
  attachmentsLeftOutDone: 'PDF exporté sans ses pièces jointes d’origine.',
  formValue: 'Rien n’a été écrit : le champ « {name} » n’accepte pas la valeur saisie (trop longue ?).',
  staleRender: 'Rien n’a été enregistré : votre texte n’est pas encore dans les pages. Cliquez sur « Actualiser le rendu » dans l’éditeur, puis enregistrez.',
};

export const SAFETY_STRINGS: Partial<Record<AppLanguageCode, Dict>> = { en: EN, fr: FR };

/** L'avis à donner avant d'enregistrer, ou rien. `pages` : la page de chaque endroit où une valeur se lit encore. */
export function visibleElsewhereNotice(lang: AppLanguageCode, pages: number[]): string {
  if (pages.length === 0) return '';
  const listed = [...new Set(pages)];
  const shown = listed.slice(0, 12).join(', ') + (listed.length > 12 ? '…' : '');
  return plainFact(lang, 'redactStillShown', { count: String(pages.length), pages: shown });
}

export function safetyString(lang: AppLanguageCode, key: SafetyStringKey, vars: Record<string, string> = {}): string {
  const text = SAFETY_STRINGS[lang]?.[key] ?? EN[key];
  return text.replace(/\{(\w+)\}/g, (all, name) => vars[name] ?? all);
}
