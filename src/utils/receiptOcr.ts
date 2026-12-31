import type { ScannedPage } from './documentScanner';
import type { ReadLine } from './receiptRead';
import { getLocalTesseractWorkerOptions } from './tesseractConfig';

/** Lines written on the pages, from top to bottom, read on this device. `stopped` gives up between two pages. */
export async function readScanLines(pages: ScannedPage[], stopped: () => boolean): Promise<ReadLine[]> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('fra+eng', 1, getLocalTesseractWorkerOptions());
  const lines: ReadLine[] = [];
  try {
    for (const page of pages) {
      if (stopped()) break;
      const { data } = await worker.recognize(`data:image/jpeg;base64,${page.base64}`, {}, { text: false, blocks: true });
      const read = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
      // The two columns of a receipt can come back as two blocks: same height, same line.
      const rows: Array<{ mid: number; high: number; parts: typeof read }> = [];
      for (const line of [...read].sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
        const mid = (line.bbox.y0 + line.bbox.y1) / 2;
        const high = line.bbox.y1 - line.bbox.y0;
        const row = rows.find((r) => Math.abs(r.mid - mid) < 0.45 * Math.min(r.high, high));
        if (row) row.parts.push(line);
        else rows.push({ mid, high, parts: [line] });
      }
      for (const { parts } of rows) {
        parts.sort((a, b) => a.bbox.x0 - b.bbox.x0);
        lines.push({
          text: parts.map((p) => p.text.trim()).join(' '),
          // One badly read figure is enough to doubt the whole line.
          confidence: Math.min(...parts.flatMap((p) => (p.words.length ? p.words.map((w) => w.confidence) : [p.confidence]))),
        });
      }
    }
  } finally {
    await worker.terminate();
  }
  return lines;
}
