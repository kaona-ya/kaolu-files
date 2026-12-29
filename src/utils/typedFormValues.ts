// Ce que la personne saisit directement dans les champs d'un formulaire affiché. Gardé ici par
// document, puis écrit dans le PDF au moment de le produire : aucun export ne peut l'oublier.
import type { LoadedSourceDoc, PdfFormFieldItem } from '../types/pdf';

type Values = Map<string, string | boolean>;
const typedByDoc = new Map<string, Values>();
/** Octets déjà remplis → valeurs qu'ils contiennent : inutile de les réécrire. */
const filledWith = new WeakMap<Uint8Array, string>();
/** Dernière version remplie de chaque document, tant que ni lui ni la saisie ne changent. */
const lastFilled = new WeakMap<Uint8Array, { written: string; bytes: Uint8Array }>();
let revision = 0;

const fingerprint = (values: Values) => JSON.stringify([...values]);

export function rememberTypedValue(sourceDocId: string, fieldName: string, value: string | boolean): void {
  const values: Values = typedByDoc.get(sourceDocId) ?? new Map();
  values.set(fieldName, value);
  typedByDoc.set(sourceDocId, values);
  revision++;
}

export function forgetTypedValues(sourceDocId: string): void {
  if (typedByDoc.delete(sourceDocId)) revision++;
}

/** La saisie de chaque document, sous une forme qui s'enregistre avec la session. */
export type SavedTypedValues = Record<string, Array<[string, string | boolean]>>;

export function typedValuesOf(docs: Array<Pick<LoadedSourceDoc, 'id'>>): SavedTypedValues {
  return Object.fromEntries(
    docs.flatMap(({ id }) => {
      const values = typedByDoc.get(id);
      return values?.size ? [[id, [...values]]] : [];
    })
  );
}

export function restoreTypedValues(saved: SavedTypedValues | undefined): void {
  for (const [id, values] of Object.entries(saved ?? {})) {
    typedByDoc.set(id, new Map(values));
    revision++;
  }
}

export const hasTypedValues = (sourceDocId: string) => Boolean(typedByDoc.get(sourceDocId)?.size);

/** Change à chaque saisie. */
export const typedRevision = () => revision;

/** Ce que chaque document affiche dans ses champs : ce qu'il contient, puis la saisie en cours. */
export function shownValuesByDoc(
  docs: Array<Pick<LoadedSourceDoc, 'id'>>,
  fields: Array<Pick<PdfFormFieldItem, 'sourceDocId' | 'name' | 'value'>>
): Record<string, Record<string, string | boolean>> {
  return Object.fromEntries(
    docs.map(({ id }) => [
      id,
      {
        ...Object.fromEntries(fields.filter((f) => f.sourceDocId === id).map((f) => [f.name, f.value])),
        ...Object.fromEntries(typedByDoc.get(id) ?? []),
      },
    ])
  );
}

/** Champs relus dans le document : la saisie en cours reste affichée. */
export function showTypedValues<T extends Pick<PdfFormFieldItem, 'sourceDocId' | 'name' | 'value'>>(fields: T[]): T[] {
  return fields.map((f) => {
    const value = typedByDoc.get(f.sourceDocId)?.get(f.name);
    return value === undefined ? f : { ...f, value };
  });
}

/** Les mêmes documents, la saisie écrite dedans. Un document sans saisie est rendu tel quel. */
export async function withTypedValues(docs: LoadedSourceDoc[]): Promise<LoadedSourceDoc[]> {
  return Promise.all(
    docs.map(async (doc) => {
      const values = typedByDoc.get(doc.id);
      if (!values || filledWith.get(doc.bytes) === fingerprint(values)) return doc;
      const written = fingerprint(values);
      const last = lastFilled.get(doc.bytes);
      if (last?.written === written) return { ...doc, bytes: last.bytes };
      const { applyFilledFormFieldsToSourceDoc } = await import('./pdfEnterpriseTools');
      const bytes = await applyFilledFormFieldsToSourceDoc(
        doc.bytes,
        [...values].map(([name, value]) => ({ name, value })),
        false,
        true
      );
      filledWith.set(bytes, written);
      lastFilled.set(doc.bytes, { written, bytes });
      return { ...doc, bytes };
    })
  );
}
