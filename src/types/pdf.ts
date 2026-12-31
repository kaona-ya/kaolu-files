import { BRAND_NAME } from '../config/brand.ts';
import { tx } from '../i18n/phrases.ts';

export type SignatureMode = 'lettered' | 'drawn' | 'uploaded';
export type SignatureCategory = 'signature' | 'initials';

export interface SignatureItem {
  id: string;
  name: string;
  category: SignatureCategory;
  mode: SignatureMode;
  dataUrl: string; // High-DPI transparent PNG
  color: string;
  fontFamily?: string;
  text?: string;
  slant?: number;
  createdAt: number;
}

export type AnnotationType =
  | 'signature'
  | 'initials'
  | 'text'
  | 'date'
  | 'stamp'
  | 'checkmark'
  | 'cross'
  | 'whiteout'
  | 'redact'
  | 'highlight'
  | 'strikethrough'
  | 'underline'
  | 'sticky-note'
  | 'arrow'
  | 'callout'
  | 'ellipse'
  | 'measure'
  | 'rectangle'
  | 'freehand'
  | 'image'
  | 'magic-eraser'
  | 'translation'
  | 'blur-card'
  | 'form-field';

export type ActiveTool =
  | 'select'
  | 'pan'
  | 'edit-pdf-text'
  | 'crop'
  | 'eyedropper'
  | 'magic-eraser'
  | 'translate'
  | 'blur-card'
  | 'form-field'
  | 'sticky-note'
  | 'strikethrough'
  | 'underline'
  | 'arrow'
  | 'callout'
  | 'ellipse'
  | 'measure'
  | 'signature'
  | 'initials'
  | 'text'
  | 'date'
  | 'stamp'
  | 'checkmark'
  | 'cross'
  | 'whiteout'
  | 'redact'
  | 'highlight'
  | 'rectangle'
  | 'freehand'
  | 'image'
  | 'snippet';

export type MagicEraserMode =
  | 'chameleon-grain'
  | 'remove-colored-ink'
  | 'feather-inpaint';

export type TranslationLanguageCode =
  | 'fr'
  | 'en'
  | 'es'
  | 'de'
  | 'it'
  | 'pt'
  | 'nl'
  | 'ar'
  | 'ja'
  | 'zh';

export interface PagePoint {
  x: number;
  y: number;
}

export interface PageAnnotation {
  id: string;
  pageId: string;
  type: AnnotationType;
  /** Normalized 0..1 relative to rendered page width */
  x: number;
  /** Normalized 0..1 relative to rendered page height (from top) */
  y: number;
  /** Normalized 0..1 relative to rendered page width */
  width: number;
  /** Normalized 0..1 relative to rendered page height */
  height: number;
  /**
   * L'endroit de la page d'origine que l'annotation couvre (quatre coins, page non tournée ni
   * recadrée) et la place qui en découle à l'écran.
   */
  anchor?: {
    sourceDocId: string;
    sourcePageIndex: number;
    corners: PagePoint[];
    placed: [number, number, number, number];
    /** Les quatre coins du cadre de la page à ce moment-là, quand elle était recadrée. */
    frame?: PagePoint[];
  };
  opacity?: number;
  // Smart Highlighter & Temporary Overlay properties (Permanent vs Temporary + Snapped PDF text)
  isTemporary?: boolean;
  snappedText?: string;
  // Magic Eraser properties
  eraserMode?: MagicEraserMode;
  // Visual Paragraph Translator properties
  sourceText?: string;
  sourceLang?: string;
  targetLang?: TranslationLanguageCode;
  translationDisplayMode?: 'in-place' | 'bilingual-card';
  // Image / Signature / Stamp / Magic-Eraser rendered dataURL
  imageDataUrl?: string;
  signatureId?: string;
  // In-Place Native PDF Text Edit properties
  isNativeTextEdit?: boolean;
  originalText?: string;
  // Text / Date / Whiteout
  text?: string;
  fontSize?: number; // in PDF points at 100% scale
  fontFamily?: 'Helvetica' | 'Times' | 'Courier' | 'Inter' | 'Playfair' | 'Signature';
  color?: string;
  backgroundColor?: string;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textUnderline?: boolean;
  textAlign?: 'left' | 'center' | 'right';
  // Clickable Hyperlink URL (works on text, images, signatures, stamps, shapes)
  linkUrl?: string;
  // Stamp properties
  stampText?: string;
  stampSubtext?: string;
  stampColor?: string;
  // Shape / Freehand properties
  borderWidth?: number;
  borderColor?: string;
  points?: Array<{ x: number; y: number }>; // Normalized 0..1 page coordinates
  // v1.9 Keynote & PDF Decorative / Frosted Blur / Spacing / Texture properties
  borderRadius?: number; // in PDF points (0..36)
  padding?: number; // internal padding in PDF points (0..28)
  letterSpacing?: number; // tracking in px/pt (-0.5..8)
  lineHeight?: number; // line height multiplier (1.0..2.2)
  blurRadius?: number; // backdrop / image blur in px (0..32)
  shadowIntensity?: number; // drop shadow intensity (0..1)
  textureType?: 'none' | 'grain' | 'dots' | 'grid' | 'linen';
  // v1.9 Visual AcroForm Builder & Multi-Signer Field properties
  formFieldType?: 'text' | 'multiline' | 'checkbox' | 'dropdown' | 'date' | 'signature';
  formFieldName?: string;
  formFieldPlaceholder?: string;
  formFieldOptions?: string[];
  formFieldRequired?: boolean;
  signerRoleLabel?: string;
  signerColor?: string;
  // v2.1 Collaborative Review & Technical Markup properties
  noteAuthor?: string;
  noteCreatedAt?: string | number;
  noteResolved?: boolean;
  noteReplies?: Array<{
    id: string;
    author: string;
    text: string;
    createdAt: string | number;
  }>;
  /** Normalized start->end endpoints for directional vectors (arrow, measure, callout pointer) */
  startPoint?: { x: number; y: number };
  endPoint?: { x: number; y: number };
  /** Calibrated measurement scale: multiplier relative to 1:1 physical mm (1 = real page size, 50 = 1:50 plan) */
  measureScaleRatio?: number;
  measureUnit?: 'mm' | 'cm' | 'm' | 'in';
  measureCustomLabel?: string;
}

export type PageBackdropStyle =
  | 'none'
  | 'obsidian'
  | 'ivory-warm'
  | 'warm-cream'
  | 'slate-gradient'
  | 'violet-aura'
  | 'ocean-slate'
  | 'sage-studio'
  | 'emerald-mist'
  | 'ocean-deep';

export type PageTextureOverlay =
  | 'none'
  | 'film-grain'
  | 'fine-grain'
  | 'paper-linen'
  | 'linen'
  | 'dot-matrix'
  | 'dots'
  | 'blueprint-grid'
  | 'architect-grid'
  | 'soft-vignette'
  | 'vignette';

export interface PageDecorConfig {
  /** Scale of the inner page/slide content (0.72..1.0) to create a margin / breathing space */
  contentScale: number;
  /** Rounded corners in points when contentScale < 1 */
  cornerRadius: number;
  /** Subtle floating card shadow when contentScale < 1 */
  shadow: boolean;
  backdropStyle: PageBackdropStyle;
  textureOverlay: PageTextureOverlay;
  textureOpacity: number;
}

