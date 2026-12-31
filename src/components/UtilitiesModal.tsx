import { APP_NAME, BRAND_NAME, BRAND_SLUG } from '../config/brand.ts';
import React, { useEffect, useRef, useState } from 'react';
import { isPdfPasswordProtectionAvailable } from '../utils/platformFeatures';
import {
  X,
  Stamp,
  Droplets,
  FileCode2,
  ShieldAlert,
  Check,
  ArrowLeftRight,
  Image as ImageIcon,
  FileText,
  Columns2,
  Grid2x2,
  BookOpen,
  Upload,
  Wand2,
  QrCode,
  Lock,
  Unlock,
  ScanText,
  Download,
  Copy,
  Sparkles,
  RotateCcw,
  Crop,
  Wrench,
} from 'lucide-react';
import {
  STAMP_PRESETS,
  type ColorFilterMode,
  type DocumentMetadata,
  type ExportFormat,
  type ExtractedImageItem,
  type LoadedSourceDoc,
  type MagicEnhancementConfig,
  type PageAnnotation,
  type PageDescriptor,
  type WatermarkConfig,
} from '../types/pdf';
import { renderStampBadge } from '../utils/signatureRenderer';
import type { ImageToPdfOptions } from '../utils/pdfEngine';
import {
  extractAllImagesFromWorkspace,
  extractTextAndMarkdownFromWorkspace,
  generateQrCodeBadgeDataUrl,
  packExtractedImagesToZip,
  runLocalOcrOnPage,
} from '../utils/pdfProTools';
import { KaonaSelect } from './KaonaSelect';
import { redactionSafeWorkspace } from '../utils/redactionSafeWorkspace';
import { useI18n } from '../i18n/I18nContext';
import { noticeString } from '../i18n/noticeStrings';
import { documentFileBase } from '../utils/documentFileName';
import { refusalText } from '../utils/failureText';
import { confirmWork, type KaonaConfirmInstance } from '../utils/kaonaKit';
import { SERVICES } from '../config/services';
import { tx } from '../i18n/phrases';
import { DialogOverlay } from './DialogOverlay';

export type UtilityTab =
  | 'converter'
  | 'ocr-md'
  | 'magic-scan'
  | 'security'
  | 'qrcode'
  | 'stamps'
  | 'watermark'
  | 'metadata';

interface UtilitiesModalProps {
  isOpen: boolean;
  initialTab: UtilityTab;
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  /** Workspace annotations: with a redaction, every extraction reads the compiled PDF. */
  annotations: PageAnnotation[];
  watermark: WatermarkConfig;
  metadata: DocumentMetadata;
  magic: MagicEnhancementConfig;
  activePageIndex: number;
  passwordProtected: boolean;
  userPassword: string;
  allowPrinting: boolean;
  allowCopying: boolean;
  allowModifying: boolean;
  sanitizeAntiTracking: boolean;
  onClose: () => void;
  onUpdateWatermark: (wm: WatermarkConfig) => void;
  onUpdateMetadata: (meta: DocumentMetadata) => void;
  onUpdateMagic: (magic: MagicEnhancementConfig) => void;
  onUpdatePageDeskew: (angleDeg: number, applyAll: boolean) => void;
  onTriggerAutoDeskew: () => void;
  onTriggerAutoCrop: (applyAll: boolean) => void;
  onActivateManualCropTool: () => void;
  onPlaceStampDataUrl: (dataUrl: string) => void;
  onPlaceQrCodeDataUrl: (dataUrl: string) => void;
  onConvertImagesToPdf: (
    files: File[],
    options: ImageToPdfOptions,
    mode: 'replace' | 'merge'
  ) => void;
  onConvertMarkdownToPdf: (mdText: string, title: string, mode: 'replace' | 'merge') => void;
  onQuickExportFormat: (
    format: ExportFormat,
    longImage?: boolean,
    colorFilter?: ColorFilterMode
  ) => void;
  onExportTwoUpPdf: () => void;
  onExportFourUpPdf: () => void;
  onExportBookletPdf: () => void;
  onUpdateSecuritySettings: (patch: {
    passwordProtected?: boolean;
    userPassword?: string;
    allowPrinting?: boolean;
    allowCopying?: boolean;
    allowModifying?: boolean;
    sanitizeAntiTracking?: boolean;
  }) => void;
  onExportProtectedPdfNow: () => void;
  onUnlockProtectedPdfFile: (file: File, password: string) => void;
  onSanitizeAndRepairCurrentPdf: (deepRebuild: boolean) => void;
  onSaveExtractedBytes: (
    bytes: Uint8Array,
    fileName: string,
    mimeType: string,
    ext: string
  ) => void;
}

