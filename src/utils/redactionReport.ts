// Ce qu'il faut savoir d'un document caviardé avant de l'enregistrer : le nom de fichier qu'on peut
// proposer, et les pages où une valeur recouverte se lit encore.
import type { DocumentMetadata, LoadedSourceDoc, PageAnnotation, PageDescriptor } from '../types/pdf';
import { coveredContentOf, getPdfjsProxy } from './pdfEngine';
import { loadWritablePdf } from './pdfProtection';
import { countIn, fileNameWithout, metadataWithout, redactionsOf, shownFieldValues, shownFreeTexts, shownNotes, textWithoutCovered, viewRectToPage, zonedPages } from './redactedPages';
import { flattenAnnotations, touchedByRedaction, workspaceHasRedactions } from './redactionGeometry';
import { shownTextContent } from './shownPages';
import { typedRevision, withTypedValues } from './typedFormValues';

export interface RedactionReport {
  /** La page (à partir de 1) de chaque endroit où une valeur recouverte se lit encore. */
  visibleElsewhere: number[];
  /** Un nom de fichier, sans les valeurs recouvertes. */
  fileName: (suggested: string) => string;
  /** Un titre, sans les valeurs recouvertes. */
  title: (text: string) => string;
  /** Ce qu'une note peut montrer : `null` si une zone la touche. */
  note: (annotation: PageAnnotation, text: string) => string | null;
  /** Titre, auteur, sujet et mots-clés, sans les valeurs recouvertes. */
  metadata: <T extends Partial<DocumentMetadata>>(metadata: T) => T;
}

export type ReportedWorkspace = { sourceDocs: LoadedSourceDoc[]; pages: PageDescriptor[]; annotations: PageAnnotation[] | Record<string, PageAnnotation[]> };

let lastKey: unknown[] = [];
let lastReading: Promise<Reading> | null = null;

interface Reading {
  /** Les valeurs que recouvrent les zones. */
  values: Set<string>;
  /** La page (à partir de 1) de chaque endroit où l'une de ces valeurs se lit, une fois par endroit. */
  pagesShowing: (values: Set<string>) => number[];
}

async function read({ sourceDocs, pages, annotations: given }: ReportedWorkspace): Promise<Reading> {
  const annotations = flattenAnnotations(given);
  const zoned = zonedPages(pages, annotations);
  const used = sourceDocs.filter((d) => [...pages, ...zoned.map((z) => z.page)].some((p) => p.sourceDocId === d.id));
  const byId = new Map(used.map((d) => [d.id, d]));
  const docs = new Map(
    await Promise.all((await withTypedValues(used)).map(async (d) => [d.id, await loadWritablePdf(d.bytes)] as const))
  );
  const covered = await coveredContentOf({ docs, sourceDocs: byId, untouched: used, zoned });

  const read = pages.map(() => ({ texts: [] as string[], notes: [] as string[][] }));
  for (const [index, page] of pages.entries()) {
    const { texts, notes } = read[index];
    const source = byId.get(page.sourceDocId);
    const doc = docs.get(page.sourceDocId);
    if (!source || !doc) continue;
    const pdfPage = await (await getPdfjsProxy(source)).getPage(page.sourcePageIndex + 1);
    const content = await shownTextContent(pdfPage, page, annotations);
    texts.push(content.items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join(''));
    texts.push(...shownFieldValues(doc, page.sourcePageIndex, covered));
    const redactions = redactionsOf(annotations, page.id);
    const zones = redactions.map((a) => viewRectToPage(a, page));
    // Une page caviardée devient une image : ses notes et ses liens n'y sont plus, ses zones de texte y sont dessinées.
    notes.push(...(zones.length === 0 ? shownNotes(doc, page.sourcePageIndex) : shownFreeTexts(doc, page, redactions)));
    for (const a of annotations) {
      if (a.pageId !== page.id || a.isTemporary || a.type === 'redact' || !a.text) continue;
      const box = viewRectToPage(a, page);
      const under = zones.some((z) => z.x < box.x + box.width && box.x < z.x + z.width && z.y < box.y + box.height && box.y < z.y + z.height);
      if (!under) texts.push([a.text, ...(a.noteReplies ?? []).map((r) => r.text)].join('\n'));
    }
  }
  return {
    values: covered.values,
    // Une annotation compte une fois, même si plusieurs de ses textes citent la valeur.
    pagesShowing: (values) =>
      read.flatMap(({ texts, notes }, index) => {
        const cited = notes.flatMap((list) => list.filter((text) => countIn([text], values) > 0).slice(0, 1));
        return Array<number>(countIn([...texts, ...cited], values)).fill(index + 1);
      }),
  };
}

/** Comme `redactionReport` ; si le document ne se lit pas, un nom et un titre neutres. */
export function safeRedactionReport(workspace: ReportedWorkspace): Promise<RedactionReport> {
  return redactionReport(workspace).catch(() => ({
    visibleElsewhere: [],
    fileName: (name) => `document${/\.[^.]+$/.exec(name)?.[0] ?? ''}`,
    title: () => '',
    note: () => null,
    metadata: (metadata) => ({ ...metadata, title: '', author: '', subject: '', keywords: '' }),
  }));
}

export async function redactionReport(workspace: ReportedWorkspace): Promise<RedactionReport> {
  if (!workspaceHasRedactions(workspace.annotations, workspace.pages)) {
    return { visibleElsewhere: [], fileName: (name) => name, title: (title) => title, note: (_, text) => text, metadata: (metadata) => metadata };
  }
  const { values, pagesShowing } = await documentReading(workspace);
  const annotations = flattenAnnotations(workspace.annotations);
  return {
    visibleElsewhere: pagesShowing(values),
    fileName: (name) => fileNameWithout(name, values),
    title: (title) => metadataWithout({ title }, values).title,
    note: (a, text) => (touchedByRedaction(a, annotations) ? null : textWithoutCovered(text, values)),
    metadata: (metadata) => metadataWithout(metadata, values),
  };
}

/** Ce qui se lit dans le document, avec ou sans zone. Échoue si une page ne se lit pas. */
export function documentReading(workspace: ReportedWorkspace): Promise<Reading> {
  const key = [workspace.sourceDocs, workspace.pages, workspace.annotations, typedRevision()];
  if (lastReading && key.every((part, i) => part === lastKey[i])) return lastReading;
  const made = read(workspace);
  lastKey = key;
  lastReading = made;
  made.catch(() => {
    if (lastReading === made) lastReading = null;
  });
  return made;
}