export interface ExtractedPresentationAsset {
  id: string;
  name: string;
  mimeType?: string;
  dataUrl: string;
  width?: number;
  height?: number;
}

export interface PresentationDeckState {
  sourceFormat: 'keynote' | 'pptx';
  originalFileName: string;
  hasEmbeddedPreviewPdf: boolean;
  slideNotes?: Record<string, string>;
  slideTexts?: string[][];
  extractedAssets: ExtractedPresentationAsset[];
}

export interface LoadedSourceDoc {
  /** PDF chiffré mais ouvrable sans mot de passe : lecture seule. */
  isProtected?: boolean;
  id: string;
  name: string;
  bytes: Uint8Array;
  /** Empreinte du fichier choisi, prise à l'ouverture : la saisie et les conversions changent `bytes`. */
  contentHash?: string;
  /** Nom du fichier choisi : celui dont `contentHash` est l'empreinte. Absent si l'appli a fait le document. */
  openedFile?: string;
  /** Copie caviardée, d'après sa marque ou son nom. */
  redactedCopy?: boolean;
  /** Fait par l'appli : la page qu'il reprend (`pageKey`), ou `null` pour une page vierge. */
  madeFrom?: string | null;
  /** Ouvert avec un mot de passe : son contenu lisible reste en mémoire, jamais dans la session. */
  openedWithPassword?: boolean;
  /** L'entrée de la bibliothèque créée à son ouverture. */
  libraryEntryId?: string;
  pageCount: number;
  /** True when the PDF bytes were natively rendered with a colored/dark Markdown theme */
  isNativeThemedMarkdown?: boolean;
  markdownTheme?: ReadingComfortMode;
}

export interface CropBoxNormalized {
  /** Normalized 0..1 from left */
  x: number;
  /** Normalized 0..1 from top */
  y: number;
  /** Normalized 0..1 width */
  width: number;
  /** Normalized 0..1 height */
  height: number;
}

export interface PageDescriptor {
  /** La page que celle-ci remplace (scan), et les zones qui la couvraient à ce moment. */
  replaces?: { page: PageDescriptor; zones: PageAnnotation[] };
  id: string;
  sourceDocId: string;
  sourcePageIndex: number; // 0-based
  rotation: number; // 0, 90, 180, 270 (additive)
  width: number;
  height: number;
  sourceName: string;
  originalPageNumber: number; // 1-based
  /** Taille affichée avant les réglages de l'appli : cadre visible et rotation du PDF compris. */
  shownSize?: { width: number; height: number };
  isCloned?: boolean;
  cropBox?: CropBoxNormalized; // Manual or auto crop region
  deskewAngle?: number; // Fine scan straightening angle (-10..+10 deg)
  pageDecor?: PageDecorConfig; // Non-destructive Keynote / PDF visual frame, spacing & texture
}

export interface MagicEnhancementConfig {
  enabled: boolean;
  preset: 'auto' | 'vivid' | 'clean-scan' | 'warm';
  brightness: number; // -40 to +40 (0 default)
  contrast: number; // -40 to +60 (0 default)
  saturation: number; // -100 to +60 (0 default)
  whitenPaper: boolean; // Automatically clean dull gray/yellow paper background
  ultraReadableBw?: boolean; // Toggleable high-readability Black & White contrast boost
}

export interface PerspectiveQuadPoints {
  topLeft: { x: number; y: number };
  topRight: { x: number; y: number };
  bottomRight: { x: number; y: number };
  bottomLeft: { x: number; y: number };
}

export interface SmartphoneScanConfig {
  quad: PerspectiveQuadPoints;
  boostContrast: boolean;
  contrastStrength: number; // 0 to 100
  ultraReadableBw: boolean; // Checkbox: display in ultra-readable black & white
  removeShadows: boolean; // Checkbox: whiten smartphone lighting shadows
}

export interface InspectedColorAndFontSample {
  id: string;
  pageNumber: number;
  normX: number;
  normY: number;
  hex: string;
  rgb: string;
  cmyk: string;
  hsl: string;
  fontName?: string;
  fontFamilyClean?: string;
  fontSizePt?: number;
  textSample?: string;
  timestamp: number;
}

export interface DocumentFontSummaryItem {
  fontKey: string;
  cleanFamily: string;
  styleHint: string;
  sizesPt: number[];
  pages: number[];
  sampleText: string;
}

export interface ExtractedImageItem {
  id: string;
  pageNumber: number;
  name: string;
  width: number;
  height: number;
  dataUrl: string;
  bytes: Uint8Array;
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  opacity: number;
  fontSize: number;
  color: string;
  angle: number;
  position: 'diagonal' | 'center' | 'header' | 'footer';
}

export interface DocumentMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export type CompressionPreset = 'lossless' | 'balanced' | 'compact' | 'extreme';
export type ExportFormat = 'pdf' | 'png' | 'jpeg' | 'webp';
export type PageNumberingPosition = 'none' | 'bottom-right' | 'bottom-center' | 'top-right';
export type ColorFilterMode = 'normal' | 'grayscale' | 'scanner-bw' | 'eco-ink' | 'bw-1bit';

export type ReadingComfortMode =
  | 'normal'
  | 'claude-warm'
  | 'dark-paper'
  | 'violet-kaona'
  | 'oled-black'
  | 'emerald-cyber'
  | 'ocean-midnight'
  | 'rose-dawn'
  | 'sepia'
  | 'light-backdrop';

export type MarkdownFontScale = 'compact' | 'normal' | 'large';
export type MarkdownPageOrientation = 'portrait' | 'landscape';

export interface MarkdownSourceState {
  rawText: string;
  title: string;
  fontScale?: MarkdownFontScale;
  orientation?: MarkdownPageOrientation;
  /** Texte modifié depuis le dernier rendu des pages. */
  editedSinceRender?: boolean;
}

export interface PageVisualThemeOption {
  id: ReadingComfortMode;
  label: string;
  shortLabel: string;
  swatchBg: string;
  swatchAccent: string;
  description: string;
}

