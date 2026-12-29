// Liberation Sans (OFL 1.1, fournie avec pdf.js) : latin étendu, grec et cyrillique.
// Chargée à la demande, incluse dans le paquet : aucune requête, y compris sous file://.
import regular from 'pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf?inline';
import bold from 'pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf?inline';
import italic from 'pdfjs-dist/standard_fonts/LiberationSans-Italic.ttf?inline';

const decode = (dataUrl: string): Uint8Array =>
  Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));

export const unicodeFontBytes = () => ({
  regular: decode(regular),
  bold: decode(bold),
  italic: decode(italic),
});
