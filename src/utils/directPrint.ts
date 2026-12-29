import { APP_NAME } from '../config/brand.ts';
import {
  PDFDocument,
  PDFPage,
  PrintScaling,
  clip,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  scale as scaleBy,
} from 'pdf-lib';

type Orientation = 'portrait' | 'landscape';

/** Ce qui reçoit le PDF à imprimer ; « web » n'a que l'impression de feuilles en images. */
export type PrintHost = 'desktop' | 'phone' | 'extension' | 'web';

export function printHost(options: {
  desktop: boolean;
  phone: boolean;
  protocol: string;
  pdfViewerEnabled: boolean;
}): PrintHost {
  if (options.desktop) return 'desktop';
  if (options.phone) return 'phone';
  return options.protocol === 'chrome-extension:' && options.pdfViewerEnabled ? 'extension' : 'web';
}

/**
 * Vrai quand le PDF compilé peut partir tel quel à l'impression. Les filtres de couleur, le 2-Up et
 * une orientation imposée demandent des feuilles recomposées en images. Une page marquée (annotation,
 * signature, filigrane) reste figée en image : le dialogue permet aussi d'enregistrer en PDF.
 */
export function canPrintPdfDirectly(options: {
  host: PrintHost;
  colorMode: string;
  twoUp: boolean;
  marked: boolean;
  orientation: 'auto' | Orientation;
  naturalOrientation: Orientation;
}): boolean {
  const { host, colorMode, twoUp, marked, orientation, naturalOrientation } = options;
  return (
    host !== 'web' &&
    colorMode === 'normal' &&
    !twoUp &&
    !marked &&
    (orientation === 'auto' || orientation === naturalOrientation)
  );
}

/** Largeur A4 et hauteur Letter : la feuille tient entière sur les deux papiers. */
const SHEET_SHORT = 595.28;
const SHEET_LONG = 792;
/** Marge que les imprimantes de bureau ne couvrent pas (environ 3 mm). */
const SHEET_MARGIN = 9;

/** Agrandit ou réduit la page, champs compris, et la centre sur la feuille sans la convertir en image. */
function fitPageToSheet(pdf: PDFDocument, page: PDFPage): void {
  const box = page.getCropBox();
  if (!(box.width > 0 && box.height > 0)) return;
  const landscape = box.width > box.height;
  const sheetW = landscape ? SHEET_LONG : SHEET_SHORT;
  const sheetH = landscape ? SHEET_SHORT : SHEET_LONG;
  const ratio = Math.min(
    (sheetW - SHEET_MARGIN * 2) / box.width,
    (sheetH - SHEET_MARGIN * 2) / box.height
  );

  // Ce que le recadrage cachait ne doit pas apparaître dans les marges de la feuille.
  const start = pdf.context.contentStream([
    pushGraphicsState(),
    scaleBy(ratio, ratio),
    rectangle(box.x, box.y, box.width, box.height),
    clip(),
    endPath(),
  ]);
  const end = pdf.context.contentStream([popGraphicsState()]);
  page.node.normalize();
  page.node.wrapContentStreams(pdf.context.register(start), pdf.context.register(end));
  page.scaleAnnotations(ratio, ratio);

  const x = box.x * ratio - (sheetW - box.width * ratio) / 2;
  const y = box.y * ratio - (sheetH - box.height * ratio) / 2;
  page.setMediaBox(x, y, sheetW, sheetH);
  page.setCropBox(x, y, sheetW, sheetH);
}

/**
 * Prépare le PDF pour le dialogue d'impression : pages ajustées à la feuille ou gardées à 100 %, et
 * nombre de copies. Le navigateur n'ajuste pas un PDF de lui-même : un A4 serait coupé sur du Letter.
 */
export async function preparePdfForPrint(
  bytes: Uint8Array,
  options: { actualSize: boolean; copies: number }
): Promise<{ bytes: Uint8Array; title: string }> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  if (!options.actualSize) pdf.getPages().forEach((page) => fitPageToSheet(pdf, page));
  const prefs = pdf.catalog.getOrCreateViewerPreferences();
  prefs.setPrintScaling(options.actualSize ? PrintScaling.None : PrintScaling.AppDefault);
  prefs.setNumCopies(Math.max(1, Math.min(99, Math.round(options.copies) || 1)));
  return { bytes: await pdf.save(), title: pdf.getTitle() || APP_NAME };
}

/**
 * Le même PDF, toutes ses pages répétées pour chaque exemplaire : Android ne prend pas de nombre de
 * copies au départ. Les pages répétées partagent leur contenu, le fichier grossit à peine.
 */
export async function repeatForCopies(bytes: Uint8Array, copies: number): Promise<Uint8Array> {
  if (!(copies > 1)) return bytes;
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const pages = pdf.getPages();
  for (let copy = 1; copy < Math.min(99, copies); copy++) {
    for (const page of pages) {
      const again = page.node.clone(pdf.context) as typeof page.node;
      pdf.addPage(PDFPage.of(again, pdf.context.register(again), pdf));
    }
  }
  return pdf.save();
}

/** Assemble des feuilles déjà rendues en images (PNG) : une page A4 par feuille. */
export async function sheetsToPdf(sheets: string[], landscape: boolean): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const [width, height] = landscape ? [841.89, 595.28] : [595.28, 841.89];
  for (const sheet of sheets) {
    const image = await pdf.embedPng(sheet);
    const ratio = Math.min(width / image.width, height / image.height);
    const [w, h] = [image.width * ratio, image.height * ratio];
    pdf.addPage([width, height]).drawImage(image, {
      x: (width - w) / 2,
      y: (height - h) / 2,
      width: w,
      height: h,
    });
  }
  return pdf.save();
}

let releasePrevious: (() => void) | null = null;

/**
 * Ouvre le dialogue d'impression du navigateur sur le PDF lui-même. Renvoie false si la visionneuse
 * n'a pas pu l'ouvrir : l'appelant imprime alors les pages en images.
 */
export async function printPdfBytes(bytes: Uint8Array): Promise<boolean> {
  releasePrevious?.();

  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  // L'aperçu relit le PDF à chaque réglage changé : le cadre reste en place jusqu'à l'impression suivante.
  const release = () => {
    frame.remove();
    URL.revokeObjectURL(url);
    if (releasePrevious === release) releasePrevious = null;
  };
  releasePrevious = release;

  try {
    const loaded = await new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => resolve(false), 15000);
      frame.onload = () => {
        window.clearTimeout(timer);
        resolve(true);
      };
      frame.src = url;
      document.body.appendChild(frame);
    });
    if (!loaded || frame.contentDocument?.contentType !== 'application/pdf') {
      release();
      return false;
    }
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
    return true;
  } catch (err) {
    console.warn('Direct PDF print unavailable:', err);
    release();
    return false;
  }
}