export const PAGE_VISUAL_THEMES: PageVisualThemeOption[] = [
  {
    id: 'normal',
    get label() { return tx`Clair Classique`; },
    get shortLabel() { return tx`Clair`; },
    swatchBg: '#ffffff',
    swatchAccent: '#2563eb',
    get description() { return tx`Papier blanc`; },
  },
  {
    id: 'claude-warm',
    get label() { return tx`Ivoire chaud (Crème & Terracotta)`; },
    get shortLabel() { return tx`Ivoire`; },
    swatchBg: '#f6f1e7',
    swatchAccent: '#c96442',
    get description() { return tx`Papier ivoire chaud & accents terracotta (idéal pour les longues synthèses)`; },
  },
  {
    id: 'dark-paper',
    get label() { return tx`Sombre Studio (Ardoise)`; },
    get shortLabel() { return tx`Sombre`; },
    swatchBg: '#111621',
    swatchAccent: '#38bdf8',
    get description() { return tx`Fond ardoise nuit reposant pour les yeux`; },
  },
  {
    id: 'violet-kaona',
    get label() { return tx`Violet Améthyste`; },
    shortLabel: 'Violet',
    swatchBg: '#140d29',
    swatchAccent: '#c084fc',
    get description() { return tx`Thème de nuit violet et lavande`; },
  },
  {
    id: 'oled-black',
    get label() { return tx`OLED noir`; },
    shortLabel: 'OLED',
    swatchBg: '#000000',
    swatchAccent: '#d8ce78',
    get description() { return tx`Noir pur #000000 et accents or`; },
  },
  {
    id: 'emerald-cyber',
    get label() { return tx`Émeraude Terminal`; },
    get shortLabel() { return tx`Émeraude`; },
    swatchBg: '#071712',
    swatchAccent: '#34d399',
    get description() { return tx`Fond vert sombre et texte menthe`; },
  },
  {
    id: 'ocean-midnight',
    get label() { return tx`Océan Minuit`; },
    get shortLabel() { return tx`Océan`; },
    swatchBg: '#071324',
    swatchAccent: '#60a5fa',
    get description() { return tx`Bleu abyssal profond & titres azur lumineux`; },
  },
  {
    id: 'rose-dawn',
    get label() { return tx`Aurore Rose & Cuivre`; },
    shortLabel: 'Rose',
    swatchBg: '#1a0d16',
    swatchAccent: '#fb7185',
    get description() { return tx`Fond prune obsidienne & accents corail cuivré`; },
  },
];

export interface ExtractedTableData {
  id: string;
  pageNumber: number; // 1-based
  title: string;
  headers: string[];
  rows: string[][];
  columnCount: number;
  rowCount: number;
}

export interface PdfAttachmentItem {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  bytes: Uint8Array;
  description?: string;
  isFacturXXml?: boolean;
}

export interface FacturXLineItem {
  description: string;
  quantity: string;
  unitPrice: string;
  totalHt: string;
}

export interface FacturXInvoiceSummary {
  isFacturXOrInvoice: boolean;
  hasEmbeddedXml: boolean;
  profile: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  sellerName: string;
  sellerSiret: string;
  sellerVat: string;
  buyerName: string;
  buyerSiret: string;
  currency: string;
  totalTaxBasisHt: string;
  totalTaxTva: string;
  totalAmountTtc: string;
  iban: string;
  rawXml?: string;
  lineItems: FacturXLineItem[];
}

export interface IdCardRectoVersoConfig {
  layoutMode: 'single-a4' | 'two-pages-recto-verso';
  documentPreset: 'id-card' | 'passport' | 'driver-license' | 'free-fit';
  rectoSourceType: 'upload' | 'workspace-page' | 'none';
  rectoWorkspacePageIndex: number;
  rectoDataUrl?: string;
  rectoName?: string;
  rectoRotation: number;
  rectoScale: number;
  versoSourceType: 'upload' | 'workspace-page' | 'none';
  versoWorkspacePageIndex: number;
  versoDataUrl?: string;
  versoName?: string;
  versoRotation: number;
  versoScale: number;
  antiFraudWatermarkEnabled: boolean;
  antiFraudRecipient: string;
  antiFraudDate: string;
  showCutGuides: boolean;
  headerTitle: string;
}

export interface SmartSplitConfig {
  mode: 'by-chapters' | 'by-max-size-mb' | 'every-n-pages' | 'custom-ranges';
  maxSizeMb: number;
  everyNPages: number;
  customRanges: string;
}

/**
 * Résultat réel de la vérification d'une signature (voir utils/pdfSignatureVerify.ts) :
 * - 'integrity-ok' : condensat et signature RSA recalculés et conformes, la signature couvre tout le
 *   fichier. L'émetteur du certificat N'EST PAS vérifié (aucun magasin de confiance).
 * - 'revision-ok' : la version signée est intacte, mais le fichier a été complété ensuite (autre
 *   signature, formulaire rempli…). Ce qui a été ajouté n'est couvert par aucune vérification.
 * - 'modified' : le calcul ne correspond pas aux octets signés.
 * - 'unreadable' : signature illisible ou format non pris en charge (rien n'a pu être vérifié).
 * - 'seal-unverified' : marqueur texte « sceau Kaolu » sans clé publique : impossible à vérifier.
 */
export type SignatureCheckStatus =
  | 'integrity-ok'
  | 'revision-ok'
  | 'modified'
  | 'unreadable'
  | 'seal-unverified';

export interface DigitalSignatureEntry {
  id: string;
  kind: 'pdf-signature' | 'kaona-seal';
  status: SignatureCheckStatus;
  /** Explication courte en français de l'état. */
  statusDetail: string;
  /** Sujet du certificat embarqué (CN, sinon O). Vide si le certificat n'a pas pu être lu. */
  certificateSubject: string;
  /** Émetteur du certificat embarqué (CN, sinon O) — jamais vérifié. Vide si illisible. */
  certificateIssuer: string;
  /** Empreinte SHA-256 du certificat embarqué (hex majuscules). */
  certificateFingerprint?: string;
  /** Algorithme de condensat utilisé par la signature (ex. SHA-256). */
  digestAlgorithm?: string;
  /** Champs déclarés dans le dictionnaire du PDF : texte libre, non vérifié. */
  declaredName?: string;
  declaredReason?: string;
  declaredLocation?: string;
  declaredDate?: string;
  subFilter: string;
  publicKeyFingerprint?: string;
}

export interface DocumentSignatureVerification {
  isSigned: boolean;
  sha256Hex: string;
  fileSizeBytes: number;
  signatures: DigitalSignatureEntry[];
  hasAcroFormFields: boolean;
  acroFormFieldCount: number;
  verifiedAt: string;
}

export interface CryptoSealConfig {
  enabled: boolean;
  signerFullName: string;
  signerEmail: string;
  signerOrganization: string;
  reason: string;
  location: string;
  appendAuditCertificatePage: boolean;
  placeVisualSealBadgeOnLastPage: boolean;
}

export interface PdfBookmarkItem {
  id: string;
  title: string;
  pageIndex: number; // 0-based
  level: number; // 0, 1, 2
  isCustom?: boolean;
}

export interface PdfFormFieldItem {
  name: string;
  label: string;
  type: 'text' | 'checkbox' | 'dropdown' | 'radio';
  value: string | boolean;
  options?: string[];
  sourceDocId: string;
}

export interface LegalHeaderFooterConfig {
  enabled: boolean;
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  footerLeft: string;
  footerCenter: string;
  footerRight: string;
  batesEnabled: boolean;
  batesPrefix: string;
  batesStartNumber: number;
  batesDigits: number;
  fontSize: number;
  color: string;
  showSeparatorLine: boolean;
}

