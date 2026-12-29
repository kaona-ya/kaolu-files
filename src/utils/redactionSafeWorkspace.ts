/**
 * Outputs other than the PDF export (Office, text, Markdown, tables, images, OCR, dossier) read
 * the source pages directly. A redaction is only an annotation drawn over them, so those outputs
 * used to carry the redacted text. As soon as the workspace holds a redaction, they must
 * read the compiled PDF instead, where redacted pages are flat images (see pdfEngine.ts).
 */
import { APP_NAME } from '../config/brand.ts';
import type {
  DocumentMetadata,
  LoadedSourceDoc,
  PageAnnotation,
  PageDescriptor,
  WatermarkConfig,
} from '../types/pdf';
import { clearPdfjsCache, exportWorkspaceToPdfBytes, inspectPdfBytes } from './pdfEngine';
import { flattenAnnotations, workspaceHasRedactions } from './redactionGeometry';
import { typedRevision, withTypedValues } from './typedFormValues';

export { flattenAnnotations, workspaceHasRedactions };

export interface WorkspaceView {
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  /** Annotations still to apply on top of the pages. Empty once compiled: they are in the PDF. */
  annotations: PageAnnotation[];
  /** Title, author… as they may be written in an output. */
  metadata?: DocumentMetadata;
  /** True when the view is the compiled, redacted PDF. */
  compiled: boolean;
}

const NO_WATERMARK: WatermarkConfig = {
  enabled: false,
  text: '',
  opacity: 0,
  fontSize: 12,
  color: '#000000',
  angle: 0,
  position: 'center',
};

const EMPTY_METADATA = {
  title: '',
  author: '',
  subject: '',
  keywords: '',
  creator: APP_NAME,
  producer: APP_NAME,
} as DocumentMetadata;


let lastKey: unknown[] | null = null;
let lastView: Promise<WorkspaceView> | null = null;

/** Filled version of a document: pdf.js caches by id, so it gets its own. One is kept per document. */
const filledById = new Map<string, LoadedSourceDoc>();

/** The same workspace with the values typed in its forms written in the documents. */
async function filledWorkspace(sourceDocs: LoadedSourceDoc[], pages: PageDescriptor[]) {
  const filled = await withTypedValues(sourceDocs);
  if (filled.every((doc, i) => doc === sourceDocs[i])) return { sourceDocs, pages };
  const docs = filled.map((doc, i) => {
    if (doc === sourceDocs[i]) return doc;
    const known = filledById.get(doc.id);
    if (known?.bytes === doc.bytes) return known;
    if (known) clearPdfjsCache(known.id);
    const own = { ...doc, id: `${doc.id}#${typedRevision()}` };
    filledById.set(doc.id, own);
    return own;
  });
  const idOf = new Map(sourceDocs.map((doc, i) => [doc.id, docs[i].id]));
  return {
    sourceDocs: docs,
    pages: pages.map((p) => ({ ...p, sourceDocId: idOf.get(p.sourceDocId) ?? p.sourceDocId })),
  };
}

/**
 * The workspace as the outputs must see it: typed form values included, and with a redaction the
 * compiled PDF (one page per workspace page, same page ids, no annotation left to apply).
 * Throws when compilation fails: callers must then produce nothing rather than the original.
 */
export function redactionSafeWorkspace(input: {
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  annotations: PageAnnotation[] | Record<string, PageAnnotation[]>;
  metadata?: DocumentMetadata;
}): Promise<WorkspaceView> {
  const annotations = flattenAnnotations(input.annotations);
  if (!workspaceHasRedactions(annotations, input.pages)) {
    return filledWorkspace(input.sourceDocs, input.pages).then((workspace) => ({
      ...workspace,
      annotations,
      metadata: input.metadata,
      compiled: false,
    }));
  }
  const key = [input.sourceDocs, input.pages, input.annotations, input.metadata, typedRevision()];
  if (lastView && lastKey?.every((part, i) => part === key[i])) return lastView;
  const view = (async (): Promise<WorkspaceView> => {
    const bytes = await exportWorkspaceToPdfBytes({
      sourceDocs: input.sourceDocs,
      pages: input.pages,
      annotations,
      watermark: NO_WATERMARK,
      metadata: input.metadata ?? EMPTY_METADATA,
      exportSettings: {
        format: 'pdf',
        compressionPreset: 'lossless',
        imageQuality: 0.92,
        dpiScale: 2.4,
        flattenSignatures: false,
        pageNumbering: 'none',
      },
    });
    // Un nom neutre : sans titre, c'est lui qui en tient lieu.
    const { sourceDoc, pages, metadata } = await inspectPdfBytes(bytes, 'document.pdf');
    if (pages.length !== input.pages.length) {
      throw new Error('Caviardage : le document compilé n’a pas le même nombre de pages.');
    }
    return {
      sourceDocs: [sourceDoc],
      // Same ids as the workspace pages, so callers keep their page selection.
      pages: pages.map((p, i) => ({ ...p, id: input.pages[i].id })),
      annotations: [],
      metadata,
      compiled: true,
    };
  })();
  lastKey = key;
  lastView = view;
  view.catch(() => {
    if (lastView === view) {
      lastKey = null;
      lastView = null;
    }
  });
  return view;
}
