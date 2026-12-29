/** Ce qu'une fenêtre sait du texte tapé dans ses champs, pour ne pas le perdre en se fermant. */
interface Field {
  value: string;
  isConnected: boolean;
}

const NOT_TEXT = /^(?:button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/;

/** Vrai pour un champ où l'on tape : Échap le quitte d'abord. */
export function isTypingField(el: unknown): boolean {
  const { tagName, type, isContentEditable } = (el ?? {}) as Partial<HTMLInputElement>;
  if (tagName === 'TEXTAREA' || isContentEditable) return true;
  return tagName === 'INPUT' && !NOT_TEXT.test(type ?? 'text');
}

export interface TypedText {
  /** Le champ va être modifié : sa valeur de départ est retenue. */
  before(field: Field): void;
  /** Le champ vient d'être modifié par l'utilisateur. */
  after(field: Field): void;
  /** Un champ modifié diffère encore de sa valeur de départ. */
  any(): boolean;
}

export function createTypedText(): TypedText {
  const fields = new Map<Field, { start: string; last: string; typed: boolean }>();
  return {
    before(field) {
      if (!fields.get(field)?.typed) fields.set(field, { start: field.value, last: field.value, typed: false });
    },
    after(field) {
      const known = fields.get(field) ?? { start: '', last: '', typed: true };
      fields.set(field, { ...known, last: field.value, typed: true });
    },
    any() {
      // Un champ retiré de l'écran (autre onglet de la fenêtre) garde sa dernière valeur.
      return [...fields].some(([f, s]) => s.typed && (f.isConnected ? f.value : s.last) !== s.start);
    },
  };
}

export type DialogExit = 'leave-field' | 'ask' | 'close';

/** Réponse à Échap (`field` : le champ où l'on tape), au clic dehors et à la croix. */
export function dialogExit(atRisk: boolean, field = false): DialogExit {
  if (field) return 'leave-field';
  return atRisk ? 'ask' : 'close';
}
