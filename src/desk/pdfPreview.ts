import * as pdfjsLib from 'pdfjs-dist';

const open = (bytes: Uint8Array) => pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false, enableXfa: false });

async function sheetOf(page: pdfjsLib.PDFPageProxy, scale: number): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale });
  const sheet = document.createElement('canvas');
  sheet.width = Math.max(1, Math.round(viewport.width));
  sheet.height = Math.max(1, Math.round(viewport.height));
  await page.render({ canvasContext: sheet.getContext('2d')!, viewport }).promise;
  return sheet;
}

/** Draws the first page of a PDF at the size of its box; the worker is set up by the PDF engine. */
export async function drawFirstPage(bytes: Uint8Array, canvas: HTMLCanvasElement, box: { width: number; height: number }, stopped: () => boolean): Promise<void> {
  const task = open(bytes);
  try {
    const page = await (await task.promise).getPage(1);
    const raw = page.getViewport({ scale: 1 });
    const fit = Math.min(box.width / raw.width, box.height / raw.height);
    const sheet = await sheetOf(page, fit * Math.min(window.devicePixelRatio || 1, 2));
    if (stopped()) return;
    canvas.width = sheet.width;
    canvas.height = sheet.height;
    canvas.style.width = `${Math.round(raw.width * fit)}px`;
    canvas.style.height = `${Math.round(raw.height * fit)}px`;
    canvas.getContext('2d')!.drawImage(sheet, 0, 0);
  } finally {
    await task.destroy();
  }
}

/** Every page of a PDF as a picture, one after the other. */
export async function eachPagePicture(bytes: Uint8Array, dpi: number, type: 'image/jpeg' | 'image/png', take: (picture: Uint8Array, page: number, total: number) => Promise<void>): Promise<void> {
  const task = open(bytes);
  try {
    const doc = await task.promise;
    for (let n = 1; n <= doc.numPages; n++) {
      const sheet = await sheetOf(await doc.getPage(n), dpi / 72);
      const blob = await new Promise<Blob | null>((done) => sheet.toBlob(done, type, 0.9));
      sheet.width = 0;
      if (!blob) throw new Error('picture');
      await take(new Uint8Array(await blob.arrayBuffer()), n, doc.numPages);
    }
  } finally {
    await task.destroy();
  }
}
