// Écrire du texte dans un PDF sans perdre de caractères : Helvetica tant qu'elle suffit, une
// police Unicode sinon, et un « □ » compté pour ce qu'aucune des deux ne sait écrire.
import { StandardFonts, type PDFDocument, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

export const MISSING_CHAR = '□';

/**
 * Symboles remplacés par une écriture lisible dans les deux polices. Le résultat est relu comme du
 * Markdown : seule la case vide « ☐ » doit y ressembler à une case à cocher.
 */
function readableSymbols(input: string): string {
  return input
    .normalize('NFC')
    .replace(/[✅☑✔✓]\uFE0F?/g, '[OK] ')
    .replace(/[❌✖✗✘☒]\uFE0F?/g, '(X) ')
    .replace(/☐\uFE0F?/g, '[ ]')
    .replace(/⚠️|⚡/g, '[!] ')
    .replace(/💡|ℹ️/g, '[i] ')
    .replace(/🚀|✨|🔥|🎯/g, '[*] ')
    .replace(/📌|📍|🔹|🔸/g, '• ')
    .replace(/📁|📂|📄|📝/g, '[Doc] ')
    .replace(/🔧|⚙️|🛠️/g, '[Config] ')
    .replace(/🔒|🛡️/g, '[Sec] ')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/↔/g, '<->')
    // espaces fines des milliers : une espace insécable, que les deux polices connaissent
    .replace(/[\u2007\u2009\u202F]/g, '\u00A0')
    .replace(/[\u200B-\u200D\u2060\uFE0E\uFE0F\uFEFF]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

export interface TextFonts {
  regular: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  mono: PDFFont;
  monoBold: PDFFont;
  /** Le texte tel qu'il sera écrit ; les caractères impossibles sont comptés. */
  fit: (text: string) => string;
  missing: () => number;
}

export async function embedTextFonts(doc: PDFDocument, everything: string): Promise<TextFonts> {
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const winAnsi = new Set(regular.getCharacterSet());
  const writable = (set: Set<number>, ch: string) => ch === '\t' || ch === '\n' || ch === '\r' || set.has(ch.codePointAt(0)!);
  let missing = 0;
  const fitTo = (set: Set<number>) => (text: string) =>
    Array.from(readableSymbols(text), (ch) => {
      if (writable(set, ch)) return ch;
      missing++;
      return MISSING_CHAR;
    }).join('');

  if (Array.from(readableSymbols(everything)).every((ch) => writable(winAnsi, ch))) {
    return {
      regular,
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
      italic: await doc.embedFont(StandardFonts.HelveticaOblique),
      mono: await doc.embedFont(StandardFonts.Courier),
      monoBold: await doc.embedFont(StandardFonts.CourierBold),
      fit: fitTo(winAnsi),
      missing: () => missing,
    };
  }

  const { unicodeFontBytes } = await import('./unicodeFonts');
  const bytes = unicodeFontBytes();
  doc.registerFontkit(fontkit);
  const embed = (data: Uint8Array) => doc.embedFont(data, { subset: true });
  const unicode = await embed(bytes.regular);
  const bold = await embed(bytes.bold);
  return {
    regular: unicode,
    bold,
    italic: await embed(bytes.italic),
    // Pas de chasse fixe Unicode : le code s'écrit avec la police du texte.
    mono: unicode,
    monoBold: bold,
    fit: fitTo(new Set(unicode.getCharacterSet())),
    missing: () => missing,
  };
}
