import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, StandardFonts, rgb, type PDFPage } from 'pdf-lib';
import { drawAnyScript } from './anyScriptText';
import { CONTENTS_LINES, contentsPages, mergePlan, type MergeSource } from './mergePlan';
import { fillEmptyPages, markLayers, writeLayers } from './pdfLayers';
import { loadWritablePdf } from './pdfProtection';
import { isMarkedRedacted, markRedacted } from './redactedMark';

export interface MergeFile extends MergeSource {
  /** PDF of the file; a picture is already turned into one page. */
  bytes: Uint8Array;
}

export interface MergeOptions {
  title: string;
  pageSize: 'original' | 'a4' | 'letter';
  contents: boolean;
  contentsTitle: string;
  rtl?: boolean;
  bookmarks: boolean;
  numbers: boolean;
  blankAfterOdd: boolean;
  removeHidden: boolean;
  onProgress?: (done: number, total: number) => void;
}

const SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;

/** Puts the page inside the sheet asked for, turned the same way as its content, without cutting anything. */
function fitPage(page: PDFPage, size: readonly [number, number]): void {
  const { width, height } = page.getSize();
  const box = page.getCropBox();
  const [w, h] = width > height ? [size[1], size[0]] : size;
  if (Math.abs(box.width - w) < 1 && Math.abs(box.height - h) < 1) return;
  const scale = Math.min(w / box.width, h / box.height);
  page.translateContent(-box.x, -box.y);
  page.scaleContent(scale, scale);
  page.scaleAnnotations(scale, scale);
  page.setMediaBox(0, 0, w, h);
  page.setCropBox(0, 0, w, h);
  for (const other of ['TrimBox', 'BleedBox', 'ArtBox']) page.node.delete(PDFName.of(other));
  page.translateContent((w - box.width * scale) / scale / 2, (h - box.height * scale) / scale / 2);
}

function addBookmarks(doc: PDFDocument, items: Array<{ title: string; page: PDFPage }>): void {
  if (items.length === 0) return;
  const { context } = doc;
  const root = context.nextRef();
  const refs = items.map(() => context.nextRef());
  items.forEach(({ title, page }, i) => {
    const item = context.obj({}) as PDFDict;
    item.set(PDFName.of('Title'), PDFHexString.fromText(title));
    item.set(PDFName.of('Parent'), root);
    item.set(PDFName.of('Dest'), context.obj([page.ref, PDFName.of('Fit')]));
    if (i > 0) item.set(PDFName.of('Prev'), refs[i - 1]);
    if (i < refs.length - 1) item.set(PDFName.of('Next'), refs[i + 1]);
    context.assign(refs[i], item);
  });
  context.assign(root, context.obj({ Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: PDFNumber.of(items.length) }));
  doc.catalog.set(PDFName.of('Outlines'), root);
}

/** What a page can carry without showing it: its own metadata, editor data, actions and attached files. */
function dropHidden(page: PDFPage): void {
  for (const key of ['Metadata', 'PieceInfo', 'AA', 'LastModified', 'Thumb']) page.node.delete(PDFName.of(key));
  const annots = page.node.Annots();
  if (!annots) return;
  for (let i = annots.size() - 1; i >= 0; i--) {
    const annot = annots.lookup(i) as { get?: (k: PDFName) => unknown } | undefined;
    if (String(annot?.get?.(PDFName.of('Subtype'))) === '/FileAttachment') annots.remove(i);
  }
}

/** The same PDF without author, title, history nor data hidden in its pages. The redacted mark stays. */
export async function withoutHiddenData(bytes: Uint8Array): Promise<Uint8Array> {
  const source = await loadWritablePdf(bytes, { updateMetadata: false });
  const redacted = isMarkedRedacted(source);
  source.getPages().forEach(dropHidden);
  markLayers(source);
  const out = await PDFDocument.create({ updateMetadata: false });
  for (const page of await out.copyPages(source, source.getPageIndices())) out.addPage(page);
  writeLayers(out);
  if (redacted) markRedacted(out);
  return out.save({ useObjectStreams: true });
}

const baseName = (name: string) => name.replace(/\.[^.]+$/, '');

/** One PDF from several, in order. Protected files are refused before anything is written. */
export async function mergeFiles(files: MergeFile[], options: MergeOptions): Promise<Uint8Array> {
  const plan = mergePlan(files, options);
  if (!plan) throw new Error('Pages not in the file');
  const out = await PDFDocument.create({ updateMetadata: false });
  const font = await out.embedFont(StandardFonts.Helvetica);
  const sheet = SIZES[options.pageSize === 'letter' ? 'letter' : 'a4'];
  const ink = rgb(0.12, 0.13, 0.16);

  const front = options.contents ? Array.from({ length: contentsPages(files.length) }, () => out.addPage([sheet[0], sheet[1]])) : [];
  const firstPages: PDFPage[] = [];
  let redacted = false;
  for (const [i, part] of plan.parts.entries()) {
    const source = await loadWritablePdf(files[i].bytes, { updateMetadata: false });
    redacted ||= isMarkedRedacted(source);
    fillEmptyPages(source);
    markLayers(source);
    if (options.removeHidden) source.getPages().forEach(dropHidden);
    const copied = await out.copyPages(source, part.pages);
    copied.forEach((page, k) => {
      out.addPage(page);
      if (options.pageSize !== 'original') fitPage(page, sheet);
      if (k === 0) firstPages.push(page);
    });
    if (part.blankAfter) {
      const last = copied[copied.length - 1].getSize();
      out.addPage([last.width, last.height]);
    }
    options.onProgress?.(i + 1, plan.parts.length);
  }
  writeLayers(out);

  for (const [n, page] of front.entries()) {
    const { width, height } = page.getSize();
    const left = 56;
    const wide = width - left * 2;
    if (n === 0) {
      await drawAnyScript(out, page, font, options.contentsTitle, { x: left, y: height - 86, width: wide, height: 32, size: 22, color: ink, rtl: options.rtl });
    }
    for (const [k, part] of plan.parts.slice(n * CONTENTS_LINES, (n + 1) * CONTENTS_LINES).entries()) {
      const y = height - 136 - k * 24;
      const number = String(part.start + 1);
      const numberW = font.widthOfTextAtSize(number, 11);
      const text = { x: options.rtl ? left + 60 : left, y, width: wide - 60, height: 18, size: 11, color: ink, rtl: options.rtl };
      await drawAnyScript(out, page, font, baseName(part.name), text);
      page.drawText(number, { x: options.rtl ? left : left + wide - numberW, y, size: 11, font, color: ink });
      const target = firstPages[n * CONTENTS_LINES + k];
      const link = out.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [left, y - 6, left + wide, y + 14], Border: [0, 0, 0], Dest: [target.ref, PDFName.of('Fit')] });
      page.node.addAnnot(out.context.register(link));
    }
  }

  if (options.numbers) {
    const pages = out.getPages();
    pages.forEach((page, i) => {
      const box = page.getCropBox();
      const label = `${i + 1} / ${pages.length}`;
      page.drawText(label, { x: box.x + (box.width - font.widthOfTextAtSize(label, 9)) / 2, y: box.y + 18, size: 9, font, color: rgb(0.35, 0.36, 0.4) });
    });
  }
  if (options.bookmarks) addBookmarks(out, plan.parts.map((part, i) => ({ title: baseName(part.name), page: firstPages[i] })));
  out.setTitle(options.removeHidden ? '' : options.title);
  if (redacted) markRedacted(out);
  return out.save({ useObjectStreams: true });
}