export interface SearchMatchItem {
  id: string;
  pageIndex: number;
  pageId: string;
  matchedText: string;
  snippet: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExportSettings {
  format: ExportFormat;
  compressionPreset: CompressionPreset;
  imageQuality: number; // 0.1 to 1.0
  dpiScale: number; // 1 = 72 DPI, 1.5 = 108 DPI, 2 = 150 DPI, 3 = 220-300 DPI
  flattenSignatures: boolean; // Lock & flatten pages so signatures cannot be lifted
  pageNumbering: PageNumberingPosition;
  colorFilter?: ColorFilterMode; // Normal, Grayscale, or Scanner High-Contrast B&W
  exportLongImage?: boolean; // Stitch all pages vertically into a single long image when exporting PNG/JPEG/WebP
  passwordProtected?: boolean; // Encrypt output PDF with password
  userPassword?: string;
  allowPrinting?: boolean;
  allowCopying?: boolean;
  allowModifying?: boolean;
  sanitizeAntiTracking?: boolean; // Strip JS, XMP, hidden actions & form fields
  targetMaxSizeMb?: number; // Guaranteed max file size target in MB (e.g. 2, 5, 10)
}

export interface PinnedSnippetItem {
  id: string;
  tabId: string;
  docTitle: string;
  pageIndex: number; // 0-based
  pageNumber: number; // 1-based
  dataUrl: string;
  extractedText?: string;
  widthPx: number;
  heightPx: number;
  minimized?: boolean;
  createdAt: number;
}

export type LibraryCollectionId =
  | 'all'
  | 'books'
  | 'to-sign'
  | 'invoices'
  | 'favorites'
  | 'general';

export interface VisualLibraryEntry {
  id: string;
  title: string;
  name: string;
  ext: string;
  filePath?: string;
  pageCount: number;
  lastPageIndex: number;
  readingTheme?: ReadingComfortMode;
  sizeBytes?: number;
  coverDataUrl?: string;
  collection: Exclude<LibraryCollectionId, 'all'>;
  isFavorite?: boolean;
  lastOpenedAt: number;
  hasOfflineBytes?: boolean;
}

export interface LibraryGlobalSearchHit {
  entryId: string;
  title: string;
  ext: string;
  pageIndex: number; // 0-based
  snippet: string;
  coverDataUrl?: string;
}

export interface UpdateCheckResult {
  available: boolean;
  currentVersion: string;
  version?: string;
  notes?: string;
  pubDate?: string;
  url?: string;
  error?: string;
  /** Set by the desktop main process when kaona-api could not be reached. */
  offlineOrUnpublished?: boolean;
  // Microsoft Store (MSIX) build: updates come from the Store
  storeManaged?: boolean;
  message?: string;
}

export type KaonaThemeId = 'glass' | 'aura' | 'default' | 'oled' | 'violet' | 'light';

export type BackgroundModeId = 'solid' | 'soft-static' | 'ambient-calm';
export type SurfaceBlurLevel = 'matte' | 'subtle' | 'frosted';

export interface AppearancePreferences {
  backgroundMode: BackgroundModeId;
  surfaceBlur: SurfaceBlurLevel;
  /** 0..100 ambient light intensity when backgroundMode !== 'solid' */
  glowIntensity: number;
  /** Optional custom background hex (#rrggbb), null = theme default */
  customBgColor: string | null;
  /** Optional custom accent hex (#rrggbb), null = theme default */
  customAccentColor: string | null;
}

export const DEFAULT_APPEARANCE_PREFS: AppearancePreferences = {
  backgroundMode: 'solid',
  surfaceBlur: 'subtle',
  glowIntensity: 35,
  customBgColor: null,
  customAccentColor: null,
};

export interface ColorSwatchOption {
  id: string;
  label: string;
  hex: string;
}

export const KAONA_BG_SWATCHES: ColorSwatchOption[] = [
  { id: 'obsidian', get label() { return tx`Obsidienne`; }, hex: '#090b10' },
  { id: 'oled', get label() { return tx`Noir OLED`; }, hex: '#000000' },
  { id: 'carbon', get label() { return tx`Carbone Mat`; }, hex: '#121317' },
  { id: 'slate', get label() { return tx`Ardoise Nuit`; }, hex: '#0d1420' },
  { id: 'espresso', get label() { return tx`Expresso`; }, hex: '#14100e' },
  { id: 'forest', get label() { return tx`Forêt Sombre`; }, hex: '#0b1411' },
  { id: 'plum', get label() { return tx`Prune Nuit`; }, hex: '#130e1c' },
  { id: 'graphite', label: 'Graphite', hex: '#181a20' },
];

export const KAONA_ACCENT_SWATCHES: ColorSwatchOption[] = [
  { id: 'marianne', get label() { return tx`Bleu {brandName}`; }, hex: '#3b82f6' },
  { id: 'lavender', get label() { return tx`Lavande`; }, hex: '#c4a8ff' },
  { id: 'sky', get label() { return tx`Azur Doux`; }, hex: '#7dd3fc' },
  { id: 'emerald', get label() { return tx`Émeraude`; }, hex: '#6ee7b7' },
  { id: 'silver', get label() { return tx`Graphite Argent`; }, hex: '#e2e8f0' },
  { id: 'rose', get label() { return tx`Corail Poudré`; }, hex: '#fda4af' },
  { id: 'sage', get label() { return tx`Vert Sauge`; }, hex: '#b9c971' },
  { id: 'amber', get label() { return tx`Ambre`; }, hex: '#fbbf24' },
];

export interface KaonaThemeOption {
  id: KaonaThemeId;
  label: string;
  color: string;
}

export const KAONA_THEMES: KaonaThemeOption[] = [
  { id: 'glass', label: `${BRAND_NAME} Graphite`, color: '#e9d98f' },
  { id: 'default', get label() { return tx`Bleu Marianne`; }, color: '#1C349E' },
  { id: 'oled', get label() { return tx`Noir Pur OLED`; }, color: '#09090b' },
  { id: 'violet', get label() { return tx`Violet Nocturne`; }, color: '#a855f7' },
  { id: 'aura', get label() { return tx`Ambre Velours`; }, color: '#b9c971' },
  { id: 'light', get label() { return tx`Clair doux`; }, color: '#d3d6dd' },
];

export interface SignatureFontOption {
  id: string;
  name: string;
  cssFamily: string;
  styleLabel: string;
}

export const SIGNATURE_FONTS: SignatureFontOption[] = [
  { id: 'great-vibes', name: 'Great Vibes', cssFamily: "'Great Vibes', cursive", get styleLabel() { return tx`Calligraphie Classique`; } },
  { id: 'alex-brush', name: 'Alex Brush', cssFamily: "'Alex Brush', cursive", get styleLabel() { return tx`Pinceau Fluide`; } },
  { id: 'dancing-script', name: 'Dancing Script', cssFamily: "'Dancing Script', cursive", get styleLabel() { return tx`Cursive Moderne`; } },
  { id: 'sacramento', name: 'Sacramento', cssFamily: "'Sacramento', cursive", get styleLabel() { return tx`Plume Fine Monoligne`; } },
  { id: 'caveat', name: 'Caveat', cssFamily: "'Caveat', cursive", get styleLabel() { return tx`Écriture Naturelle`; } },
  { id: 'homemade-apple', name: 'Homemade Apple', cssFamily: "'Homemade Apple', cursive", get styleLabel() { return tx`Stylo plume`; } },
  { id: 'pinyon-script', name: 'Pinyon Script', cssFamily: "'Pinyon Script', cursive", get styleLabel() { return tx`Parafe Manuscrit`; } },
  { id: 'allura', name: 'Allura', cssFamily: "'Allura', cursive", get styleLabel() { return tx`Signature d’affaires`; } },
  { id: 'satisfy', name: 'Satisfy', cssFamily: "'Satisfy', cursive", get styleLabel() { return tx`Feutre Souple`; } },
  { id: 'parisienne', name: 'Parisienne', cssFamily: "'Parisienne', cursive", get styleLabel() { return tx`Élégance Parisienne`; } },
];

export const SIGNATURE_COLORS = [
  { get name() { return tx`Bleu Stylo Plume`; }, value: '#1d4ed8' },
  { get name() { return tx`Bleu Nuit Royal`; }, value: '#0f172a' },
  { get name() { return tx`Noir Encre de Chine`; }, value: '#09090b' },
  { get name() { return tx`Indigo Profond`; }, value: '#4338ca' },
  { get name() { return tx`Rouge Sceau`; }, value: '#b91c1c' },
  { get name() { return tx`Vert Émeraude`; }, value: '#047857' },
];

export interface StampPreset {
  id: string;
  label: string;
  subtext: string;
  color: string;
}

// Les textes suivent la langue de l’appli au moment où ils sont lus.
export const STAMP_PRESETS: StampPreset[] = [
  { id: 'approved', color: '#15803d', get label() { return tx`APPROUVÉ`; }, get subtext() { return tx`VÉRIFIÉ {appNameCaps}`; } },
  { id: 'signed', color: '#1d4ed8', get label() { return tx`SIGNÉ & CERTIFIÉ`; }, get subtext() { return tx`DOCUMENT AUTHENTIQUE`; } },
  { id: 'confidential', color: '#b91c1c', get label() { return tx`CONFIDENTIEL`; }, get subtext() { return tx`DIFFUSION RESTREINTE`; } },
  { id: 'draft', color: '#b45309', get label() { return tx`BROUILLON`; }, get subtext() { return tx`POUR RELECTURE`; } },
  { id: 'paid', color: '#047857', get label() { return tx`PAYÉ / ACQUITTÉ`; }, get subtext() { return tx`COMPTABILITÉ`; } },
  { id: 'urgent', color: '#dc2626', get label() { return tx`URGENT`; }, get subtext() { return tx`PRIORITÉ HAUTE`; } },
  { id: 'copy', color: '#6d28d9', get label() { return tx`COPIE CONFORME`; }, get subtext() { return tx`DUPLICATA CERTIFIÉ`; } },
];

export interface WindowStateInfo {
  isMaximized: boolean;
  isFullScreen: boolean;
  isFocused: boolean;
}

export interface ExternalOpenedFilePayload {
  name: string;
  filePath: string;
  ext: string;
  bytes: Uint8Array;
  textContent?: string;
}

/** One file or folder listed by the desktop Library explorer. */
export interface LibraryEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size?: number;
  /** Milliseconds since epoch */
  modified?: number;
  ext: string;
}

