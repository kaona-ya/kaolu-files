import type { ExportSettings } from '../types/pdf';
import { encryptPdfBytesWithPassword } from './pdfProTools';

type PasswordSettings = Pick<
  ExportSettings,
  'passwordProtected' | 'userPassword' | 'allowPrinting' | 'allowCopying' | 'allowModifying'
>;

/** La protection par mot de passe est cochée et le champ est vide : rien n'est écrit. */
export class MissingPasswordError extends Error {
  constructor() {
    super('Export password missing');
    this.name = 'MissingPasswordError';
  }
}

/** Une image n'a pas de mot de passe d'ouverture : la case cochée arrête l'export au lieu d'être ignorée. */
export class ImagePasswordError extends Error {
  constructor() {
    super('An image cannot be password protected');
    this.name = 'ImagePasswordError';
  }
}

/** Le mot de passe a un caractère que les lecteurs de PDF ne relisent pas, ou une espace à un bout. */
export class PasswordCharacterError extends Error {
  readonly character: string;
  constructor(character: string) {
    super('Export password has a character PDF readers do not read back');
    this.name = 'PasswordCharacterError';
    this.character = character;
  }
}

/**
 * Les caractères que PDFDocEncoding (à l'écriture) et le latin-1 (à la lecture, dans pdf.js et PDFium)
 * codent par le même octet. Pour tout autre, le bon mot de passe serait refusé à l'ouverture.
 */
const READ_BACK = /[\u0020-\u007e\u00a1-\u00ac\u00ae-\u00ff]/u;

/** Une lettre et son accent séparés ne font qu'un caractère, comme au clavier. */
export const composedPassword = (typed: string): string => typed.normalize('NFC');

/** Arrête l'export avant toute écriture si le mot de passe demandé manque ou ne rouvrirait pas le fichier. */
export function assertExportPassword(settings: PasswordSettings): void {
  if (!settings.passwordProtected) return;
  const password = composedPassword(settings.userPassword ?? '');
  if (!password.trim()) throw new MissingPasswordError();
  const refused = Array.from(password).find((ch) => !READ_BACK.test(ch)) ?? (password === password.trim() ? undefined : ' ');
  if (refused !== undefined) throw new PasswordCharacterError(refused);
}

export function assertImageExport(settings: PasswordSettings): void {
  if (settings.passwordProtected) throw new ImagePasswordError();
}

/** Chiffre le PDF terminé quand la case est cochée ; toute retouche se fait avant. */
export async function withExportPassword(bytes: Uint8Array, settings: PasswordSettings): Promise<Uint8Array> {
  assertExportPassword(settings);
  if (!settings.passwordProtected) return bytes;
  return encryptPdfBytesWithPassword(bytes, composedPassword(settings.userPassword!), {
    allowPrinting: settings.allowPrinting ?? true,
    allowCopying: settings.allowCopying ?? true,
    allowModifying: settings.allowModifying ?? false,
  });
}
