/** Une question à deux réponses, posée dans une fenêtre de l'appli (QuestionHost). */
export interface Question {
  title: string;
  body: string;
  /** Réponse « oui » : le geste, écrit sur le bouton. */
  confirm: string;
}

type Show = (question: Question, answer: (yes: boolean) => void) => void;

let show: Show | null = null;
let pending = false;

/** Vrai tant qu'une question attend sa réponse : ni touche, ni raccourci n'agit sur le document. */
export const isQuestionOpen = (): boolean => pending;

type Key = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat'>;

/**
 * Ce que fait une touche pendant la question. `press` : elle agit sur le bouton qui a le focus.
 * Une touche gardée enfoncée depuis avant la question n'y répond pas.
 */
export function questionKey(e: Key): 'press' | 'next' | 'previous' | 'cancel' | 'nothing' {
  if (e.ctrlKey || e.metaKey || e.altKey) return 'nothing';
  if (e.key === 'Tab') return e.shiftKey ? 'previous' : 'next';
  if (e.shiftKey || e.repeat) return 'nothing';
  if (e.key === 'Enter' || e.key === ' ') return 'press';
  return e.key === 'Escape' ? 'cancel' : 'nothing';
}

/** QuestionHost s'inscrit au montage ; la fonction rendue le désinscrit. */
export function registerQuestionHost(next: Show): () => void {
  show = next;
  return () => {
    if (show === next) show = null;
  };
}

/** Vrai si l'utilisateur accepte. Sans fenêtre pour la poser, ou si une autre attend déjà, la réponse est non. */
export function askQuestion(question: Question): Promise<boolean> {
  if (!show || pending) return Promise.resolve(false);
  pending = true;
  return new Promise((resolve) => {
    show!(question, (yes) => {
      pending = false;
      resolve(yes);
    });
  });
}
