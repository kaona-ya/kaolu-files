import { exportToDocxBytes, exportToEditableHtmlText, exportToMarkdownText, exportToOdtBytes, exportToPlainText, exportToRtfBytes, reconstructStructuredDocument } from './documentExportEngine';
import { importEbookOrComicFile, isSupportedEbookOrComicFile } from './ebookImporter';
import { importKeynoteOrPptxFile } from './keynoteImporter';
import { convertIncomingOfficeOrWebFileToPdf, isSupportedIncomingOfficeOrWebFile } from './officeFileImporter';
import { clearPdfjsCache, inspectPdfBytes } from './pdfEngine';
import { convertMarkdownOrTextToPdfBytes } from './pdfProTools';

export type TextFormat = 'docx' | 'odt' | 'rtf' | 'md' | 'html' | 'txt';

/** A document read once: its pages as a PDF, and its words when the file holds them as they are. */
export interface ReadDocument {
  pdf: Uint8Array;
  text?: string;
}

/** Reads any document the app opens, on a light page. */
export async function readDocument(file: File): Promise<ReadDocument> {
  const title = file.name.replace(/\.[^.]+$/, '');
  if (/\.(key|pptx)$/i.test(file.name)) return { pdf: (await importKeynoteOrPptxFile(file)).sourceDoc.bytes };
  if (isSupportedEbookOrComicFile(file.name)) {
    const book = await importEbookOrComicFile(file, 'normal');
    return { pdf: book.sourceDoc.bytes, text: book.markdownSource?.rawText };
  }
  if (isSupportedIncomingOfficeOrWebFile(file.name)) {
    const made = await convertIncomingOfficeOrWebFileToPdf(file, 'normal');
    return { pdf: made.pdfBytes, text: made.extractedMarkdown };
  }
  if (/\.(md|markdown|txt)$/i.test(file.name)) {
    const text = await file.text();
    return { pdf: await convertMarkdownOrTextToPdfBytes(text, title, { theme: 'normal' }), text };
  }
  return { pdf: new Uint8Array(await file.arrayBuffer()) };
}

/** The words of a document in another format: titles, lists and tables stay, pictures do not. */
export async function documentAs(doc: ReadDocument, name: string, format: TextFormat): Promise<Uint8Array> {
  if (format === 'md' && doc.text) return new TextEncoder().encode(doc.text);
  const read = await inspectPdfBytes(doc.pdf, name);
  try {
    const plain = await reconstructStructuredDocument(read.pages, new Map([[read.sourceDoc.id, read.sourceDoc]]), {}, { ...read.metadata, title: read.metadata.title || name.replace(/\.[^.]+$/, '') });
    if (format === 'docx') return await exportToDocxBytes(plain);
    if (format === 'odt') return await exportToOdtBytes(plain);
    if (format === 'rtf') return exportToRtfBytes(plain);
    return new TextEncoder().encode(format === 'md' ? exportToMarkdownText(plain, false) : format === 'html' ? exportToEditableHtmlText(plain) : exportToPlainText(plain, false));
  } finally {
    clearPdfjsCache(read.sourceDoc.id);
  }
}