export const UtilitiesModal: React.FC<UtilitiesModalProps> = ({
  isOpen,
  initialTab,
  sourceDocs,
  pages,
  annotations,
  watermark,
  metadata,
  magic,
  activePageIndex,
  passwordProtected,
  userPassword,
  allowPrinting,
  allowCopying,
  allowModifying,
  sanitizeAntiTracking,
  onClose,
  onUpdateWatermark,
  onUpdateMetadata,
  onUpdateMagic,
  onUpdatePageDeskew,
  onTriggerAutoDeskew,
  onTriggerAutoCrop,
  onActivateManualCropTool,
  onPlaceStampDataUrl,
  onPlaceQrCodeDataUrl,
  onConvertImagesToPdf,
  onConvertMarkdownToPdf,
  onQuickExportFormat,
  onExportTwoUpPdf,
  onExportFourUpPdf,
  onExportBookletPdf,
  onUpdateSecuritySettings,
  onExportProtectedPdfNow,
  onUnlockProtectedPdfFile,
  onSanitizeAndRepairCurrentPdf,
  onSaveExtractedBytes,
}) => {
  const [tab, setTab] = useState<UtilityTab>(initialTab);

  // Stamps state
  // null : rien de saisi, le texte par défaut suit la langue de l'appli.
  const [typedStampLabel, setCustomStampLabel] = useState<string | null>(null);
  const [typedStampSubtext, setCustomStampSubtext] = useState<string | null>(null);
  const customStampLabel = typedStampLabel ?? tx`APPROUVÉ`;
  const customStampSubtext = typedStampSubtext ?? tx`VÉRIFIÉ {appNameCaps}`;
  const [customStampColor, setCustomStampColor] = useState('#15803d');
  const [includeStampDate, setIncludeStampDate] = useState(true);

  // Images -> PDF custom options
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [imgPageSize, setImgPageSize] = useState<ImageToPdfOptions['pageSize']>('a4-portrait');
  const [imgMarginPts, setImgMarginPts] = useState<number>(24);
  const [imgColorFilter, setImgColorFilter] = useState<ColorFilterMode>('normal');
  const imgInputRef = useRef<HTMLInputElement | null>(null);

  // OCR, Markdown & Image Extraction state
  const [ocrSubMode, setOcrSubMode] = useState<'extract-text' | 'md-editor' | 'extract-images'>('extract-text');
  const [extractedFormat, setExtractedFormat] = useState<'markdown' | 'plain' | 'json'>('markdown');
  const [extractedContent, setExtractedContent] = useState<string>('');
  const [extractedWordCount, setExtractedWordCount] = useState<number>(0);
  const [isRunningOcr, setIsRunningOcr] = useState<boolean>(false);
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const { t, language } = useI18n();
  // Kit 1.2.0 confirm on the OCR button, filled with the OCR progress
  const ocrConfirmRef = useRef<KaonaConfirmInstance | null>(null);
  useEffect(() => {
    ocrConfirmRef.current?.progress(ocrProgress / 100);
  }, [ocrProgress]);
  const [ocrStatusText, setOcrStatusText] = useState<string>('');
  const [ocrLang, setOcrLang] = useState<'fra+eng' | 'fra' | 'eng'>('fra+eng');

  const [mdTitle, setMdTitle] = useState<string>(`Note & Compte-Rendu ${BRAND_NAME}`);
  const [mdEditorText, setMdEditorText] = useState<string>(
    `# Compte-Rendu & Synthèse ${BRAND_NAME}\n\n## 1. Objectifs du document\nCe document a été rédigé ou importé en **Markdown (.md)** directement dans **${APP_NAME} Studio**.\n\n- Conversion vectorielle instantanée en PDF A4\n- Lecture directe de vos fichiers .md et .txt\n- Prêt à être signé et paraphé\n\n> Astuce : Vous pouvez aussi glisser-déposer n'importe quel fichier .md directement dans la fenêtre ${APP_NAME} !`
  );
  const mdFileInputRef = useRef<HTMLInputElement | null>(null);

  const [extractedImages, setExtractedImages] = useState<ExtractedImageItem[]>([]);
  const [isExtractingImages, setIsExtractingImages] = useState<boolean>(false);

  // QR Code Generator state
  const [qrContent, setQrContent] = useState<string>(SERVICES.site);
  const [typedQrCaption, setQrCaption] = useState<string | null>(null);
  const qrCaption = typedQrCaption ?? tx`VÉRIFIÉ {brandNameCaps}`;
  const [qrColor, setQrColor] = useState<string>('#0f172a');
  const [qrLightBg, setQrLightBg] = useState<boolean>(true);
  // null : le texte ne tient pas dans un QR Code.
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>('');

  // Security Unlock state
  const [unlockFile, setUnlockFile] = useState<File | null>(null);
  const [unlockPasswordInput, setUnlockPasswordInput] = useState<string>('');
  const unlockInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, isOpen]);

  // Auto-extract text/Markdown when opening the 'ocr-md' tab
  useEffect(() => {
    if (!isOpen || tab !== 'ocr-md' || pages.length === 0) return;
    let active = true;
    redactionSafeWorkspace({ sourceDocs, pages, annotations, metadata })
      .then((view) =>
        extractTextAndMarkdownFromWorkspace(view.sourceDocs, view.pages, view.annotations, view.metadata?.title || 'Document')
      )
      .then((res) => {
        if (!active) return;
        setExtractedWordCount(res.totalWords);
        if (extractedFormat === 'markdown') setExtractedContent(res.markdown);
        else if (extractedFormat === 'plain') setExtractedContent(res.plainText);
        else setExtractedContent(res.jsonString);
      })
      .catch((err) => {
        if (!active) return;
        // Never fall back to the source pages.
        setExtractedWordCount(0);
        setExtractedContent(refusalText(err, language) ?? '');
      });
    return () => {
      active = false;
    };
  }, [isOpen, tab, extractedFormat, sourceDocs, pages, annotations, metadata]);

  // Update QR Code live preview
  useEffect(() => {
    if (!isOpen || tab !== 'qrcode') return;
    let active = true;
    if (!qrContent.trim()) {
      setQrPreviewUrl('');
      return;
    }
    generateQrCodeBadgeDataUrl({
      content: qrContent,
      darkColor: qrColor,
      lightBackground: qrLightBg,
      caption: qrCaption,
    }).then(
      (url) => active && setQrPreviewUrl(url),
      () => active && setQrPreviewUrl(null)
    );
    return () => {
      active = false;
    };
  }, [isOpen, tab, qrContent, qrColor, qrLightBg, qrCaption]);

  if (!isOpen) return null;

  const pageCount = pages.length;
  const activePage = pages[activePageIndex];
  const currentDeskew = activePage?.deskewAngle || 0;

  const previewStampUrl = renderStampBadge({
    label: customStampLabel || tx`APPROUVÉ`,
    subtext: customStampSubtext,
    color: customStampColor,
    includeDate: includeStampDate,
  });

  const handleStripMetadata = () => {
    onUpdateMetadata({
      title: '',
      author: '',
      subject: '',
      keywords: '',
      creator: APP_NAME,
      producer: APP_NAME,
    });
  };

  /** Resolves to false when the OCR failed (the kit confirm then shakes instead of drawing the check). */
  const handleRunOcrActivePage = async (): Promise<boolean> => {
    if (!activePage) return false;
    setIsRunningOcr(true);
    setOcrProgress(5);
    setOcrStatusText(noticeString(language, 'ocrStarting'));
    try {
      const view = await redactionSafeWorkspace({ sourceDocs, pages, annotations, metadata });
      const ocrPage = view.pages.find((p) => p.id === activePage.id);
      const src = ocrPage && view.sourceDocs.find((s) => s.id === ocrPage.sourceDocId);
      if (!ocrPage || !src) return false;
      const text = await runLocalOcrOnPage(src, ocrPage, view.annotations, ocrLang, (pct, st) => {
        setOcrProgress(pct);
        setOcrStatusText(st);
      });
      setExtractedContent(
        (prev) =>
          `# Texte OCR — Page ${activePageIndex + 1}\n\n${text.trim()}\n\n---\n\n${prev}`
      );
      return true;
    } catch (err) {
      setOcrStatusText(refusalText(err, language) ?? tx`La reconnaissance de texte a échoué`);
      return false;
    } finally {
      setIsRunningOcr(false);
    }
  };

  const handleExtractImagesNow = async () => {
    setIsExtractingImages(true);
    try {
      const view = await redactionSafeWorkspace({ sourceDocs, pages, annotations, metadata });
      const items = await extractAllImagesFromWorkspace(view.sourceDocs, view.pages, view.annotations);
      setExtractedImages(items);
    } catch {
      setExtractedImages([]);
    } finally {
      setIsExtractingImages(false);
    }
  };

  const handleDownloadExtractedTextFile = () => {
    const ext =
      extractedFormat === 'markdown' ? 'md' : extractedFormat === 'json' ? 'json' : 'txt';
    const mime =
      extractedFormat === 'json'
        ? 'application/json'
        : extractedFormat === 'markdown'
        ? 'text/markdown'
        : 'text/plain';
    const bytes = new TextEncoder().encode(extractedContent);
    onSaveExtractedBytes(
      bytes,
      `${documentFileBase(metadata.title, 'document')}.${ext}`,
      mime,
      ext
    );
  };

  return (
    <DialogOverlay onDismiss={onClose} unsaved={isRunningOcr || isExtractingImages}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="k-glass-modal w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header Navigation Tabs */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-white/10 shrink-0">
          <div data-tool-tabs className="k-seg k-seg--sm" role="radiogroup">
<span className="k-seg__th" />
            <button
              type="button"
              onClick={() => setTab('converter')}
              role="radio"
 aria-checked={tab === 'converter'}
            >
<ArrowLeftRight className="h-3.5 w-3.5" />
<span className="k-lab">{tx`Images ⇄ PDF & Livret`}</span>
</button>

            <button
              type="button"
              onClick={() => setTab('ocr-md')}
              role="radio"
 aria-checked={tab === 'ocr-md'}
            >
<ScanText className="h-3.5 w-3.5" />
<span className="k-lab">OCR, Markdown (.md) & Images</span>
</button>

            <button
              type="button"
              onClick={() => setTab('magic-scan')}
              role="radio"
 aria-checked={tab === 'magic-scan'}
            >
<Wand2 className="h-3.5 w-3.5" />
<span className="k-lab">{tx`Baguette Magique & Scan`}</span>
</button>

            <button
              type="button"
              onClick={() => setTab('security')}
              role="radio"
 aria-checked={tab === 'security'}
            >
<Lock className="h-3.5 w-3.5" />
<span className="k-lab">{tx`Mot de passe & Sécurité`}</span>
</button>

            <button
              type="button"
              onClick={() => setTab('qrcode')}
              role="radio"
 aria-checked={tab === 'qrcode'}
            >
<QrCode className="h-3.5 w-3.5" />
<span className="k-lab">QR Code</span>
</button>

            <button
              type="button"
              onClick={() => setTab('stamps')}
              role="radio"
 aria-checked={tab === 'stamps'}
            >
<Stamp className="h-3.5 w-3.5" />
<span className="k-lab">{tx`Tampons`}</span>
</button>

            <button
              type="button"
              onClick={() => setTab('watermark')}
              role="radio"
 aria-checked={tab === 'watermark'}
            >
<Droplets className="h-3.5 w-3.5" />
<span className="k-lab">{tx`Filigrane`}</span>
</button>

            <button
              type="button"
              onClick={() => setTab('metadata')}
              role="radio"
 aria-checked={tab === 'metadata'}
            >
<FileCode2 className="h-3.5 w-3.5" />
<span className="k-lab">{tx`Métadonnées`}</span>
</button>
          </div>

          <button data-dialog-close aria-label={tx`Fermer`}
            type="button"
            onClick={onClose}
            className="k-btn k-btn k-btn--icon--ghost p-2 rounded-lg shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* TAB 1: CONVERTER & BOOKLET / 4-UP */}
          {tab === 'converter' && (
            <div className="space-y-5">
              {/* IMAGES -> PDF */}
              <div className="k-glass-card p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                      <ImageIcon className="h-4 w-4 text-[var(--k-accent)]" />
                      {tx`Convertir des Images en PDF (PNG, JPG, WebP, BMP → PDF)`}
                    </h3>
                    <p className="text-xs text-[var(--k-dim)] mt-0.5">
                      {tx`Assemblez une ou plusieurs photos/scans en un document PDF calibré`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="k-btn k-btn--soft text-xs py-1.5 px-3"
                  >
                    <Upload className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                    {tx`Sélectionner des images (`}{selectedImages.length})
                  </button>
                  <input
                    ref={imgInputRef}
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        setSelectedImages(Array.from(e.target.files));
                      }
                    }}
                    className="hidden"
                  />
                </div>

                {selectedImages.length > 0 && (
                  <div className="rounded-xl bg-black/35 border border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-white/90 truncate max-w-md">
                      <span className="font-semibold text-[var(--k-accent)]">
                        {selectedImages.length}{' '}{tx`image(s) prête(s) :`}
                      </span>{' '}
                      {selectedImages.map((f) => f.name).join(', ')}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedImages([])}
                      className="text-[11px] text-rose-400 hover:underline"
                    >
                      {tx`Effacer la sélection`}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--k-muted)] mb-1">
                      {tx`Format de page PDF`}
                    </label>
                    <KaonaSelect
                      value={imgPageSize}
                      onChange={(e) =>
                        setImgPageSize(e.target.value as ImageToPdfOptions['pageSize'])
                      }
                      className="k-input w-full text-xs"
                    >
                      <option value="a4-portrait">{tx`A4 Portrait (Standard)`}</option>
                      <option value="a4-landscape">{tx`A4 Paysage`}</option>
                      <option value="auto">{tx`Taille exacte de chaque image`}</option>
                    </KaonaSelect>
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--k-muted)] mb-1">
                      {tx`Marges autour de l’image`}
                    </label>
                    <KaonaSelect
                      value={imgMarginPts}
                      onChange={(e) => setImgMarginPts(Number(e.target.value))}
                      className="k-input w-full text-xs"
                    >
                      <option value={0}>{tx`Aucune marge (Pleine page)`}</option>
                      <option value={24}>{tx`Marges fines (24 pt)`}</option>
                      <option value={48}>{tx`Marges confortables (48 pt)`}</option>
                    </KaonaSelect>
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--k-muted)] mb-1">
                      {tx`Traitement Couleur / Scan`}
                    </label>
                    <KaonaSelect
                      value={imgColorFilter}
                      onChange={(e) => setImgColorFilter(e.target.value as ColorFilterMode)}
                      className="k-input w-full text-xs"
                    >
                      <option value="normal">{tx`Couleurs originales`}</option>
                      <option value="grayscale">{tx`Niveaux de gris`}</option>
                      <option value="scanner-bw">{tx`Effet Scanner Noir & Blanc`}</option>
                    </KaonaSelect>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={selectedImages.length === 0}
                    onClick={() => {
                      onConvertImagesToPdf(
                        selectedImages,
                        {
                          pageSize: imgPageSize,
                          marginPts: imgMarginPts,
                          colorFilter: imgColorFilter,
                        },
                        'merge'
                      );
                      onClose();
                    }}
                    className="k-btn text-xs py-1.5 px-3"
                  >
                    {tx`Ajouter à la fin du PDF actuel`}
                  </button>
                  <button
                    type="button"
                    disabled={selectedImages.length === 0}
                    onClick={() => {
                      onConvertImagesToPdf(
                        selectedImages,
                        {
                          pageSize: imgPageSize,
                          marginPts: imgMarginPts,
                          colorFilter: imgColorFilter,
                        },
                        'replace'
                      );
                      onClose();
                    }}
                    className="k-btn k-btn--primary text-xs py-1.5 px-3.5"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {tx`Convertir en nouveau PDF`}
                  </button>
                </div>
              </div>

              {/* PDF -> IMAGES */}
              <div className="k-glass-card p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[var(--k-accent)]" />
                    {tx`Convertir ce PDF (`}{pageCount}{' '}{tx`pages) en Images`}
                  </h3>
                  <p className="text-xs text-[var(--k-dim)] mt-0.5">
                    {tx`Exportez chaque page en haute définition ou assemblez tout le PDF en une seule image verticale`}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onQuickExportFormat('png', false);
                    }}
                    className="k-glass-card p-3 text-start hover:border-[var(--k-accent)] transition"
                  >
                    <div className="text-xs font-semibold text-white">PDF → PNG</div>
                    <div className="text-[11px] text-[var(--k-dim)] mt-0.5">
                      {tx`Qualité sans perte`}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onQuickExportFormat('jpeg', false);
                    }}
                    className="k-glass-card p-3 text-start hover:border-[var(--k-accent)] transition"
                  >
                    <div className="text-xs font-semibold text-white">PDF → JPEG</div>
                    <div className="text-[11px] text-[var(--k-dim)] mt-0.5">
                      {tx`Photos légères .jpg`}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onQuickExportFormat('webp', false);
                    }}
                    className="k-glass-card p-3 text-start hover:border-[var(--k-accent)] transition"
                  >
                    <div className="text-xs font-semibold text-white">PDF → WebP</div>
                    <div className="text-[11px] text-[var(--k-dim)] mt-0.5">
                      {tx`Format web compact`}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onQuickExportFormat('png', true);
                    }}
                    className="k-glass-card p-3 text-start hover:border-[var(--k-accent)] transition"
                  >
                    <div className="text-xs font-semibold text-[var(--k-accent)]">
                      {tx`Une seule image en hauteur`}
                    </div>
                    <div className="text-[11px] text-[var(--k-dim)] mt-0.5">
                      {tx`Toutes les pages en 1 image`}
                    </div>
                  </button>
                </div>
              </div>

              {/* IMPOSITION : 2-UP, 4-UP GRID & MODE LIVRET (BOOKLET) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="k-glass-card p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Columns2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                      {tx`Planche 2 pages (2-up)`}
                    </div>
                    <div className="text-[11px] text-[var(--k-dim)] mt-1">
                      {tx`2 pages côte à côte sur A4 Paysage`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onExportTwoUpPdf();
                    }}
                    className="k-btn k-btn--soft text-xs py-1.5 w-full"
                  >
                    {tx`Exporter 2-up`}
                  </button>
                </div>

                <div className="k-glass-card p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Grid2x2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                      {tx`Grille 4 pages (4-up)`}
                    </div>
                    <div className="text-[11px] text-[var(--k-dim)] mt-1">
                      {tx`4 pages en grille 2×2 par feuille A4`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onExportFourUpPdf();
                    }}
                    className="k-btn k-btn--soft text-xs py-1.5 w-full"
                  >
                    {tx`Exporter Grille 4-up`}
                  </button>
                </div>

                <div className="k-glass-card p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                      {tx`Mode Livret (Booklet)`}
                    </div>
                    <div className="text-[11px] text-[var(--k-dim)] mt-1">
                      {tx`À imprimer en recto verso, puis à plier`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onExportBookletPdf();
                    }}
                    className="k-btn k-btn--primary text-xs py-1.5 w-full"
                  >
                    {tx`Exporter Livret`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: OCR LOCAL, MARKDOWN (.MD) READER/CONVERTER & IMAGE EXTRACTION */}
          {tab === 'ocr-md' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="k-seg k-seg--sm" role="radiogroup">
<span className="k-seg__th" />
                  <button role="radio" aria-checked={ocrSubMode === 'extract-text'}
                    type="button"
                    onClick={() => setOcrSubMode('extract-text')}
                  >
<span className="k-lab">{tx`PDF → Markdown (.md) / Texte / OCR`}</span>
</button>
                  <button role="radio" aria-checked={ocrSubMode === 'md-editor'}
                    type="button"
                    onClick={() => setOcrSubMode('md-editor')}
                  >
<span className="k-lab">{tx`Lire / Convertir un fichier .MD → PDF`}</span>
</button>
                  <button role="radio" aria-checked={ocrSubMode === 'extract-images'}
                    type="button"
                    onClick={() => {
                      setOcrSubMode('extract-images');
                      if (extractedImages.length === 0) handleExtractImagesNow();
                    }}
                  >
<span className="k-lab">{tx`Extraire toutes les images du PDF`}</span>
</button>
                </div>
              </div>

              {ocrSubMode === 'extract-text' && (
                <div className="space-y-3">
                  <div className="k-glass-card p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[var(--k-muted)]">{tx`Format extrait :`}</span>
                      <div className="k-seg k-seg--sm" role="radiogroup">
                        <span className="k-seg__th" />
                        {(['markdown', 'plain', 'json'] as const).map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            role="radio"
                            aria-checked={extractedFormat === fmt}
                            onClick={() => setExtractedFormat(fmt)}
                          >
                            <span className="k-lab">
                              {fmt === 'markdown' ? 'Markdown' : fmt === 'plain' ? tx`Texte` : 'JSON'}
                            </span>
                          </button>
                        ))}
                      </div>
                      <span className="text-[11px] text-[var(--k-dim)] ml-2">
                        ({extractedWordCount}{' '}{tx`mots détectés)`}
                      </span>
                    </div>

                    {/* Local OCR on scanned page */}
                    <div className="flex items-center gap-2">
                      <KaonaSelect
                        value={ocrLang}
                        onChange={(e) => setOcrLang(e.target.value as any)}
                        className="k-input py-1 px-2 text-xs"
                      >
                        <option value="fra+eng">{tx`OCR Français + Anglais`}</option>
                        <option value="fra">{tx`OCR Français`}</option>
                        <option value="eng">{tx`OCR Anglais`}</option>
                      </KaonaSelect>
                      <button
                        type="button"
                        onClick={(e) => {
                          const btn = e.currentTarget;
                          if (btn.dataset.kaonaBusy || isRunningOcr) return;
                          void confirmWork(btn, (c) => {
                            ocrConfirmRef.current = c;
                            return handleRunOcrActivePage().then((ok) => {
                              if (!ok) throw new Error('ocr');
                            });
                          }, {
                            busy: t('motion.working'),
                            done: t('motion.recognized'),
                            fail: t('motion.failed'),
                          })
                            .catch(() => {})
                            .finally(() => {
                              ocrConfirmRef.current = null;
                            });
                        }}
                        aria-busy={isRunningOcr}
                        className="k-btn k-btn--soft text-xs py-1.5 px-3"
                        title={tx`Reconnaître le texte d'un scan ou d'une image sur la page active`}
                      >
                        {/* Children stay the same while OCR runs: KaonaMotion.confirm fills with ocrProgress */}
                        <ScanText className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                        {tx`Lancer OCR sur Page ${activePageIndex + 1}`}
                      </button>
                    </div>
                  </div>

                  {isRunningOcr && (
                    <div className="text-xs text-[var(--k-accent)] px-1">
                      {ocrStatusText} ({ocrProgress}%)
                    </div>
                  )}

                  <textarea aria-label={tx`Format extrait :`}
                    value={extractedContent}
                    onChange={(e) => setExtractedContent(e.target.value)}
                    rows={12}
                    className="k-input w-full font-mono text-xs leading-relaxed p-3.5"
                  />

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(extractedContent);
                      }}
                      className="k-btn text-xs py-1.5 px-3"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {tx`Copier dans le presse-papiers`}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadExtractedTextFile}
                      className="k-btn k-btn--primary text-xs py-1.5 px-4"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {tx`Enregistrer en .`}
                      {extractedFormat === 'markdown'
                        ? 'md'
                        : extractedFormat === 'json'
                        ? 'json'
                        : 'txt'}
                    </button>
                  </div>
                </div>
              )}

              {ocrSubMode === 'md-editor' && (
                <div className="space-y-3">
                  <div className="k-glass-card p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        {tx`Lecteur & Convertisseur de fichiers Markdown (.md) / Texte (.txt) → PDF`}
                      </div>
                      <div className="text-[11px] text-[var(--k-dim)]">
                        {tx`Ouvrez un fichier .md illisible ailleurs ou rédigez vos notes pour les convertir en un PDF`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => mdFileInputRef.current?.click()}
                      className="k-btn k-btn--soft text-xs py-1.5 px-3"
                    >
                      <Upload className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                      {tx`Ouvrir un fichier .md / .txt…`}
                    </button>
                    <input
                      ref={mdFileInputRef}
                      type="file"
                      accept=".md,.markdown,.txt"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const text = await f.text();
                        setMdTitle(f.name.replace(/\.[^.]+$/, ''));
                        setMdEditorText(text);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--k-muted)] mb-1">
                      {tx`Titre du document PDF généré`}
                    </label>
                    <input aria-label={tx`Titre du document PDF généré`}
                      type="text"
                      value={mdTitle}
                      onChange={(e) => setMdTitle(e.target.value)}
                      className="k-input w-full text-xs"
                    />
                  </div>

                  <textarea
                    value={mdEditorText}
                    onChange={(e) => setMdEditorText(e.target.value)}
                    rows={10}
                    placeholder={tx`# Titre Markdown...`}
                    className="k-input w-full font-mono text-xs leading-relaxed p-3.5"
                  />

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onConvertMarkdownToPdf(mdEditorText, mdTitle, 'merge');
                        onClose();
                      }}
                      className="k-btn text-xs py-1.5 px-3"
                    >
                      {tx`Fusionner à la suite du PDF actuel`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onConvertMarkdownToPdf(mdEditorText, mdTitle, 'replace');
                        onClose();
                      }}
                      className="k-btn k-btn--primary text-xs py-1.5 px-4"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {tx`Convertir & Ouvrir dans {appName}`}
                    </button>
                  </div>
                </div>
              )}

              {ocrSubMode === 'extract-images' && (
                <div className="space-y-4">
                  <div className="k-glass-card p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        {isExtractingImages
                          ? tx`Analyse et extraction des images du PDF en cours…`
                          : tx`${extractedImages.length} image(s) extraite(s) du document`}
                      </div>
                      <div className="text-[11px] text-[var(--k-dim)]">
                        {tx`Téléchargez une image individuellement ou toutes les images dans une archive .zip`}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleExtractImagesNow}
                        className="k-btn text-xs py-1.5 px-3"
                      >
                        {tx`Actualiser`}
                      </button>
                      {extractedImages.length > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            const zipBytes = await packExtractedImagesToZip(extractedImages);
                            onSaveExtractedBytes(
                              zipBytes,
                              `images-extraites-${BRAND_SLUG}-${extractedImages.length}.zip`,
                              'application/zip',
                              'zip'
                            );
                          }}
                          className="k-btn k-btn--primary text-xs py-1.5 px-3.5"
                        >
                          <Download className="h-3.5 w-3.5" />
                          {tx`Tout télécharger (.zip)`}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-80 overflow-y-auto pr-1">
                    {extractedImages.map((item) => (
                      <div
                        key={item.id}
                        className="k-glass-card p-2.5 flex flex-col justify-between gap-2"
                      >
                        <div className="h-32 rounded-lg bg-white/95 p-1.5 flex items-center justify-center overflow-hidden">
                          <img
                            src={item.dataUrl}
                            alt={item.name}
                            draggable={false}
                            className="max-h-full max-w-full object-contain pointer-events-none"
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-xs font-medium text-white truncate max-w-[130px]">
                              Page {item.pageNumber}
                            </div>
                            <div className="text-[10px] text-[var(--k-dim)] font-mono">
                              {item.width} × {item.height} px
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onSaveExtractedBytes(
                                item.bytes,
                                item.name,
                                'image/png',
                                'png'
                              )
                            }
                            className="k-btn py-1 px-2 text-[11px]"
                          >
                            <Download className="h-3 w-3" />
                            PNG
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MAGIC WAND (BAGUETTE MAGIQUE), DESKEW & CROP */}
          {tab === 'magic-scan' && (
            <div className="space-y-5">
              {/* MAGIC WAND */}
              <div className="k-glass-card p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-[rgba(var(--k-accent-rgb),0.15)] border border-[var(--k-accent)]/40 flex items-center justify-center text-[var(--k-accent)]">
                      <Wand2 className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        {tx`Mode Baguette Magique (Réhaussement Couleurs, Luminosité & Contraste)`}
                      </h3>
                      <p className="text-xs text-[var(--k-dim)]">
                        {tx`Blanchit le fond papier terne, ravive les couleurs et renforce la lisibilité du texte`}
                      </p>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={magic.enabled}
                      onChange={(e) =>
                        onUpdateMagic({ ...magic, enabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-[var(--k-accent)]"
                    />
                    {tx`Activer la Baguette Magique`}
                  </label>
                </div>

                {/* Presets */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(
                    [
                      { id: 'auto', label: 'Auto-Boost', sub: tx`Équilibré` },
                      { id: 'vivid', label: tx`Couleurs Vives`, sub: tx`Plus de couleur` },
                      { id: 'clean-scan', label: tx`Scan propre`, sub: tx`Fond blanc` },
                      { id: 'warm', label: tx`Lecture Confort`, sub: tx`Ton papier doux` },
                    ] as const
                  ).map((p) => {
                    const active = magic.enabled && magic.preset === p.id;
                    return (
                      <button className="k-btn k-opt w-full" aria-pressed={active}
                        key={p.id}
                        type="button"
                        onClick={() =>
                          onUpdateMagic({
                            ...magic,
                            enabled: true,
                            preset: p.id,
                          })
                        }
                      >
                        <div className="text-xs font-semibold text-white">{p.label}</div>
                        <div className="text-[11px] text-[var(--k-dim)] mt-0.5">{p.sub}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Fine Sliders */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[var(--k-muted)]">{tx`Luminosité`}</span>
                      <span className="font-mono text-white">
                        {magic.brightness > 0 ? `+${magic.brightness}` : magic.brightness}
                      </span>
                    </div>
                    <input aria-label={tx`Luminosité`}
                      type="range"
                      min={-35}
                      max={35}
                      value={magic.brightness}
                      onChange={(e) =>
                        onUpdateMagic({
                          ...magic,
                          enabled: true,
                          brightness: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[var(--k-accent)]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[var(--k-muted)]">{tx`Contraste`}</span>
                      <span className="font-mono text-white">
                        {magic.contrast > 0 ? `+${magic.contrast}` : magic.contrast}
                      </span>
                    </div>
                    <input aria-label={tx`Contraste`}
                      type="range"
                      min={-30}
                      max={50}
                      value={magic.contrast}
                      onChange={(e) =>
                        onUpdateMagic({
                          ...magic,
                          enabled: true,
                          contrast: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[var(--k-accent)]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[var(--k-muted)]">{tx`Couleurs / Saturation`}</span>
                      <span className="font-mono text-white">
                        {magic.saturation > 0 ? `+${magic.saturation}%` : `${magic.saturation}%`}
                      </span>
                    </div>
                    <input aria-label={tx`Couleurs / Saturation`}
                      type="range"
                      min={-100}
                      max={60}
                      value={magic.saturation}
                      onChange={(e) =>
                        onUpdateMagic({
                          ...magic,
                          enabled: true,
                          saturation: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[var(--k-accent)]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 text-xs text-white/90 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={magic.whitenPaper}
                      onChange={(e) =>
                        onUpdateMagic({
                          ...magic,
                          enabled: true,
                          whitenPaper: e.target.checked,
                        })
                      }
                      className="rounded accent-[var(--k-accent)]"
                    />
                    {tx`Blanchir automatiquement le fond papier gris/jauni des scans`}
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateMagic({
                        enabled: false,
                        preset: 'auto',
                        brightness: 0,
                        contrast: 0,
                        saturation: 0,
                        whitenPaper: true,
                      })
                    }
                    className="k-btn text-xs py-1 px-2.5"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {tx`Réinitialiser`}
                  </button>
                </div>
              </div>

              {/* DESKEW (REDRESSEMENT DE SCAN) & CROP */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="k-glass-card p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        {tx`Redresser la page`}
                      </div>
                      <div className="text-[11px] text-[var(--k-dim)]">
                        {tx`Redressez une page scannée légèrement de travers`}
                      </div>
                    </div>
                    <span className="text-xs font-mono font-semibold text-[var(--k-accent)]">
                      {currentDeskew > 0 ? `+${currentDeskew}°` : `${currentDeskew}°`}
                    </span>
                  </div>

                  <input aria-label={tx`Angle de redressement`}
                    type="range"
                    min={-10}
                    max={10}
                    step={0.2}
                    value={currentDeskew}
                    onChange={(e) => onUpdatePageDeskew(Number(e.target.value), false)}
                    className="w-full accent-[var(--k-accent)]"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={onTriggerAutoDeskew}
                      className="k-btn k-btn--soft text-xs py-1.5 px-3"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                      {tx`Auto-Deskew (Détecter l’angle)`}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePageDeskew(0, true)}
                      className="k-btn text-xs py-1.5 px-2.5"
                    >
                      {tx`Remettre à 0°`}
                    </button>
                  </div>
                </div>

                <div className="k-glass-card p-4 space-y-3 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Crop className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                      {tx`Recadrage Manuel & Auto-Crop des marges`}
                    </div>
                    <div className="text-[11px] text-[var(--k-dim)] mt-1">
                      {tx`Rognez les bordures blanches automatiquement ou tracez votre cadre de recadrage directement sur la page`}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onActivateManualCropTool();
                      }}
                      className="k-btn k-btn--primary text-xs py-1.5 px-3"
                    >
                      <Crop className="h-3.5 w-3.5" />
                      {tx`Recadrer à la main`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onTriggerAutoCrop(false);
                        onClose();
                      }}
                      className="k-btn k-btn--soft text-xs py-1.5 px-3"
                    >
                      Auto-Crop Page {activePageIndex + 1}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SECURITY (PASSWORD LOCK, UNLOCK, SANITIZER & REPAIR) */}
          {tab === 'security' && (
            <div className="space-y-4">
              {/* 1. PROTECT PDF WITH PASSWORD (not in the iPhone app, see platformFeatures) */}
              {isPdfPasswordProtectionAvailable() && (
              <div className="k-glass-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Lock className="h-4 w-4 text-[var(--k-accent)]" />
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        {tx`Protéger le PDF par Mot de Passe (Chiffrement 128-bit)`}
                      </h3>
                      <p className="text-xs text-[var(--k-dim)]">
                        {tx`Exige un mot de passe à l’ouverture et contrôle les droits d’impression/copie`}
                      </p>
                    </div>
                  </div>
                  <input aria-label={tx`Protéger par mot de passe`}
                    type="checkbox"
                    checked={passwordProtected}
                    onChange={(e) =>
                      onUpdateSecuritySettings({ passwordProtected: e.target.checked })
                    }
                    className="h-4 w-4 accent-[var(--k-accent)]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--k-muted)] mb-1">
                      {tx`Mot de passe requis à l’ouverture`}
                    </label>
                    <input data-kept
                      type="password"
                      value={userPassword}
                      onChange={(e) =>
                        onUpdateSecuritySettings({
                          passwordProtected: true,
                          userPassword: e.target.value,
                        })
                      }
                      placeholder={tx`Saisissez un mot de passe…`}
                      className="k-input w-full text-xs"
                    />
                  </div>

                  <div className="flex flex-col justify-center space-y-1.5 pt-2">
                    <label className="flex items-center gap-2 text-xs text-white/90 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowPrinting}
                        onChange={(e) =>
                          onUpdateSecuritySettings({ allowPrinting: e.target.checked })
                        }
                        className="rounded accent-[var(--k-accent)]"
                      />
                      {tx`Autoriser l’impression du document`}
                    </label>
                    <label className="flex items-center gap-2 text-xs text-white/90 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowCopying}
                        onChange={(e) =>
                          onUpdateSecuritySettings({ allowCopying: e.target.checked })
                        }
                        className="rounded accent-[var(--k-accent)]"
                      />
                      {tx`Autoriser la copie du texte`}
                    </label>
                    <label className="flex items-center gap-2 text-xs text-white/90 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowModifying}
                        onChange={(e) =>
                          onUpdateSecuritySettings({ allowModifying: e.target.checked })
                        }
                        className="rounded accent-[var(--k-accent)]"
                      />
                      {tx`Autoriser la modification`}
                    </label>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!userPassword.trim()}
                    onClick={() => {
                      onClose();
                      onExportProtectedPdfNow();
                    }}
                    className="k-btn k-btn--primary text-xs py-1.5 px-4"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    {tx`Exporter le PDF verrouillé maintenant`}
                  </button>
                </div>
              </div>
              )}

              {/* 2. UNLOCK PASSWORD-PROTECTED PDF */}
              <div className="k-glass-card p-4 space-y-3">
                <div className="flex items-center gap-2.5">
                  <Unlock className="h-4 w-4 text-emerald-400" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      {tx`Déverrouiller définitivement un PDF protégé par mot de passe`}
                    </h3>
                    <p className="text-xs text-[var(--k-dim)]">
                      {tx`Sélectionnez un PDF verrouillé, saisissez son code une seule fois et obtenez une copie libre sans mot de passe`}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <button
                      type="button"
                      onClick={() => unlockInputRef.current?.click()}
                      className="k-btn k-btn--soft w-full text-xs py-2"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {unlockFile ? unlockFile.name : tx`Choisir le PDF verrouillé…`}
                    </button>
                    <input
                      ref={unlockInputRef}
                      type="file"
                      accept=".pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setUnlockFile(f);
                      }}
                      className="hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--k-muted)] mb-1">
                      {tx`Mot de passe actuel du fichier`}
                    </label>
                    <input
                      type="password"
                      value={unlockPasswordInput}
                      onChange={(e) => setUnlockPasswordInput(e.target.value)}
                      placeholder={tx`Mot de passe du PDF…`}
                      className="k-input w-full text-xs"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!unlockFile}
                    onClick={() => {
                      if (!unlockFile) return;
                      onUnlockProtectedPdfFile(unlockFile, unlockPasswordInput);
                      onClose();
                    }}
                    className="k-btn k-btn--primary text-xs py-2"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    {tx`Déverrouiller & Ouvrir`}
                  </button>
                </div>
              </div>

              {/* 3. SANITIZER ANTI-TRACKING & REPAIR CORRUPTED PDF */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="k-glass-card p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
                      {tx`Retirer les données cachées`}
                    </div>
                    <p className="text-[11px] text-[var(--k-dim)] mt-1">
                      {tx`Supprime les scripts JavaScript, formulaires cachés, balises XMP et historiques invisibles`}
                    </p>
                  </div>
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-xs text-white/90 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sanitizeAntiTracking}
                        onChange={(e) =>
                          onUpdateSecuritySettings({
                            sanitizeAntiTracking: e.target.checked,
                          })
                        }
                        className="rounded accent-[var(--k-accent)]"
                      />
                      {tx`Toujours nettoyer à l’export`}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        onSanitizeAndRepairCurrentPdf(false);
                        onClose();
                      }}
                      className="k-btn k-btn--soft text-xs py-1.5 px-3"
                    >
                      {tx`Retirer maintenant`}
                    </button>
                  </div>
                </div>

                <div className="k-glass-card p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                      {tx`Réparer un PDF corrompu / Aplatir`}
                    </div>
                    <p className="text-[11px] text-[var(--k-dim)] mt-1">
                      {tx`Reconstruit intégralement les flux et la table XRef d’un PDF endommagé ou mal formé`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSanitizeAndRepairCurrentPdf(true);
                      onClose();
                    }}
                    className="k-btn k-btn--soft text-xs py-1.5 w-full"
                  >
                    {tx`Réparer & Reconstruire le PDF`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: QR CODE GENERATOR */}
          {tab === 'qrcode' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 space-y-3">
                  <div>
                    <label className="block text-xs text-[var(--k-muted)] mb-1">
                      {tx`Lien URL, Texte, Référence contrat ou vCard du QR Code`}
                    </label>
                    <input
                      type="text"
                      value={qrContent}
                      onChange={(e) => setQrContent(e.target.value)}
                      placeholder="https://..."
                      className="k-input w-full text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[var(--k-muted)] mb-1">
                        {tx`Légende sous le QR Code (optionnel)`}
                      </label>
                      <input
                        type="text"
                        value={qrCaption}
                        onChange={(e) => setQrCaption(e.target.value)}
                        placeholder={tx`ex : ENTRÉE B`}
                        className="k-input w-full text-xs"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-[var(--k-muted)]">{tx`Couleur :`}</span>
                        <input aria-label={tx`Couleur :`}
                          type="color"
                          value={qrColor}
                          onChange={(e) => setQrColor(e.target.value)}
                          className="h-7 w-9 cursor-pointer bg-transparent border-0"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs text-white/90 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={qrLightBg}
                          onChange={(e) => setQrLightBg(e.target.checked)}
                          className="rounded accent-[var(--k-accent)]"
                        />
                        {tx`Fond blanc`}
                      </label>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-white p-4 flex flex-col items-center justify-center shadow-inner">
                  {qrPreviewUrl && (
                    <img
                      src={qrPreviewUrl}
                      alt={tx`Aperçu QR Code`}
                      draggable={false}
                      className="max-h-36 object-contain pointer-events-none"
                    />
                  )}
                  {(!qrContent.trim() || qrPreviewUrl === null) && (
                    <p role="status" className="text-center text-xs text-slate-700">
                      {qrContent.trim()
                        ? tx`Ce texte est trop long pour un QR Code.`
                        : tx`Écrivez un lien ou un texte pour créer le QR Code.`}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!qrPreviewUrl}
                  onClick={() => {
                    if (qrPreviewUrl) {
                      onPlaceQrCodeDataUrl(qrPreviewUrl);
                      onClose();
                    }
                  }}
                  className="k-btn k-btn--primary px-5 py-2 text-xs"
                >
                  <Check className="h-4 w-4" />
                  {tx`Apposer ce QR Code sur la Page`}{' '}{activePageIndex + 1}
                </button>
              </div>
            </div>
          )}

          {/* TAB 6: STAMPS */}
          {tab === 'stamps' && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--k-dim)] mb-2.5">
                  {tx`Modèles de tampons (Cliquez pour personnaliser)`}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {STAMP_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCustomStampLabel(preset.label);
                        setCustomStampSubtext(preset.subtext);
                        setCustomStampColor(preset.color);
                      }}
                      className="k-glass-card p-3 text-start transition"
                    >
                      <div
                        style={{ color: preset.color }}
                        className="text-xs font-extrabold tracking-wider"
                      >
                        {preset.label}
                      </div>
                      <div className="text-[10px] text-[var(--k-dim)] mt-0.5">
                        {preset.subtext}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="k-glass-card grid grid-cols-1 sm:grid-cols-3 gap-4 p-4">
                <div>
                  <label className="block text-xs text-[var(--k-muted)] mb-1">
                    {tx`Texte principal`}
                  </label>
                  <input aria-label={tx`Texte principal`}
                    type="text"
                    value={customStampLabel}
                    onChange={(e) => setCustomStampLabel(e.target.value)}
                    className="k-input w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--k-muted)] mb-1">
                    {tx`Sous-titre / Service`}
                  </label>
                  <input aria-label={tx`Sous-titre / Service`}
                    type="text"
                    value={customStampSubtext}
                    onChange={(e) => setCustomStampSubtext(e.target.value)}
                    className="k-input w-full"
                  />
                </div>
                <div className="flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[var(--k-muted)]">{tx`Couleur d’encre :`}</span>
                    <input aria-label={tx`Couleur d’encre :`}
                      type="color"
                      value={customStampColor}
                      onChange={(e) => setCustomStampColor(e.target.value)}
                      className="h-7 w-10 cursor-pointer bg-transparent border-0"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-white/90 cursor-pointer mt-2">
                    <input
                      type="checkbox"
                      checked={includeStampDate}
                      onChange={(e) => setIncludeStampDate(e.target.checked)}
                      className="rounded accent-[var(--k-accent)]"
                    />
                    {tx`Inclure la date du jour`}
                  </label>
                </div>
              </div>

              <div className="rounded-xl bg-white p-5 flex flex-col items-center justify-center shadow-inner">
                <img
                  src={previewStampUrl}
                  alt={tx`Aperçu du tampon`}
                  draggable={false}
                  className="max-h-24 object-contain pointer-events-none"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onPlaceStampDataUrl(previewStampUrl);
                    onClose();
                  }}
                  className="k-btn k-btn--primary px-5 py-2"
                >
                  <Check className="h-4 w-4" />
                  {tx`Apposer le tampon sur la Page`}{' '}{activePageIndex + 1}
                </button>
              </div>
            </div>
          )}

          {/* TAB 7: WATERMARK */}
          {tab === 'watermark' && (
            <div data-kept className="space-y-4">
              <label className="k-glass-card flex items-center justify-between p-4 cursor-pointer">
                <div>
                  <div className="text-sm font-semibold text-white">
                    {tx`Activer le filigrane sur tout le document`}
                  </div>
                  <div className="text-xs text-[var(--k-dim)]">
                    {tx`S’applique automatiquement aux`}{' '}{pageCount}{' '}{tx`page(s) lors de l’export`}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={watermark.enabled}
                  onChange={(e) =>
                    onUpdateWatermark({ ...watermark, enabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--k-accent)]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[var(--k-muted)] mb-1">
                    {tx`Texte du filigrane`}
                  </label>
                  <input
                    type="text"
                    value={watermark.text}
                    onChange={(e) =>
                      onUpdateWatermark({ ...watermark, text: e.target.value })
                    }
                    placeholder={tx`ex: CONFIDENTIEL — NE PAS DIFFUSER`}
                    className="k-input w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--k-muted)] mb-1">
                    {tx`Positionnement`}
                  </label>
                  <KaonaSelect
                    value={watermark.position}
                    onChange={(e) =>
                      onUpdateWatermark({
                        ...watermark,
                        position: e.target.value as WatermarkConfig['position'],
                      })
                    }
                    className="k-input w-full"
                  >
                    <option value="diagonal">{tx`En diagonale`}</option>
                    <option value="center">{tx`Centré horizontalement`}</option>
                    <option value="header">{tx`En-tête de page`}</option>
                    <option value="footer">{tx`Pied de page`}</option>
                  </KaonaSelect>
                </div>
                <div>
                  <label className="block text-xs text-[var(--k-muted)] mb-1">
                    {tx`Opacité (`}{Math.round(watermark.opacity * 100)}%)
                  </label>
                  <input aria-label={tx`Opacité (`}
                    type="range"
                    min={0.05}
                    max={0.85}
                    step={0.05}
                    value={watermark.opacity}
                    onChange={(e) =>
                      onUpdateWatermark({
                        ...watermark,
                        opacity: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[var(--k-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--k-muted)] mb-1">
                    {tx`Taille (`}{watermark.fontSize}{tx`pt) & Couleur`}
                  </label>
                  <div className="flex items-center gap-3">
                    <input aria-label={tx`Taille (`}
                      type="range"
                      min={18}
                      max={96}
                      value={watermark.fontSize}
                      onChange={(e) =>
                        onUpdateWatermark({
                          ...watermark,
                          fontSize: Number(e.target.value),
                        })
                      }
                      className="flex-1 accent-[var(--k-accent)]"
                    />
                    <input aria-label={tx`Taille (`}
                      type="color"
                      value={watermark.color}
                      onChange={(e) =>
                        onUpdateWatermark({ ...watermark, color: e.target.value })
                      }
                      className="h-7 w-10 cursor-pointer bg-transparent border-0"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: METADATA */}
          {tab === 'metadata' && (
            <div data-kept className="space-y-4">
              <div className="k-glass-card flex items-center justify-between p-3.5 border-amber-400/30">
                <div className="text-xs text-amber-200/90">
                  {tx`Modifiez les propriétés internes du PDF ou purgez toutes les métadonnées avant envoi.`}
                </div>
                <button
                  type="button"
                  onClick={handleStripMetadata}
                  className="k-btn text-xs text-amber-200"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {tx`Purger les métadonnées`}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[var(--k-muted)] mb-1">{tx`Titre`}</label>
                  <input aria-label={tx`Titre`}
                    type="text"
                    value={metadata.title}
                    onChange={(e) =>
                      onUpdateMetadata({ ...metadata, title: e.target.value })
                    }
                    className="k-input w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--k-muted)] mb-1">{tx`Auteur`}</label>
                  <input aria-label={tx`Auteur`}
                    type="text"
                    value={metadata.author}
                    onChange={(e) =>
                      onUpdateMetadata({ ...metadata, author: e.target.value })
                    }
                    className="k-input w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--k-muted)] mb-1">{tx`Sujet`}</label>
                  <input aria-label={tx`Sujet`}
                    type="text"
                    value={metadata.subject}
                    onChange={(e) =>
                      onUpdateMetadata({ ...metadata, subject: e.target.value })
                    }
                    className="k-input w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--k-muted)] mb-1">
                    {tx`Mots-clés (séparés par des virgules)`}
                  </label>
                  <input aria-label={tx`Mots-clés (séparés par des virgules)`}
                    type="text"
                    value={metadata.keywords}
                    onChange={(e) =>
                      onUpdateMetadata({ ...metadata, keywords: e.target.value })
                    }
                    className="k-input w-full"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </DialogOverlay>
  );
};
