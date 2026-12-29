import type { MarkdownSourceState } from '../types/pdf';

/** Texte tapé dans l'éditeur : les pages affichées ne le contiennent pas encore. */
export function editMarkdown(prev: MarkdownSourceState | null, rawText: string): MarkdownSourceState | null {
  return prev ? { ...prev, rawText, editedSinceRender: true } : null;
}

/** Avant d'écrire un PDF : refuse des pages en retard sur le texte. */
export function assertMarkdownRendered(source: Pick<MarkdownSourceState, 'editedSinceRender'> | null): void {
  if (!source?.editedSinceRender) return;
  const err = new Error('Markdown text not yet rendered');
  err.name = 'StaleRenderError';
  throw err;
}

/** Après un rendu : ce qui a été tapé pendant ce temps reste, toujours en attente d'un rendu. */
export function afterRender(
  now: MarkdownSourceState | null,
  before: MarkdownSourceState | null,
  rendered: MarkdownSourceState
): MarkdownSourceState {
  if (!now || !before || now.rawText === before.rawText) return rendered;
  return { ...rendered, rawText: now.rawText, editedSinceRender: true };
}
