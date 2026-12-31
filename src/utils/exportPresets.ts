import { tx } from '../i18n/phrases';
import type { CompressionPreset } from '../types/pdf';

/** The four weights a PDF can be exported at, from the settings and from the export page. */
export const COMPRESSION_PRESETS: Array<{
  id: CompressionPreset;
  title: string;
  subtitle: string;
  dpi: number;
  quality: number;
}> = [
  {
    id: 'lossless',
    get title() { return tx`Sans perte • Impression Pro (300 DPI)`; },
    get subtitle() { return tx`Flux vectoriels originaux + signatures 3× haute définition`; },
    dpi: 3,
    quality: 0.96,
  },
  {
    id: 'balanced',
    get title() { return tx`Équilibré • Bureau Standard (150 DPI)`; },
    get subtitle() { return tx`Flux PDF optimisés, netteté parfaite, poids maîtrisé`; },
    dpi: 2,
    quality: 0.84,
  },
  {
    id: 'compact',
    title: 'Compact • Email & Web (110 DPI)',
    get subtitle() { return tx`Aplatit et compresse les pages pour réduire fortement la taille`; },
    dpi: 1.5,
    quality: 0.72,
  },
  {
    id: 'extreme',
    get title() { return tx`Ultra-Compressé • Pièce jointe légère (80 DPI)`; },
    get subtitle() { return tx`Compression maximale pour les portails limités en Mo`; },
    dpi: 1.05,
    quality: 0.5,
  },
];
