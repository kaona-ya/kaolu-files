// System print panel of the phone apps, whose web view has no printing of its own: KaonaPrintPlugin on
// the iPhone and iPad, else the print method of KaonaFileOutput.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { repeatForCopies } from './directPrint';
import { appPrintsPdf, printPdfWithApp } from './fileOutput';

interface KaonaPrintNativePlugin {
  printPdf(options: { data: string; title: string; copies: number }): Promise<{ completed: boolean }>;
}

const KaonaPrintNative = registerPlugin<KaonaPrintNativePlugin>('KaonaPrint');

const hasKaonaPrint = (): boolean =>
  Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('KaonaPrint');

export function hasNativePrint(): boolean {
  return hasKaonaPrint() || appPrintsPdf();
}

/** Opens the system print panel on the PDF. False when the system says it was closed without printing. */
export async function printPdfNatively(
  bytes: Uint8Array,
  title: string,
  copies: number
): Promise<boolean> {
  if (!hasKaonaPrint()) return printPdfWithApp(await repeatForCopies(bytes, copies), title);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  const result = await KaonaPrintNative.printPdf({ data: btoa(binary), title, copies });
  return result.completed;
}