export interface LibraryRoot {
  id: string;
  kind: 'home' | 'standard' | 'drive' | 'folder';
  name?: string;
  /** For `standard`: desktop, documents, downloads, pictures, music, videos */
  key?: string;
  path: string;
}

export interface LibraryListResult {
  ok: boolean;
  dirPath?: string;
  entries?: LibraryEntry[];
  truncated?: boolean;
  error?: string;
}

export interface DesktopLibraryApi {
  roots: () => Promise<{
    /** "Free up space" is offered (not in the Store package). */
    cleanup?: boolean;
    home: LibraryRoot;
    standard: LibraryRoot[];
    drives: LibraryRoot[];
    added: LibraryRoot[];
  }>;
  /** Asks for a folder, or keeps the one given (already inside the places shown). */
  addFolder: (dirPath?: string) => Promise<{ canceled: boolean; folder?: LibraryRoot; error?: string }>;
  /** Bytes of a file for a page that works on copies. */
  readFile?: (filePath: string) => Promise<{ ok: boolean; name?: string; bytes?: Uint8Array; error?: 'too-large' | 'type' | 'not-allowed' | 'unreadable' }>;
  /** Files chosen in the system dialog, for a tool that works on them in place. */
  pickFiles?: (extensions?: string[]) => Promise<{ canceled: boolean; entries?: LibraryEntry[] }>;
  removeFolder: (folderPath: string) => Promise<{ ok: boolean }>;
  list: (dirPath: string, options?: { showHidden?: boolean }) => Promise<LibraryListResult>;
  search: (dirPath: string, query: string) => Promise<LibraryListResult>;
  read: (filePath: string) => Promise<ExternalOpenedFilePayload | null>;
  reveal: (filePath: string) => Promise<{ ok: boolean }>;
  thumbnail: (filePath: string, size?: number) => Promise<string | null>;
  rename: (items: Array<{ path: string; newName: string }>) => Promise<LibraryRenameResult>;
  renameLast: () => Promise<{ count: number }>;
  renameUndo: () => Promise<LibraryRenameResult>;
  usageScan: (dirPath: string) => Promise<{
    ok: boolean;
    error?: string;
    /** Identifies this scan when asking to move some of its files. */
    scanId?: number;
    level?: DiskUsageLevel;
    /** `protected`: a system or application file, which the disk map never moves. */
    largest?: Array<{ id: number; size: number; path: string; mtimeMs: number; protected?: boolean }>;
    errors?: number;
    seconds?: number;
  }>;
  usageLevel: (id: number) => Promise<DiskUsageLevel | null>;
  usageCancel: () => Promise<{ ok: boolean }>;
  usageTrash: (scanId: number, ids: number[]) => Promise<{ canceled: boolean; results: Array<{ path: string; ok: boolean; error?: string }> }>;
  onUsageProgress: (cb: (p: { files: number; bytes: number }) => void) => () => void;
  convertInfo: () => Promise<ConvertInfo>;
  chooseFfmpeg: () => Promise<{ ok: boolean; error?: string; info: ConvertInfo }>;
  resetFfmpeg: () => Promise<{ ok: boolean; info: ConvertInfo }>;
  openFfmpegNotice: (which: 'license' | 'source') => Promise<{ ok: boolean }>;
  convert: (
    items: Array<{ path: string; preset: string; options?: Record<string, unknown> }>,
    dirPath?: string
  ) => Promise<{ ok: boolean; error?: string; results: Array<{ path: string; ok: boolean; outPath?: string; bytes?: number; error?: string }> }>;
  /** Writes a converted document next to its original, or in a folder chosen in the system dialog. */
  convertWrite?: (payload: { sourcePath: string; ext: string; buffer: Uint8Array; page?: number; dirPath?: string }) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  cancelConvert: () => Promise<{ ok: boolean }>;
  onConvertProgress: (cb: (p: { index: number; total: number; fraction: number }) => void) => () => void;
  hashFile: (filePath: string) => Promise<{ ok: boolean; error?: string; sha256?: string; size?: number }>;
  onHashProgress: (cb: (p: { done: number; total: number }) => void) => () => void;
  cleanupScan: () => Promise<{ ok: boolean; categories: CleanupCategory[] }>;
  cleanupRun: (
    ids: string[]
  ) => Promise<{ canceled: boolean; results: Array<{ id: string; moved: number; failed: number; skipped: string | null }> }>;
  onCleanupProgress: (cb: (p: { done: number; total: number }) => void) => () => void;
  zipList: (filePath: string) => Promise<{ ok: boolean; error?: string; entries?: ZipEntryInfo[] }>;
  zipExtract: (
    filePath: string,
    names?: string[]
  ) => Promise<{
    ok: boolean;
    error?: string;
    target?: string;
    written?: number;
    skipped?: Array<{ name: string; error: string }>;
    /** Why the extraction ended early: the user canceled, or the disk is full. */
    stopped?: 'canceled' | 'no-space' | null;
  }>;
  zipOpenEntry: (filePath: string, name: string) => Promise<ExternalOpenedFilePayload | null>;
  zipCreate: (paths: string[], name: string) => Promise<{ ok: boolean; error?: string; file?: string; path?: string; entries?: number; bytes?: number; total?: number }>;
  /** Stops the extraction or the creation that is running. */
  zipCancel: () => Promise<{ ok: boolean }>;
  onZipProgress: (cb: (p: { done: number; total: number }) => void) => () => void;
  duplicates: (dirPath: string) => Promise<LibraryDuplicatesResult>;
  cancelDuplicates: () => Promise<{ ok: boolean }>;
  trashDuplicates: (
    groups: Array<{ keep: number; remove: number[] }>
  ) => Promise<{ canceled: boolean; error?: string; results: Array<{ path: string; ok: boolean; error?: string }> }>;
  onDuplicatesProgress: (cb: (p: { phase: 'list' | 'hash'; files: number; hashed?: number; toHash?: number }) => void) => () => void;
  indexStatus: () => Promise<LibraryIndexStatus>;
  indexRebuild: () => Promise<LibraryIndexStatus>;
  indexSearch: (
    query: string,
    limit?: number
  ) => Promise<{ ok: boolean; entries: LibraryEntry[]; total: number; truncated?: boolean; building?: boolean; builtAt?: number }>;
  indexScope: () => Promise<{ always: string[]; drives: Array<{ path: string; name: string; enabled: boolean }>; skipped: string[] }>;
  setIndexScope: (drives: string[]) => Promise<{ ok: boolean; drives: string[] }>;
  onIndexProgress: (cb: (status: LibraryIndexStatus) => void) => () => void;
  onRenameProgress: (cb: (progress: { done: number; total: number }) => void) => () => void;
}

