import type { AppLanguageCode } from '../i18n/translations';
import { safetyString } from '../i18n/safetyStrings';
import { plainFact } from '../i18n/plainFactStrings';
import { ImagePasswordError, MissingPasswordError, PasswordCharacterError } from './exportPassword';
import { OutputError } from './fileOutput';
import { FormValueError } from './formValueError';
import { isProtectedPdfError } from './pdfProtection';
import { RedactionCheckError } from './redactedPages';

type ZoneSpot = { page: number; zone: number };
let locateZone: (zoneId: string) => ZoneSpot | null = () => null;

/** L'application amène à la zone en cause et rend ses numéros de page et de zone. */
export function setZoneLocator(locate: (zoneId: string) => ZoneSpot | null): void {
  locateZone = locate;
}

function redactionText(err: RedactionCheckError, language: AppLanguageCode): string {
  if (err.kind === 'unsure') return safetyString(language, 'redactionStopped');
  const spot = err.zoneId ? locateZone(err.zoneId) : null;
  if (!spot) return safetyString(language, err.kind === 'cut' ? 'redactionCut' : 'redactionMoved');
  return safetyString(language, err.kind === 'cut' ? 'redactionCutAt' : 'redactionMovedAt', { page: String(spot.page), zone: String(spot.zone) });
}

/** Le caractère en cause ; un caractère qui ne se voit pas est donné par son code. */
function passwordCharacterText(character: string, language: AppLanguageCode): string {
  if (character === ' ') return plainFact(language, 'passwordEdgeSpace');
  const code = `U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
  return /[\p{Z}\p{C}\p{M}]/u.test(character)
    ? plainFact(language, 'passwordInvisible', { character: code })
    : plainFact(language, 'passwordCharacter', { character });
}

/** Le message d'un refus volontaire, ou `null` pour toute autre erreur. */
export function refusalText(err: unknown, language: AppLanguageCode): string | null {
  if (isProtectedPdfError(err)) return safetyString(language, 'protectedWrite');
  if ((err as Error)?.name === 'StaleRenderError') return safetyString(language, 'staleRender');
  if (err instanceof MissingPasswordError) return plainFact(language, 'passwordMissing');
  if (err instanceof ImagePasswordError) return plainFact(language, 'passwordImage');
  if (err instanceof PasswordCharacterError) return passwordCharacterText(err.character, language);
  if (err instanceof FormValueError) return safetyString(language, 'formValue', { name: err.field });
  if (err instanceof RedactionCheckError) return redactionText(err, language);
  if (err instanceof OutputError) return err.message;
  return null;
}
