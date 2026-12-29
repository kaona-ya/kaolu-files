import type { PendingEncryptedPdfRequest } from '../components/PasswordPromptModal';

/**
 * Fichiers à mot de passe choisis avec d'autres : demandés un par un, une fois les autres ouverts.
 * Seul le premier peut remplacer le document en cours, et seulement si rien d'autre ne s'est ouvert.
 */
export function passwordQueue(
  locked: PendingEncryptedPdfRequest[],
  openedOthers: boolean
): PendingEncryptedPdfRequest[] {
  return locked.map((request, i) =>
    request.mode === 'replace' && (openedOthers || i > 0) ? { ...request, mode: 'new-tab' } : request
  );
}