export interface PhotoMetadataReport {
  format: 'jpeg' | 'png' | 'webp' | 'heic';
  hasLocation: boolean;
  gps: boolean;
  xmp: boolean;
  xmpLocation: boolean;
  iptc: boolean;
  iptcLocation: boolean;
  comment: boolean;
  other: boolean;
  camera: string;
  dateTaken: string;
  orientation: number;
  secondaryImages: number;
  /** Vendor data after the image (cut off when cleaning). */
  trailer: boolean;
}

export interface BookFields {
  title: string;
  authors: string[];
  language: string;
  publisher: string;
  date: string;
  description: string;
  subjects: string[];
  identifier: string;
  series: string;
  seriesIndex: string;
}

export type BookPatch = Partial<Omit<BookFields, 'identifier'>>;

export interface DesktopBooksApi {
  read: (paths: string[]) => Promise<Array<{ path: string; ok: boolean; fields?: BookFields; hasCover?: boolean; error?: string }>>;
  cover: (filePath: string) => Promise<string | null>;
  write: (
    items: Array<{ path: string; patch: BookPatch; cover?: { data: Uint8Array } }>
  ) => Promise<{ canceled: boolean; results: Array<{ path: string; ok: boolean; fields?: BookFields; error?: string }> }>;
  onProgress: (cb: (p: { done: number; total: number }) => void) => () => void;
}

export interface DesktopPhotosApi {
  inspect: (paths: string[]) => Promise<Array<{ path: string; ok: boolean; report?: PhotoMetadataReport; error?: string }>>;
  clean: (options: {
    paths: string[];
    mode: 'location' | 'all';
    output: 'copy' | 'replace';
    suffix?: string;
    keepDate?: boolean;
  }) => Promise<{
    canceled: boolean;
    error?: string;
    results: Array<{ path: string; ok: boolean; outPath?: string; changed?: boolean; error?: string }>;
  }>;
  onProgress: (cb: (progress: { done: number; total: number }) => void) => () => void;
}

export interface DiskUsageItem {
  /** -1 for the "small files" bucket of a folder. */
  id: number;
  name: string;
  dir: boolean;
  small?: boolean;
  size: number;
  files: number;
  dirs: number;
  mtimeMs?: number;
}

export interface DiskUsageLevel {
  node: DiskUsageItem;
  path: string;
  crumbs: Array<{ id: number; name: string }>;
  children: DiskUsageItem[];
}

export interface ZipEntryInfo {
  name: string;
  dir: boolean;
  size: number;
  compressedSize: number;
  encrypted: boolean;
  mtimeMs: number;
  /** Stored or deflate: other methods are listed but cannot be extracted. */
  supported: boolean;
}

export interface LibraryDuplicatesResult {
  ok: boolean;
  error?: string;
  dirPath?: string;
  scanned?: number;
  /** Bytes that removing every extra copy would free. */
  wasted?: number;
  groups?: Array<{ size: number; hash: string; wasted: number; files: Array<{ id: number; path: string; size: number; mtimeMs: number }> }>;
}

export interface LibraryIndexStatus {
  building: boolean;
  /** Items found so far while building. */
  progress: number;
  count: number;
  builtAt: number;
  roots: string[];
  error: string | null;
}

export interface LibraryRenameResult {
  ok: boolean;
  canceled?: boolean;
  /** Whole-batch refusals (nothing was renamed). */
  conflicts?: Array<{ path: string; error: string }>;
  /** Failure while running; the steps already done were undone. */
  error?: string;
  failedPath?: string;
  rollbackFailed?: Array<{ from: string; to: string }>;
  renamed?: Array<{ path: string; newPath: string }>;
}

export type AudioTagField =
  | 'title'
  | 'artist'
  | 'album'
  | 'albumArtist'
  | 'year'
  | 'track'
  | 'disc'
  | 'genre'
  | 'composer'
  | 'comment';

export interface AudioTagInfo {
  path: string;
  ok: boolean;
  error?: string;
  message?: string;
  format?: 'mp3' | 'flac';
  size?: number;
  tagInfo?: string;
  fields?: Partial<Record<AudioTagField, string>>;
  hasCover?: boolean;
}

export interface AudioTagPatch {
  fields?: Partial<Record<AudioTagField, string>>;
  /** Bytes of a JPEG / PNG image, or null to remove the front cover. */
  cover?: number[] | Uint8Array | { data: number[] | Uint8Array } | null;
}

export interface DesktopTagsApi {
  read: (paths: string[]) => Promise<AudioTagInfo[]>;
  cover: (filePath: string) => Promise<string | null>;
  write: (
    items: Array<{ path: string; patch: AudioTagPatch }>
  ) => Promise<{ canceled: boolean; results: AudioTagInfo[] }>;
  onProgress: (cb: (p: { done: number; total: number }) => void) => () => void;
}

export interface RecentDocumentEntry {
  id: string;
  name: string;
  filePath?: string;
  ext: string;
  pageCount: number;
  lastOpenedAt: number;
  sizeBytes?: number;
}

export interface AutofillCustomSnippet {
  id: string;
  label: string;
  value: string;
}

export interface AutofillProfile {
  fullName: string;
  role: string;
  company: string;
  city: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  customSnippets: AutofillCustomSnippet[];
}

export interface QrBridgeNetworkInterface {
  name: string;
  ip: string;
  url: string;
}

export interface QrBridgeServerInfo {
  ok: boolean;
  port?: number;
  token?: string;
  primaryUrl?: string;
  interfaces?: QrBridgeNetworkInterface[];
  /** Time left to scan before the session ends by itself. */
  expiresInMs?: number;
  error?: string;
}

export interface QrBridgeEventPayload {
  kind: 'connected' | 'signature' | 'scan-photo' | 'remote-nav' | 'quick-note' | 'session-ended';
  timestamp: number;
  /** For 'session-ended': pair-timeout, idle, lifetime, too-many-invalid, event-limit. */
  reason?: string;
  dataUrl?: string;
  inkColor?: string;
  saveToVault?: boolean;
  scanTarget?: 'scan-modal' | 'append-page';
  direction?: 'prev' | 'next';
  noteText?: string;
  userAgent?: string;
}

/** kaona-lan/1 (desktop): a paired device as the renderer sees it. */
export interface LanPeerInfo {
  id: string;
  nickname: string;
  platform: 'windows' | 'macos' | 'linux' | 'ios' | 'android' | 'unknown';
  pairedAt: number;
  shortId: string;
  autoAccept: { enabled: boolean; dir: string | null };
}

export interface LanStatus {
  ok: boolean;
  error?: string;
  device?: { idText: string; shortId: string; persistent: boolean; unreadable?: boolean; name: string };
  listening?: string[];
  visibleUntil?: number | null;
  pairing?: { mode: 'qr' | 'code'; expiresAt: number } | null;
  peers?: LanPeerInfo[];
  shares?: LanShareInfo[];
}

/** A share link this device keeps open (never its token). */
export interface LanShareInfo {
  key: string;
  name: string;
  size: number;
  expiresAt: number;
  remaining: number;
  single: boolean;
  fetched: number;
}

export interface LanEventPayload {
  kind: 'status' | 'send-progress' | 'receive-progress' | 'received' | 'share-fetched';
  visibleEnded?: string;
  peerId?: string;
  doneBytes?: number;
  totalBytes?: number;
  files?: number;
  destDir?: string | null;
  error?: string | null;
  accepted?: boolean;
}

export interface LanDesktopApi {
  status: () => Promise<LanStatus>;
  setVisible: (on: boolean) => Promise<LanStatus>;
  startPairing: (mode: 'qr' | 'code') => Promise<{
    ok: boolean;
    error?: string;
    mode?: 'qr' | 'code';
    uri?: string | null;
    expiresAt?: number;
    addresses?: string[];
  }>;
  cancelPairing: () => Promise<LanStatus>;
  pairWithUri: (uri: string) => Promise<{ ok: boolean; error?: string; peerId?: string }>;
  pairWithCode: (address: string) => Promise<{ ok: boolean; error?: string; peerId?: string }>;
  discover: () => Promise<{ ok: boolean; error?: string; addresses?: string[] }>;
  send: (
    peerId: string,
    kind: 'files' | 'folder',
    address?: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    accepted?: boolean;
    rejected?: string | null;
    sent?: number;
    skipped?: number;
  }>;
  /** The files waiting in the Send page. */
  sendList: (peerId: string, address?: string) => Promise<{ ok: boolean; error?: string; accepted?: boolean; rejected?: string | null }>;
  /** Who can see this computer while the Send page is open. */
  nearby: (open: boolean, who: 'off' | 'pair' | 'all') => Promise<LanStatus>;
  around: () => Promise<{ ok: boolean; error?: string; near?: Array<{ id: string; address: string }>; others?: string[] }>;
  rename: (peerId: string, nickname: string) => Promise<LanStatus>;
  revoke: (peerId: string) => Promise<LanStatus>;
  setAutoAccept: (peerId: string, enabled: boolean) => Promise<LanStatus>;
  openReceived: (destDir: string) => Promise<{ ok: boolean }>;
  copyPairLink: () => Promise<{ ok: boolean }>;
  createShareLink: (opts: { single?: boolean; withAddress?: boolean }) => Promise<{
    ok: boolean;
    error?: string;
    url?: string;
    directExpiresAt?: number;
  }>;
  closeShare: (key: string) => Promise<LanStatus>;
  receiveLink: (url: string) => Promise<{ ok: boolean; error?: string; destDir?: string }>;
  onEvent: (cb: (payload: LanEventPayload) => void) => () => void;
}

/** Kaolu Account in Kaolu Files: the state the main process shares, never a token. */
export interface KaonaAccountState {
  available: boolean;
  signedIn: boolean;
  user: { email: string; handle: string } | null;
  /** Only when kaona-api says so (`isAdmin === true` from /v1/auth/me). */
  isAdmin: boolean;
  /** false: the session is kept in memory only (no system keystore). */
  persisted: boolean;
  lastSignOut: { revoked: boolean } | null;
  browserSignIn: { code: string; page: string; browserOpened: boolean | null } | null;
  browserSignInError: 'unavailable' | 'rate_limited' | 'expired' | 'failed' | null;
}

export interface KaonaAccountApi {
  getState: () => Promise<KaonaAccountState>;
  refresh: () => Promise<KaonaAccountState>;
  startBrowserSignIn: (locale: string) => Promise<{ ok: boolean; state: KaonaAccountState }>;
  cancelBrowserSignIn: () => Promise<{ ok: boolean; state: KaonaAccountState }>;
  reopenBrowserSignIn: () => Promise<{ ok: boolean; state: KaonaAccountState }>;
  signOut: () => Promise<{ ok: boolean; revoked: boolean; state: KaonaAccountState }>;
  onChange: (cb: (state: KaonaAccountState) => void) => () => void;
}

export interface BackgroundPrefs {
  startMinimized: boolean;
  closeToBackground: boolean;
  hideDockWhenMinimized: boolean;
}

declare global {
  interface Window {
    kaonaDesktop?: {
      lan?: LanDesktopApi;
      sharing?: import('../desk/sharing').SharingApi;
      fileMenu?: import('../desk/sharing').FileMenuApi;
      account?: KaonaAccountApi;
      getBackgroundPrefs?: () => Promise<{
        ok: boolean;
        prefs: BackgroundPrefs;
        platform: string;
        trayAvailable: boolean;
        /** Windows and macOS: hiding the window is offered (a tray is always reachable). */
        supportsBackground?: boolean;
      }>;
      setBackgroundPrefs?: (
        patch: Partial<BackgroundPrefs>
      ) => Promise<{ ok: boolean; prefs: BackgroundPrefs; error?: string }>;
      setUiLocale?: (locale: string) => Promise<{ ok: boolean }>;
      onOpenSettings?: (cb: () => void) => () => void;
      quitApp?: () => Promise<void>;
      showWindow?: () => Promise<void>;
      /** Les raccourcis du menu du système attendent la réponse à une question. */
      holdMenuShortcuts?: (held: boolean) => Promise<void>;
      /** Fermeture (ou départ de l'appli si `quit`) demandée hors de la page. */
      onRequestClose?: (cb: (quit: boolean) => void) => () => void;
      setUnsaved?: (unsaved: boolean) => Promise<void>;
      isDesktop: boolean;
      minimizeWindow: () => Promise<void>;
      toggleMaximizeWindow: () => Promise<boolean>;
      resizeWindowBegin?: (edge: string, x: number, y: number) => void;
      resizeWindowMove?: (x: number, y: number) => void;
      resizeWindowEnd?: () => void;
      setGlobalShortcuts?: (
        list: Array<{ id: string; combo: string }>
      ) => Promise<{ results: Record<string, 'ok' | 'taken' | 'invalid'> }>;
      onGlobalShortcut?: (cb: (id: string) => void) => () => void;
      closeWindow: () => Promise<void>;
      getWindowState: () => Promise<WindowStateInfo>;
      onWindowStateChange: (cb: (state: WindowStateInfo) => void) => () => void;
      savePdf: (
        buffer: Uint8Array,
        defaultName: string,
        filters?: Array<{ name: string; extensions: string[] }>,
        redacted?: boolean,
        /** Fichier dont vient le document : sert à le reconnaître, rien n'y est écrit. */
        originPath?: string,
        /** Fichier à ne pas remplacer ; choisi quand même, `sameFile` rend son nom et rien n'est écrit. */
        keepPath?: string
      ) => Promise<{ canceled: boolean; filePath?: string; backupName?: string; sameFile?: string }>;
      saveFileDirect?: (
        filePath: string,
        buffer: Uint8Array,
        redacted?: boolean
      ) => Promise<{ ok: boolean; filePath?: string; backupName?: string; code?: string; error?: string }>;
      /** Le PDF tel quel ; code « viewer-unavailable » : imprimer les pages en images. */
      printPdf?: (payload: {
        data: Uint8Array;
        copies?: number;
      }) => Promise<{ ok: boolean; canceled?: boolean; error?: string; code?: string }>;
      printPages?: (payload: {
        pageDataUrls: string[];
        title?: string;
        landscape?: boolean;
        copies?: number;
        scaleMode?: 'fit' | 'actual-100';
      }) => Promise<{ ok: boolean; canceled?: boolean; error?: string }>;
      loadVault: () => Promise<SignatureItem[] | { unreadable: true; path: string } | null>;
      saveVault: (items: SignatureItem[]) => Promise<{ ok: boolean; path?: string; code?: string }>;
      loadSettings: () => Promise<Record<string, unknown> | null>;
      saveSettings: (data: Record<string, unknown>) => Promise<{ ok: boolean }>;
      getAutoLaunch?: () => Promise<{ ok: boolean; enabled: boolean }>;
      setAutoLaunch?: (enabled: boolean) => Promise<{ ok: boolean; enabled: boolean; error?: string }>;
      getPlatformInfo: () => Promise<{
        platform: string;
        arch: string;
        version: string;
        userDataPath: string;
        systemLocale?: string;
        preferredLanguages?: string[];
        installerLanguage?: string | null;
        windowsStore?: boolean;
      }>;
      checkUpdate: () => Promise<UpdateCheckResult>;
      installUpdate: (
        info: string | { url: string; version?: string }
      ) => Promise<{ ok: boolean; error?: string }>;
      onUpdateProgress: (
        cb: (info: {
          phase?: string;
          percent?: number;
          received?: number;
          total?: number;
          version?: string;
        }) => void
      ) => () => void;
      consumeStartupFiles: () => Promise<ExternalOpenedFilePayload[]>;
      readFileFromPath?: (filePath: string) => Promise<ExternalOpenedFilePayload | null>;
      library?: DesktopLibraryApi;
      tags?: DesktopTagsApi;
      photos?: DesktopPhotosApi;
      books?: DesktopBooksApi;
      onOpenExternalFiles: (cb: (files: ExternalOpenedFilePayload[]) => void) => () => void;
      associateFilesWindows: (options?: { openDefaultAppsSettings?: boolean }) => Promise<{
        ok: boolean;
        message?: string;
      }>;
      startQrBridge?: () => Promise<QrBridgeServerInfo>;
      stopQrBridge?: () => Promise<{ ok: boolean }>;
      onQrBridgeEvent?: (cb: (payload: QrBridgeEventPayload) => void) => () => void;
      pathOfFile?: (file: File) => string;
      chooseOutputDirectory?: () => Promise<{ canceled: boolean; dirPath?: string }>;
      writeFileToDirectory?: (payload: {
        dirPath: string;
        fileName: string;
        buffer: Uint8Array;
      }) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
      pickLocalFiles?: (options?: {
        title?: string;
        extensions?: string[];
      }) => Promise<{ canceled: boolean; files?: ExternalOpenedFilePayload[] }>;
      renameLocalFiles?: (
        operations: Array<{ oldPath: string; newBaseName: string }>
      ) => Promise<{
        ok: boolean;
        renamedCount: number;
        results: Array<{ oldPath: string; newPath?: string; ok: boolean; error?: string }>;
      }>;
      installTrustedCertificate?: (payload: {
        cerBytes: Uint8Array;
        commonName: string;
      }) => Promise<{
        ok: boolean;
        installed?: boolean;
        message?: string;
        error?: string;
      }>;
      /** Unpacked extension folders exist only in a source checkout; installed apps download it. */
      getExtensionPaths?: () => Promise<{
        chromePath: string | null;
        firefoxPath: string | null;
        exists: boolean;
        downloadUrl: string;
        port: number;
      }>;
      openExtensionFolder?: () => Promise<{ ok: boolean; path?: string; error?: string }>;
      openExtensionDownload?: () => Promise<{ ok: boolean }>;
    };
  }
}

/** One "free up space" place (electron/cleanup.cjs). */
export interface CleanupCategory {
  id: string;
  group: 'system' | 'browsers' | 'developer';
  defaultOn: boolean;
  busy: boolean;
  size: number;
  files: number;
  items: number;
  /** Items left out: bigger than the Recycle Bin usually holds. */
  tooBig: number;
}

/** Which ffmpeg the converter uses: chosen by the user, bundled (LGPL) or found on PATH. */
export interface ConvertInfo {
  ffmpeg: boolean;
  presets: string[];
  source: 'custom' | 'bundled' | 'system' | null;
  /** Full path, except for the bundled ffmpeg. */
  path: string | null;
  /** The ffmpeg the user chose (even if it has gone missing since). */
  custom: string | null;
  /** The chosen ffmpeg, when the program has changed since: it is not run until chosen again. */
  changedPath: string | null;
  /** The bundled ffmpeg's licence notice is available. */
  notice: boolean;
}
