import { APP_NAME, APP_NAME_CAPS, APP_WORD, BRAND_NAME, BRAND_SLUG } from './config/brand.ts';
import { afterStartup, UPDATE_CHECK_AFTER_MS } from './utils/afterStartup';
import { SERVICES } from './config/services';
import { extractPastedFiles } from './utils/targetSize';
import { createPortal } from 'react-dom';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  confirmWork,
  placePill, playKaonaFilesSound, playKaonaSound, setupKaonaSoundListeners, showKaonaToast } from './utils/kaonaKit';
import {
  Minus,
  PenTool,
  Type,
  Calendar,
  Stamp,
  Check,
  X as XIcon,
  Eraser,
  Highlighter,
  Square as SquareIcon,
  MousePointer,
  FolderOpen,
  FilePlus2,
  Download,
  Copy,
  LayoutGrid,
  RotateCw,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Sparkles,
  PieChart,
  Droplets,
  FileCode2,
  Layers,
  Plus,
  ChevronLeft,
  ChevronRight,
  FileText,
  Pencil,
  Trash2,
  Shield,
  Sliders,
  GripVertical,
  ArrowLeftRight,
  Upload,
  Wand2,
  Crop,
  SplitSquareHorizontal,
  QrCode,
  Lock,
  ScanText,
  Search,
  Moon,
  ShieldCheck,
  BookOpen,
  Scale,
  FileSpreadsheet,
  Volume2,
  Table,
  Receipt,
  IdCard,
  Scissors,
  Leaf,
  Smartphone,
  Pipette,
  Languages,
  Hand,
  Globe,
  Maximize2,
  Bug,
  FilePenLine,
  Wifi,
  Cpu,
  Presentation,
  FormInput,
  Users,
  FileOutput,
  Film,
  LayoutTemplate,
  Printer,
  Save,
  MessageSquare,
  Strikethrough,
  Underline as UnderlineIcon,
  MoveUpRight,
  Circle,
  Ruler,
  MessageSquarePlus,
  AlertTriangle,
  Columns2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Minimize2,
  ChevronDown,
  BookMarked,
  Pin,
  ShieldAlert,
  Share2,
  ArrowLeft,
  Settings,
  BadgeCheck,
  ExternalLink,
  Laptop,
  Loader2,
  ScanLine,
  House,
  Inbox,
  PanelLeft,
  Files as FilesIcon,
  Share as ShareIcon,
  FolderInput,
  Star as StarIcon,
  CircleCheck,
  Fingerprint,
  Repeat,
  Send,
  Tag,
  Book,
  Image as ImageIcon,
  FolderArchive,
  PencilLine,
  FileCog,
  type LucideIcon,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import {
  isDocumentScannerUsable,
  scanDocumentPages,
  type ScannedPage,
} from './utils/documentScanner';
import { ScanBloomFx } from './components/ScanBloomFx';
import {
  DEFAULT_APPEARANCE_PREFS,
  PAGE_VISUAL_THEMES,
  SIGNATURE_COLORS,
  SIGNATURE_FONTS,
  type ActiveTool,
  type AppearancePreferences,
  type AutofillProfile,
  type ColorFilterMode,
  type CompressionPreset,
  type CropBoxNormalized,
  type CryptoSealConfig,
  type DocumentMetadata,
  type DocumentSignatureVerification,
  type ExportFormat,
  type ExportSettings,
  type ExternalOpenedFilePayload,
  type InspectedColorAndFontSample,
  type KaonaThemeId,
  type LegalHeaderFooterConfig,
  type LoadedSourceDoc,
  type MagicEnhancementConfig,
  type MagicEraserMode,
  type MarkdownFontScale,
  type MarkdownPageOrientation,
  type MarkdownSourceState,
  type PageAnnotation,
  type PageDecorConfig,
  type PageDescriptor,
  type PdfBookmarkItem,
  type PdfFormFieldItem,
  type PinnedSnippetItem,
  type PresentationDeckState,
  type ReadingComfortMode,
  type RecentDocumentEntry,
  type SearchMatchItem,
  type SignatureCategory,
  type SignatureItem,
  type SignatureMode,
  type TranslationLanguageCode,
  type UpdateCheckResult,
  type VisualLibraryEntry,
  type WatermarkConfig,
  type WindowStateInfo,
} from './types/pdf';
import {
  applyAppearanceToDocument,
  renderSmoothAmbientBackdropDataUrl,
} from './utils/appearanceEngine';
import {
  TRANSLATION_LANGUAGES,
  autoDetectPageParagraphBlocks,
  extractNormalizedTextSpansForPage,
  translateTextHybrid,
} from './utils/pdfPrecisionTools';
import {
  clearPdfjsCache,
  compileImagesExport,
  convertImageFileToPdfBytes,
  convertImagesToCustomPdfBytes,
  createBlankPagePdfBytes,
  createTwoUpPdfBytes,
  exportWorkspaceToPdfBytes,
  formatBytes,
  generateSampleContractPdf,
  inspectPdfBytes,
  type ImageToPdfOptions,
} from './utils/pdfEngine';
import {
  autoDetectDeskewAngle,
  autoDetectWhitespaceCropBox,
  checkIfPdfRequiresPassword,
  convertMarkdownOrTextToPdfBytes,
  createBookletPdfBytes,
  createFourUpPdfBytes,
  sanitizeAndRepairPdfBytes,
  unlockPasswordProtectedPdfBytes,
} from './utils/pdfProTools';
import {
  applyFilledFormFieldsToSourceDoc,
  applyLegalHeaderFooterAndBatesToPdfBytes,
  extractBookmarksAndTocFromWorkspace,
  renderCryptoSealCartoucheDataUrl,
  sealPdfWithCryptographicProof,
  searchFullTextInWorkspace,
  verifyPdfDigitalSignaturesAndForms,
} from './utils/pdfEnterpriseTools';
import { renderLetteredSignature, renderStampBadge } from './utils/signatureRenderer';
import { hasNativeMediaTools, isPdfPasswordProtectionAvailable } from './utils/platformFeatures';
import {
  MobileTabBar,
  MOBILE_TAB_BAR_CLEARANCE,
  type MobileBarAction,
  type MobileHomeTab,
} from './components/mobile/MobileTabBar';
import { GlassCapsule, MobileBrandHeader, MobileTitleHeader } from './components/mobile/MobileHeader';
import {
  LibraryDeleteSheet,
  LibraryMoveSheet,
  type LibraryMoveTarget,
} from './components/mobile/LibrarySelectionSheets';
import { mobileString } from './i18n/mobileStrings';
import { nativeTabBar } from './utils/nativeTabBar';
import { canShareFiles, dataUrlBytes, saveFile, shareFiles } from './utils/fileOutput';
import { installEdgeSwipeBack, useBackHandler } from './utils/edgeSwipeBack';
import { nextFavoriteState, shareFileName } from './utils/librarySelection';
import { MobileExploreView } from './components/mobile/MobileExploreView';
import { MobileToolsView } from './components/mobile/MobileToolsView';
import { PageThumbnail } from './components/PageThumbnail';
import { PdfPageEditor } from './components/PdfPageEditor';
import { VoiceReaderBar } from './components/VoiceReaderBar';
import { WelcomeHub } from './components/WelcomeHub';
import {
  WindowControls,
  resolveWindowControlsStyle,
} from './components/shell/WindowControls';
import { ShortcutKeys } from './components/ShortcutKeys';
import { EdgeGrip, readStoredWidth, storeWidth } from './components/shell/EdgeGrip';
import { WindowResizeHandles } from './components/shell/WindowResizeHandles';
import { useTooltipLayer } from './components/shell/TooltipLayer';
import { ShortcutsHost } from './components/shell/ShortcutsHost';
import { setCatalog as setShortcutCatalog } from './core/userShortcuts';
import { DocDetailsPanel } from './components/shell/DocDetailsPanel';
import { ShellNavItem, ShellNavGroup } from './components/shell/ShellNav';
import { shellString } from './i18n/shellStrings';
import { leaveString, unsavedQuitQuestion, unsavedTabQuestion } from './i18n/leaveStrings';
import { LibraryExplorer, type ExplorerTool } from './components/LibraryExplorer';
import { AllToolsPage } from './desk/AllToolsPage';
import { DiskPage } from './desk/DiskPage';
import { OcrPage } from './desk/OcrPage';
import { DuplicatesPage } from './desk/DuplicatesPage';
import { FreeSpacePage } from './desk/FreeSpacePage';
import { ConvertPage } from './desk/ConvertPage';
import { DeskSidebar, type DeskNavGroup } from './desk/DeskSidebar';
import { DESK_TOOLS, keep, readPins, type DeskBasePage, type DeskEntry, type DeskIcon, type DeskToolDef } from './desk/deskModel';
import { deskText, type DeskKey } from './desk/deskStrings';
import { FileToolPage, type FileToolId, type FileToolRequest } from './desk/FileToolPage';
import { HomePage, type HomeRecent } from './desk/HomePage';
import { MergePage } from './desk/MergePage';
import { CompressPage } from './desk/CompressPage';
import type { FilesRequest } from './desk/filesRequest';
import { ProtectPage } from './desk/ProtectPage';
import { DocHeader, DocListHead, DocPanel } from './desk/DocScreen';
import { Seg } from './desk/parts';
import { RenamePage } from './desk/RenamePage';
import { SettingsPage } from './desk/SettingsPage';
import { StartPage } from './desk/StartPage';
import { SendPage, type SendTab } from './desk/SendPage';
import { resolveAppearanceTokens } from './utils/appearanceEngine';
import { isOwnDrag, SHELF_WAITS_MS, shelfLook, shelfOnDrag, useSharing } from './desk/sharing';
import { AsPage, leavePage, type DeskPagePlace } from './desk/pageHost';
import { libraryString } from './i18n/libraryStrings';
import { diskString } from './i18n/diskStrings';
import { dupString } from './i18n/dupStrings';
import { cleanupString } from './i18n/cleanupStrings';
import { viewerString, themeShortLabel } from './i18n/viewerStrings';
import { SourcesPanel } from './components/SourcesPanel';
import { hasFolderSources } from './sources/folderSources';
import { AutofillVaultPanel } from './components/AutofillVaultPanel';
import { SplitReferencePane } from './components/SplitReferencePane';
import { PinnedSnippetsDock } from './components/PinnedSnippetsDock';

import type { UtilityTab } from './components/UtilitiesModal';
import type { EnterpriseTab } from './components/EnterpriseSuiteModal';
import type { SmartStudioTab } from './components/SmartStudioModal';
import type { CommandPaletteAction } from './components/CommandPaletteModal';
import type { PendingEncryptedPdfRequest } from './components/PasswordPromptModal';
import { refusalText, setZoneLocator } from './utils/failureText';
import { lostFeatures, type PdfSaveLoss } from './utils/pdfSaveLosses';
import { hasRedactions, otherFileName, redactedFileName } from './utils/redactedSave';
import { contentHashOf } from './utils/fileHash';
import { detachFrom, openTabOn, tabFileAfterWrite } from './utils/tabFile';
import { DOCUMENT_SETTINGS, savesInPlace } from './utils/savedDocument';
import { assertExportPassword, assertImageExport, withExportPassword } from './utils/exportPassword';
import { isRedactedCopy, pageKey, rememberWritten, rewriteRisk, type WrittenFile } from './utils/writtenZones';
import { rememberCoveredText } from './utils/coveredMemory';
import { anchorRedactions, changePages, copyAnnotation, replacePage } from './utils/pagePlacement';
import { touchedByRedaction, workspaceHasRedactions } from './utils/redactionGeometry';
import { redactionsKey } from './utils/redactedPages';
import { safeRedactionReport } from './utils/redactionReport';
import {
  forgetTypedValues,
  rememberTypedValue,
  restoreTypedValues,
  shownValuesByDoc,
  showTypedValues,
  typedValuesOf,
  withTypedValues,
} from './utils/typedFormValues';
import { passwordQueue } from './utils/openQueue';
import { afterRender, assertMarkdownRendered, editMarkdown } from './utils/markdownEdit';
import { safetyString, visibleElsewhereNotice } from './i18n/safetyStrings';
import { noticeString } from './i18n/noticeStrings';
import { documentFileBase, shortFileName } from './utils/documentFileName';

// ─── LAZY LOADED MODALS (Loaded on-demand to optimize bundle size & memory) ───
/** Tools without an entry in the tool catalogue. */
const DESK_ICONS: Record<string, LucideIcon> = {
  organize: LayoutGrid,
  stamps: Stamp,
  properties: FileCog,
  fingerprint: Fingerprint,
  rename: PencilLine,
  tags: Tag,
  books: Book,
  photo: ImageIcon,
  zip: FolderArchive,
};

const SignatureModal = React.lazy(() =>
  import('./components/SignatureModal').then((m) => ({ default: m.SignatureModal }))
);
const PageOrganizerModal = React.lazy(() =>
  import('./components/PageOrganizerModal').then((m) => ({ default: m.PageOrganizerModal }))
);
const UtilitiesModal = React.lazy(() =>
  import('./components/UtilitiesModal').then((m) => ({ default: m.UtilitiesModal }))
);
const SettingsExportModal = React.lazy(() =>
  import('./components/SettingsExportModal').then((m) => ({ default: m.SettingsExportModal }))
);
const ComparePdfModal = React.lazy(() =>
  import('./components/ComparePdfModal').then((m) => ({ default: m.ComparePdfModal }))
);
const EnterpriseSuiteModal = React.lazy(() =>
  import('./components/EnterpriseSuiteModal').then((m) => ({ default: m.EnterpriseSuiteModal }))
);
const SmartStudioModal = React.lazy(() =>
  import('./components/SmartStudioModal').then((m) => ({ default: m.SmartStudioModal }))
);
const CommandPaletteModal = React.lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);
const BugReportModal = React.lazy(() =>
  import('./components/BugReportModal').then((m) => ({ default: m.BugReportModal }))
);
const LanTransferModal = React.lazy(() =>
  import('./components/LanTransferModal').then((m) => ({ default: m.LanTransferModal }))
);
const WirelessQrBridgeModal = React.lazy(() =>
  import('./components/WirelessQrBridgeModal').then((m) => ({ default: m.WirelessQrBridgeModal }))
);
const BatchStudioModal = React.lazy(() =>
  import('./components/BatchStudioModal').then((m) => ({ default: m.BatchStudioModal }))
);
const LocalAiAuditModal = React.lazy(() =>
  import('./components/LocalAiAuditModal').then((m) => ({ default: m.LocalAiAuditModal }))
);
const OfficeExportModal = React.lazy(() =>
  import('./components/OfficeExportModal').then((m) => ({ default: m.OfficeExportModal }))
);
const PresentationDecorStudioModal = React.lazy(() =>
  import('./components/PresentationDecorStudioModal').then((m) => ({ default: m.PresentationDecorStudioModal }))
);
const AutoParapheurModal = React.lazy(() =>
  import('./components/AutoParapheurModal').then((m) => ({ default: m.AutoParapheurModal }))
);
const FormsAndSignersModal = React.lazy(() =>
  import('./components/FormsAndSignersModal').then((m) => ({ default: m.FormsAndSignersModal }))
);
const PresentationStageModal = React.lazy(() =>
  import('./components/PresentationStageModal').then((m) => ({ default: m.PresentationStageModal }))
);
const PresentationExportModal = React.lazy(() =>
  import('./components/PresentationExportModal').then((m) => ({ default: m.PresentationExportModal }))
);
const TemplateGalleryModal = React.lazy(() =>
  import('./components/TemplateGalleryModal').then((m) => ({ default: m.TemplateGalleryModal }))
);
const SmartAutoRedactModal = React.lazy(() =>
  import('./components/SmartAutoRedactModal').then((m) => ({ default: m.SmartAutoRedactModal }))
);
const PrintPreviewModal = React.lazy(() =>
  import('./components/PrintPreviewModal').then((m) => ({ default: m.PrintPreviewModal }))
);
const SearchableOcrModal = React.lazy(() =>
  import('./components/SearchableOcrModal').then((m) => ({ default: m.SearchableOcrModal }))
);
const ScanReadyModal = React.lazy(() =>
  import('./components/ScanReadyModal').then((m) => ({ default: m.ScanReadyModal }))
);
const PasswordPromptModal = React.lazy(() =>
  import('./components/PasswordPromptModal').then((m) => ({ default: m.PasswordPromptModal }))
);
const AntiUsurpationModal = React.lazy(() =>
  import('./components/AntiUsurpationModal').then((m) => ({ default: m.AntiUsurpationModal }))
);
const InvoiceAccountingModal = React.lazy(() =>
  import('./components/InvoiceAccountingModal').then((m) => ({ default: m.InvoiceAccountingModal }))
);
const MediaCompressorModal = React.lazy(() =>
  import('./components/MediaCompressorModal').then((m) => ({ default: m.MediaCompressorModal }))
);
const PhotoLocationSheet = React.lazy(() =>
  import('./components/mobile/PhotoLocationSheet').then((m) => ({ default: m.PhotoLocationSheet }))
);
const FileHashSheet = React.lazy(() =>
  import('./components/mobile/FileHashSheet').then((m) => ({ default: m.FileHashSheet }))
);
import {
  signPdfWithPadesPkcs7,
  type SignPdfPadesOptions,
} from './utils/pdfPadesSigner';
import {
  computeLibraryEntryId,
  replaceLibraryEntryWithRedacted,
  extractDocumentSearchIndex,
  findVisualLibraryEntry,
  generateCoverThumbnailDataUrl,
  inferDefaultCollection,
  loadAllVisualLibraryEntries,
  loadOfflineBytesFromLibrary,
  removeVisualLibraryEntry,
  removeVisualLibraryEntries,
  updateLibraryEntriesMetadata,
  updateLibraryEntryMetadata,
  updateLibraryReadingProgress,
  upsertVisualLibraryEntry,
} from './utils/libraryPersistence';
import { detectWorkspaceScannedStatus } from './utils/searchableOcrEngine';
import {
  fetchExtensionSourceDocument,
  formatCompactWebSourceLabel,
  getExtensionManifestVersion,
  handoffDocumentToDesktopApp,
  isBrowserExtensionRuntime,
  openExtensionDetailsSettings,
  openUrlInNativeBrowserViewer,
  parseExtensionSourceRequest,
  isTrustedExtensionNavigation,
  type FetchedExtensionError,
} from './utils/browserExtensionBridge';
import {
  importEbookOrComicFile,
  isSupportedEbookOrComicFile,
} from './utils/ebookImporter';
import { importKeynoteOrPptxFile } from './utils/keynoteImporter';
import {
  convertIncomingOfficeOrWebFileToPdf,
  isSupportedIncomingOfficeOrWebFile,
} from './utils/officeFileImporter';
import {
  clearWorkspaceSessionInIndexedDb,
  loadWorkspaceSessionFromIndexedDb,
  saveWorkspaceSessionToIndexedDb,
  type PersistedWorkspaceSession,
  type WrittenCopy,
} from './utils/sessionPersistence';
import { fileFingerprint } from './utils/fileFingerprint';
import { sealUi } from './i18n/sealStrings';
import type { GeneratedTemplateResult } from './utils/templateLibraryEngine';
import { askToShare } from './utils/dataConsent';
import type { LocalAuditFinding } from './utils/pdfLocalAuditEngine';
import { useI18n } from './i18n/I18nContext';
import { getLanguageMeta, SUPPORTED_LANGUAGES } from './i18n/translations';
import { KaonaSelect } from './components/KaonaSelect';
import { compareVersions } from './utils/releaseNotes';
import { tx } from './i18n/phrases';
import { DialogOverlay } from './components/DialogOverlay';
import { QuestionHost } from './components/QuestionHost';
import { layerName } from './i18n/layerStrings';
import { plainFact } from './i18n/plainFactStrings';
import { mentionString } from './i18n/mentionStrings';
import { questionString } from './i18n/questionStrings';
import { askQuestion, isQuestionOpen } from './utils/askQuestion';
import { shortcutLabel } from './utils/shortcutLabel';
import { measuredTextBox } from './utils/textBox';

const VAULT_STORAGE_KEY = 'kaona_pdf_signature_vault_v1';
const SETTINGS_STORAGE_KEY = 'kaona_pdf_settings_v2';
// Left sidebar: wide enough for the longest label of the 15 languages (same as --k-side-w).
const DEFAULT_LEFT_SIDE_WIDTH = 264;
const RECENT_DOCS_STORAGE_KEY = 'kaona_pdf_recent_docs_v1';

interface HistorySnapshot {
  pages: PageDescriptor[];
  annotations: PageAnnotation[];
  activePageIndex: number;
}

interface WorkspaceTabItem {
  id: string;
  title: string;
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  annotations: PageAnnotation[];
  activePageIndex: number;
  metadata: DocumentMetadata;
  watermark: WatermarkConfig;
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];
  markdownSource?: MarkdownSourceState | null;
  presentationDeck?: PresentationDeckState | null;
  customBookmarks?: PdfBookmarkItem[];
  originFilePath?: string;
  isDirty?: boolean;
}

/**
 * Viewport Virtualization Wrapper for Large Multi-Page PDFs (50 to 1,000+ pages).
 * Keeps exact zoomed pixel dimensions off-screen so scroll position & scrollbar stay 100% accurate
 * while mounting heavy <canvas> + interactive DOM layers only near the viewport.
 */
const VirtualizedPageSlot: React.FC<{
  page: PageDescriptor;
  pageIndex: number;
  activePageIndex: number;
  totalPages: number;
  zoom: number;
  scrollRoot: HTMLElement | null;
  children: React.ReactNode;
}> = ({ page, pageIndex, activePageIndex, totalPages, zoom, scrollRoot, children }) => {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const alwaysMount = totalPages <= 14 || Math.abs(pageIndex - activePageIndex) <= 2;
  const [isNearViewport, setIsNearViewport] = useState<boolean>(alwaysMount);

  useEffect(() => {
    if (alwaysMount) {
      setIsNearViewport(true);
      return;
    }
    const el = slotRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsNearViewport(entry.isIntersecting);
        }
      },
      {
        root: scrollRoot,
        rootMargin: '1150px 0px',
      }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [alwaysMount, scrollRoot]);

  const rot = ((page.rotation % 360) + 360) % 360;
  const baseW = rot === 90 || rot === 270 ? page.height : page.width;
  const baseH = rot === 90 || rot === 270 ? page.width : page.height;
  const cb = page.cropBox;
  const estW = Math.round(baseW * (cb ? cb.width : 1) * zoom);
  const estH = Math.round(baseH * (cb ? cb.height : 1) * zoom);

  return (
    <div ref={slotRef} className="flex items-center justify-center">
      {alwaysMount || isNearViewport ? (
        children
      ) : (
        <div
          style={{ width: `${estW}px`, height: `${estH}px` }}
          className="flex flex-col items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] shadow-xl"
        >
          <span className="font-mono text-xs text-white/35">Page {pageIndex + 1}</span>
        </div>
      )}
    </div>
  );
};

export default function App() {
  const {
    t,
    language,
    setLanguagePreference,
    localeBcp47,
    updatePlatformLocaleHints,
  } = useI18n();
  const V = useCallback(
    (key: Parameters<typeof viewerString>[1], vars?: Record<string, string | number>) =>
      viewerString(language, key, vars),
    [language]
  );

  // Kaolu Visual Theme & Smooth Appearance state (default: solid background, zero banding)
  const [theme, setTheme] = useState<KaonaThemeId>('glass');
  const [appearancePrefs, setAppearancePrefs] = useState<AppearancePreferences>(
    DEFAULT_APPEARANCE_PREFS
  );
  const [ambientDataUrl, setAmbientDataUrl] = useState<string | null>(null);
  const [lightBackdrop, setLightBackdrop] = useState<boolean>(false);
  const [leftSideWidth, setLeftSideWidth] = useState<number>(DEFAULT_LEFT_SIDE_WIDTH);

  // Window state (for frameless desktop window)
  const [winState, setWinState] = useState<WindowStateInfo>({
    isMaximized: false,
    isFullScreen: false,
    isFocused: true,
  });

  // Export & Compression Settings
  const [exportSettings, setExportSettings] = useState<ExportSettings>({
    format: 'pdf',
    compressionPreset: 'balanced',
    imageQuality: 0.84,
    dpiScale: 2,
    flattenSignatures: false,
    pageNumbering: 'none',
    passwordProtected: false,
    userPassword: '',
    allowPrinting: true,
    allowCopying: true,
    allowModifying: false,
    sanitizeAntiTracking: false,
  });

  // Loaded source PDFs & Workspace pages
  const [sourceDocs, setSourceDocs] = useState<LoadedSourceDoc[]>([]);
  const [pages, setPages] = useState<PageDescriptor[]>([]);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [annotations, setAnnotations] = useState<PageAnnotation[]>([]);
  /** Change à chaque saisie dans un formulaire. */
  const [typedCount, setTypedCount] = useState(0);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);

  // Active Tool & Zoom
  const [activeTool, setActiveTool] = useState<ActiveTool>('select');
  const [zoom, setZoom] = useState<number>(1.1);
  const [freehandColor, setFreehandColor] = useState<string>('#1d4ed8');
  const [freehandStrokeWidth, setFreehandStrokeWidth] = useState<number>(3);

  // Signature Vault & Active Pending Signature/Stamp
  const [vault, setVault] = useState<SignatureItem[]>([]);
  const [pendingSignature, setPendingSignature] = useState<SignatureItem | null>(null);
  const [pendingStampUrl, setPendingStampUrl] = useState<string | null>(null);

  // Modals
  const [sigModalOpen, setSigModalOpen] = useState<boolean>(false);
  const [sigModalCategory, setSigModalCategory] = useState<SignatureCategory>('signature');
  const [sigModalMode, setSigModalMode] = useState<SignatureMode>('lettered');
  const [organizerOpen, setOrganizerOpen] = useState<boolean>(false);
  const [utilitiesOpen, setUtilitiesOpen] = useState<boolean>(false);
  const [utilityTab, setUtilityTab] = useState<UtilityTab>('converter');
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<'app' | 'export' | undefined>(
    undefined
  );
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [rightInspectorTab, setRightInspectorTab] = useState<'sign' | 'tools' | 'export'>('sign');
  const [toolsFilterQuery, setToolsFilterQuery] = useState<string>('');
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [compareModalOpen, setCompareModalOpen] = useState<boolean>(false);
  const [enterpriseModalOpen, setEnterpriseModalOpen] = useState<boolean>(false);
  const [enterpriseTab, setEnterpriseTab] = useState<EnterpriseTab>('crypto-seal');
  const [smartStudioOpen, setSmartStudioOpen] = useState<boolean>(false);
  const [smartStudioTab, setSmartStudioTab] = useState<SmartStudioTab>('tables');
  const [voiceReaderOpen, setVoiceReaderOpen] = useState<boolean>(false);
  const [bugReportOpen, setBugReportOpen] = useState<boolean>(false);
  const [qrBridgeOpen, setQrBridgeOpen] = useState<boolean>(false);
  const [lanTransferOpen, setLanTransferOpen] = useState<boolean>(false);
  // The wireless QR bridge runs a LAN server in the desktop app: hide it everywhere else
  // (Android, iOS, browser extension), where it cannot start.
  const hasQrBridge = typeof window !== 'undefined' && Boolean(window.kaonaDesktop?.startQrBridge);
  const hasLanTransfer = typeof window !== 'undefined' && Boolean(window.kaonaDesktop?.lan);
  const [batchStudioOpen, setBatchStudioOpen] = useState<boolean>(false);
  const [aiAuditOpen, setAiAuditOpen] = useState<boolean>(false);
  const [officeExportOpen, setOfficeExportOpen] = useState<boolean>(false);
  const [presentationDecorOpen, setPresentationDecorOpen] = useState<boolean>(false);
  const [autoParapheurOpen, setAutoParapheurOpen] = useState<boolean>(false);
  const [formsSignersOpen, setFormsSignersOpen] = useState<boolean>(false);
  const [formsSignersTab, setFormsSignersTab] = useState<
    'acroform' | 'multi-signer' | 'consolidate'
  >('acroform');
  const [presentationStageOpen, setPresentationStageOpen] = useState<boolean>(false);
  const [presExportOpen, setPresExportOpen] = useState<boolean>(false);
  const [presExportTab, setPresExportTab] = useState<'pptx' | 'video'>('pptx');
  const [templateGalleryOpen, setTemplateGalleryOpen] = useState<boolean>(false);
  const [autoRedactOpen, setAutoRedactOpen] = useState<boolean>(false);
  const [printModalOpen, setPrintModalOpen] = useState<boolean>(false);
  const [searchableOcrOpen, setSearchableOcrOpen] = useState<boolean>(false);
  const [scannedPageIndices, setScannedPageIndices] = useState<number[]>([]);
  const [scanBannerDismissedForTab, setScanBannerDismissedForTab] = useState<
    Record<string, boolean>
  >({});
  const [pendingEncryptedPdfs, setPendingEncryptedPdfs] = useState<PendingEncryptedPdfRequest[]>([]);
  const pendingEncryptedPdf = pendingEncryptedPdfs[0] ?? null;

  // v2.2.0 Anti-Cockpit Decluttering, Collapsible Sidebars, 2-Page Book Spread, Zen Mode & Context Menu
  const [leftSidebarCollapsed, setLeftSidebarCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 : false
  );
  const [rightSidebarCollapsed, setRightSidebarCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1100 : false
  );
  const [proStudiosMenuOpen, setProStudiosMenuOpen] = useState<boolean>(false);
  const [toolbarCategory, setToolbarCategory] = useState<
    'read' | 'annotate' | 'sign' | 'edit'
  >('read');
  const [spreadTwoPageMode, setSpreadTwoPageMode] = useState<boolean>(false);
  const [coverPageSolo, setCoverPageSolo] = useState<boolean>(true);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [notesOnlyUnresolved, setNotesOnlyUnresolved] = useState<boolean>(false);

  // v2.3.0: Anti-Usurpation Studio, Invoice Accounting, Split View, Pinned Snippets, Visual Cover Library & Mobile Touch Reader
  const [antiUsurpationOpen, setAntiUsurpationOpen] = useState<boolean>(false);
  const [invoiceAccountingOpen, setInvoiceAccountingOpen] = useState<boolean>(false);
  const [mediaCompressorOpen, setMediaCompressorOpen] = useState<boolean>(false);
  // Phone home: floating tab bar (Home · Tools · Explore · Compress · Settings) and its two sheets
  const [mobileHomeTab, setMobileHomeTab] = useState<MobileHomeTab>('home');
  const [photoLocationOpen, setPhotoLocationOpen] = useState<boolean>(false);
  const [fileHashSheet, setFileHashSheet] = useState<{ initial: { bytes: Uint8Array; name: string } | null } | null>(null);
  const nativeMediaToolsAvailable = useMemo(() => hasNativeMediaTools(), []);
  // Native document scanner (iOS VisionKit / Android ML Kit): usable only on a phone that supports it
  const [documentScannerUsable, setDocumentScannerUsable] = useState<boolean>(false);
  const [scanFx, setScanFx] = useState<{ pages: ScannedPage[]; truncated: boolean } | null>(null);
  const [scanSession, setScanSession] = useState<{ pages: ScannedPage[]; truncated: boolean } | null>(null);
  const [splitViewOpen, setSplitViewOpen] = useState<boolean>(false);
  const [pinnedSnippets, setPinnedSnippets] = useState<PinnedSnippetItem[]>([]);
  const [libraryEntries, setLibraryEntries] = useState<VisualLibraryEntry[]>([]);
  const [activeLibraryEntryId, setActiveLibraryEntryId] = useState<string>('');
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  // The phone tab bar and its tabs only while no document is open (the reader dock takes over then)
  const mobileTabsShown = isMobileViewport && pages.length === 0;
  // Phone library: multiple selection (null when not selecting) and its sheets
  const [librarySelection, setLibrarySelection] = useState<Set<string> | null>(null);
  const [librarySheet, setLibrarySheet] = useState<'move' | 'delete' | null>(null);
  const [mobileTabLayer, setMobileTabLayer] = useState<HTMLDivElement | null>(null);
  // Phone tabs share one scroller: each tab starts at the top, and the held header shows its glass
  // once the page has scrolled under it
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const [mobileScrolled, setMobileScrolled] = useState(false);
  useEffect(() => {
    setLibrarySelection(null);
    setLibrarySheet(null);
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = 0;
    setMobileScrolled(false);
  }, [mobileHomeTab, mobileTabsShown]);
  const touchSwipeStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    startScrollLeft: number;
    maxScrollLeft: number;
  } | null>(null);
  const pinchZoomRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const [mobileSheet, setMobileSheet] = useState<
    'read' | 'annotate' | 'sign' | 'tools' | null
  >(null);
  // Swipe back from the screen edge on the phone: selection mode, its sheets and the reader's sheets
  // register here, the explorer and the modals on their own
  useEffect(() => (isMobileViewport ? installEdgeSwipeBack() : undefined), [isMobileViewport]);
  useBackHandler(Boolean(librarySelection), () => setLibrarySelection(null));
  useBackHandler(Boolean(librarySheet), () => setLibrarySheet(null));
  useBackHandler(Boolean(mobileSheet), () => setMobileSheet(null));
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    kind: 'thumbnail' | 'canvas';
    pageIdx: number;
    normX?: number;
    normY?: number;
  } | null>(null);

  // Desktop File Lifecycle, Dirty Tracking, Unsaved Guard & Session Recovery
  const [activeOriginFilePath, setActiveOriginFilePath] = useState<string | undefined>(undefined);
  const [activeTabIsDirty, setActiveTabIsDirty] = useState<boolean>(false);
  // Par onglet : ce que son fichier a de caviardé, pour ne pas le découvrir en le réécrivant.
  const writtenFilesRef = useRef(new Map<string, WrittenFile>());
  // Par onglet : la copie caviardée écrite en dernier, que la session garde à la place du document ouvert.
  const writtenCopiesRef = useRef(new Map<string, WrittenCopy>());
  const [writtenCount, setWrittenCount] = useState(0);
  const [questionOpen, setQuestionOpen] = useState(false);
  const [unsavedPrompt, setUnsavedPrompt] = useState<
    | { kind: 'close-tab'; tabId: string; title: string }
    | { kind: 'close-window'; dirtyCount: number; quit?: boolean }
    | null
  >(null);
  const [savedSessionPayload, setSavedSessionPayload] = useState<PersistedWorkspaceSession | null>(
    null
  );
  const lastHoverNormRef = useRef<{ x: number; y: number }>({ x: 0.48, y: 0.48 });
  const copiedAnnotationRef = useRef<{ ann: PageAnnotation; copiedAt: number } | null>(null);

  // Multi-Tab Workspace State
  const [activeStudioModule, setActiveStudioModule] = useState<string>('develop');
  // Desktop Library: file explorer ("files", the default) or the tools home ("tools").
  const hasDesktopLibrary = Boolean(window.kaonaDesktop?.library);
  // Desktop window shell (three islands, foldable sidebar, details panel): every platform except
  // the native iOS / Android apps, which keep their own layout.
  const desktopShell = !Capacitor.isNativePlatform();
  // On a computer: the sidebar and one page at a time, tools included. Narrow windows keep the phone layout.
  const deskLayout = desktopShell && !isMobileViewport;
  const [deskPage, setDeskPage] = useState<DeskBasePage>('home');
  const [deskToolHost, setDeskToolHost] = useState<HTMLDivElement | null>(null);
  const [deskToolId, setDeskToolId] = useState<string | null>(null);
  const [deskFolder, setDeskFolder] = useState<string | null>(null);
  const [deskFiles, setDeskFiles] = useState<FileToolRequest | null>(null);
  const [deskHanded, setDeskHanded] = useState<(FilesRequest & { page: DeskBasePage }) | null>(null);
  const [deskStart, setDeskStart] = useState('');
  const [deskConvert, setDeskConvert] = useState<{ paths: string[]; nonce: number }>({ paths: [], nonce: 0 });
  const [libraryNonce, setLibraryNonce] = useState(0);
  const [sendTab, setSendTab] = useState<SendTab>('near');
  const [deskPins, setDeskPins] = useState(readPins);
  const [narrowDesk, setNarrowDesk] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1040);
  useEffect(() => {
    const onSize = () => setNarrowDesk(window.innerWidth < 1040);
    window.addEventListener('resize', onSize);
    return () => window.removeEventListener('resize', onSize);
  }, []);
  /** Tool waiting for the document that the file picker will open. */
  const pendingDeskTool = useRef<string | null>(null);
  const windowControlsStyle = useMemo(() => resolveWindowControlsStyle(), []);
  const [deskSide, setDeskSide] = useState<{ width: number; rail: boolean }>({ width: 256, rail: false });
  // The Windows window is transparent and rounded by the page; square again once maximized.
  const roundWindow =
    desktopShell && Boolean(window.kaonaDesktop?.isDesktop) && /Windows/i.test(navigator.userAgent) && !winState.isMaximized && !winState.isFullScreen;
  useEffect(() => {
    const el = document.documentElement;
    if (roundWindow) el.setAttribute('data-round', '1');
    else el.removeAttribute('data-round');
    return () => el.removeAttribute('data-round');
  }, [roundWindow]);
  const [selectedRecentId, setSelectedRecentId] = useState<string | null>(null);
  useTooltipLayer(desktopShell);
  const [libraryPane, setLibraryPane] = useState<'files' | 'tools'>(() => {
    try {
      return localStorage.getItem('kaona:library:pane') === 'tools' ? 'tools' : 'files';
    } catch {
      return 'files';
    }
  });
  const openDeskPageRef = useRef<(page: DeskBasePage) => void>(() => {});
  const selectLibraryPane = useCallback((pane: 'files' | 'tools') => {
    if (deskLayout) {
      openDeskPageRef.current(pane === 'files' ? 'files' : 'home');
      return;
    }
    setLibraryPane(pane);
    try {
      localStorage.setItem('kaona:library:pane', pane);
    } catch {
      // Preference only.
    }
  }, [deskLayout]);
  // Clean-up entries of the command palette and of the Tools page.
  const launchCleanup = useCallback((action: 'disk' | 'duplicates' | 'free') => openDeskPageRef.current(action === 'duplicates' ? 'dup' : action), []);
  const [tabs, setTabs] = useState<WorkspaceTabItem[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [recentDocs, setRecentDocs] = useState<RecentDocumentEntry[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_DOCS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  // Hand Pan & External Drag Tracking
  const [isSpacePanning, setIsSpacePanning] = useState<boolean>(false);
  const [isPanningDrag, setIsPanningDrag] = useState<boolean>(false);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const externalDragDepthRef = useRef<number>(0);
  const lastNudgeUndoAtRef = useRef<number>(0);

  // Left Sidebar Optional Mode: Pages (Thumbnails) vs Sommaire (Bookmarks/Chapters) vs Notes (Review Thread)
  const [leftSidebarMode, setLeftSidebarMode] = useState<
    'pages' | 'bookmarks' | 'notes'
  >('pages');
  const [bookmarks, setBookmarks] = useState<PdfBookmarkItem[]>([]);
  const [customBookmarks, setCustomBookmarks] = useState<PdfBookmarkItem[]>([]);

  // Reading Comfort / Page & Markdown Visual Theme (8 Themes: Clair, Ivoire chaud, Sombre, Violet, OLED, Émeraude, Océan, Rose)
  const [readingComfortMode, setReadingComfortMode] =
    useState<ReadingComfortMode>('normal');
  const [themeMenuOpen, setThemeMenuOpen] = useState<boolean>(false);

  // Markdown (.md) Live Source State & Apple Keynote / PPTX Deck State
  const [markdownSource, setMarkdownSource] = useState<MarkdownSourceState | null>(null);
  const [presentationDeck, setPresentationDeck] = useState<PresentationDeckState | null>(null);
  const [mdLiveEditorOpen, setMdLiveEditorOpen] = useState<boolean>(false);

  // Continuous Vertical Multi-Page Scroll (Default: true — automatically switches active page on scroll!)
  const [continuousScrollMode, setContinuousScrollMode] = useState<boolean>(true);
  const mainViewportRef = useRef<HTMLElement | null>(null);
  const pageContainerRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const isProgrammaticScrollRef = useRef<boolean>(false);
  const lastWheelPageTurnRef = useRef<number>(0);

  // Full-Text Search (Ctrl+F) & RGPD Batch Caviardage / Highlight
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchMatches, setSearchMatches] = useState<SearchMatchItem[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState<number>(0);

  // Official Signature Verifier (PAdES / eIDAS / SHA-256) & Interactive Form Fields (AcroForm)
  const [signatureVerification, setSignatureVerification] =
    useState<DocumentSignatureVerification | null>(null);
  const [formFields, setFormFields] = useState<PdfFormFieldItem[]>([]);

  // Cryptographic Sealing & Audit Proof Certificate Config
  const [sealSettings, setSealSettings] = useState<Omit<CryptoSealConfig, 'reason'> & { reason: string | null }>({
    enabled: false,
    signerFullName: '',
    signerEmail: '',
    signerOrganization: '',
    reason: null,
    location: '',
    appendAuditCertificatePage: true,
    placeVisualSealBadgeOnLastPage: true,
  });
  // The suggested wording follows the interface language until the user writes their own
  const sealReason = mentionString(language, 'approved');
  const cryptoSeal = useMemo<CryptoSealConfig>(
    () => ({ ...sealSettings, reason: sealSettings.reason ?? sealReason }),
    [sealSettings, sealReason]
  );
  const setCryptoSeal = useCallback(
    (next: CryptoSealConfig) => setSealSettings({ ...next, reason: next.reason === sealReason ? null : next.reason }),
    [sealReason]
  );

  // Optional Customizable Legal Header / Footer & Bates Numbering
  const [legalBates, setLegalBates] = useState<LegalHeaderFooterConfig>({
    enabled: false,
    headerLeft: '{title}',
    headerCenter: 'CONFIDENTIEL',
    headerRight: '{date}',
    footerLeft: `Certifié ${APP_NAME}`,
    footerCenter: '{bates}',
    footerRight: 'Page {page} sur {total}',
    batesEnabled: false,
    batesPrefix: 'PIÈCE N°',
    batesStartNumber: 1,
    batesDigits: 4,
    fontSize: 8.5,
    color: '#334155',
    showSeparatorLine: true,
  });

  // Magic Wand (Baguette Magique) live enhancement state
  const [magic, setMagic] = useState<MagicEnhancementConfig>({
    enabled: false,
    preset: 'auto',
    brightness: 0,
    contrast: 0,
    saturation: 0,
    whitenPaper: true,
    ultraReadableBw: false,
  });

  // v1.5 Precision Tools: Circular HD Magnifier, Smart Auto-Snap Highlighter (Permanent vs Temporary) & Font/Color Eyedropper
  const [magnifierEnabled, setMagnifierEnabled] = useState<boolean>(false);
  const [magnifierZoom, setMagnifierZoom] = useState<number>(3.2);
  const [highlightAutoSnap, setHighlightAutoSnap] = useState<boolean>(true);
  const [highlightIsTemporary, setHighlightIsTemporary] = useState<boolean>(false);
  const [highlightColor, setHighlightColor] = useState<string>('#facc15');
  const [inspectedSamples, setInspectedSamples] = useState<
    InspectedColorAndFontSample[]
  >([]);

  // v1.6 Tools: Magic Chameleon Eraser & Visual Paragraph Translator ("Sur Place")
  const [magicEraserMode, setMagicEraserMode] =
    useState<MagicEraserMode>('chameleon-grain');
  const [translateSourceLang, setTranslateSourceLang] = useState<string>('auto');
  const [translateTargetLang, setTranslateTargetLang] =
    useState<TranslationLanguageCode>('fr');
  const [translateDisplayMode, setTranslateDisplayMode] = useState<
    'in-place' | 'bilingual-card'
  >('in-place');
  const [translateIsTemporary, setTranslateIsTemporary] =
    useState<boolean>(false);
  const [isTranslatingFullPage, setIsTranslatingFullPage] =
    useState<boolean>(false);

  // Update Checker & Auto-Update state
  const [autoUpdate, setAutoUpdate] = useState<boolean>(true);
  const [launchAtStartup, setLaunchAtStartup] = useState<boolean>(false);
  const [appVersion, setAppVersion] = useState<string>(
    () => getExtensionManifestVersion() || __KAONA_APP_VERSION__
  );
  // Microsoft Store (MSIX) build: updates come from the Store, not from kaona-api
  const [isWindowsStore, setIsWindowsStore] = useState(false);
  const [updateCheckResult, setUpdateCheckResult] = useState<UpdateCheckResult | null>(null);
  // Kit 1.2.0 pill on the desktop studio tab bar (Library / open documents)
  const studioTabsRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const host = studioTabsRef.current;
    if (!host) return;
    placePill(host, host.querySelector('[aria-current="page"]'));
    const onResize = () => placePill(host, host.querySelector('[aria-current="page"]'), true);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [activeStudioModule, activeTabId, tabs.length]);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState<boolean>(false);
  const [isInstallingUpdate, setIsInstallingUpdate] = useState<boolean>(false);
  const [updateProgressPercent, setUpdateProgressPercent] = useState<number | null>(null);

  // Browser Extension / Web PDF Interception State (Chrome, Brave, Edge, Vivaldi)
  const [activeBrowserSourceUrl, setActiveBrowserSourceUrl] = useState<string | null>(null);
  const [browserSourceMenuOpen, setBrowserSourceMenuOpen] = useState<boolean>(false);
  const [extensionLoadingUrl, setExtensionLoadingUrl] = useState<string | null>(null);
  const languageRef = useRef(language);
  languageRef.current = language;
  const [extensionLoadError, setExtensionLoadError] = useState<FetchedExtensionError | null>(null);
  const [isHandoffToDesktopBusy, setIsHandoffToDesktopBusy] = useState<boolean>(false);
  const lastLoadedExtensionUrlRef = useRef<string>('');

  // Watermark & Metadata
  const [watermark, setWatermark] = useState<WatermarkConfig>({
    enabled: false,
    text: `CONFIDENTIEL — ${APP_NAME_CAPS}`,
    opacity: 0.18,
    fontSize: 48,
    color: '#64748b',
    angle: 38,
    position: 'diagonal',
  });

  const [metadata, setMetadata] = useState<DocumentMetadata>({
    title: noticeString(language, 'signedDocument'),
    author: '',
    subject: '',
    keywords: `${APP_NAME}, ${noticeString(language, 'signedKeyword')}`,
    creator: APP_NAME,
    producer: `${APP_NAME} Engine`,
  });

  // External file Drag & Drop overlay state
  const [isDraggingExternalFiles, setIsDraggingExternalFiles] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const openFileInputRef = useRef<HTMLInputElement | null>(null);
  const openNewTabInputRef = useRef<HTMLInputElement | null>(null);
  const mergeFileInputRef = useRef<HTMLInputElement | null>(null);
  const insertImageInputRef = useRef<HTMLInputElement | null>(null);
  const presentationFileInputRef = useRef<HTMLInputElement | null>(null);

  // Wire Kaona Kit global sound listeners (click + mouse-only hover on menus/lists). They start after
  // the user's first press or key: before it, the browser refuses audio anyway, and a hover sound would
  // only leave an "AudioContext was not allowed to start" warning in the console.
  useEffect(() => {
    let stop: (() => void) | null = null;
    const start = () => {
      if (stop) return;
      window.removeEventListener('pointerdown', start, true);
      window.removeEventListener('keydown', start, true);
      stop = setupKaonaSoundListeners(document);
    };
    if (navigator.userActivation?.hasBeenActive) start();
    else {
      window.addEventListener('pointerdown', start, true);
      window.addEventListener('keydown', start, true);
    }
    return () => {
      window.removeEventListener('pointerdown', start, true);
      window.removeEventListener('keydown', start, true);
      stop?.();
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    const lower = msg.toLowerCase();
    const sound =
      /erreur|error|impossible|échec|refus|annulé|invalide/.test(lower)
        ? 'error'
        : /copié|copied/.test(lower)
        ? 'copy'
        : /terminé|enregistré|exporté|signé|compressé|transmise/.test(lower)
        ? 'done'
        : 'notify';
    showKaonaToast({
      title: APP_NAME,
      text: msg,
      timeout: 3600,
      sound,
    });
  }, []);

  /** Message d'échec d'une écriture : un PDF protégé dit pourquoi rien n'a été écrit. */
  const failureText = useCallback(
    (err: unknown, fallback: string) =>
      refusalText(err, language) ?? fallback,
    [language]
  );
  const protectedNotice = useCallback(
    (docs: LoadedSourceDoc[]) => {
      const doc = docs.find((d) => d.isProtected);
      return doc ? safetyString(language, 'protectedOpen', { name: doc.name }) : null;
    },
    [language]
  );
  // Les exports sans « catch » : le refus doit quand même se voir.
  useEffect(() => {
    const onRejection = (e: PromiseRejectionEvent) => {
      const text = refusalText(e.reason, language);
      if (text) showToast(text);
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, [language, showToast]);

  // Apply Kaolu appearance tokens (solid or TPDF-dithered ambient backdrop, custom colors, surface blur)
  useEffect(() => {
    const tokens = applyAppearanceToDocument(theme, appearancePrefs);
    if (appearancePrefs.backgroundMode === 'solid') {
      setAmbientDataUrl(null);
    } else {
      setAmbientDataUrl(
        renderSmoothAmbientBackdropDataUrl(
          tokens,
          appearancePrefs.glowIntensity,
          isMobileViewport
        )
      );
    }
  }, [theme, appearancePrefs, isMobileViewport]);

  // Sync window state with Electron frameless window, platform locale & update progress listener
  useEffect(() => {
    if (!window.kaonaDesktop) return;
    window.kaonaDesktop.getWindowState().then(setWinState).catch(() => {});
    window.kaonaDesktop
      .getAutoLaunch?.()
      .then((res) => {
        if (res && typeof res.enabled === 'boolean') {
          setLaunchAtStartup(res.enabled);
        }
      })
      .catch(() => {});
    window.kaonaDesktop
      .getPlatformInfo()
      .then((info) => {
        if (info?.version) setAppVersion(info.version);
        if (info?.windowsStore) setIsWindowsStore(true);
        updatePlatformLocaleHints({
          installerLanguage: info?.installerLanguage ?? null,
          systemLocale: info?.systemLocale ?? null,
          preferredLanguages: info?.preferredLanguages ?? null,
        });
      })
      .catch(() => {});
    const unsubWin = window.kaonaDesktop.onWindowStateChange((st) => {
      setWinState(st);
      document.body.classList.toggle('is-unfocused', !st.isFocused);
    });
    const unsubUpd = window.kaonaDesktop.onUpdateProgress
      ? window.kaonaDesktop.onUpdateProgress((info) => {
          if (typeof info.percent === 'number') {
            setUpdateProgressPercent(info.percent);
          } else if (
            typeof info.received === 'number' &&
            typeof info.total === 'number' &&
            info.total > 0
          ) {
            setUpdateProgressPercent(
              Math.min(100, Math.round((info.received / info.total) * 100))
            );
          }
        })
      : () => {};
    return () => {
      unsubWin();
      unsubUpd();
    };
  }, [updatePlatformLocaleHints]);

  // Tray / menu bar: "Settings" opens the app settings; the menu follows the window's language.
  useEffect(() => {
    const off = window.kaonaDesktop?.onOpenSettings?.(() => {
      setSettingsInitialSection('app');
      setSettingsModalOpen(true);
    });
    return () => off?.();
  }, []);

  useEffect(() => {
    window.kaonaDesktop?.setUiLocale?.(language)?.catch(() => {});
  }, [language]);

  const handleCheckUpdateNow = useCallback(
    async (silent = false) => {
      setIsCheckingUpdate(true);
      try {
        let res: UpdateCheckResult;
        if (window.kaonaDesktop?.checkUpdate) {
          res = await window.kaonaDesktop.checkUpdate();
          // Network error or unpublished route: never shown as "up to date"
          if (res.offlineOrUnpublished && !res.available) {
            res = { ...res, error: res.message || 'offline' };
          }
        } else {
          // Browser fallback against Kaolu Update API
          if (!SERVICES.api) throw new Error('service not configured');
          const r = await fetch(
            `${SERVICES.api}/v1/updates/pdf/windows/x86_64/${encodeURIComponent(appVersion)}`
          );
          if (r.status === 204) {
            res = { available: false, currentVersion: appVersion };
          } else if (!r.ok) {
            throw new Error(`HTTP ${r.status}`);
          } else {
            const data = await r.json();
            res = {
              available: Boolean(data?.version && compareVersions(String(data.version), appVersion) > 0),
              currentVersion: appVersion,
              version: data?.version,
              notes: data?.notes,
              pubDate: data?.pub_date,
              url: data?.url,
            };
          }
        }
        setUpdateCheckResult(res);
        if (!silent) {
          if (res.available && res.version) {
            showToast(t('settings.updateAvailable', { version: res.version }));
          } else if (res.error) {
            showToast(t('settings.updateCheckFailed'));
          } else {
            showToast(`${t('settings.upToDate')} · v${res.currentVersion || appVersion}`);
          }
        }
      } catch (err) {
        setUpdateCheckResult({
          available: false,
          currentVersion: appVersion,
          error: err instanceof Error ? err.message : 'offline',
        });
        if (!silent) {
          showToast(t('settings.updateCheckFailed'));
        }
      } finally {
        setIsCheckingUpdate(false);
      }
    },
    [appVersion, showToast, t]
  );

  const handleInstallUpdateNow = useCallback(async () => {
    if (!updateCheckResult?.url) return;
    if (!window.kaonaDesktop?.installUpdate) {
      window.open(updateCheckResult.url, '_blank');
      return;
    }
    setIsInstallingUpdate(true);
    setUpdateProgressPercent(5);
    try {
      const res = await window.kaonaDesktop.installUpdate({
        url: updateCheckResult.url,
        version: updateCheckResult.version,
      });
      if (!res.ok) {
        showToast(res.error ? noticeString(language, 'updateError', { reason: res.error }) : noticeString(language, 'updateErrorUnknown'));
        setIsInstallingUpdate(false);
      }
    } catch {
      showToast(noticeString(language, 'downloadError'));
      setIsInstallingUpdate(false);
    }
  }, [updateCheckResult, showToast, language]);

  // Load saved app & export settings
  useEffect(() => {
    async function initSettings() {
      let saved: Record<string, unknown> | null = null;
      if (window.kaonaDesktop) {
        saved = await window.kaonaDesktop.loadSettings();
      }
      if (!saved) {
        try {
          const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
          if (raw) saved = JSON.parse(raw);
        } catch {
          // ignore
        }
      }
      // iOS and Android get updates from their stores: never call the desktop update service there.
      let shouldAutoCheck = Boolean(window.kaonaDesktop?.isDesktop);
      if (saved) {
        if (typeof saved.theme === 'string') setTheme(saved.theme as KaonaThemeId);
        if (saved.appearancePrefs && typeof saved.appearancePrefs === 'object') {
          setAppearancePrefs((prev) => ({
            ...prev,
            ...(saved!.appearancePrefs as Partial<AppearancePreferences>),
          }));
        }
        if (typeof saved.lightBackdrop === 'boolean') setLightBackdrop(saved.lightBackdrop);
        if (typeof saved.autoUpdate === 'boolean') {
          setAutoUpdate(saved.autoUpdate);
          shouldAutoCheck = shouldAutoCheck && saved.autoUpdate;
        }
        if (saved.exportSettings && typeof saved.exportSettings === 'object') {
          // Strip userPassword and passwordProtected to neutralize any previously saved cleartext password
          const { userPassword: _u, passwordProtected: _p, ...cleanExport } =
            saved.exportSettings as Partial<ExportSettings>;
          setExportSettings((prev) => ({
            ...prev,
            ...cleanExport,
            passwordProtected: false,
            userPassword: '',
          }));
        }
      }
      // The automatic check waits for the app to finish opening
      if (shouldAutoCheck && !cancelled) {
        cancelAutoCheck = afterStartup(() => handleCheckUpdateNow(true), UPDATE_CHECK_AFTER_MS);
      }
    }
    let cancelled = false;
    let cancelAutoCheck: (() => void) | null = null;
    initSettings();
    return () => {
      cancelled = true;
      cancelAutoCheck?.();
    };
  }, [handleCheckUpdateNow]);

  const persistAppSettings = useCallback(
    (patch: {
      theme?: KaonaThemeId;
      appearancePrefs?: AppearancePreferences;
      lightBackdrop?: boolean;
      autoUpdate?: boolean;
      exportSettings?: ExportSettings;
    }) => {
      // Strip userPassword and passwordProtected before saving so export passwords never touch disk or localStorage
      let cleanExportSettings = patch.exportSettings ?? exportSettings;
      if (cleanExportSettings) {
        const { userPassword: _u, passwordProtected: _p, ...rest } = cleanExportSettings;
        cleanExportSettings = {
          ...rest,
          passwordProtected: false,
          userPassword: '',
        } as ExportSettings;
      }

      const payload = {
        theme: patch.theme ?? theme,
        appearancePrefs: patch.appearancePrefs ?? appearancePrefs,
        lightBackdrop: patch.lightBackdrop ?? lightBackdrop,
        autoUpdate: patch.autoUpdate ?? autoUpdate,
        exportSettings: cleanExportSettings,
      };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // ignore
      }
      if (window.kaonaDesktop) {
        window.kaonaDesktop.saveSettings(payload).catch(() => {});
      }
    },
    [theme, appearancePrefs, lightBackdrop, autoUpdate, exportSettings]
  );

  const handleUpdateAppearancePrefs = useCallback(
    (patch: Partial<AppearancePreferences>) => {
      setAppearancePrefs((prev) => {
        const next = { ...prev, ...patch };
        persistAppSettings({ appearancePrefs: next });
        return next;
      });
    },
    [persistAppSettings]
  );

  const handleResetAppearance = useCallback(() => {
    setTheme('glass');
    setAppearancePrefs(DEFAULT_APPEARANCE_PREFS);
    persistAppSettings({ theme: 'glass', appearancePrefs: DEFAULT_APPEARANCE_PREFS });
    showToast(t('settings.bgMode.solid'));
  }, [persistAppSettings, showToast, t]);

  // Push snapshot to Undo history & mark active tab dirty
  const pushUndo = useCallback(() => {
    setActiveTabIsDirty(true);
    setUndoStack((prev) => [
      ...prev.slice(-29),
      {
        pages: pages.map((p) => ({ ...p })),
        annotations: annotations.map((a) => ({ ...a })),
        activePageIndex,
      },
    ]);
    setRedoStack([]);
  }, [pages, annotations, activePageIndex]);

  // Le dernier état connu : un geste qui attend un calcul part toujours de lui.
  const shownRef = useRef({ pages, annotations });
  shownRef.current = { pages, annotations };

  /** Change l'affichage des pages : zones et annotations suivent. */
  const changeShownPages = useCallback(
    (change: (page: PageDescriptor, index: number) => PageDescriptor) => {
      pushUndo();
      const next = changePages(shownRef.current, change);
      shownRef.current = next;
      setPages(next.pages);
      setAnnotations(next.annotations);
    },
    [pushUndo]
  );

  // Chaque zone posée ou déplacée est rattachée à l'endroit de la page qu'elle couvre.
  useEffect(() => {
    const anchored = anchorRedactions(annotations, pages);
    if (anchored !== annotations) {
      setAnnotations(anchored);
      return;
    }
    // Le relevé attend la fin du geste : une zone que l'on étire change à chaque mouvement.
    const timer = window.setTimeout(() => {
      rememberCoveredText({ sourceDocs, pages, annotations }).catch(() => {});
    }, 300);
    return () => window.clearTimeout(timer);
  }, [annotations, pages, sourceDocs]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setRedoStack((prev) => [
      ...prev,
      {
        pages: pages.map((p) => ({ ...p })),
        annotations: annotations.map((a) => ({ ...a })),
        activePageIndex,
      },
    ]);
    setUndoStack((prev) => prev.slice(0, -1));
    setPages(last.pages);
    setAnnotations(last.annotations);
    setActivePageIndex(Math.min(last.activePageIndex, Math.max(0, last.pages.length - 1)));
    setSelectedAnnotationId(null);
    showToast(tx`Action annulée`);
  }, [undoStack, pages, annotations, activePageIndex, showToast]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((prev) => [
      ...prev,
      {
        pages: pages.map((p) => ({ ...p })),
        annotations: annotations.map((a) => ({ ...a })),
        activePageIndex,
      },
    ]);
    setRedoStack((prev) => prev.slice(0, -1));
    setPages(next.pages);
    setAnnotations(next.annotations);
    setActivePageIndex(Math.min(next.activePageIndex, Math.max(0, next.pages.length - 1)));
    setSelectedAnnotationId(null);
    showToast(tx`Action rétablie`);
  }, [redoStack, pages, annotations, activePageIndex, showToast]);

  // Load Signature Vault on startup
  useEffect(() => {
    let mounted = true;
    async function initVault() {
      let loaded: SignatureItem[] | null = null;
      if (window.kaonaDesktop) {
        const stored = await window.kaonaDesktop.loadVault();
        if (stored && !Array.isArray(stored)) {
          // Ni reprise d'une ancienne copie, ni effacement : on ne touche à rien.
          showToast(safetyString(language, 'vaultUnreadable', { path: stored.path }));
          return;
        }
        loaded = stored;
      }
      if (!loaded || loaded.length === 0) {
        try {
          const raw = localStorage.getItem(VAULT_STORAGE_KEY);
          if (raw) loaded = JSON.parse(raw);
        } catch {
          // ignore
        }
        // Desktop: move a legacy plaintext vault into the encrypted file
        if (window.kaonaDesktop && loaded && loaded.length > 0) {
          await window.kaonaDesktop.saveVault(loaded).catch(() => {});
        }
      }
      if (window.kaonaDesktop) {
        // On desktop the vault only lives in the safeStorage-encrypted file
        try {
          localStorage.removeItem(VAULT_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
      if (loaded && loaded.length > 0) {
        if (mounted) {
          setVault(loaded);
          setPendingSignature(loaded[0]);
        }
      }
    }
    initVault();
    return () => {
      mounted = false;
    };
  }, []);

  const persistVault = useCallback((nextVault: SignatureItem[]) => {
    setVault(nextVault);
    if (window.kaonaDesktop) {
      // Encrypted file only, no plaintext copy in localStorage
      const notSaved = () => showToast(safetyString(language, 'vaultNotSaved'));
      window.kaonaDesktop.saveVault(nextVault).then((res) => { if (!res.ok) notSaved(); }, notSaved);
      return;
    }
    try {
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(nextVault));
    } catch {
      // ignore
    }
  }, [language, showToast]);

  const navigateToPage = useCallback(
    (targetIdx: number, smooth = true) => {
      const clamped = Math.max(0, Math.min(pages.length - 1, targetIdx));
      setActivePageIndex(clamped);
      setSelectedAnnotationId(null);

      if (continuousScrollMode && pages.length > 1) {
        const el = pageContainerRefs.current.get(clamped);
        if (el) {
          isProgrammaticScrollRef.current = true;
          el.scrollIntoView({
            behavior: smooth ? 'smooth' : 'auto',
            block: 'start',
          });
          window.setTimeout(() => {
            isProgrammaticScrollRef.current = false;
          }, 420);
        }
      } else if (mainViewportRef.current) {
        mainViewportRef.current.scrollTop = 0;
      }
    },
    [pages.length, continuousScrollMode]
  );

  /** Page suivante ou précédente, demandée par l'utilisateur : avec le son de la page. */
  const turnToPage = (targetIdx: number) => {
    playKaonaFilesSound('page');
    navigateToPage(targetIdx);
  };

  /** Amène l'occurrence au milieu de l'écran, quel que soit le mode de défilement. */
  const showSearchMatch = useCallback(
    (match: SearchMatchItem) => {
      navigateToPage(match.pageIndex, false);
      window.setTimeout(() => {
        const view = mainViewportRef.current;
        const page = pageContainerRefs.current.get(match.pageIndex);
        if (!view || !page) return;
        const pageBox = page.getBoundingClientRect();
        const middle = pageBox.top + (match.y + match.height / 2) * pageBox.height;
        const viewBox = view.getBoundingClientRect();
        view.scrollTop += middle - (viewBox.top + viewBox.height / 2);
      }, 60);
    },
    [navigateToPage]
  );

  /** Milieu, en hauteur, de la partie visible de la page active (0 à 1). */
  const visibleMiddleOfActivePage = useCallback((): number | null => {
    const view = mainViewportRef.current?.getBoundingClientRect();
    const page = pageContainerRefs.current.get(activePageIndex)?.getBoundingClientRect();
    if (!view || !page || page.height === 0) return null;
    const top = Math.max(view.top, page.top);
    const bottom = Math.min(view.bottom, page.bottom);
    return bottom > top ? ((top + bottom) / 2 - page.top) / page.height : null;
  }, [activePageIndex]);

  /** Un refus dû à une zone caviardée amène à elle, la sélectionne, et rend ses numéros pour le message. */
  useEffect(() => {
    setZoneLocator((zoneId) => {
      const zone = annotations.find((a) => a.id === zoneId);
      const pageIndex = pages.findIndex((p) => p.id === zone?.pageId);
      if (!zone || pageIndex < 0) return null;
      navigateToPage(pageIndex, false);
      setSelectedAnnotationId(zoneId);
      window.setTimeout(() => {
        const view = mainViewportRef.current;
        const sheet = pageContainerRefs.current.get(pageIndex)?.getBoundingClientRect();
        if (!view || !sheet) return;
        const box = view.getBoundingClientRect();
        view.scrollTop += sheet.top + (zone.y + zone.height / 2) * sheet.height - (box.top + box.height / 2);
      }, 60);
      const zones = annotations.filter((a) => a.type === 'redact' && !a.isTemporary && a.pageId === zone.pageId);
      return { page: pageIndex + 1, zone: zones.indexOf(zone) + 1 };
    });
    return () => setZoneLocator(() => null);
  }, [annotations, pages, navigateToPage]);

  const recordRecentDoc = useCallback((entry: Omit<RecentDocumentEntry, 'id' | 'lastOpenedAt'>) => {
    setRecentDocs((prev) => {
      const dedupKey = entry.filePath || entry.name;
      const filtered = prev.filter((r) => (r.filePath || r.name) !== dedupKey);
      const next: RecentDocumentEntry[] = [
        {
          ...entry,
          id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          lastOpenedAt: Date.now(),
        },
        ...filtered,
      ].slice(0, 12);
      try {
        localStorage.setItem(RECENT_DOCS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleForgetRecentDoc = useCallback((id: string) => {
    setRecentDocs((prev) => {
      const next = prev.filter((r) => r.id !== id);
      try {
        localStorage.setItem(RECENT_DOCS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleClearRecentDocs = useCallback(() => {
    setRecentDocs([]);
    try {
      localStorage.removeItem(RECENT_DOCS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleLoadSampleContract = useCallback(async () => {
    clearPdfjsCache();
    const sampleBytes = await generateSampleContractPdf();
    const { sourceDoc, pages: loadedPages, metadata: loadedMeta } = await inspectPdfBytes(
      sampleBytes,
      `Contrat-Cadre-${BRAND_NAME}.pdf`
    );
    const demoTabId = `tab_demo_${Date.now()}`;
    const newTab: WorkspaceTabItem = {
      id: demoTabId,
      title: loadedMeta.title || `Contrat-Cadre-${BRAND_NAME}.pdf`,
      sourceDocs: [sourceDoc],
      pages: loadedPages,
      annotations: [],
      activePageIndex: 0,
      metadata: loadedMeta,
      watermark: {
        enabled: false,
        text: `CONFIDENTIEL — ${APP_NAME_CAPS}`,
        opacity: 0.18,
        fontSize: 48,
        color: '#64748b',
        angle: 38,
        position: 'diagonal',
      },
      undoStack: [],
      redoStack: [],
      markdownSource: null,
      presentationDeck: null,
      customBookmarks: [],
      originFilePath: undefined,
      isDirty: false,
    };
    setSourceDocs([sourceDoc]);
    setPages(loadedPages);
    setAnnotations([]);
    setActivePageIndex(0);
    setSelectedAnnotationId(null);
    setMetadata(loadedMeta);
    setMarkdownSource(null);
    setPresentationDeck(null);
    setCustomBookmarks([]);
    setUndoStack([]);
    setRedoStack([]);
    setActiveOriginFilePath(undefined);
    setActiveTabIsDirty(false);
    setActiveTabId(demoTabId);
    setTabs((prev) => [...prev, newTab]);
  }, []);

  // Keep active tab synced in `tabs` array whenever workspace state changes
  useEffect(() => {
    if (!activeTabId) return;
    setTabs((prev) =>
      prev.map((tabItem) =>
        tabItem.id === activeTabId
          ? {
              ...tabItem,
              title: metadata.title || tabItem.title || 'Document',
              sourceDocs,
              pages,
              annotations,
              activePageIndex,
              metadata,
              watermark,
              undoStack,
              redoStack,
              markdownSource,
              presentationDeck,
              customBookmarks,
              originFilePath: activeOriginFilePath,
              isDirty: activeTabIsDirty,
            }
          : tabItem
      )
    );
  }, [
    activeTabId,
    sourceDocs,
    pages,
    annotations,
    activePageIndex,
    metadata,
    watermark,
    undoStack,
    redoStack,
    markdownSource,
    presentationDeck,
    customBookmarks,
    activeOriginFilePath,
    activeTabIsDirty,
  ]);

  // Load persisted IndexedDB workspace session on startup (1-click crash/session recovery on WelcomeHub)
  useEffect(() => {
    let mounted = true;
    loadWorkspaceSessionFromIndexedDb()
      .then((sess) => {
        if (mounted && sess && Array.isArray(sess.tabs) && sess.tabs.length > 0) {
          setSavedSessionPayload(sess);
        }
      })
      .catch(() => {});
    loadAllVisualLibraryEntries()
      .then((entries) => {
        if (mounted) setLibraryEntries(entries);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Track responsive mobile viewport (< 768px) for iPhone / Android Touch Reader Mode
  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobileViewport(mobile);
      if (mobile) {
        setLeftSidebarCollapsed(true);
        setRightSidebarCollapsed(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Debounced Exact Reading Progress Persistence (EPUB / PDF / CBZ / FB2)
  useEffect(() => {
    if (!activeLibraryEntryId || pages.length === 0) return;
    const timer = window.setTimeout(() => {
      updateLibraryReadingProgress(
        activeLibraryEntryId,
        activePageIndex,
        pages.length,
        readingComfortMode
      )
        .then(() => {
          setLibraryEntries((prev) =>
            prev.map((e) =>
              e.id === activeLibraryEntryId
                ? {
                    ...e,
                    lastPageIndex: activePageIndex,
                    pageCount: pages.length,
                    readingTheme: readingComfortMode,
                    lastOpenedAt: Date.now(),
                  }
                : e
            )
          );
        })
        .catch(() => {});
    }, 550);
    return () => window.clearTimeout(timer);
  }, [activeLibraryEntryId, activePageIndex, pages.length, readingComfortMode]);

  // Debounced background session auto-save in IndexedDB whenever open tabs change
  useEffect(() => {
    if (tabs.length === 0) return;
    // Une copie caviardée vient d'être écrite : la session du disque la prend tout de suite.
    const fresh = tabs.flatMap((tb) => {
      const copy = tb.isDirty ? undefined : writtenCopiesRef.current.get(tb.id);
      return copy && !copy.stored ? [copy] : [];
    });
    const timer = window.setTimeout(() => {
      for (const copy of fresh) copy.stored = true;
      saveWorkspaceSessionToIndexedDb({
        activeTabId,
        savedAt: Date.now(),
        tabs: tabs.map((tb) => ({
          id: tb.id,
          title: tb.title,
          sourceDocs: tb.sourceDocs,
          pages: tb.pages,
          annotations: tb.annotations,
          activePageIndex: tb.activePageIndex,
          metadata: tb.metadata,
          watermark: tb.watermark,
          markdownSource: tb.markdownSource || null,
          presentationDeck: tb.presentationDeck || null,
          customBookmarks: tb.customBookmarks || [],
          originFilePath: tb.originFilePath,
          isDirty: tb.isDirty,
          writtenFile: writtenFilesRef.current.get(tb.id),
          writtenCopy: writtenCopiesRef.current.get(tb.id),
          typedValues: typedValuesOf(tb.sourceDocs),
        })),
      }).catch(() => {});
    }, fresh.length > 0 ? 0 : 1800);
    return () => window.clearTimeout(timer);
  }, [tabs, activeTabId, typedCount, writtenCount]);

  const resumableSessionInfo = useMemo(() => {
    if (!savedSessionPayload || savedSessionPayload.tabs.length === 0 || tabs.length > 0) {
      return null;
    }
    return {
      tabCount: savedSessionPayload.tabs.length,
      savedAt: savedSessionPayload.savedAt,
      hasUnsaved: savedSessionPayload.tabs.some((tb) => Boolean(tb.isDirty)),
      tabTitles: savedSessionPayload.tabs.map((tb) => tb.title || 'Document'),
    };
  }, [savedSessionPayload, tabs.length]);

  const handleResumeSavedSession = useCallback(() => {
    if (!savedSessionPayload || savedSessionPayload.tabs.length === 0) return;
    clearPdfjsCache();
    for (const tb of savedSessionPayload.tabs) {
      restoreTypedValues(tb.typedValues);
      if (tb.writtenFile) writtenFilesRef.current.set(tb.id, tb.writtenFile);
    }
    setTypedCount((n) => n + 1);
    const restoredTabs: WorkspaceTabItem[] = savedSessionPayload.tabs.map((tb) => ({
      ...tb,
      undoStack: [],
      redoStack: [],
    }));
    const activeTarget =
      restoredTabs.find((tb) => tb.id === savedSessionPayload.activeTabId) || restoredTabs[0];
    setTabs(restoredTabs);
    if (activeTarget) {
      setActiveTabId(activeTarget.id);
      setSourceDocs(activeTarget.sourceDocs);
      setPages(activeTarget.pages);
      setAnnotations(activeTarget.annotations);
      setActivePageIndex(activeTarget.activePageIndex);
      setMetadata(activeTarget.metadata);
      setWatermark(activeTarget.watermark);
      setMarkdownSource(activeTarget.markdownSource || null);
      setPresentationDeck(activeTarget.presentationDeck || null);
      setCustomBookmarks(activeTarget.customBookmarks || []);
      setActiveOriginFilePath(activeTarget.originFilePath);
      setActiveTabIsDirty(Boolean(activeTarget.isDirty));
      setUndoStack([]);
      setRedoStack([]);
      setSelectedAnnotationId(null);
    }
    setSavedSessionPayload(null);
    showToast(
      noticeString(language, restoredTabs.length === 1 ? 'sessionRestoredOne' : 'sessionRestoredMany', { count: restoredTabs.length })
    );
  }, [savedSessionPayload, language, showToast]);

  const handleDismissSavedSession = useCallback(() => {
    setSavedSessionPayload(null);
    clearWorkspaceSessionInIndexedDb().catch(() => {});
  }, []);

  // Auto-sync thematic Studio Toolbar mode when activeTool changes (e.g. via keyboard shortcut or modal)
  useEffect(() => {
    if (
      activeTool === 'highlight' ||
      activeTool === 'underline' ||
      activeTool === 'strikethrough' ||
      activeTool === 'sticky-note' ||
      activeTool === 'freehand' ||
      activeTool === 'arrow' ||
      activeTool === 'callout' ||
      activeTool === 'rectangle' ||
      activeTool === 'ellipse' ||
      activeTool === 'translate'
    ) {
      setToolbarCategory('annotate');
    } else if (
      activeTool === 'signature' ||
      activeTool === 'initials' ||
      activeTool === 'date' ||
      activeTool === 'checkmark' ||
      activeTool === 'cross' ||
      activeTool === 'form-field' ||
      activeTool === 'stamp'
    ) {
      setToolbarCategory('sign');
    } else if (
      activeTool === 'edit-pdf-text' ||
      activeTool === 'text' ||
      activeTool === 'whiteout' ||
      activeTool === 'magic-eraser' ||
      activeTool === 'redact' ||
      activeTool === 'blur-card' ||
      activeTool === 'crop' ||
      activeTool === 'measure' ||
      activeTool === 'eyedropper'
    ) {
      setToolbarCategory('edit');
    }
  }, [activeTool]);

  // Close floating Pro Studios popover or Context Menu on window click
  useEffect(() => {
    if (!proStudiosMenuOpen && !contextMenu) return;
    const onGlobalClick = () => {
      setProStudiosMenuOpen(false);
      setContextMenu(null);
    };
    window.addEventListener('click', onGlobalClick);
    return () => window.removeEventListener('click', onGlobalClick);
  }, [proStudiosMenuOpen, contextMenu]);

  // Automatically detect scanned / image-only PDF pages (suggesting 1-click Searchable OCR)
  useEffect(() => {
    let mounted = true;
    if (sourceDocs.length === 0 || pages.length === 0 || markdownSource || presentationDeck) {
      setScannedPageIndices([]);
      return;
    }
    const timer = window.setTimeout(() => {
      detectWorkspaceScannedStatus(sourceDocs, pages)
        .then((res) => {
          if (mounted) {
            setScannedPageIndices(res.isMostlyScanned ? res.scannedPageIndices : []);
          }
        })
        .catch(() => {
          if (mounted) setScannedPageIndices([]);
        });
    }, 320);
    return () => {
      mounted = false;
      window.clearTimeout(timer);
    };
  }, [sourceDocs, pages, markdownSource, presentationDeck]);

  const handleApplySearchableDocs = useCallback(
    (updatedDocs: LoadedSourceDoc[], wordsCount: number, pagesCount: number) => {
      pushUndo();
      clearPdfjsCache();
      setSourceDocs(updatedDocs);
      setScannedPageIndices([]);
      showToast(
        noticeString(language, 'ocrDone', { words: wordsCount.toLocaleString(), pages: pagesCount, shortcut: shortcutLabel('Ctrl+F') })
      );
    },
    [pushUndo, showToast, language]
  );

  // Automatically verify official digital signatures (PAdES / eIDAS / SHA-256), detect AcroForm fields & extract Table of Contents
  useEffect(() => {
    let mounted = true;
    async function inspectEnterpriseFeatures() {
      if (sourceDocs.length === 0 || pages.length === 0) {
        if (mounted) {
          setSignatureVerification(null);
          setFormFields([]);
          setBookmarks([]);
        }
        return;
      }
      try {
        const primaryDoc = sourceDocs[0];
        const { verification, formFields: detectedFields } =
          await verifyPdfDigitalSignaturesAndForms(primaryDoc.bytes, primaryDoc.id);
        if (mounted) {
          setSignatureVerification(verification);
          setFormFields(showTypedValues(detectedFields));
        }
      } catch {
        // ignore
      }
    }
    inspectEnterpriseFeatures();
    return () => {
      mounted = false;
    };
  }, [sourceDocs, pages.length]);

  // Sommaire déduit du texte affiché ; relu quand une zone caviardée cesse de bouger.
  const workspaceRedactions = redactionsKey(annotations);
  useEffect(() => {
    if (sourceDocs.length === 0 || pages.length === 0) return;
    let mounted = true;
    const timer = window.setTimeout(() => {
      extractBookmarksAndTocFromWorkspace(sourceDocs, pages, annotations)
        .then((toc) => {
          if (mounted) setBookmarks([...toc, ...customBookmarks]);
        })
        .catch(() => {});
    }, 180);
    return () => {
      mounted = false;
      window.clearTimeout(timer);
    };
  }, [sourceDocs, pages.length, customBookmarks, workspaceRedactions]);

  const handleSwitchTab = useCallback(
    (targetTabId: string) => {
      setActiveStudioModule('develop');
      if (targetTabId === activeTabId) return;
      const target = tabs.find((tabItem) => tabItem.id === targetTabId);
      if (!target) return;
      setActiveTabId(target.id);
      setSourceDocs(target.sourceDocs);
      setPages(target.pages);
      setAnnotations(target.annotations);
      setActivePageIndex(target.activePageIndex);
      setMetadata(target.metadata);
      setWatermark(target.watermark);
      setUndoStack(target.undoStack);
      setRedoStack(target.redoStack);
      setMarkdownSource(target.markdownSource || null);
      setPresentationDeck(target.presentationDeck || null);
      setCustomBookmarks(target.customBookmarks || []);
      setActiveOriginFilePath(target.originFilePath);
      setActiveTabIsDirty(Boolean(target.isDirty));
      if (target.sourceDocs[0]?.markdownTheme) {
        setReadingComfortMode(target.sourceDocs[0].markdownTheme);
      }
      setSelectedAnnotationId(null);
      setSearchMatches([]);
    },
    [activeTabId, tabs]
  );
  // Les onglets du moment, pour une ouverture qui attend une lecture.
  const openTabsRef = useRef({ tabs, handleSwitchTab, navigateToPage });
  openTabsRef.current = { tabs, handleSwitchTab, navigateToPage };

  const forceCloseTab = useCallback(
    (tabId: string) => {
      writtenFilesRef.current.delete(tabId);
      writtenCopiesRef.current.delete(tabId);
      if (tabs.length <= 1) {
        clearPdfjsCache();
        clearWorkspaceSessionInIndexedDb().catch(() => {});
        setSavedSessionPayload(null);
        setTabs([]);
        setActiveTabId('');
        setSourceDocs([]);
        setPages([]);
        setAnnotations([]);
        setActivePageIndex(0);
        setMarkdownSource(null);
        setPresentationDeck(null);
        setCustomBookmarks([]);
        setBookmarks([]);
        setUndoStack([]);
        setRedoStack([]);
        setActiveOriginFilePath(undefined);
        setActiveTabIsDirty(false);
        setSelectedAnnotationId(null);
        setSearchMatches([]);
        return;
      }
      const idx = tabs.findIndex((tabItem) => tabItem.id === tabId);
      const nextTabs = tabs.filter((tabItem) => tabItem.id !== tabId);
      setTabs(nextTabs);
      if (tabId === activeTabId) {
        const fallback = nextTabs[Math.max(0, idx - 1)] || nextTabs[0];
        if (fallback) {
          setActiveTabId(fallback.id);
          setSourceDocs(fallback.sourceDocs);
          setPages(fallback.pages);
          setAnnotations(fallback.annotations);
          setActivePageIndex(fallback.activePageIndex);
          setMetadata(fallback.metadata);
          setWatermark(fallback.watermark);
          setUndoStack(fallback.undoStack);
          setRedoStack(fallback.redoStack);
          setMarkdownSource(fallback.markdownSource || null);
          setPresentationDeck(fallback.presentationDeck || null);
          setCustomBookmarks(fallback.customBookmarks || []);
          setActiveOriginFilePath(fallback.originFilePath);
          setActiveTabIsDirty(Boolean(fallback.isDirty));
          setSelectedAnnotationId(null);
        }
      }
    },
    [tabs, activeTabId]
  );

  const handleCloseTab = useCallback(
    (tabId: string, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      const targetTab = tabs.find((tb) => tb.id === tabId);
      const isTargetDirty =
        tabId === activeTabId ? activeTabIsDirty : Boolean(targetTab?.isDirty);
      if (isTargetDirty && targetTab) {
        if (tabId !== activeTabId) {
          handleSwitchTab(tabId);
        }
        setUnsavedPrompt({
          kind: 'close-tab',
          tabId,
          title: targetTab.title || 'Document',
        });
        return;
      }
      forceCloseTab(tabId);
      playKaonaSound('close');
    },
    [tabs, activeTabId, activeTabIsDirty, handleSwitchTab, forceCloseTab]
  );

  const handleRequestWindowClose = useCallback(() => {
    const dirtyTabs = tabs.filter((tb) =>
      tb.id === activeTabId ? activeTabIsDirty : Boolean(tb.isDirty)
    );
    if (dirtyTabs.length > 0) {
      setUnsavedPrompt({
        kind: 'close-window',
        dirtyCount: dirtyTabs.length,
      });
      return;
    }
    window.kaonaDesktop?.closeWindow();
  }, [tabs, activeTabId, activeTabIsDirty]);

  // Closing or quitting asked from outside the page (Alt+F4, taskbar, Cmd+Q, tray): the same
  // unsaved-documents check as the page's own close button. A question already open stays in front.
  const handleOutsideCloseRequest = useCallback((quit: boolean) => {
    const dirtyTabs = tabs.filter((tb) =>
      tb.id === activeTabId ? activeTabIsDirty : Boolean(tb.isDirty)
    );
    if (dirtyTabs.length > 0) {
      void window.kaonaDesktop?.showWindow?.();
      if (!isQuestionOpen()) setUnsavedPrompt({ kind: 'close-window', dirtyCount: dirtyTabs.length, quit });
      return;
    }
    if (quit) void window.kaonaDesktop?.quitApp?.();
    else void window.kaonaDesktop?.closeWindow();
  }, [tabs, activeTabId, activeTabIsDirty]);

  useEffect(() => {
    const off = window.kaonaDesktop?.onRequestClose?.(handleOutsideCloseRequest);
    return () => off?.();
  }, [handleOutsideCloseRequest]);

  // Browser / OS close guard when unsaved changes exist (IndexedDB auto-recovery also backs up the tabs)
  useEffect(() => {
    const hasAnyDirty = tabs.some((tb) =>
      tb.id === activeTabId ? activeTabIsDirty : Boolean(tb.isDirty)
    );
    void window.kaonaDesktop?.setUnsaved?.(hasAnyDirty);
    if (!hasAnyDirty || window.kaonaDesktop) return;
    const onBeforeUnload = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [tabs, activeTabId, activeTabIsDirty]);

  const handleCreateBlankTab = useCallback(async () => {
    const blankBytes = await createBlankPagePdfBytes('portrait');
    const title = tx`Document Vierge ${tabs.length + 1}`;
    const { sourceDoc, pages: blankPages, metadata: blankMeta } = await inspectPdfBytes(
      blankBytes,
      `${title}.pdf`
    );
    const newId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newTab: WorkspaceTabItem = {
      id: newId,
      title,
      sourceDocs: [sourceDoc],
      pages: blankPages,
      annotations: [],
      activePageIndex: 0,
      metadata: { ...blankMeta, title },
      watermark,
      undoStack: [],
      redoStack: [],
      markdownSource: null,
      presentationDeck: null,
      originFilePath: undefined,
      isDirty: false,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newId);
    setSourceDocs([sourceDoc]);
    setPages(blankPages);
    setAnnotations([]);
    setActivePageIndex(0);
    setMetadata({ ...blankMeta, title });
    setMarkdownSource(null);
    setPresentationDeck(null);
    setUndoStack([]);
    setRedoStack([]);
    setActiveOriginFilePath(undefined);
    setActiveTabIsDirty(false);
    setSelectedAnnotationId(null);
    showToast(tx`Nouvel onglet « ${title} » créé`);
  }, [tabs.length, watermark, showToast]);

  const handleOpenGeneratedPdfInNewTab = useCallback(
    async (pdfBytes: Uint8Array, tabTitle: string) => {
      const cleanTitle = tabTitle.replace(/\.pdf$/i, '');
      const { sourceDoc, pages: genPages, metadata: genMeta } = await inspectPdfBytes(
        pdfBytes,
        `${cleanTitle}.pdf`
      );
      // Un PDF fait à partir d'un document ouvert avec un mot de passe suit la même règle que lui.
      if (sourceDocs.some((doc) => doc.openedWithPassword)) sourceDoc.openedWithPassword = true;
      const newId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newTab: WorkspaceTabItem = {
        id: newId,
        title: cleanTitle,
        sourceDocs: [sourceDoc],
        pages: genPages,
        annotations: [],
        activePageIndex: 0,
        metadata: { ...genMeta, title: cleanTitle },
        watermark,
        undoStack: [],
        redoStack: [],
        markdownSource: null,
        presentationDeck: null,
        originFilePath: undefined,
        isDirty: true,
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newId);
      setSourceDocs([sourceDoc]);
      setPages(genPages);
      setAnnotations([]);
      setActivePageIndex(0);
      setMetadata({ ...genMeta, title: cleanTitle });
      setMarkdownSource(null);
      setPresentationDeck(null);
      setUndoStack([]);
      setRedoStack([]);
      setActiveOriginFilePath(undefined);
      setActiveTabIsDirty(true);
      setSelectedAnnotationId(null);
      showToast(tx`« ${cleanTitle} » ouvert dans un nouvel onglet`);
    },
    [sourceDocs, watermark, showToast]
  );

  const handleOpenGeneratedTemplate = useCallback(
    (result: GeneratedTemplateResult, mode: 'new-tab' | 'append') => {
      if (mode === 'append' && pages.length > 0) {
        const startIdx = pages.length;
        pushUndo();
        setSourceDocs((prev) => [...prev, result.sourceDoc]);
        setPages((prev) => [...prev, ...result.pages]);
        if (result.annotations.length > 0) {
          setAnnotations((prev) => [...prev, ...result.annotations]);
        }
        setActivePageIndex(startIdx);
        setSelectedAnnotationId(null);
        return;
      }

      const cleanTitle =
        result.metadata.title || result.sourceDoc.name.replace(/\.pdf$/i, '');
      const newId = `tab_tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newTab: WorkspaceTabItem = {
        id: newId,
        title: cleanTitle,
        sourceDocs: [result.sourceDoc],
        pages: result.pages,
        annotations: result.annotations,
        activePageIndex: 0,
        metadata: result.metadata,
        watermark,
        undoStack: [],
        redoStack: [],
        markdownSource: null,
        presentationDeck: result.deckState || null,
        customBookmarks: [],
        originFilePath: undefined,
        isDirty: true,
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newId);
      setSourceDocs([result.sourceDoc]);
      setPages(result.pages);
      setAnnotations(result.annotations);
      setActivePageIndex(0);
      setMetadata(result.metadata);
      setMarkdownSource(null);
      setPresentationDeck(result.deckState || null);
      setCustomBookmarks([]);
      setUndoStack([]);
      setRedoStack([]);
      setActiveOriginFilePath(undefined);
      setActiveTabIsDirty(true);
      setSelectedAnnotationId(null);
    },
    [pages.length, pushUndo, watermark]
  );

  // Live re-render of Markdown (.md) document when switching visual theme, font scale, orientation, or raw text
  const handleUpdateMarkdownPresentation = useCallback(
    async (
      nextTheme: ReadingComfortMode,
      nextFontScale?: MarkdownFontScale,
      nextOrientation?: MarkdownPageOrientation,
      overrideRawText?: string,
      overrideTitle?: string
    ): Promise<boolean> => {
      const currentMd = markdownSource;
      if (!currentMd && !overrideRawText) return false;
      if (workspaceHasRedactions(annotations, pages)) {
        showToast(safetyString(language, 'redactionPagesKept'));
        return false;
      }

      const rawText = overrideRawText ?? currentMd?.rawText ?? '';
      const title = overrideTitle ?? currentMd?.title ?? metadata.title ?? tx`Document Markdown`;
      const fontScale = nextFontScale ?? currentMd?.fontScale ?? 'normal';
      const orientation = nextOrientation ?? currentMd?.orientation ?? 'portrait';

      try {
        const pdfBytes = await convertMarkdownOrTextToPdfBytes(rawText, title, {
          theme: nextTheme,
          fontScale,
          orientation,
        });
        const fileName = `${documentFileBase(title, 'Document')}.pdf`;
        const { sourceDoc, pages: newPages, metadata: fileMeta } = await inspectPdfBytes(
          pdfBytes,
          fileName
        );
        sourceDoc.isNativeThemedMarkdown = true;
        sourceDoc.markdownTheme = nextTheme;

        clearPdfjsCache();
        setSourceDocs((prev) => [{ ...sourceDoc, libraryEntryId: prev[0]?.libraryEntryId }]);
        setPages(newPages);
        setActivePageIndex((prevIdx) => Math.min(prevIdx, Math.max(0, newPages.length - 1)));
        setMetadata(fileMeta);
        setMarkdownSource((prev) => afterRender(prev, currentMd, { rawText, title, fontScale, orientation }));
        return true;
      } catch (err) {
        console.error('Failed to re-render Markdown theme:', err);
        showToast(safetyString(language, 'renderFailed'));
        return false;
      }
    },
    [markdownSource, metadata.title, annotations, pages, language, showToast]
  );

  const handleSelectVisualTheme = useCallback(
    async (nextTheme: ReadingComfortMode) => {
      setReadingComfortMode(nextTheme);
      const themeInfo = PAGE_VISUAL_THEMES.find((t) => t.id === nextTheme);
      if (markdownSource) {
        if (!(await handleUpdateMarkdownPresentation(nextTheme))) return;
        showToast(
          tx`Thème Markdown « ${themeInfo?.label || nextTheme} » appliqué en vectoriel`
        );
      } else {
        showToast(tx`Thème d’affichage « ${themeInfo?.label || nextTheme} » activé`);
      }
    },
    [markdownSource, handleUpdateMarkdownPresentation, showToast]
  );

  const handleReplaceCurrentPageWithPdfBytes = useCallback(
    async (pdfBytes: Uint8Array, ofThisPage = false) => {
      const currentPage = pages[activePageIndex];
      if (!currentPage) {
        await handleOpenGeneratedPdfInNewTab(pdfBytes, `Scan-A4-${BRAND_NAME}.pdf`);
        return;
      }
      pushUndo();
      const { sourceDoc, pages: scannedPages } = await inspectPdfBytes(
        pdfBytes,
        `Scan_A4_Page_${activePageIndex + 1}.pdf`
      );
      if (scannedPages.length === 0) return;
      const replacementPage: PageDescriptor = {
        ...scannedPages[0],
        id: currentPage.id, // keep annotations linked to this page
      };
      // La zone est maintenant dans l'image : le titre est mis en accord dès ce moment.
      const report = await safeRedactionReport({ sourceDocs, pages, annotations });
      setMetadata(report.metadata);
      setSourceDocs((prev) => [...prev, ofThisPage ? { ...sourceDoc, madeFrom: pageKey(currentPage) } : sourceDoc]);
      const replaced = replacePage(shownRef.current, activePageIndex, replacementPage);
      setPages(replaced.pages);
      setAnnotations(replaced.annotations);
      showToast(
        tx`Page ${activePageIndex + 1} remplacée par le Scan A4 redressé & nettoyé`
      );
    },
    [sourceDocs, pages, annotations, activePageIndex, pushUndo, showToast, handleOpenGeneratedPdfInNewTab]
  );

  const handleFilesSelected = useCallback(
    async (
      fileList: FileList,
      mode: 'replace' | 'merge' | 'new-tab',
      explicitPathByFilename?: Record<string, string>,
      targetResumePageIndex?: number
    ) => {
      setActiveStudioModule('develop');
      const files = Array.from(fileList);
      if (files.length === 0) return;
      const onlyPath = mode === 'new-tab' && files.length === 1 ? explicitPathByFilename?.[files[0].name] : undefined;
      const alreadyOpen = onlyPath
        ? await openTabOn(openTabsRef.current.tabs, onlyPath, writtenFilesRef.current, async () => new Uint8Array(await files[0].arrayBuffer()))
        : undefined;
      if (alreadyOpen) {
        openTabsRef.current.handleSwitchTab(alreadyOpen.id);
        if (typeof targetResumePageIndex === 'number') {
          window.setTimeout(() => openTabsRef.current.navigateToPage(targetResumePageIndex, false), 120);
        }
        return;
      }
      let readingName = files[0].name;

      try {
        const newSourceDocs: LoadedSourceDoc[] = [];
        const newPages: PageDescriptor[] = [];
        const importedAnnotations: PageAnnotation[] = [];
        const importedBookmarks: PdfBookmarkItem[] = [];
        let firstMeta: DocumentMetadata | null = null;
        let detectedMdSource: MarkdownSourceState | null = null;
        let detectedPresentationDeck: PresentationDeckState | null = null;
        let chosenMdTheme: ReadingComfortMode = readingComfortMode;
        let singlePdfOriginPath: string | undefined = undefined;
        let openedComicOrEbook = false;
        const locked: PendingEncryptedPdfRequest[] = [];
        const openedFiles: File[] = [];

        for (const file of files) {
          readingName = file.name;
          const isPresentationFile = /\.(key|pptx)$/i.test(file.name);
          if (isPresentationFile) {
            const imported = await importKeynoteOrPptxFile(file);
            newSourceDocs.push(imported.sourceDoc);
            newPages.push(...imported.pages);
            openedFiles.push(file);
            if (!firstMeta) firstMeta = imported.metadata;
            detectedPresentationDeck = imported.deckState;
            const flatAnns = Object.values(imported.initialAnnotationsByPage).flat();
            if (flatAnns.length > 0) {
              importedAnnotations.push(...flatAnns);
            }
            const nativeFilePath =
              explicitPathByFilename?.[file.name] ||
              (file as unknown as { path?: string }).path;
            const ext = (file.name.split('.').pop() || 'key').toLowerCase();
            recordRecentDoc({
              name: file.name,
              filePath: nativeFilePath,
              ext,
              pageCount: imported.pages.length,
              sizeBytes: file.size || imported.sourceDoc.bytes.byteLength,
            });
            continue;
          }

          if (isSupportedEbookOrComicFile(file.name)) {
            const ebookRes = await importEbookOrComicFile(file, chosenMdTheme);
            newSourceDocs.push(ebookRes.sourceDoc);
            newPages.push(...ebookRes.pages);
            openedFiles.push(file);
            if (!firstMeta) firstMeta = ebookRes.metadata;
            if (ebookRes.markdownSource) {
              detectedMdSource = ebookRes.markdownSource;
            }
            if (ebookRes.bookmarks.length > 0) {
              importedBookmarks.push(...ebookRes.bookmarks);
            }
            chosenMdTheme = ebookRes.chosenTheme;
            setReadingComfortMode(ebookRes.chosenTheme);
            openedComicOrEbook = true;

            const nativeFilePath =
              explicitPathByFilename?.[file.name] ||
              (file as unknown as { path?: string }).path;
            const ext = (file.name.split('.').pop() || 'epub').toLowerCase();
            recordRecentDoc({
              name: file.name,
              filePath: nativeFilePath,
              ext,
              pageCount: ebookRes.pages.length,
              sizeBytes: file.size || ebookRes.sourceDoc.bytes.byteLength,
            });
            continue;
          }

          let pdfBytes: Uint8Array;
          const isOfficeOrWebFile = isSupportedIncomingOfficeOrWebFile(file.name);
          const isMdFile = /\.(md|markdown|mdx|txt)$/i.test(file.name);
          if (isOfficeOrWebFile) {
            const conv = await convertIncomingOfficeOrWebFileToPdf(file, chosenMdTheme);
            pdfBytes = conv.pdfBytes;
            // A faithful rendering stays as laid out: no reading themes that would typeset it again
            if (!conv.faithful) {
              detectedMdSource = {
                rawText: conv.extractedMarkdown,
                title: conv.title,
                fontScale: 'normal',
                orientation: conv.orientation,
              };
            }
          } else if (
            file.type.startsWith('image/') ||
            /\.(png|jpe?g|webp|bmp)$/i.test(file.name)
          ) {
            pdfBytes = await convertImageFileToPdfBytes(file);
          } else if (isMdFile) {
            const rawText = await file.text();
            const docTitle = file.name.replace(/\.[^.]+$/, '');
            if (chosenMdTheme === 'normal') {
              chosenMdTheme = 'dark-paper';
              setReadingComfortMode('dark-paper');
            }
            pdfBytes = await convertMarkdownOrTextToPdfBytes(rawText, docTitle, {
              theme: chosenMdTheme,
              fontScale: 'normal',
              orientation: 'portrait',
            });
            detectedMdSource = {
              rawText,
              title: docTitle,
              fontScale: 'normal',
              orientation: 'portrait',
            };
          } else {
            const buf = await file.arrayBuffer();
            pdfBytes = new Uint8Array(buf);
          }

          const nativeFilePath =
            explicitPathByFilename?.[file.name] ||
            (file as unknown as { path?: string }).path;

          let inspected: Awaited<ReturnType<typeof inspectPdfBytes>>;
          try {
            inspected = await inspectPdfBytes(pdfBytes, file.name);
          } catch (inspectErr) {
            if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
              const needsPwd = await checkIfPdfRequiresPassword(pdfBytes);
              if (needsPwd) {
                locked.push({
                  fileName: file.name,
                  pdfBytes,
                  mode,
                  originFilePath: nativeFilePath,
                });
                continue;
              }
            }
            throw inspectErr;
          }

          const { sourceDoc, pages: filePages, metadata: fileMeta } = inspected;
          if (isMdFile || isOfficeOrWebFile) {
            sourceDoc.isNativeThemedMarkdown = true;
            sourceDoc.markdownTheme = chosenMdTheme;
          }
          newSourceDocs.push(sourceDoc);
          newPages.push(...filePages);
          openedFiles.push(file);
          if (!firstMeta) firstMeta = fileMeta;

          if (files.length === 1 && /\.pdf$/i.test(file.name) && nativeFilePath) {
            singlePdfOriginPath = nativeFilePath;
          }
          const ext = (file.name.split('.').pop() || 'pdf').toLowerCase();
          recordRecentDoc({
            name: file.name,
            filePath: nativeFilePath,
            ext,
            pageCount: filePages.length,
            sizeBytes: file.size || pdfBytes.byteLength,
          });
        }

        // Un fichier converti à l'ouverture se reconnaît par le fichier choisi, pas par le PDF produit.
        for (const [i, file] of openedFiles.entries()) {
          newSourceDocs[i].openedFile = file.name;
          if (!/\.pdf$/i.test(file.name)) newSourceDocs[i].contentHash = await contentHashOf(new Uint8Array(await file.arrayBuffer()));
        }

        // Les fichiers à mot de passe n'empêchent pas les autres de s'ouvrir.
        const queue = passwordQueue(locked, newPages.length > 0);
        if (queue.length > 0) setPendingEncryptedPdfs((prev) => [...prev, ...queue]);
        if (newPages.length === 0) return;

        const effectiveMode =
          mode === 'merge' && pages.length === 0
            ? 'new-tab'
            : mode === 'replace' && !activeTabId
            ? 'new-tab'
            : mode;

        if (openedComicOrEbook && newPages.length >= 2) {
          if (typeof window !== 'undefined' && window.innerWidth < 768) {
            setSpreadTwoPageMode(false);
            setContinuousScrollMode(false);
          } else {
            setSpreadTwoPageMode(true);
            setCoverPageSolo(true);
          }
          setToolbarCategory('read');
        }

        // Exact Reading Progress Lookup & Visual Cover Library Indexing (EPUB / PDF / CBZ / FB2)
        const primaryFile = openedFiles[0];
        const primaryExt = (primaryFile.name.split('.').pop() || 'pdf').toLowerCase();
        const primaryPath =
          explicitPathByFilename?.[primaryFile.name] || singlePdfOriginPath;
        const computedLibId =
          effectiveMode !== 'merge'
            ? computeLibraryEntryId(primaryFile.name, primaryPath)
            : '';

        let initialPageIdx = 0;
        let resumedFromLibrary = false;
        if (computedLibId) {
          const existingLib = await findVisualLibraryEntry(computedLibId);
          if (typeof targetResumePageIndex === 'number') {
            initialPageIdx = Math.max(
              0,
              Math.min(newPages.length - 1, targetResumePageIndex)
            );
            resumedFromLibrary = initialPageIdx > 0;
          } else if (
            existingLib &&
            existingLib.lastPageIndex > 0 &&
            existingLib.lastPageIndex < newPages.length
          ) {
            initialPageIdx = existingLib.lastPageIndex;
            resumedFromLibrary = true;
          }
          if (existingLib?.readingTheme && !detectedMdSource) {
            setReadingComfortMode(existingLib.readingTheme);
          }
          setActiveLibraryEntryId(computedLibId);
          newSourceDocs[0].libraryEntryId = computedLibId;
          const readSince = Date.now();

          // Background Cover + Full-Text Search Indexing + Offline Book Cache (<= 38 MB)
          const tabDisplayTitle =
            firstMeta?.title || primaryFile.name.replace(/\.[^.]+$/, '') || primaryFile.name;
          void (async () => {
            try {
              const rawBytes =
                primaryFile.size <= 38 * 1024 * 1024
                  ? new Uint8Array(await primaryFile.arrayBuffer())
                  : undefined;
              const [coverDataUrl, pageTexts] = await Promise.all([
                generateCoverThumbnailDataUrl(newSourceDocs[0], newPages[0], importedAnnotations),
                extractDocumentSearchIndex(newSourceDocs, newPages, importedAnnotations),
              ]);
              await upsertVisualLibraryEntry({
                entry: {
                  id: computedLibId,
                  title: tabDisplayTitle,
                  name: primaryFile.name,
                  ext: primaryExt,
                  filePath: primaryPath,
                  pageCount: newPages.length,
                  lastPageIndex: initialPageIdx,
                  readingTheme: existingLib?.readingTheme || readingComfortMode,
                  sizeBytes: primaryFile.size,
                  coverDataUrl,
                  collection: inferDefaultCollection(primaryFile.name, primaryExt),
                  lastOpenedAt: Date.now(),
                },
                pageTexts,
                offlineBytes: rawBytes,
                readSince,
              });
              const updatedList = await loadAllVisualLibraryEntries();
              setLibraryEntries(updatedList);
            } catch {
              // ignore background indexing errors
            }
          })();
        }

        if (effectiveMode === 'new-tab') {
          const newId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const tabTitle =
            firstMeta?.title || openedFiles[0].name.replace(/\.[^.]+$/, '') || 'Document';
          const newTab: WorkspaceTabItem = {
            id: newId,
            title: tabTitle,
            sourceDocs: newSourceDocs,
            pages: newPages,
            annotations: importedAnnotations,
            activePageIndex: initialPageIdx,
            metadata: firstMeta || metadata,
            watermark,
            undoStack: [],
            redoStack: [],
            markdownSource: detectedMdSource,
            presentationDeck: detectedPresentationDeck,
            customBookmarks: importedBookmarks,
            originFilePath: singlePdfOriginPath,
            isDirty: false,
          };
          setTabs((prev) => [...prev, newTab]);
          setActiveTabId(newId);
          setSourceDocs(newSourceDocs);
          setPages(newPages);
          setAnnotations(importedAnnotations);
          setActivePageIndex(initialPageIdx);
          setSelectedAnnotationId(null);
          if (firstMeta) setMetadata(firstMeta);
          setMarkdownSource(detectedMdSource);
          setPresentationDeck(detectedPresentationDeck);
          setCustomBookmarks(importedBookmarks);
          setUndoStack([]);
          setRedoStack([]);
          setActiveOriginFilePath(singlePdfOriginPath);
          setActiveTabIsDirty(false);
          if (initialPageIdx > 0) {
            window.setTimeout(() => navigateToPage(initialPageIdx, false), 120);
          }
          showToast(
            protectedNotice(newSourceDocs) ??
              (resumedFromLibrary
                ? tx`Reprise à la page ${initialPageIdx + 1} / ${newPages.length} — ${openedFiles[0].name}`
                : openedComicOrEbook
                ? tx`${openedFiles[0].name} ouvert en vue Livre (${newPages.length} p. • F11 pour Mode Zen)`
                : `${openedFiles[0].name} (${newPages.length} p.)`)
          );
        } else if (effectiveMode === 'replace') {
          clearPdfjsCache();
          writtenFilesRef.current.delete(activeTabId);
          writtenCopiesRef.current.delete(activeTabId);
          setSourceDocs(newSourceDocs);
          setPages(newPages);
          setAnnotations(importedAnnotations);
          setActivePageIndex(initialPageIdx);
          setSelectedAnnotationId(null);
          if (firstMeta) setMetadata(firstMeta);
          setMarkdownSource(detectedMdSource);
          setPresentationDeck(detectedPresentationDeck);
          setCustomBookmarks(importedBookmarks);
          setUndoStack([]);
          setRedoStack([]);
          setActiveOriginFilePath(singlePdfOriginPath);
          setActiveTabIsDirty(false);
          if (initialPageIdx > 0) {
            window.setTimeout(() => navigateToPage(initialPageIdx, false), 120);
          }
          showToast(
            protectedNotice(newSourceDocs) ??
              (resumedFromLibrary
                ? tx`Reprise à la page ${initialPageIdx + 1} / ${newPages.length} — ${openedFiles[0].name}`
                : openedComicOrEbook
                ? tx`${openedFiles[0].name} ouvert en vue Livre (${newPages.length} p. • F11 pour Mode Zen)`
                : `${openedFiles[0].name} (${newPages.length} p.)`)
          );
        } else {
          pushUndo();
          setSourceDocs((prev) => [...prev, ...newSourceDocs]);
          setPages((prev) => [...prev, ...newPages]);
          if (importedAnnotations.length > 0) {
            setAnnotations((prev) => [...prev, ...importedAnnotations]);
          }
          if (importedBookmarks.length > 0) {
            setCustomBookmarks((prev) => [...prev, ...importedBookmarks]);
          }
          if (detectedPresentationDeck && !presentationDeck) {
            setPresentationDeck(detectedPresentationDeck);
          }
          showToast(protectedNotice(newSourceDocs) ?? `+${newPages.length} p.`);
        }
      } catch (err) {
        console.error('Failed to load PDF/Ebook/Image/MD/Office/Keynote:', err);
        // An archive refused by safeUnzip (zip bomb, too many entries) says why, in plain words.
        if (err instanceof Error && err.name === 'UnsafeArchiveError') {
          showToast(
            language === 'fr' ? err.message : noticeString(language, 'archiveTooLarge')
          );
          return;
        }
        showToast(
          noticeString(language, 'unreadable', { name: readingName })
        );
      }
    },
    [
      pushUndo,
      showToast,
      metadata,
      watermark,
      readingComfortMode,
      recordRecentDoc,
      pages.length,
      activeTabId,
      language,
      presentationDeck,
      navigateToPage,
    ]
  );

  // Instant Password Unlock Handler when opening an encrypted PDF
  const handleUnlockPendingEncryptedPdf = useCallback(
    async (password: string): Promise<{ ok: boolean; error?: string }> => {
      if (!pendingEncryptedPdf) return { ok: false };
      try {
        const unlockedBytes = await unlockPasswordProtectedPdfBytes(
          pendingEncryptedPdf.pdfBytes,
          password
        );
        const { sourceDoc, pages: unlockedPages, metadata: unlockedMeta } =
          await inspectPdfBytes(unlockedBytes, pendingEncryptedPdf.fileName);
        sourceDoc.contentHash = await contentHashOf(pendingEncryptedPdf.pdfBytes);
        sourceDoc.openedFile = pendingEncryptedPdf.fileName;
        sourceDoc.openedWithPassword = true;

        recordRecentDoc({
          name: pendingEncryptedPdf.fileName,
          filePath: pendingEncryptedPdf.originFilePath,
          ext: 'pdf',
          pageCount: unlockedPages.length,
          sizeBytes: unlockedBytes.byteLength,
        });

        const reqMode = pendingEncryptedPdf.mode;
        const effectiveMode =
          reqMode === 'merge' && pages.length === 0
            ? 'new-tab'
            : reqMode === 'replace' && !activeTabId
            ? 'new-tab'
            : reqMode;

        if (effectiveMode === 'new-tab') {
          const newId = `tab_unlock_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const tabTitle =
            unlockedMeta?.title ||
            pendingEncryptedPdf.fileName.replace(/\.pdf$/i, '') ||
            tx`Document déverrouillé`;
          const newTab: WorkspaceTabItem = {
            id: newId,
            title: tabTitle,
            sourceDocs: [sourceDoc],
            pages: unlockedPages,
            annotations: [],
            activePageIndex: 0,
            metadata: unlockedMeta || metadata,
            watermark,
            undoStack: [],
            redoStack: [],
            markdownSource: null,
            presentationDeck: null,
            customBookmarks: [],
            originFilePath: undefined, // do not overwrite encrypted original accidentally without explicit Save As
            isDirty: false,
          };
          setTabs((prev) => [...prev, newTab]);
          setActiveTabId(newId);
          setSourceDocs([sourceDoc]);
          setPages(unlockedPages);
          setAnnotations([]);
          setActivePageIndex(0);
          setSelectedAnnotationId(null);
          if (unlockedMeta) setMetadata(unlockedMeta);
          setMarkdownSource(null);
          setPresentationDeck(null);
          setCustomBookmarks([]);
          setUndoStack([]);
          setRedoStack([]);
          setActiveOriginFilePath(undefined);
          setActiveTabIsDirty(false);
        } else if (effectiveMode === 'replace') {
          clearPdfjsCache();
          setSourceDocs([sourceDoc]);
          setPages(unlockedPages);
          setAnnotations([]);
          setActivePageIndex(0);
          setSelectedAnnotationId(null);
          if (unlockedMeta) setMetadata(unlockedMeta);
          setMarkdownSource(null);
          setPresentationDeck(null);
          setCustomBookmarks([]);
          setUndoStack([]);
          setRedoStack([]);
          setActiveOriginFilePath(undefined);
          setActiveTabIsDirty(false);
        } else {
          pushUndo();
          setSourceDocs((prev) => [...prev, sourceDoc]);
          setPages((prev) => [...prev, ...unlockedPages]);
        }

        const fname = pendingEncryptedPdf.fileName;
        setPendingEncryptedPdfs((prev) => prev.slice(1));
        showToast(safetyString(language, 'unlockedCopy', { name: fname }));
        return { ok: true };
      } catch (err) {
        console.warn('Password unlock attempt failed:', err);
        return {
          ok: false,
          error:
            language === 'fr'
              ? 'Mot de passe incorrect. Vérifiez la casse (majuscules/minuscules) et réessayez.'
              : 'Incorrect password. Please check capitalization and try again.',
        };
      }
    },
    [
      pendingEncryptedPdf,
      recordRecentDoc,
      pages.length,
      activeTabId,
      metadata,
      watermark,
      pushUndo,
      showToast,
      language,
    ]
  );

  // Handle files opened directly from Windows Explorer ("Open with Kaolu Files" or double-clicking .pdf / .epub / .fb2 / .cbz / .md / .docx / .odt / .xlsx / .csv / .html / .key / .pptx)
  const handleOpenExternalPayloads = useCallback(
    async (payloads: ExternalOpenedFilePayload[], replaceCurrent = false) => {
      if (!payloads || payloads.length === 0) return;
      const dt = new DataTransfer();
      const pathMap: Record<string, string> = {};
      for (const item of payloads) {
        const mime =
          item.ext === 'pdf'
            ? 'application/pdf'
            : item.ext === 'epub'
            ? 'application/epub+zip'
            : /^(key|pptx|docx|odt|xlsx|cbz|fb2)$/i.test(item.ext)
            ? 'application/octet-stream'
            : /^(md|markdown|mdx)$/i.test(item.ext)
            ? 'text/markdown'
            : /^(html?)$/i.test(item.ext)
            ? 'text/html'
            : /^(csv|tsv|txt)$/i.test(item.ext)
            ? 'text/plain'
            : `image/${item.ext === 'jpg' ? 'jpeg' : item.ext}`;
        const copyBuf = new Uint8Array(item.bytes.length);
        copyBuf.set(item.bytes);
        const fileObj = new File([copyBuf], item.name, { type: mime });
        dt.items.add(fileObj);
        if (item.filePath) {
          pathMap[item.name] = item.filePath;
        }
      }
      if (dt.files.length > 0) {
        await handleFilesSelected(dt.files, replaceCurrent ? 'replace' : 'new-tab', pathMap);
      }
    },
    [handleFilesSelected]
  );

  const handleReopenRecentDoc = useCallback(
    async (entry: RecentDocumentEntry) => {
      if (entry.filePath && window.kaonaDesktop?.readFileFromPath) {
        const payload =
          (await window.kaonaDesktop.readFileFromPath(entry.filePath)) ||
          // A document opened from a network folder of the Library (network path).
          (await window.kaonaDesktop.library?.read(entry.filePath)) ||
          null;
        if (payload) {
          await handleOpenExternalPayloads([payload], false);
          return;
        }
        showToast(t('toast.fileReopenMissing'));
        return;
      }
      openNewTabInputRef.current?.click();
    },
    [handleOpenExternalPayloads, showToast, t]
  );

  // Details panel: the recent document picked in the list, else the most recent one
  const selectedRecent = useMemo(
    () => recentDocs.find((d) => d.id === selectedRecentId) ?? recentDocs[0] ?? null,
    [recentDocs, selectedRecentId]
  );
  const selectedRecentCover = useMemo(() => {
    if (!selectedRecent?.filePath) return undefined;
    return libraryEntries.find((e) => e.filePath === selectedRecent.filePath)?.coverDataUrl;
  }, [libraryEntries, selectedRecent]);

  const handleReopenLibraryEntry = useCallback(
    async (entry: VisualLibraryEntry, targetPageIndex?: number) => {
      setActiveStudioModule('develop');
      const jumpIdx =
        typeof targetPageIndex === 'number' ? targetPageIndex : entry.lastPageIndex;

      // 1. Try reading directly from disk on Desktop
      if (entry.filePath && window.kaonaDesktop?.readFileFromPath) {
        const payload = await window.kaonaDesktop.readFileFromPath(entry.filePath);
        if (payload) {
          const dt = new DataTransfer();
          const mime =
            entry.ext === 'pdf'
              ? 'application/pdf'
              : entry.ext === 'epub'
              ? 'application/epub+zip'
              : 'application/octet-stream';
          const copyBuf = new Uint8Array(payload.bytes.length);
          copyBuf.set(payload.bytes);
          dt.items.add(new File([copyBuf], payload.name, { type: mime }));
          await handleFilesSelected(
            dt.files,
            'new-tab',
            payload.filePath ? { [payload.name]: payload.filePath } : undefined,
            jumpIdx
          );
          return;
        }
      }

      // 2. Fallback: load cached offline bytes from IndexedDB (works on iPhone, Android & Web!)
      const cached = await loadOfflineBytesFromLibrary(entry.id);
      if (cached && cached.bytes && cached.bytes.byteLength > 0) {
        const dt = new DataTransfer();
        const mime =
          cached.ext === 'pdf'
            ? 'application/pdf'
            : cached.ext === 'epub'
            ? 'application/epub+zip'
            : 'application/octet-stream';
        const copyBuf = new Uint8Array(cached.bytes.byteLength);
        copyBuf.set(cached.bytes);
        dt.items.add(new File([copyBuf], cached.fileName, { type: mime }));
        await handleFilesSelected(dt.files, 'new-tab', undefined, jumpIdx);
        return;
      }

      showToast(t('toast.fileReopenMissing'));
      openNewTabInputRef.current?.click();
    },
    [handleFilesSelected, showToast, t]
  );

  // Desktop Library explorer: opens a file picked in the explorer like "Open with".
  const handleOpenLibraryPath = useCallback(
    async (filePath: string) => {
      const payload = await window.kaonaDesktop?.library?.read(filePath);
      if (!payload) return false;
      setActiveStudioModule('develop');
      await handleOpenExternalPayloads([payload], false);
      return true;
    },
    [handleOpenExternalPayloads]
  );

  /** A document opened from inside a ZIP (a private temp copy, read only). */
  const handleOpenLibraryPayload = useCallback(
    async (payload: unknown) => {
      if (!payload) return;
      setActiveStudioModule('develop');
      await handleOpenExternalPayloads([payload as Parameters<typeof handleOpenExternalPayloads>[0][number]], false);
    },
    [handleOpenExternalPayloads]
  );

  const handleToggleLibraryFavorite = useCallback(
    async (entryId: string, nextFav: boolean) => {
      const updated = await updateLibraryEntryMetadata(entryId, {
        isFavorite: nextFav,
      });
      setLibraryEntries(updated);
    },
    []
  );

  const handleRemoveLibraryEntry = useCallback(async (entryId: string) => {
    const updated = await removeVisualLibraryEntry(entryId);
    setLibraryEntries(updated);
  }, []);

  // Phone library selection: the four actions of the bar that replaces the tabs
  const librarySelectionActions = useMemo<MobileBarAction[] | null>(() => {
    if (!librarySelection) return null;
    const none = librarySelection.size === 0;
    const allFavorite = !none && !nextFavoriteState(librarySelection, libraryEntries);
    const ms = (key: Parameters<typeof mobileString>[1]) => mobileString(language, key);
    return [
      { id: 'share', label: ms('actShare'), Icon: ShareIcon, symbol: 'square.and.arrow.up', disabled: none },
      { id: 'move', label: ms('actMove'), Icon: FolderInput, symbol: 'folder', disabled: none },
      {
        id: 'favorite',
        label: ms('actFavorite'),
        Icon: StarIcon,
        symbol: allFavorite ? 'star.slash' : 'star',
        disabled: none,
      },
      { id: 'delete', label: ms('actDelete'), Icon: Trash2, symbol: 'trash', disabled: none, destructive: true },
    ];
  }, [librarySelection, libraryEntries, language]);

  const handleShareLibrarySelection = useCallback(
    async (ids: string[]) => {
      const files: Array<{ name: string; bytes: Uint8Array }> = [];
      let skipped = 0;
      for (const id of ids) {
        const entry = libraryEntries.find((e) => e.id === id);
        const rec = entry ? await loadOfflineBytesFromLibrary(id) : null;
        if (entry && rec?.bytes && rec.bytes.byteLength > 0) {
          files.push({ name: shareFileName({ name: rec.fileName || entry.name, ext: entry.ext }), bytes: rec.bytes });
        } else {
          skipped += 1;
        }
      }
      if (files.length === 0) {
        showToast(mobileString(language, 'shareNone'));
        return false;
      }
      if (skipped > 0) showToast(mobileString(language, 'shareSkipped', { count: skipped }));
      if (nativeTabBar.canShareFiles()) return nativeTabBar.shareFiles(files);
      try {
        const shared = await shareFiles(files.map((f) => ({ ...f, mimeType: 'application/octet-stream' })));
        return shared === 'shared';
      } catch (err) {
        const refusal = refusalText(err, language);
        if (refusal) showToast(refusal);
        return false;
      }
    },
    [libraryEntries, language, showToast]
  );

  const handleLibrarySelectionAction = useCallback(
    async (actionId: string) => {
      const sel = librarySelection;
      if (!sel || sel.size === 0) return;
      const ids = [...sel];
      if (actionId === 'share') {
        if (await handleShareLibrarySelection(ids)) setLibrarySelection(null);
      } else if (actionId === 'move') {
        setLibrarySheet('move');
      } else if (actionId === 'favorite') {
        const next = nextFavoriteState(sel, libraryEntries);
        setLibraryEntries(await updateLibraryEntriesMetadata(ids, { isFavorite: next }));
        nativeTabBar.haptic('light');
        setLibrarySelection(null);
      } else if (actionId === 'delete') {
        setLibrarySheet('delete');
      }
    },
    [librarySelection, libraryEntries, handleShareLibrarySelection]
  );

  const handleMoveLibrarySelection = useCallback(
    async (target: LibraryMoveTarget) => {
      const ids = librarySelection ? [...librarySelection] : [];
      setLibrarySheet(null);
      if (ids.length === 0) return;
      setLibraryEntries(await updateLibraryEntriesMetadata(ids, { collection: target }));
      nativeTabBar.haptic('light');
      setLibrarySelection(null);
    },
    [librarySelection]
  );

  const handleDeleteLibrarySelection = useCallback(async () => {
    const ids = librarySelection ? [...librarySelection] : [];
    setLibrarySheet(null);
    if (ids.length === 0) return;
    setLibraryEntries(await removeVisualLibraryEntries(ids));
    nativeTabBar.haptic('medium');
    setLibrarySelection(null);
  }, [librarySelection]);

  // The collection shared by every selected entry (ticked in « Move to »)
  const librarySelectionCollection = useMemo<LibraryMoveTarget | null>(() => {
    if (!librarySelection || librarySelection.size === 0) return null;
    const cols = new Set(libraryEntries.filter((e) => librarySelection.has(e.id)).map((e) => e.collection));
    if (cols.size !== 1) return null;
    const only = [...cols][0];
    return only === 'favorites' ? null : (only as LibraryMoveTarget);
  }, [librarySelection, libraryEntries]);

  useEffect(() => {
    const desktop = window.kaonaDesktop;
    if (!desktop) return;

    desktop
      .consumeStartupFiles?.()
      .then((startupFiles) => {
        if (startupFiles && startupFiles.length > 0) {
          handleOpenExternalPayloads(startupFiles, true);
        }
      })
      .catch(() => {});

    const unsub = desktop.onOpenExternalFiles?.((extFiles) => {
      if (extFiles && extFiles.length > 0) {
        handleOpenExternalPayloads(extFiles, false);
      }
    });

    return () => {
      if (unsub) unsub();
    };
  }, [handleOpenExternalPayloads]);

  useEffect(() => {
    let cancelled = false;
    isDocumentScannerUsable().then((usable) => {
      if (!cancelled) setDocumentScannerUsable(usable);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleScanDocument = useCallback(async () => {
    try {
      const result = await scanDocumentPages();
      if (result.cancelled || result.pages.length === 0) return;
      setMobileSheet(null);
      setScanFx({ pages: result.pages, truncated: result.truncated });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      showToast(t('scan.failed', { error: message }));
    }
  }, [showToast, t]);

  const folderSourcesAvailable = useMemo(() => hasFolderSources(), []);
  const handleOpenSourceFile = useCallback(
    async (bytes: Uint8Array, name: string, ext: string) => {
      await handleOpenExternalPayloads([{ name, filePath: '', ext, bytes }], false);
    },
    [handleOpenExternalPayloads]
  );

  const handleOpenScannedPdf = useCallback(
    (bytes: Uint8Array, fileName: string) => {
      handleOpenExternalPayloads([{ name: fileName, filePath: '', ext: 'pdf', bytes }], false);
    },
    [handleOpenExternalPayloads]
  );

  // Mobile Native (iOS SceneDelegate / Android MainActivity) "Open With / Share to Kaolu Files" bridge (.epub, .pdf, .cbz, .fb2)
  useEffect(() => {
    type NativeIncomingFile = { name: string; base64: string };
    const win = window as unknown as {
      __kaonaPendingNativeFiles?: NativeIncomingFile[];
      __kaonaReceiveNativeFile?: (item: NativeIncomingFile) => void;
    };

    const ingestNativeItem = (item: NativeIncomingFile, replaceCurrent: boolean) => {
      if (!item || !item.base64) return;
      try {
        const bin = atob(item.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i) & 0xff;
        }
        const safeName = (item.name || 'Document.pdf').trim();
        const ext = (safeName.split('.').pop() || 'pdf').toLowerCase();
        handleOpenExternalPayloads(
          [
            {
              name: safeName,
              filePath: '',
              ext,
              bytes,
            },
          ],
          replaceCurrent
        );
      } catch (err) {
        console.error('Failed to decode native incoming mobile file:', err);
      }
    };

    win.__kaonaReceiveNativeFile = (item: NativeIncomingFile) => {
      ingestNativeItem(item, false);
    };

    if (Array.isArray(win.__kaonaPendingNativeFiles) && win.__kaonaPendingNativeFiles.length > 0) {
      const queued = [...win.__kaonaPendingNativeFiles];
      win.__kaonaPendingNativeFiles = [];
      queued.forEach((it, idx) => ingestNativeItem(it, idx === 0));
    }

    return () => {
      delete win.__kaonaReceiveNativeFile;
    };
  }, [handleOpenExternalPayloads]);

  // Browser Extension (Chrome / Brave / Edge Manifest V3) & Direct Web PDF URL Bridge
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const modalParam = sp.get('kaona_modal');
      if (modalParam === 'bug') {
        setBugReportOpen(true);
      } else if (modalParam === 'settings') {
        setSettingsInitialSection('app');
        setSettingsModalOpen(true);
      }
    } catch {
      // Ignore
    }

    const loadFromBrowserUrl = async () => {
      const req = parseExtensionSourceRequest();
      if (!req || !req.sourceUrl) return;
      if (lastLoadedExtensionUrlRef.current === req.sourceUrl) return;
      lastLoadedExtensionUrlRef.current = req.sourceUrl;

      // A web page can craft the viewer URL; without the extension's own key, ask first
      if (!(await isTrustedExtensionNavigation(req))) {
        const label = formatCompactWebSourceLabel(req.sourceUrl);
        const where = label.isLocalFile ? tx`le fichier local « ${label.shortPath} »` : `« ${label.host} »`;
        const accepted = window.confirm(
          tx`{appName} — Ouvrir un document demandé par une page web ?\n\nSource : ${where}\n${req.sourceUrl.slice(0, 200)}\n\nCette demande ne vient pas de l’extension {appName} elle-même. Le document serait chargé avec votre session sur ce site. N’acceptez que si vous attendiez ce document.`
        );
        if (!accepted) return;
      }

      setExtensionLoadError(null);
      setExtensionLoadingUrl(req.sourceUrl);
      const res = await fetchExtensionSourceDocument(req, (from, to) =>
        window.confirm(
          `${APP_NAME} — ${plainFact(languageRef.current, 'redirectQuestion', {
            from: new URL(from).host,
            to: new URL(to).host,
            url: to.slice(0, 200),
          })}`
        )
      );
      setExtensionLoadingUrl(null);

      if (!res.ok) {
        if (res.errorCode === 'REDIRECT_DECLINED') return;
        setExtensionLoadError(res);
        return;
      }

      setActiveBrowserSourceUrl(res.sourceUrl);
      await handleOpenExternalPayloads(
        [
          {
            name: res.fileName,
            filePath: '',
            ext: res.ext,
            bytes: res.bytes,
          },
        ],
        true
      );
    };

    void loadFromBrowserUrl();
    const onHashChange = () => {
      void loadFromBrowserUrl();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [handleOpenExternalPayloads]);

  // Le titre donné aux outils qui l'écrivent dans leurs fichiers ; neutre tant qu'il n'est pas vérifié.
  const writesTitle = smartStudioOpen || searchableOcrOpen || antiUsurpationOpen;
  const titleKey = JSON.stringify([metadata.title, redactionsKey(annotations), typedCount, pages.map((p) => p.id)]);
  const [checkedTitle, setCheckedTitle] = useState({ key: '', title: '' });
  useEffect(() => {
    if (!writesTitle || !hasRedactions(annotations)) return;
    let cancelled = false;
    safeRedactionReport({ sourceDocs, pages, annotations }).then(({ title }) => {
      if (!cancelled) setCheckedTitle({ key: titleKey, title: title(metadata.title || '') });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writesTitle, sourceDocs, titleKey]);
  const outputTitle =
    (!hasRedactions(annotations) ? metadata.title : checkedTitle.key === titleKey ? checkedTitle.title : '') || 'Document';

  // The window title is the app name alone
  useEffect(() => {
    document.title = APP_NAME;
  }, []);

  const handleHandoffCurrentDocToDesktop = useCallback(async () => {
    if (sourceDocs.length === 0 || isHandoffToDesktopBusy) return;
    if (!(await askToShare('websiteContent'))) return;
    setIsHandoffToDesktopBusy(true);
    try {
      const primary = sourceDocs[0];
      // No fallback to the original bytes: if compilation fails, they would leave without the
      // redactions and annotations while the toast says success. Nothing is sent.
      let compiledBytes: Uint8Array;
      try {
        compiledBytes =
          pages.length > 0 && (annotations.length > 0 || tabs.length > 0)
            ? await exportWorkspaceToPdfBytes({
                sourceDocs,
                pages,
                annotations,
                watermark,
                metadata,
                magic,
                exportSettings: {
                  format: 'pdf',
                  compressionPreset: 'lossless',
                  imageQuality: 0.94,
                  dpiScale: 2,
                  flattenSignatures: false,
                  pageNumbering: 'none',
                },
              })
            : primary.bytes;
      } catch {
        showToast(tx`Envoi annulé : le document n’a pas pu être préparé avec vos modifications. Rien n’a été envoyé.`);
        return;
      }

      const safeTitle = (metadata.title || primary.name || 'Document').replace(
        /\.pdf$/i,
        ''
      );
      const res = await handoffDocumentToDesktopApp({
        bytes: compiledBytes,
        fileName: (await safeRedactionReport({ sourceDocs, pages, annotations })).fileName(`${safeTitle}.pdf`),
        ext: 'pdf',
      });
      if (res.ok) {
        showToast(tx`Document ouvert dans {appName} Bureau`);
        setBrowserSourceMenuOpen(false);
      } else {
        showToast(res.error || tx`Application {appName} Bureau non détectée.`);
      }
    } finally {
      setIsHandoffToDesktopBusy(false);
    }
  }, [
    sourceDocs,
    pages,
    annotations,
    tabs.length,
    watermark,
    metadata,
    magic,
    activeBrowserSourceUrl,
    isHandoffToDesktopBusy,
    showToast,
  ]);

  // Place an annotation at (normX, normY) on the active page (or a specified page index)
  const placeAnnotationOnActivePage = useCallback(
    (
      type: PageAnnotation['type'],
      normX = 0.32,
      normY = 0.76,
      extra?: Partial<PageAnnotation>,
      targetPageIdx?: number
    ) => {
      const idx = typeof targetPageIdx === 'number' ? targetPageIdx : activePageIndex;
      const currentPage = pages[idx];
      if (!currentPage) return;

      if (idx !== activePageIndex) {
        setActivePageIndex(idx);
      }

      pushUndo();

      let width = 0.24;
      let height = 0.085;
      if (type === 'initials') {
        width = 0.13;
        height = 0.065;
      } else if (type === 'checkmark' || type === 'cross') {
        width = 0.042;
        height = 0.032;
      } else if (type === 'date') {
        width = 0.18;
        height = 0.04;
      } else if (type === 'text') {
        width = 0.28;
        height = 0.055;
      } else if (type === 'whiteout' || type === 'redact') {
        width = 0.26;
        height = 0.038;
      } else if (
        type === 'highlight' ||
        type === 'strikethrough' ||
        type === 'underline'
      ) {
        width = 0.32;
        height = 0.028;
      } else if (type === 'rectangle' || type === 'ellipse') {
        width = 0.25;
        height = 0.12;
      } else if (type === 'stamp') {
        width = 0.26;
        height = 0.095;
      } else if (type === 'blur-card') {
        width = 0.36;
        height = 0.16;
      } else if (type === 'form-field') {
        width = 0.28;
        height = 0.038;
      } else if (type === 'sticky-note') {
        width = 0.04;
        height = 0.04;
      } else if (type === 'callout') {
        width = 0.3;
        height = 0.1;
      } else if (type === 'arrow' || type === 'measure') {
        width = 0.22;
        height = 0.06;
      }

      const clampedX = Math.max(0.02, Math.min(1 - width - 0.02, normX - width / 2));
      const clampedY = Math.max(0.02, Math.min(1 - height - 0.02, normY - height / 2));

      const todayStr = new Date().toLocaleDateString(localeBcp47);

      const newAnn: PageAnnotation = {
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        pageId: currentPage.id,
        type,
        x: clampedX,
        y: clampedY,
        width,
        height,
        color:
          type === 'highlight' || type === 'sticky-note'
            ? '#facc15'
            : type === 'strikethrough' || type === 'arrow'
            ? '#ef4444'
            : type === 'underline' ||
              type === 'rectangle' ||
              type === 'ellipse' ||
              type === 'callout'
            ? '#2563eb'
            : type === 'measure'
            ? '#0ea5e9'
            : type === 'checkmark'
            ? '#15803d'
            : type === 'cross'
            ? '#dc2626'
            : type === 'redact'
            ? '#f8fafc'
            : '#0f172a',
        backgroundColor:
          type === 'whiteout'
            ? '#ffffff'
            : type === 'redact'
            ? '#09090b'
            : type === 'callout'
            ? 'rgba(255, 255, 255, 0.96)'
            : type === 'blur-card'
            ? 'rgba(255, 255, 255, 0.36)'
            : 'transparent',
        fontSize: type === 'date' || type === 'callout' ? 12.5 : 15,
        text:
          type === 'date'
            ? `${t('toast.placedDatePrefix')}${todayStr}`
            : type === 'text'
            ? language === 'fr'
              ? 'Saisissez votre texte...'
              : 'Type your text...'
            : type === 'sticky-note'
            ? language === 'fr'
              ? 'Note de relecture…'
              : 'Review comment…'
            : type === 'callout'
            ? language === 'fr'
              ? 'Remarque ici…'
              : 'Callout note…'
            : '',
        ...(type === 'sticky-note'
          ? {
              noteAuthor: cryptoSeal.signerFullName || tx`Relecteur`,
              noteCreatedAt: Date.now(),
              noteResolved: false,
              noteReplies: [],
            }
          : {}),
        ...(type === 'arrow' || type === 'measure'
          ? {
              startPoint: { x: clampedX, y: clampedY + height * 0.5 },
              endPoint: { x: clampedX + width, y: clampedY + height * 0.5 },
              ...(type === 'measure'
                ? {
                    measureScaleRatio: 1,
                    measureUnit: 'mm' as const,
                  }
                : {}),
            }
          : {}),
        ...(type === 'callout'
          ? {
              endPoint: {
                x: Math.max(0.02, clampedX - 0.05),
                y: Math.min(0.98, clampedY + height + 0.04),
              },
            }
          : {}),
        ...(type === 'blur-card'
          ? {
              blurRadius: 14,
              borderRadius: 14,
              padding: 10,
              borderColor: 'rgba(255, 255, 255, 0.62)',
              shadowIntensity: 0.35,
            }
          : {}),
        ...(type === 'form-field'
          ? {
              formFieldType: 'text' as const,
              formFieldName: `champ_${annotations.filter((a) => a.type === 'form-field').length + 1}`,
              formFieldPlaceholder: language === 'fr' ? 'Saisir ici…' : 'Type here…',
              signerColor: '#2563eb',
            }
          : {}),
        ...extra,
      };

      setAnnotations((prev) => [...prev, newAnn]);
      setSelectedAnnotationId(newAnn.id);
      setActiveTool('select');
    },
    [
      pages,
      activePageIndex,
      pushUndo,
      localeBcp47,
      language,
      t,
      annotations,
      cryptoSeal.signerFullName,
    ]
  );

  // Drop a signature from the right-sidebar Vault directly at (normX, normY) on the PDF page
  const handleDropSignatureAt = useCallback(
    (signatureId: string, normX: number, normY: number, targetPageIdx?: number) => {
      const sig = vault.find((v) => v.id === signatureId) || vault[0];
      if (!sig) return;
      const idx = typeof targetPageIdx === 'number' ? targetPageIdx : activePageIndex;
      setPendingSignature(sig);
      placeAnnotationOnActivePage(
        sig.category,
        normX,
        normY,
        {
          imageDataUrl: sig.dataUrl,
          signatureId: sig.id,
        },
        idx
      );
      showToast(tx`Signature « ${sig.name} » déposée sur la Page ${idx + 1}`);
    },
    [vault, placeAnnotationOnActivePage, activePageIndex, showToast]
  );

  const handleCanvasClickPlace = useCallback(
    (normX: number, normY: number, targetPageIdx?: number) => {
      const idx = typeof targetPageIdx === 'number' ? targetPageIdx : activePageIndex;
      if (activeTool === 'signature' || activeTool === 'initials') {
        const sig =
          pendingSignature ||
          vault.find((v) => v.category === activeTool) ||
          vault[0];
        if (sig) {
          placeAnnotationOnActivePage(
            sig.category,
            normX,
            normY,
            {
              imageDataUrl: sig.dataUrl,
              signatureId: sig.id,
            },
            idx
          );
        } else {
          setSigModalCategory(activeTool);
          setSigModalOpen(true);
        }
      } else if (activeTool === 'stamp') {
        const stampUrl =
          pendingStampUrl ||
          renderStampBadge({
            label: tx`APPROUVÉ`,
            subtext: tx`VÉRIFIÉ {appNameCaps}`,
            color: '#15803d',
            includeDate: true,
          });
        placeAnnotationOnActivePage(
          'stamp',
          normX,
          normY,
          {
            imageDataUrl: stampUrl,
          },
          idx
        );
      } else if (
        activeTool === 'text' ||
        activeTool === 'date' ||
        activeTool === 'checkmark' ||
        activeTool === 'cross' ||
        activeTool === 'whiteout' ||
        activeTool === 'redact' ||
        activeTool === 'highlight' ||
        activeTool === 'strikethrough' ||
        activeTool === 'underline' ||
        activeTool === 'rectangle' ||
        activeTool === 'ellipse' ||
        activeTool === 'sticky-note' ||
        activeTool === 'callout' ||
        activeTool === 'arrow' ||
        activeTool === 'measure' ||
        activeTool === 'blur-card' ||
        activeTool === 'form-field'
      ) {
        placeAnnotationOnActivePage(activeTool, normX, normY, undefined, idx);
      }
    },
    [activeTool, activePageIndex, pendingSignature, pendingStampUrl, vault, placeAnnotationOnActivePage]
  );

  // v1.9.0 Helpers: Page Decor, Batch Annotations (Auto-Parapheur / Presentation Whiteboard), Specific-Page Form Field & 16:9 Slide
  const handleApplyPageDecor = useCallback(
    (decor: PageDecorConfig | undefined, applyToAll: boolean) => {
      const currentPage = pages[activePageIndex];
      if (!currentPage && !applyToAll) return;
      changeShownPages((p, idx) => (applyToAll || idx === activePageIndex ? { ...p, pageDecor: decor } : p));
    },
    [pages, activePageIndex, changeShownPages]
  );

  const handleApplyBatchAnnotations = useCallback(
    (byPage: Record<string, PageAnnotation[]>) => {
      const incoming = Object.values(byPage).flat();
      if (incoming.length === 0) return;
      pushUndo();
      setAnnotations((prev) => [...prev, ...incoming]);
    },
    [pushUndo]
  );

  const handleAddAnnotationToSpecificPage = useCallback(
    (pageId: string, ann: Omit<PageAnnotation, 'id' | 'pageId'>) => {
      pushUndo();
      const created: PageAnnotation = {
        ...ann,
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        pageId,
      };
      setAnnotations((prev) => [...prev, created]);
      setSelectedAnnotationId(created.id);
    },
    [pushUndo]
  );

  const handleAddBlankSlide16x9 = useCallback(async () => {
    pushUndo();
    const blankBytes = await createBlankPagePdfBytes('landscape');
    const { sourceDoc, pages: blankPages } = await inspectPdfBytes(
      blankBytes,
      'Slide 16:9 vierge'
    );
    const activeDecor = pages[activePageIndex]?.pageDecor;
    const decoratedSlides = blankPages.map((bp) => ({
      ...bp,
      width: 960,
      height: 540,
      pageDecor: activeDecor,
    }));
    setSourceDocs((prev) => [...prev, { ...sourceDoc, madeFrom: null }]);
    if (pages.length === 0) {
      setPages(decoratedSlides);
      setActivePageIndex(0);
    } else {
      const insertAt = activePageIndex + 1;
      setPages((prev) => {
        const next = [...prev];
        next.splice(insertAt, 0, ...decoratedSlides);
        return next;
      });
      setActivePageIndex(insertAt);
    }
    showToast(tx`Nouvelle slide 16:9 ajoutée`);
  }, [pages, activePageIndex, pushUndo, showToast]);

  const handleUpdateAnnotation = useCallback(
    (id: string, patch: Partial<PageAnnotation>) => {
      setAnnotations((prev) =>
        prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
      );
    },
    []
  );

  const handleDeleteAnnotation = useCallback(
    (id: string) => {
      pushUndo();
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
      if (selectedAnnotationId === id) setSelectedAnnotationId(null);
      showToast(tx`Élément supprimé`);
    },
    [pushUndo, selectedAnnotationId, showToast]
  );

  const handleDuplicateAnnotation = useCallback(
    (id: string) => {
      const target = annotations.find((a) => a.id === id);
      if (!target) return;
      pushUndo();
      const copy: PageAnnotation = {
        ...target,
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        x: Math.min(1 - target.width, target.x + 0.03),
        y: Math.min(1 - target.height, target.y + 0.03),
      };
      setAnnotations((prev) => [...prev, copy]);
      setSelectedAnnotationId(copy.id);
      showToast(tx`Élément dupliqué`);
    },
    [annotations, pushUndo, showToast]
  );

  const handleApplyAnnotationToAllPages = useCallback(
    (id: string) => {
      const target = annotations.find((a) => a.id === id);
      if (!target) return;
      pushUndo();
      const copies: PageAnnotation[] = [];
      for (const p of pages) {
        if (p.id === target.pageId) continue;
        copies.push(copyAnnotation(target, `ann_${Date.now()}_${p.id}_${Math.random().toString(36).slice(2, 6)}`, p.id));
      }
      setAnnotations((prev) => [...prev, ...copies]);
      showToast(tx`Copié au même endroit sur les ${pages.length} pages`);
    },
    [annotations, pages, pushUndo, showToast]
  );

  // Page Operations
  const handleClonePage = useCallback(
    (index: number) => {
      const targetPage = pages[index];
      if (!targetPage) return;
      pushUndo();

      const newPageId = `page_clone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const clonedPage: PageDescriptor = {
        ...targetPage,
        id: newPageId,
        isCloned: true,
      };

      const clonedAnns: PageAnnotation[] = annotations
        .filter((a) => a.pageId === targetPage.id)
        .map((a) => ({
          ...a,
          id: `ann_clone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          pageId: newPageId,
        }));

      setPages((prev) => {
        const next = [...prev];
        next.splice(index + 1, 0, clonedPage);
        return next;
      });
      if (clonedAnns.length > 0) {
        setAnnotations((prev) => [...prev, ...clonedAnns]);
      }
      setActivePageIndex(index + 1);
      showToast(tx`Page ${index + 1} clonée → Page ${index + 2}`);
    },
    [pages, annotations, pushUndo, showToast]
  );

  const handleCloneEntireDocument = useCallback(() => {
    if (pages.length === 0) return;
    pushUndo();

    const newPages: PageDescriptor[] = [];
    const newAnns: PageAnnotation[] = [];

    for (const p of pages) {
      const newPageId = `page_docclone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      newPages.push({
        ...p,
        id: newPageId,
        isCloned: true,
      });
      const pageAnns = annotations.filter((a) => a.pageId === p.id);
      for (const a of pageAnns) {
        newAnns.push({
          ...a,
          id: `ann_docclone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          pageId: newPageId,
        });
      }
    }

    setPages((prev) => [...prev, ...newPages]);
    setAnnotations((prev) => [...prev, ...newAnns]);
    showToast(tx`Document entier cloné (+${newPages.length} pages)`);
  }, [pages, annotations, pushUndo, showToast]);

  const handleRotatePage = useCallback(
    (index: number) => {
      changeShownPages((p, idx) => (idx === index ? { ...p, rotation: (p.rotation + 90) % 360 } : p));
      showToast(tx`Page ${index + 1} pivotée de 90°`);
    },
    [changeShownPages, showToast]
  );

  const handleDeletePage = useCallback(
    (index: number) => {
      if (pages.length <= 1) {
        showToast(tx`Impossible de supprimer la seule page du document`);
        return;
      }
      const target = pages[index];
      pushUndo();
      setPages((prev) => prev.filter((_, idx) => idx !== index));
      if (target) {
        setAnnotations((prev) => prev.filter((a) => a.pageId !== target.id));
      }
      setActivePageIndex((prev) => Math.max(0, Math.min(prev, pages.length - 2)));
      showToast(tx`Page ${index + 1} supprimée`);
    },
    [pages, pushUndo, showToast]
  );

  const handleMovePage = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (toIndex < 0 || toIndex >= pages.length) return;
      pushUndo();
      setPages((prev) => {
        const copy = [...prev];
        const [moved] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, moved);
        return copy;
      });
      setActivePageIndex(toIndex);
    },
    [pages.length, pushUndo]
  );

  const handleReversePages = useCallback(() => {
    pushUndo();
    setPages((prev) => [...prev].reverse());
    showToast(tx`Ordre des pages inversé`);
  }, [pushUndo, showToast]);

  const handleInsertBlankPage = useCallback(
    async (afterIndex: number) => {
      pushUndo();
      const blankBytes = await createBlankPagePdfBytes('portrait');
      const { sourceDoc, pages: blankPages } = await inspectPdfBytes(
        blankBytes,
        'Page vierge'
      );
      setSourceDocs((prev) => [...prev, { ...sourceDoc, madeFrom: null }]);
      setPages((prev) => {
        const next = [...prev];
        next.splice(afterIndex + 1, 0, ...blankPages);
        return next;
      });
      setActivePageIndex(afterIndex + 1);
      showToast(tx`Page vierge insérée en P.${afterIndex + 2}`);
    },
    [pushUndo, showToast]
  );

  /** La session gardera la copie caviardée que l'onglet vient d'écrire, à la place du document ouvert. */
  const keepRedactedInSession = useCallback(
    async (bytes: Uint8Array, name: string) => {
      const file = await inspectPdfBytes(bytes, name).catch(() => undefined);
      writtenCopiesRef.current.set(activeTabId, {
        state: { pages, annotations, metadata, watermark, markdownSource, presentationDeck, customBookmarks },
        file: file && { ...file, sourceDoc: { ...file.sourceDoc, openedFile: name } },
      });
      setWrittenCount((n) => n + 1);
    },
    [activeTabId, pages, annotations, metadata, watermark, markdownSource, presentationDeck, customBookmarks]
  );

  const noteWrittenFile = useCallback(
    async (filePath: string, bytes: Uint8Array, locked = false) => {
      const written = await rememberWritten(filePath, { sourceDocs, pages, annotations, metadata }, writtenFilesRef.current.get(activeTabId), activeOriginFilePath);
      writtenFilesRef.current.set(activeTabId, { ...written, locked, contentHash: await contentHashOf(bytes) });
      if (written.redacted) await keepRedactedInSession(bytes, filePath.split(/[\\/]/).pop() || filePath);
      else {
        writtenCopiesRef.current.delete(activeTabId);
        setWrittenCount((n) => n + 1);
      }
    },
    [activeTabId, activeOriginFilePath, sourceDocs, pages, annotations, metadata, keepRedactedInSession]
  );

  /** La copie caviardée ouverte, si l'écrire maintenant risque de montrer ce qu'elle cache. */
  const fileKeptRedacted = useCallback(
    async () => {
      if (!activeOriginFilePath) return undefined;
      const risk = await rewriteRisk(writtenFilesRef.current.get(activeTabId), activeOriginFilePath, { sourceDocs, pages, annotations, metadata });
      return risk ? { path: activeOriginFilePath, risk } : undefined;
    },
    [activeTabId, activeOriginFilePath, sourceDocs, pages, annotations, metadata]
  );

  /** La bibliothèque garde la copie caviardée que l'onglet vient d'écrire, à la place du document ouvert. */
  const keepRedactedInLibrary = useCallback(
    async (bytes: Uint8Array, name: string, filePath?: string) => {
      const ids = [
        ...sourceDocs.map((doc) => doc.libraryEntryId),
        activeOriginFilePath ? computeLibraryEntryId('', activeOriginFilePath) : computeLibraryEntryId(sourceDocs[0]?.name ?? name),
      ].filter((id): id is string => Boolean(id));
      const kept = await replaceLibraryEntryWithRedacted(ids, { name, filePath, bytes });
      setActiveLibraryEntryId((current) => (ids.includes(current) ? kept ?? '' : current));
      setLibraryEntries(await loadAllVisualLibraryEntries());
    },
    [sourceDocs, activeOriginFilePath]
  );

  /**
   * Écrit un fichier choisi par la personne. `attach` : ce PDF devient celui de l'onglet, que
   * « Enregistrer » réécrit ; réservé à « Enregistrer sous ». Un export laisse l'onglet à son fichier.
   */
  const saveBytesToDisk = useCallback(
    async (
      bytes: Uint8Array,
      suggestedName: string,
      mimeType: string,
      ext: string,
      redacted = ext === 'pdf' && hasRedactions(annotations),
      attach = false
    ): Promise<string | boolean> => {
      const sizeStr = formatBytes(bytes.byteLength);
      const report = await safeRedactionReport({ sourceDocs, pages, annotations });
      suggestedName = shortFileName(report.fileName(suggestedName));
      const notice = visibleElsewhereNotice(language, report.visibleElsewhere);
      if (notice) showToast(notice);
      const withNotice = (message: string) => (notice ? `${message} — ${notice}` : message);
      if (window.kaonaDesktop) {
        const filters =
          ext === 'pdf'
            ? [{ name: tx`Document PDF`, extensions: ['pdf'] }]
            : ext === 'pptx'
            ? [{ name: tx`Présentation PowerPoint (.pptx)`, extensions: ['pptx'] }]
            : ext === 'webm'
            ? [{ name: tx`Capsule Vidéo Animée (.webm)`, extensions: ['webm'] }]
            : ext === 'zip'
            ? [{ name: tx`Archive ZIP`, extensions: ['zip'] }]
            : ext === 'md'
            ? [{ name: tx`Document Markdown`, extensions: ['md'] }]
            : ext === 'txt'
            ? [{ name: tx`Fichier Texte`, extensions: ['txt'] }]
            : ext === 'json'
            ? [{ name: tx`Fichier JSON`, extensions: ['json'] }]
            : [{ name: `Image ${ext.toUpperCase()}`, extensions: [ext] }];
        const res = await window.kaonaDesktop.savePdf(
          bytes,
          suggestedName,
          filters,
          redacted,
          activeOriginFilePath || undefined,
          // Le fichier de l'onglet n'est pas remplacé par un export : « Enregistrer » y remettrait le document.
          ext !== 'pdf' ? undefined : attach ? (await fileKeptRedacted())?.path : activeOriginFilePath
        );
        if (res.sameFile) {
          showToast(questionString(language, 'uncoverSameFile', { name: res.sameFile }));
          return false;
        }
        if (!res.canceled && res.filePath) {
          if (ext === 'pdf') {
            if (attach) {
              await noteWrittenFile(res.filePath, bytes, exportSettings.passwordProtected);
              if (redacted) void keepRedactedInLibrary(bytes, res.filePath.split(/[\\/]/).pop() || suggestedName, res.filePath);
              setActiveTabIsDirty(false);
            } else {
              setTabs((prev) => detachFrom(prev, res.filePath!, activeTabId));
            }
            setActiveOriginFilePath((current) => tabFileAfterWrite(current, res.filePath!, attach));
            const savedBase = res.filePath.split(/[\\/]/).pop() || suggestedName;
            recordRecentDoc({
              name: savedBase,
              filePath: res.filePath,
              ext: 'pdf',
              pageCount: pages.length,
              sizeBytes: bytes.byteLength,
            });
          }
          showToast(
            withNotice(
              res.backupName
                ? safetyString(language, 'originalKept', { name: res.backupName })
                : noticeString(language, 'savedTo', { size: sizeStr, path: res.filePath ?? '' })
            )
          );
          return res.filePath;
        }
        return false;
      }

      try {
        const result = await saveFile(bytes, suggestedName, mimeType);
        if (!result.saved) return false;
        if (ext === 'pdf' && attach) {
          if (redacted) {
            void keepRedactedInLibrary(bytes, result.name);
            await keepRedactedInSession(bytes, result.name);
          }
          setActiveTabIsDirty(false);
        }
        showToast(withNotice(noticeString(language, 'exported', { name: result.name, size: sizeStr })));
        return true;
      } catch (err) {
        showToast(failureText(err, tx`Erreur lors de l’enregistrement`));
        return false;
      }
    },
    [showToast, failureText, recordRecentDoc, sourceDocs, pages, annotations, language, activeOriginFilePath, activeTabId, exportSettings.passwordProtected, noteWrittenFile, fileKeptRedacted, keepRedactedInLibrary, keepRedactedInSession]
  );

  /** Enregistre, puis dit si la réussite peut être annoncée : jamais quand rien n'a été écrit. */
  const saveThenTell = useCallback(
    async (bytes: Uint8Array, name: string, mimeType: string, ext: string, redacted?: boolean): Promise<boolean> =>
      (await saveBytesToDisk(bytes, name, mimeType, ext, redacted)) !== false,
    [saveBytesToDisk]
  );

  // Live Inline AcroForm Values & Jump-to-Source-Page Handler (Pillar 1)
  // Rangé par document : deux exemplaires du même formulaire ont les mêmes noms de champs.
  const inlineFormValues = useMemo(
    () => shownValuesByDoc(sourceDocs, formFields),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formFields, sourceDocs, typedCount]
  );

  const handleInlineFormWidgetChange = useCallback(
    (sourceDocId: string, fieldName: string, value: string | boolean) => {
      setActiveTabIsDirty(true);
      rememberTypedValue(sourceDocId, fieldName, value);
      setTypedCount((n) => n + 1);
      setFormFields((prev) =>
        prev.map((fld) => (fld.sourceDocId === sourceDocId && fld.name === fieldName ? { ...fld, value } : fld))
      );
    },
    []
  );

  const commitInlineFormsToSourceDocs = useCallback(async (): Promise<
    LoadedSourceDoc[]
  > => {
    const filled = await withTypedValues(sourceDocs);
    if (filled.some((doc, i) => doc !== sourceDocs[i])) {
      setSourceDocs((prev) => prev.map((doc) => filled.find((f) => f.id === doc.id) ?? doc));
      for (const doc of filled) clearPdfjsCache(doc.id);
    }
    return filled;
  }, [sourceDocs]);

  const handleJumpToSourcePage = useCallback(
    (sourceDocId: string, sourcePageIndex: number) => {
      const targetIdx = pages.findIndex(
        (p) =>
          p.sourceDocId === sourceDocId && p.sourcePageIndex === sourcePageIndex
      );
      if (targetIdx >= 0) {
        navigateToPage(targetIdx);
        showToast(tx`Renvoi vers la Page ${targetIdx + 1}`);
      }
    },
    [pages, navigateToPage, showToast]
  );

  const handleOpenPrintPreview = useCallback(async () => {
    if (pages.length === 0) return;
    // Un échec se redit au moment d'imprimer, avec son message.
    await commitInlineFormsToSourceDocs().catch(() => {});
    setPrintModalOpen(true);
  }, [pages.length, commitInlineFormsToSourceDocs]);

  /** Le fichier de l'onglet et son empreinte, le nom sans les valeurs caviardées ; rien s'il n'y en a pas un seul. */
  const printedFingerprint = useCallback(async () => {
    const file = fileFingerprint({ sourceDocs, pages, originFilePath: activeOriginFilePath, written: writtenFilesRef.current.get(activeTabId) });
    if (!file) return null;
    const report = await safeRedactionReport({ sourceDocs, pages, annotations });
    return { ...file, name: report.fileName(file.name) };
  }, [sourceDocs, pages, annotations, activeOriginFilePath, activeTabId]);

  /** `document` : ce que montre l'onglet, pour l'enregistrer. `export` : une copie, avec les réglages d'export. */
  const compileCurrentPdfBytesForSave = useCallback(async (purpose: 'document' | 'export', inPlace = false): Promise<Uint8Array> => {
    assertMarkdownRendered(markdownSource);
    const latestSourceDocs = await commitInlineFormsToSourceDocs();
    return exportWorkspaceToPdfBytes({
      sourceDocs: latestSourceDocs,
      pages,
      annotations,
      watermark,
      metadata,
      exportSettings: purpose === 'document' ? DOCUMENT_SETTINGS : { ...exportSettings, format: 'pdf' },
      magic,
      redactedCopy: Boolean(inPlace && activeOriginFilePath && isRedactedCopy(writtenFilesRef.current.get(activeTabId), activeOriginFilePath, latestSourceDocs)),
      postProcess: purpose === 'document' ? undefined : async (bytes, metadata) => {
        let out = bytes;
        if (legalBates.enabled || legalBates.batesEnabled) {
          out = await applyLegalHeaderFooterAndBatesToPdfBytes(
            out,
            legalBates,
            metadata.title || 'Document'
          );
        }
        if (cryptoSeal.enabled) {
          const sealed = await sealPdfWithCryptographicProof(
            out,
            cryptoSeal,
            metadata.title || 'Document',
            annotations.length,
            language,
            await printedFingerprint()
          );
          out = sealed.sealedBytes;
        }
        return out;
      },
    });
  }, [
    activeTabId,
    activeOriginFilePath,
    commitInlineFormsToSourceDocs,
    pages,
    annotations,
    watermark,
    metadata,
    exportSettings,
    magic,
    legalBates,
    cryptoSeal,
    markdownSource,
    language,
    printedFingerprint,
  ]);

  // Save As (Ctrl+Shift+S): always opens save dialog and updates originFilePath
  // `compiled` : les octets que l'appelant vient de préparer, pour enregistrer exactement ceux-là.
  // Le mot de passe coché protège le nouveau fichier : sans lui, il serait lisible sans que rien ne le dise.
  const handleSaveAsPdf = useCallback(async (compiled?: Uint8Array): Promise<boolean> => {
    if (pages.length === 0) return false;
    setIsExporting(true);
    try {
      const baseName = documentFileBase(metadata.title, `document-${BRAND_SLUG}`);
      assertExportPassword(exportSettings);
      const pdfBytes = await withExportPassword(compiled ?? (await compileCurrentPdfBytesForSave('document')), exportSettings);
      const kept = await fileKeptRedacted();
      const saved = await saveBytesToDisk(
        pdfBytes,
        kept
          ? otherFileName(kept.path, hasRedactions(annotations), language)
          : hasRedactions(annotations)
          ? redactedFileName(activeOriginFilePath || `${baseName}.pdf`, language)
          : `${baseName}.pdf`,
        'application/pdf',
        'pdf',
        undefined,
        true
      );
      return Boolean(saved);
    } catch (err) {
      console.error('Save As failed:', err);
      showToast(failureText(err, tx`Erreur lors de l’enregistrement sous…`));
      return false;
    } finally {
      setIsExporting(false);
    }
  }, [pages.length, metadata.title, compileCurrentPdfBytesForSave, saveBytesToDisk, exportSettings, showToast, failureText, annotations, activeOriginFilePath, language, fileKeptRedacted]);

  // Direct Save In-Place (Ctrl+S): overwrites opened .pdf directly on disk without dialog when `savesInPlace` allows it, otherwise prompts
  const handleSaveInPlaceOrPrompt = useCallback(async (): Promise<boolean> => {
    if (pages.length === 0) return false;
    const kept = await fileKeptRedacted();
    if (kept) {
      const saveAs = await askQuestion({
        title: questionString(language, 'lossTitle'),
        body: questionString(language, kept.risk === 'added' ? 'addedWarning' : 'uncoverWarning', { name: kept.path.split(/[\\/]/).pop() || kept.path }),
        confirm: questionString(language, 'lossConfirm'),
      });
      return saveAs ? await handleSaveAsPdf() : false;
    }
    let pdfBytes: Uint8Array | undefined;
    if (
      savesInPlace(activeOriginFilePath, writtenFilesRef.current.get(activeTabId), { sourceDocs, pages, exportSettings }) &&
      window.kaonaDesktop?.saveFileDirect
    ) {
      setIsExporting(true);
      try {
        pdfBytes = await compileCurrentPdfBytesForSave('document', true);
        // Comparé au fichier tel qu'il est sur le disque, pas à ce qui est ouvert.
        const onDisk = await window.kaonaDesktop.readFileFromPath?.(activeOriginFilePath);
        const losses = onDisk?.bytes
          ? await lostFeatures(onDisk.bytes, pdfBytes).catch((): PdfSaveLoss[] => [])
          : [];
        if (losses.length > 0) {
          const labels = {
            signature: 'lossSignature',
            form: 'lossForm',
            bookmarks: 'lossBookmarks',
            attachments: 'lossAttachments',
          } as const;
          const saveAs = await askQuestion({
            title: questionString(language, 'lossTitle'),
            body: questionString(language, 'lossWarning', {
              name: activeOriginFilePath.split(/[\\/]/).pop() || activeOriginFilePath,
              list: losses.map((l) => questionString(language, labels[l])).join(', '),
            }),
            confirm: questionString(language, 'lossConfirm'),
          });
          return saveAs ? await handleSaveAsPdf(pdfBytes) : false;
        }
        const report = await safeRedactionReport({ sourceDocs, pages, annotations });
        const notice = visibleElsewhereNotice(language, report.visibleElsewhere);
        if (notice) showToast(notice);
        const res = await window.kaonaDesktop.saveFileDirect(
          activeOriginFilePath,
          pdfBytes,
          hasRedactions(annotations)
        );
        if (res.code === 'redacted') {
          showToast(safetyString(language, 'redactedSaveAs'));
          return await handleSaveAsPdf(pdfBytes);
        }
        if (!res.ok && res.code) {
          showToast(safetyString(language, 'saveFailed', { reason: res.error || res.code }));
        }
        if (res.ok) {
          await noteWrittenFile(activeOriginFilePath, pdfBytes);
          setActiveTabIsDirty(false);
          const shortName =
            activeOriginFilePath.split(/[\\/]/).pop() || activeOriginFilePath;
          if (hasRedactions(annotations)) void keepRedactedInLibrary(pdfBytes, shortName, activeOriginFilePath);
          recordRecentDoc({
            name: shortName,
            filePath: activeOriginFilePath,
            ext: 'pdf',
            pageCount: pages.length,
            sizeBytes: pdfBytes.byteLength,
          });
          const message = res.backupName
            ? safetyString(language, 'originalKept', { name: res.backupName })
            : tx`Enregistré sur place : ${shortName} (${formatBytes(pdfBytes.byteLength)})`;
          showToast(notice ? `${message} — ${notice}` : message);
          return true;
        }
      } catch (err) {
        if (!pdfBytes) {
          showToast(failureText(err, tx`Erreur lors de l’enregistrement`));
          return false;
        }
        console.error('Direct save failed, falling back to Save As:', err);
      } finally {
        setIsExporting(false);
      }
    }
    return handleSaveAsPdf(pdfBytes);
  }, [
    sourceDocs,
    pages,
    exportSettings,
    activeTabId,
    activeOriginFilePath,
    compileCurrentPdfBytesForSave,
    recordRecentDoc,
    showToast,
    handleSaveAsPdf,
    failureText,
    annotations,
    language,
    noteWrittenFile,
    keepRedactedInLibrary,
    fileKeptRedacted,
  ]);

  // Main Export Handler honoring ExportSettings + Magic + Legal Headers/Bates + Cryptographic SHA-256 Seal
  /**
   * Resolves to 'failed' when the export failed (the kit confirm then shakes instead of drawing the
   * check) and to 'not-written' when nothing was written: cancelled, or the reason is already shown.
   */
  const handleExportNow = useCallback(async (): Promise<'done' | 'not-written' | 'failed'> => {
    if (pages.length === 0) return 'failed';
    setIsExporting(true);
    try {
      const baseName = documentFileBase(metadata.title, `document-${BRAND_SLUG}`);
      let told: boolean;

      if (exportSettings.format === 'pdf') {
        const pdfBytes = await compileCurrentPdfBytesForSave('export');
        told = await saveThenTell(
          pdfBytes,
          `${baseName}${cryptoSeal.enabled ? '-empreinte-sha256' : `-${BRAND_SLUG}`}.pdf`,
          'application/pdf',
          'pdf'
        );
      } else {
        assertImageExport(exportSettings);
        const res = await compileImagesExport({
          sourceDocs,
          pages,
          annotations,
          watermark,
          metadata,
          exportSettings,
          magic,
        });
        told = await saveThenTell(
          res.bytes,
          `${baseName}-${BRAND_SLUG}.${res.extension}`,
          res.mimeType,
          res.extension
        );
      }
      if (!told) return 'not-written';
      playKaonaSound('done');
      return 'done';
    } catch (err) {
      console.error('Export failed:', err);
      showToast(failureText(err, tx`Erreur lors de l’export`));
      return 'failed';
    } finally {
      setIsExporting(false);
    }
  }, [
    pages,
    sourceDocs,
    annotations,
    watermark,
    metadata,
    exportSettings,
    magic,
    cryptoSeal.enabled,
    compileCurrentPdfBytesForSave,
    saveThenTell,
    showToast,
  ]);

  // v2.3.0: Pin-able Snippet Capture (Shift + S)
  const handleCaptureSnippet = useCallback(
    (payload: {
      pageNumber: number;
      dataUrl: string;
      extractedText: string;
      widthPx: number;
      heightPx: number;
    }) => {
      const newPin: PinnedSnippetItem = {
        id: `snip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tabId: activeTabId || 'default',
        docTitle: metadata.title || 'Document',
        pageIndex: Math.max(0, payload.pageNumber - 1),
        pageNumber: payload.pageNumber,
        dataUrl: payload.dataUrl,
        extractedText: payload.extractedText || undefined,
        widthPx: payload.widthPx,
        heightPx: payload.heightPx,
        createdAt: Date.now(),
      };
      setPinnedSnippets((prev) => [newPin, ...prev.slice(0, 19)]);
      setActiveTool('select');
      showToast(
        tx`Extrait de la Page ${payload.pageNumber} épinglé ! (Copier image / texte en bas à droite)`
      );
    },
    [activeTabId, metadata.title, showToast]
  );

  // v2.3.0: Official PAdES / PKCS#7 (.p12 / .pfx) Cryptographic Signing (validated-signature banner in PDF readers)
  const handleSignWorkspaceWithPades = useCallback(
    async (options: SignPdfPadesOptions, action: 'download' | 'open'): Promise<boolean | void> => {
      if (pages.length === 0) return;
      // Chiffrer après la signature l'invaliderait : on le dit au lieu d'ignorer le mot de passe.
      if (exportSettings.passwordProtected) {
        showToast(safetyString(language, 'signNoPassword'));
        return;
      }
      setIsExporting(true);
      try {
        const basePdfBytes = await exportWorkspaceToPdfBytes({
          sourceDocs,
          pages,
          annotations,
          watermark,
          metadata,
          exportSettings,
          magic,
        });
        const { signedPdfBytes } = await signPdfWithPadesPkcs7(basePdfBytes, options);
        const baseName = documentFileBase(metadata.title, `Contrat-${BRAND_NAME}`);
        const outName = `${baseName}-signe.pdf`;

        if (action === 'open') {
          const { fileName } = await safeRedactionReport({ sourceDocs, pages, annotations });
          await handleOpenGeneratedPdfInNewTab(signedPdfBytes, fileName(outName));
          showToast(tx`PDF signé (PKCS#7 détaché, sans horodatage) ouvert.`);
        } else {
          if (!(await saveThenTell(signedPdfBytes, outName, 'application/pdf', 'pdf'))) return false;
          showToast(tx`PDF signé (PKCS#7 détaché, sans horodatage) exporté.`);
        }
      } finally {
        setIsExporting(false);
      }
    },
    [
      pages,
      sourceDocs,
      annotations,
      watermark,
      metadata,
      exportSettings,
      magic,
      handleOpenGeneratedPdfInNewTab,
      saveThenTell,
      showToast,
    ]
  );

  // v2.3.0: Native Mobile Share Sheet (iOS AirDrop / Fichiers / Mail & Android Share)
  const handleMobileSharePdf = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    try {
      const pdfBytes = await compileCurrentPdfBytesForSave('export');
      const baseName = documentFileBase(metadata.title, `Document-${BRAND_NAME}`);
      const report = await safeRedactionReport({ sourceDocs, pages, annotations });
      const fileName = shortFileName(report.fileName(`${baseName}.pdf`));

      const files = [{ name: fileName, bytes: pdfBytes, mimeType: 'application/pdf' }];
      if (canShareFiles(files)) {
        const notice = visibleElsewhereNotice(language, report.visibleElsewhere);
        if (notice) showToast(notice);
        await shareFiles(files, report.title(metadata.title) || fileName);
        return;
      }
      await saveBytesToDisk(pdfBytes, fileName, 'application/pdf', 'pdf');
    } catch (err) {
      showToast(failureText(err, tx`Partage terminé ou téléchargé`));
    } finally {
      setIsExporting(false);
    }
  }, [sourceDocs, pages, annotations, language, compileCurrentPdfBytesForSave, metadata.title, saveBytesToDisk, showToast]);

  const handleExtractPagesToPdf = useCallback(
    async (pageIndices: number[], label: string) => {
      const selectedPages = pageIndices.map((idx) => pages[idx]).filter(Boolean);
      if (selectedPages.length === 0) return;
      setIsExporting(true);
      try {
        const pdfBytes = await exportWorkspaceToPdfBytes({
          sourceDocs,
          pages: selectedPages,
          workspacePages: pages,
          annotations,
          watermark,
          metadata,
          exportSettings,
          magic,
        });
        await saveBytesToDisk(
          pdfBytes,
          `${BRAND_SLUG}-${label}.pdf`,
          'application/pdf',
          'pdf'
        );
      } finally {
        setIsExporting(false);
      }
    },
    [
      pages,
      sourceDocs,
      annotations,
      watermark,
      metadata,
      exportSettings,
      magic,
      saveBytesToDisk,
    ]
  );

  const handleSplitAllPagesToZip = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    try {
      const zip = new JSZip();
      for (let i = 0; i < pages.length; i++) {
        const singlePageBytes = await exportWorkspaceToPdfBytes({
          sourceDocs,
          pages: [pages[i]],
          workspacePages: pages,
          annotations,
          watermark,
          metadata,
          exportSettings,
          magic,
        });
        zip.file(`page-${String(i + 1).padStart(2, '0')}.pdf`, singlePageBytes);
      }
      const zipBytes = await zip.generateAsync({ type: 'uint8array' });
      await saveBytesToDisk(
        zipBytes,
        `${BRAND_SLUG}-pages-separees-${pages.length}p.zip`,
        'application/zip',
        'zip'
      );
    } catch (err) {
      showToast(failureText(err, tx`Erreur lors de l’export`));
    } finally {
      setIsExporting(false);
    }
  }, [
    pages,
    sourceDocs,
    annotations,
    watermark,
    metadata,
    exportSettings,
    magic,
    saveBytesToDisk,
    showToast,
    failureText,
  ]);

  const handleConvertImagesToPdf = useCallback(
    async (
      files: File[],
      options: ImageToPdfOptions,
      mode: 'replace' | 'merge'
    ) => {
      if (files.length === 0) return;
      try {
        const pdfBytes = await convertImagesToCustomPdfBytes(files, options);
        const label =
          files.length === 1
            ? files[0].name.replace(/\.[^.]+$/, '') + '.pdf'
            : `Images-Converties-${files.length}p.pdf`;
        const {
          sourceDoc,
          pages: newPages,
          metadata: fileMeta,
        } = await inspectPdfBytes(pdfBytes, label);

        if (mode === 'replace') {
          clearPdfjsCache();
          if (!activeTabId) {
            const newId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            setTabs((prev) => [
              ...prev,
              {
                id: newId,
                title: fileMeta.title || label,
                sourceDocs: [sourceDoc],
                pages: newPages,
                annotations: [],
                activePageIndex: 0,
                metadata: fileMeta,
                watermark,
                undoStack: [],
                redoStack: [],
                markdownSource: null,
                customBookmarks: [],
              },
            ]);
            setActiveTabId(newId);
          }
          setSourceDocs([sourceDoc]);
          setPages(newPages);
          setAnnotations([]);
          setActivePageIndex(0);
          setSelectedAnnotationId(null);
          setMetadata(fileMeta);
          setCustomBookmarks([]);
          setUndoStack([]);
          setRedoStack([]);
          showToast(
            noticeString(language, 'imagesToPdf', { count: files.length, pages: newPages.length })
          );
        } else {
          pushUndo();
          setSourceDocs((prev) => [...prev, sourceDoc]);
          setPages((prev) => [...prev, ...newPages]);
          showToast(`+${newPages.length} p.`);
        }
      } catch (err) {
        console.error('Convert images to PDF failed:', err);
        showToast(noticeString(language, 'imagesPdfError'));
      }
    },
    [pushUndo, showToast, activeTabId, watermark, language]
  );

  const handleConvertMarkdownToPdf = useCallback(
    async (mdText: string, title: string, mode: 'replace' | 'merge') => {
      if (!mdText.trim()) return;
      try {
        let chosenTheme = readingComfortMode;
        if (chosenTheme === 'normal' && mode === 'replace') {
          chosenTheme = 'dark-paper';
          setReadingComfortMode('dark-paper');
        }
        const pdfBytes = await convertMarkdownOrTextToPdfBytes(mdText, title, {
          theme: chosenTheme,
          fontScale: 'normal',
          orientation: 'portrait',
        });
        const fileName = `${documentFileBase(title, 'Document-Markdown')}.pdf`;
        const {
          sourceDoc,
          pages: newPages,
          metadata: fileMeta,
        } = await inspectPdfBytes(pdfBytes, fileName);
        sourceDoc.isNativeThemedMarkdown = true;
        sourceDoc.markdownTheme = chosenTheme;

        if (mode === 'replace') {
          clearPdfjsCache();
          const mdState: MarkdownSourceState = {
            rawText: mdText,
            title: title || tx`Document Markdown`,
            fontScale: 'normal',
            orientation: 'portrait',
          };
          if (!activeTabId) {
            const newId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            setTabs((prev) => [
              ...prev,
              {
                id: newId,
                title: title || tx`Document Markdown`,
                sourceDocs: [sourceDoc],
                pages: newPages,
                annotations: [],
                activePageIndex: 0,
                metadata: fileMeta,
                watermark,
                undoStack: [],
                redoStack: [],
                markdownSource: mdState,
                customBookmarks: [],
              },
            ]);
            setActiveTabId(newId);
          }
          setSourceDocs([sourceDoc]);
          setPages(newPages);
          setAnnotations([]);
          setActivePageIndex(0);
          setSelectedAnnotationId(null);
          setMetadata(fileMeta);
          setMarkdownSource(mdState);
          setCustomBookmarks([]);
          setUndoStack([]);
          setRedoStack([]);
          showToast(`Markdown → PDF (${newPages.length} p.)`);
        } else {
          pushUndo();
          setSourceDocs((prev) => [...prev, sourceDoc]);
          setPages((prev) => [...prev, ...newPages]);
          showToast(`+${newPages.length} p.`);
        }
      } catch (err) {
        console.error('Markdown to PDF failed:', err);
        showToast(noticeString(language, 'markdownPdfError'));
      }
    },
    [pushUndo, showToast, readingComfortMode, activeTabId, watermark, language]
  );

  const handleQuickExportFormat = useCallback(
    async (
      format: ExportFormat,
      longImage = false,
      colorFilter?: ColorFilterMode
    ) => {
      if (pages.length === 0) return;
      setIsExporting(true);
      try {
        const baseName = documentFileBase(metadata.title, `document-${BRAND_SLUG}`);
        const customSettings: ExportSettings = {
          ...exportSettings,
          format,
          exportLongImage: longImage,
          colorFilter: colorFilter || exportSettings.colorFilter || 'normal',
        };
        if (format === 'pdf') {
          const pdfBytes = await exportWorkspaceToPdfBytes({
            sourceDocs,
            pages,
            annotations,
            watermark,
            metadata,
            exportSettings: customSettings,
            magic,
          });
          await saveBytesToDisk(
            pdfBytes,
            `${baseName}-${colorFilter === 'scanner-bw' ? 'scan-nb' : BRAND_SLUG}.pdf`,
            'application/pdf',
            'pdf'
          );
        } else {
          assertImageExport(customSettings);
          const res = await compileImagesExport({
            sourceDocs,
            pages,
            annotations,
            watermark,
            metadata,
            exportSettings: customSettings,
            magic,
          });
          await saveBytesToDisk(
            res.bytes,
            `${baseName}${longImage ? '-panorama' : ''}.${res.extension}`,
            res.mimeType,
            res.extension
          );
        }
      } finally {
        setIsExporting(false);
      }
    },
    [
      pages,
      sourceDocs,
      annotations,
      watermark,
      metadata,
      exportSettings,
      magic,
      saveBytesToDisk,
    ]
  );

  const handleExportTwoUpPdf = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    try {
      const baseName = documentFileBase(metadata.title, `document-${BRAND_SLUG}`);
      const compiledBytes = await exportWorkspaceToPdfBytes({
        sourceDocs,
        pages,
        annotations,
        watermark,
        metadata,
        exportSettings,
        magic,
        postProcess: createTwoUpPdfBytes,
      });
      const twoUpBytes = compiledBytes;
      await saveBytesToDisk(
        twoUpBytes,
        `${baseName}-2up-paysage.pdf`,
        'application/pdf',
        'pdf'
      );
    } catch (err) {
      showToast(failureText(err, tx`Erreur lors de l’export`));
    } finally {
      setIsExporting(false);
    }
  }, [
    pages,
    sourceDocs,
    annotations,
    watermark,
    metadata,
    exportSettings,
    magic,
    saveBytesToDisk,
    showToast,
    failureText,
  ]);

  const handleExportFourUpPdf = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    try {
      const baseName = documentFileBase(metadata.title, `document-${BRAND_SLUG}`);
      const compiledBytes = await exportWorkspaceToPdfBytes({
        sourceDocs,
        pages,
        annotations,
        watermark,
        metadata,
        exportSettings,
        magic,
        postProcess: createFourUpPdfBytes,
      });
      const fourUpBytes = compiledBytes;
      await saveBytesToDisk(
        fourUpBytes,
        `${baseName}-grille-4up.pdf`,
        'application/pdf',
        'pdf'
      );
    } catch (err) {
      showToast(failureText(err, tx`Erreur lors de l’export`));
    } finally {
      setIsExporting(false);
    }
  }, [
    pages,
    sourceDocs,
    annotations,
    watermark,
    metadata,
    exportSettings,
    magic,
    saveBytesToDisk,
    showToast,
    failureText,
  ]);

  const handleExportBookletPdf = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    try {
      const baseName = documentFileBase(metadata.title, `document-${BRAND_SLUG}`);
      const compiledBytes = await exportWorkspaceToPdfBytes({
        sourceDocs,
        pages,
        annotations,
        watermark,
        metadata,
        exportSettings,
        magic,
        postProcess: createBookletPdfBytes,
      });
      const bookletBytes = compiledBytes;
      await saveBytesToDisk(
        bookletBytes,
        `${baseName}-livret-booklet.pdf`,
        'application/pdf',
        'pdf'
      );
    } catch (err) {
      showToast(failureText(err, tx`Erreur lors de l’export`));
    } finally {
      setIsExporting(false);
    }
  }, [
    pages,
    sourceDocs,
    annotations,
    watermark,
    metadata,
    exportSettings,
    magic,
    saveBytesToDisk,
    showToast,
    failureText,
  ]);

  // Manual & Auto Crop handlers
  const handleApplyCropBox = useCallback(
    (cropBox: CropBoxNormalized | undefined, applyToAllPages: boolean) => {
      changeShownPages((p, idx) =>
        applyToAllPages || idx === activePageIndex ? { ...p, cropBox: cropBox ? { ...cropBox } : undefined } : p
      );
      if (!cropBox) {
        showToast(
          applyToAllPages
            ? tx`Marges réinitialisées sur toutes les pages`
            : tx`Marges réinitialisées sur la Page ${activePageIndex + 1}`
        );
      } else {
        setActiveTool('select');
        showToast(
          applyToAllPages
            ? tx`Recadrage appliqué aux ${pages.length} pages`
            : tx`Page ${activePageIndex + 1} recadrée`
        );
      }
    },
    [changeShownPages, activePageIndex, pages.length, showToast]
  );

  const handleAutoCropPage = useCallback(
    async (applyAll = false) => {
      const currentPage = pages[activePageIndex];
      if (!currentPage) return;
      const srcDoc = sourceDocs.find((s) => s.id === currentPage.sourceDocId);
      if (!srcDoc) return;
      try {
        const detected = await autoDetectWhitespaceCropBox(srcDoc, currentPage, annotations);
        changeShownPages((p, idx) => (applyAll || idx === activePageIndex ? { ...p, cropBox: detected } : p));
        showToast(
          applyAll
            ? tx`Auto-recadrage des marges blanches appliqué à tout le PDF`
            : tx`Marges blanches rognées automatiquement (Page ${activePageIndex + 1})`
        );
      } catch {
        showToast(tx`Impossible de détecter automatiquement les marges`);
      }
    },
    [pages, activePageIndex, sourceDocs, annotations, changeShownPages, showToast]
  );

  // Deskew handlers
  const handleUpdatePageDeskew = useCallback(
    (angleDeg: number, applyAll: boolean) => {
      changeShownPages((p, idx) => (applyAll || idx === activePageIndex ? { ...p, deskewAngle: angleDeg } : p));
      if (angleDeg === 0) {
        showToast(tx`Inclinaison réinitialisée à 0°`);
      }
    },
    [changeShownPages, activePageIndex, showToast]
  );

  const handleTriggerAutoDeskew = useCallback(async () => {
    const currentPage = pages[activePageIndex];
    if (!currentPage) return;
    const srcDoc = sourceDocs.find((s) => s.id === currentPage.sourceDocId);
    if (!srcDoc) return;
    try {
      showToast(tx`Analyse de l’inclinaison des lignes du scan en cours…`);
      const bestAngle = await autoDetectDeskewAngle(srcDoc, currentPage, annotations);
      changeShownPages((p, idx) => (idx === activePageIndex ? { ...p, deskewAngle: bestAngle } : p));
      showToast(
        bestAngle === 0
          ? tx`Page déjà parfaitement droite (0.0°)`
          : tx`Scan redressé automatiquement (${bestAngle > 0 ? '+' : ''}${bestAngle}°)`
      );
    } catch {
      showToast(tx`Erreur lors de l’auto-redressement`);
    }
  }, [pages, activePageIndex, sourceDocs, annotations, changeShownPages, showToast]);

  // Unlock password-protected PDF
  const handleUnlockProtectedPdfFile = useCallback(
    async (file: File, password: string) => {
      try {
        showToast(tx`Déverrouillage du PDF en cours…`);
        const buf = await file.arrayBuffer();
        const unlockedBytes = await unlockPasswordProtectedPdfBytes(
          new Uint8Array(buf),
          password
        );
        const cleanName = file.name.replace(/\.pdf$/i, '') + '-deverrouille.pdf';
        const {
          sourceDoc,
          pages: newPages,
          metadata: fileMeta,
        } = await inspectPdfBytes(unlockedBytes, cleanName);
        sourceDoc.contentHash = await contentHashOf(new Uint8Array(buf));
        sourceDoc.openedFile = file.name;
        sourceDoc.openedWithPassword = true;

        clearPdfjsCache();
        setSourceDocs([sourceDoc]);
        setPages(newPages);
        setAnnotations([]);
        setActivePageIndex(0);
        setSelectedAnnotationId(null);
        setMetadata(fileMeta);
        setUndoStack([]);
        setRedoStack([]);
        setActiveOriginFilePath(undefined);
        showToast(tx`PDF déverrouillé et ouvert (${newPages.length} pages)`);
        await saveBytesToDisk(unlockedBytes, cleanName, 'application/pdf', 'pdf');
      } catch (err) {
        console.error('Unlock PDF failed:', err);
        showToast(tx`Mot de passe incorrect ou chiffrement non pris en charge`);
      }
    },
    [saveBytesToDisk, showToast]
  );

  // Sanitize & Repair current PDF
  const handleSanitizeAndRepairCurrentPdf = useCallback(
    async (deepRebuild: boolean) => {
      if (pages.length === 0) return;
      setIsExporting(true);
      try {
        showToast(
          deepRebuild
            ? tx`Reconstruction profonde & réparation des pages…`
            : tx`Nettoyage Anti-Tracking & réparation XRef…`
        );
        const compiled = await exportWorkspaceToPdfBytes({
          sourceDocs,
          pages,
          annotations,
          watermark,
          metadata,
          exportSettings: {
            ...exportSettings,
            sanitizeAntiTracking: true,
          },
          magic,
          postProcess: (bytes) => sanitizeAndRepairPdfBytes(bytes, deepRebuild),
        });
        const cleanBytes = compiled;
        const baseName = documentFileBase(metadata.title, `document-${BRAND_SLUG}`);
        const told = await saveThenTell(
          cleanBytes,
          `${baseName}-${deepRebuild ? 'repare' : 'sanitized'}.pdf`,
          'application/pdf',
          'pdf'
        );
        if (!told) return;
        showToast(
          deepRebuild
            ? tx`PDF reconstruit et réparé avec succès`
            : tx`PDF nettoyé (Anti-Tracking & XRef) avec succès`
        );
      } catch (err) {
        console.error('Sanitize/Repair failed:', err);
        showToast(failureText(err, tx`Erreur lors de la réparation du PDF`));
      } finally {
        setIsExporting(false);
      }
    },
    [
      pages,
      sourceDocs,
      annotations,
      watermark,
      metadata,
      exportSettings,
      magic,
      saveBytesToDisk,
      showToast,
    ]
  );

  // ─── Enterprise Suite Handlers (Search, RGPD Batch, Forms, Cryptographic Seal, Legal Bates) ───
  const handleRunSearch = useCallback(
    async (
      queryText: string,
      mode: 'text' | 'rgpd-email' | 'rgpd-phone' | 'rgpd-iban' | 'rgpd-nir' = 'text'
    ) => {
      if (mode === 'text' && !queryText.trim()) {
        setSearchMatches([]);
        setActiveMatchIdx(0);
        return;
      }
      const results = await searchFullTextInWorkspace(sourceDocs, pages, annotations, queryText, mode);
      setSearchMatches(results);
      setActiveMatchIdx(0);
      if (results.length > 0) {
        showSearchMatch(results[0]);
        showToast(
          tx`${results.length} occurrence(s) trouvée(s) dans le document`
        );
      } else {
        showToast(tx`Aucune occurrence trouvée`);
      }
    },
    [sourceDocs, pages, annotations, showSearchMatch, showToast]
  );

  const handleBatchHighlightOrRedactMatches = useCallback(
    (action: 'highlight' | 'redact') => {
      if (searchMatches.length === 0) return;
      pushUndo();
      const newAnns: PageAnnotation[] = searchMatches.map((m, idx) => ({
        id: `ann_${action}_${Date.now()}_${idx}`,
        pageId: m.pageId,
        type: action,
        x: m.x,
        y: m.y,
        width: m.width,
        height: m.height,
        color: action === 'highlight' ? '#facc15' : '#f8fafc',
        backgroundColor: action === 'redact' ? '#09090b' : 'transparent',
        text: '',
      }));
      setAnnotations((prev) => [...prev, ...newAnns]);
      showToast(
        action === 'redact'
          ? tx`${newAnns.length} occurrence(s) caviardée(s) en noir (RGPD) sur tout le PDF`
          : tx`${newAnns.length} occurrence(s) surlignée(s) sur tout le PDF`
      );
    },
    [searchMatches, pushUndo, showToast]
  );

  const handleApplyFormFields = useCallback(
    async (updatedFields: PdfFormFieldItem[], flattenAfterFill: boolean) => {
      if (sourceDocs.length === 0) return;
      try {
        clearPdfjsCache();
        const nextSourceDocs: LoadedSourceDoc[] = [];
        for (const src of sourceDocs) {
          const docFields = updatedFields.filter((f) => f.sourceDocId === src.id);
          if (docFields.length > 0) {
            const newBytes = await applyFilledFormFieldsToSourceDoc(
              src.bytes,
              docFields,
              flattenAfterFill
            );
            nextSourceDocs.push({ ...src, bytes: newBytes });
          } else {
            nextSourceDocs.push(src);
          }
        }
        for (const f of updatedFields) forgetTypedValues(f.sourceDocId);
        setSourceDocs(nextSourceDocs);
        setActiveTabIsDirty(true);
        setFormFields(flattenAfterFill ? [] : updatedFields);
        showToast(
          flattenAfterFill
            ? tx`Formulaire rempli et aplati définitivement dans le PDF`
            : tx`Champs du formulaire mis à jour dans le PDF`
        );
      } catch (err) {
        console.error('Apply form fields failed:', err);
        showToast(tx`Erreur lors de l’application des champs du formulaire`);
      }
    },
    [sourceDocs, showToast]
  );

  const handlePlaceVisualCryptoSealOnPage = useCallback(async () => {
    const currentPage = pages[activePageIndex];
    if (!currentPage) return;
    try {
      const auditUuid = `KAOLU-${Date.now().toString(36).toUpperCase()}`;
      const badgeDataUrl = await renderCryptoSealCartoucheDataUrl(
        cryptoSeal,
        await printedFingerprint(),
        auditUuid,
        language
      );
      placeAnnotationOnActivePage('stamp', 0.62, 0.82, {
        imageDataUrl: badgeDataUrl,
        width: 0.42,
        height: 0.125,
      });
      showToast(sealUi(language, 'placed', { page: activePageIndex + 1 }));
    } catch {
      showToast(sealUi(language, 'failed'));
    }
  }, [pages, activePageIndex, printedFingerprint, cryptoSeal, placeAnnotationOnActivePage, showToast, language]);

  const handleExportCryptographicallySealedPdf = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    try {
      showToast(sealUi(language, 'working'));
      const file = await printedFingerprint();
      let auditUuid = '';
      const sealedBytes = await exportWorkspaceToPdfBytes({
        sourceDocs,
        pages,
        annotations,
        watermark,
        metadata,
        exportSettings,
        magic,
        postProcess: async (bytes, metadata) => {
          let out = bytes;
          if (legalBates.enabled || legalBates.batesEnabled) {
            out = await applyLegalHeaderFooterAndBatesToPdfBytes(
              out,
              legalBates,
              metadata.title || 'Document'
            );
          }
          const sealed = await sealPdfWithCryptographicProof(
            out,
            cryptoSeal,
            metadata.title || 'Document',
            annotations.length,
            language,
            file
          );
          auditUuid = sealed.auditUuid;
          return sealed.sealedBytes;
        },
      });
      const baseName = documentFileBase(metadata.title, `document-${BRAND_SLUG}`);
      const told = await saveThenTell(
        sealedBytes,
        `${baseName}-empreinte-sha256.pdf`,
        'application/pdf',
        'pdf'
      );
      if (told) showToast(sealUi(language, file ? 'exported' : 'exportedNone', { id: auditUuid }));
    } catch (err) {
      console.error('Fingerprint export failed:', err);
      showToast(failureText(err, sealUi(language, 'failed')));
    } finally {
      setIsExporting(false);
    }
  }, [
    pages,
    sourceDocs,
    annotations,
    watermark,
    metadata,
    exportSettings,
    magic,
    legalBates,
    cryptoSeal,
    printedFingerprint,
    saveThenTell,
    showToast, language,
  ]);

  const handleExportWithLegalBatesNow = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    try {
      const pdfBytes = await exportWorkspaceToPdfBytes({
        sourceDocs,
        pages,
        annotations,
        watermark,
        metadata,
        exportSettings,
        magic,
        postProcess: (bytes, metadata) =>
          applyLegalHeaderFooterAndBatesToPdfBytes(
            bytes,
            { ...legalBates, enabled: true },
            metadata.title || 'Document'
          ),
      });
      const baseName = documentFileBase(metadata.title, `document-${BRAND_SLUG}`);
      await saveBytesToDisk(
        pdfBytes,
        `${baseName}-bates-juridique.pdf`,
        'application/pdf',
        'pdf'
      );
    } catch (err) {
      showToast(failureText(err, tx`Erreur lors de l’export`));
    } finally {
      setIsExporting(false);
    }
  }, [
    pages,
    sourceDocs,
    annotations,
    watermark,
    metadata,
    exportSettings,
    magic,
    legalBates,
    saveBytesToDisk,
    showToast,
    failureText,
  ]);

  // Translate all detected paragraph blocks on the active page in 1 click
  const handleTranslateFullActivePage = useCallback(async () => {
    const currentPage = pages[activePageIndex];
    if (!currentPage) return;
    const srcDoc = sourceDocs.find((s) => s.id === currentPage.sourceDocId);
    if (!srcDoc) return;

    setIsTranslatingFullPage(true);
    showToast(
      tx`Analyse & traduction de tous les paragraphes de la Page ${activePageIndex + 1}…`
    );
    try {
      const spans = await extractNormalizedTextSpansForPage(srcDoc, currentPage, annotations);
      const blocks = autoDetectPageParagraphBlocks(spans);
      if (blocks.length === 0) {
        showToast(
          tx`Aucun paragraphe textuel détecté sur cette page (sélectionnez une zone manuellement)`
        );
        return;
      }

      pushUndo();
      // Remove existing translations on this page before placing full-page translations
      setAnnotations((prev) =>
        prev.filter(
          (a) => !(a.pageId === currentPage.id && a.type === 'translation')
        )
      );

      for (let i = 0; i < blocks.length; i++) {
        const blk = blocks[i];
        const annId = `ann_tr_page_${Date.now()}_${i}`;
        const boxAreaPts = blk.width * 595 * (blk.height * 842);
        const charCount = Math.max(20, blk.text.length);
        const estimatedFontSizePt = Math.max(
          8.5,
          Math.min(
            13.5,
            Math.round(Math.sqrt(boxAreaPts / (charCount * 0.68)) * 10) / 10
          )
        );
        const placeholderAnn: PageAnnotation = {
          id: annId,
          pageId: currentPage.id,
          type: 'translation',
          x: blk.x,
          y: blk.y,
          width: blk.width,
          height: blk.height,
          text: tx`Traduction en cours…`,
          sourceText: blk.text,
          sourceLang: translateSourceLang,
          targetLang: translateTargetLang,
          translationDisplayMode: translateDisplayMode,
          isTemporary: translateIsTemporary,
          fontSize: estimatedFontSizePt,
          color: '#0f172a',
          backgroundColor: '#ffffff',
        };
        setAnnotations((prev) => [...prev, placeholderAnn]);

        const res = await translateTextHybrid(
          blk.text,
          translateSourceLang,
          translateTargetLang
        );
        setAnnotations((prev) =>
          prev.map((a) =>
            a.id === annId
              ? {
                  ...a,
                  text: res.translatedText,
                  sourceLang: res.detectedSourceLang || translateSourceLang,
                }
              : a
          )
        );
      }

      const targetInfo = TRANSLATION_LANGUAGES.find(
        (l) => l.code === translateTargetLang
      );
      showToast(
        tx`${blocks.length} paragraphe(s) traduit(s) sur place vers ${targetInfo?.flag || ''} ${targetInfo?.label || translateTargetLang}`
      );
    } catch {
      showToast(tx`Erreur lors de la traduction intégrale de la page`);
    } finally {
      setIsTranslatingFullPage(false);
    }
  }, [
    pages,
    activePageIndex,
    sourceDocs,
    pushUndo,
    translateSourceLang,
    translateTargetLang,
    translateDisplayMode,
    translateIsTemporary,
    showToast,
  ]);

  const fitPageToViewport = useCallback(
    (silent = false) => {
      const viewport = mainViewportRef.current;
      const p = pages[activePageIndex] || pages[0];
      if (!viewport || !p) return;
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
      const horizontalPad = isMobile ? 16 : 56;
      const availWidth = Math.max(240, viewport.clientWidth - horizontalPad);
      const rot = ((p.rotation % 360) + 360) % 360;
      const baseW = rot === 90 || rot === 270 ? p.height : p.width;
      const croppedW = baseW * (p.cropBox ? p.cropBox.width : 1);
      const isPairedSpread =
        spreadTwoPageMode &&
        pages.length > 1 &&
        !(coverPageSolo && activePageIndex === 0);
      const targetContentW = isPairedSpread ? croppedW * 2 * 0.78 + 20 : croppedW;
      const nextZoom = Math.max(
        0.25,
        Math.min(3.0, +(availWidth / Math.max(120, targetContentW)).toFixed(2))
      );
      setZoom(nextZoom);
      if (!silent) {
        showToast(`${t('view.fitWidth')} (${Math.round(nextZoom * 100)}%)`);
      }
    },
    [pages, activePageIndex, spreadTwoPageMode, coverPageSolo, showToast, t]
  );

  const handleFitWidth = useCallback(() => {
    fitPageToViewport(false);
  }, [fitPageToViewport]);

  // Automatically fit PDF / EPUB / Document page width cleanly on iOS/Android & on tab open / rotation
  const lastFittedDocKeyRef = useRef<string>('');
  useEffect(() => {
    if (pages.length === 0) {
      lastFittedDocKeyRef.current = '';
      setMobileSheet(null);
      return;
    }
    const firstPage = pages[0];
    const docKey = `${activeTabId || 'single'}_${firstPage?.id || ''}_${isMobileViewport ? 'm' : 'd'}_${spreadTwoPageMode ? '2p' : '1p'}`;
    if (lastFittedDocKeyRef.current === docKey) return;
    lastFittedDocKeyRef.current = docKey;

    const rafId = window.requestAnimationFrame(() => {
      const viewport = mainViewportRef.current;
      if (!viewport || !firstPage) return;
      if (isMobileViewport) {
        fitPageToViewport(true);
        viewport.scrollLeft = 0;
        viewport.scrollTop = 0;
      } else {
        // On desktop, auto-fit only if the page at current zoom would overflow the viewport horizontally
        const rot = ((firstPage.rotation % 360) + 360) % 360;
        const baseW = rot === 90 || rot === 270 ? firstPage.height : firstPage.width;
        if (baseW * 1.1 > viewport.clientWidth - 48) {
          fitPageToViewport(true);
        }
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pages, activeTabId, isMobileViewport, spreadTwoPageMode, fitPageToViewport]);

  useEffect(() => {
    if (!isMobileViewport || pages.length === 0) return;
    const onOrient = () => {
      window.setTimeout(() => fitPageToViewport(true), 120);
    };
    window.addEventListener('orientationchange', onOrient);
    return () => window.removeEventListener('orientationchange', onOrient);
  }, [isMobileViewport, pages.length, fitPageToViewport]);

  const reviewAnnotations = useMemo(() => {
    const pageIndexById = new Map<string, number>();
    pages.forEach((p, idx) => pageIndexById.set(p.id, idx));
    return annotations
      .filter(
        (a) =>
          a.type === 'sticky-note' ||
          a.type === 'highlight' ||
          a.type === 'underline' ||
          a.type === 'strikethrough' ||
          a.type === 'callout'
      )
      .map((a) => ({
        ann: a,
        pageIndex: pageIndexById.get(a.pageId) ?? 0,
      }))
      .sort((a, b) => a.pageIndex - b.pageIndex || a.ann.y - b.ann.y);
  }, [annotations, pages]);

  const handleExportReviewSheetMarkdown = useCallback(async () => {
    if (reviewAnnotations.length === 0) {
      showToast(tx`Aucune note ou surlignage à exporter`);
      return;
    }
    const report = await safeRedactionReport({ sourceDocs, pages, annotations });
    const lines: string[] = [
      tx`# Notes de relecture — ${report.title(metadata.title || '') || 'Document'}`,
      ``,
      `- **Date** : ${new Date().toLocaleString(localeBcp47)}`,
      tx`- **Annotations** : ${reviewAnnotations.length}`,
      ``,
      `---`,
      ``,
    ];
    let currentPage = -1;
    for (const { ann, pageIndex } of reviewAnnotations) {
      if (pageIndex !== currentPage) {
        currentPage = pageIndex;
        lines.push(`## Page ${pageIndex + 1}`, ``);
      }
      const badge =
        ann.type === 'sticky-note'
          ? ann.noteResolved
            ? tx`Note (Résolue)`
            : 'Note'
          : ann.type === 'highlight'
          ? tx`Surlignage`
          : ann.type === 'underline'
          ? tx`Souligné`
          : ann.type === 'strikethrough'
          ? tx`Texte barré`
          : tx`Légende`;
      const content = report.note(ann, (ann.text || ann.snappedText || tx`(Zone annotée)`).trim());
      const author = report.note(ann, ann.noteAuthor || '');
      lines.push(`- **${badge}**${author ? ` _(${author})_` : ''} : ${content ?? safetyString(language, 'coveredPassage')}`);
      if (content !== null && ann.noteReplies && ann.noteReplies.length > 0) {
        for (const rep of ann.noteReplies) {
          lines.push(`  - ↳ **${report.note(ann, rep.author)}** : ${report.note(ann, rep.text)}`);
        }
      }
    }
    const mdBytes = new TextEncoder().encode(lines.join('\n'));
    const safeTitle = documentFileBase(metadata.title, 'relecture');
    await saveBytesToDisk(
      mdBytes,
      `Fiche-Relecture-${safeTitle}.md`,
      'text/markdown;charset=utf-8',
      'md'
    );
  }, [reviewAnnotations, sourceDocs, pages, annotations, metadata.title, language, localeBcp47, saveBytesToDisk, showToast]);

  const spreadRows = useMemo<number[][]>(() => {
    if (pages.length === 0) return [];
    if (!spreadTwoPageMode || pages.length === 1) {
      return pages.map((_, idx) => [idx]);
    }
    const rows: number[][] = [];
    let i = 0;
    if (coverPageSolo) {
      rows.push([0]);
      i = 1;
    }
    while (i < pages.length) {
      if (i + 1 < pages.length) {
        rows.push([i, i + 1]);
        i += 2;
      } else {
        rows.push([i]);
        i += 1;
      }
    }
    return rows;
  }, [pages, spreadTwoPageMode, coverPageSolo]);

  const activeSpreadRowIdx = useMemo(() => {
    const found = spreadRows.findIndex((row) => row.includes(activePageIndex));
    return found >= 0 ? found : 0;
  }, [spreadRows, activePageIndex]);

  const activeSpreadRow = spreadRows[activeSpreadRowIdx] || [activePageIndex];

  // ─── v1.8.0 Handlers: Smart Autofill, Local AI Audit Fixes, Wireless QR Bridge ───
  /** Pose une mention entière : le cadre est mesuré avec la police du PDF, et reste dans la page. */
  const placeMention = useCallback(
    async (text: string, normX: number, normY: number, idx: number, look: Partial<PageAnnotation> = {}) => {
      const page = pages[idx];
      if (!page) return;
      const fontSize = look.fontSize ?? 11.5;
      const box = await measuredTextBox(text, page, { fontSize, maxWidth: 0.9 });
      const within = (at: number, size: number) => Math.max(0.02, Math.min(0.98 - size, at));
      placeAnnotationOnActivePage(
        'text',
        normX,
        normY,
        {
          ...box,
          x: within(normX - 0.14, box.width),
          y: within(normY - 0.0275, box.height),
          color: '#0f172a',
          backgroundColor: 'transparent',
          ...look,
          fontSize,
        },
        idx
      );
    },
    [pages, placeAnnotationOnActivePage]
  );

  const handleDropAutofillTextAt = useCallback(
    async (snippetText: string, normX: number, normY: number, targetPageIdx?: number) => {
      const clean = snippetText.trim();
      if (!clean) return;
      const idx = typeof targetPageIdx === 'number' ? targetPageIdx : activePageIndex;
      await placeMention(clean, normX, normY, idx);
      showToast(tx`« ${clean.slice(0, 28)} » déposé sur la Page ${idx + 1}`);
    },
    [activePageIndex, placeMention, showToast]
  );

  const handlePlaceAutofillSnippet = useCallback(
    async (snippetText: string) => {
      const clean = snippetText.trim();
      if (!clean) return;
      await placeMention(clean, 0.34, 0.72, activePageIndex);
      showToast(tx`« ${clean.slice(0, 28)} » apposé sur la Page ${activePageIndex + 1}`);
    },
    [activePageIndex, placeMention, showToast]
  );

  const handleAutofillPdfForms = useCallback(
    async (profile: AutofillProfile) => {
      if (formFields.length === 0) {
        showToast(
          noticeString(language, 'noFormFields')
        );
        return;
      }
      const fullParts = profile.fullName.trim().split(/\s+/).filter(Boolean);
      const firstName = fullParts[0] || '';
      const lastName = fullParts.length > 1 ? fullParts.slice(1).join(' ') : profile.fullName.trim();
      const todayStr = new Date().toLocaleDateString(localeBcp47);

      let filledCount = 0;
      const updatedFields: PdfFormFieldItem[] = formFields.map((field) => {
        if (field.type !== 'text') return field;
        const key = `${field.name} ${field.label}`.toLowerCase();
        let nextVal = '';

        if (/(e-?mail|courriel|mail)/.test(key) && profile.email.trim()) {
          nextVal = profile.email.trim();
        } else if (/(tel|téléphone|telephone|phone|mobile|portable)/.test(key) && profile.phone.trim()) {
          nextVal = profile.phone.trim();
        } else if (
          /(société|societe|entreprise|company|organi[sz]ation|raison\s*sociale)/.test(key) &&
          profile.company.trim()
        ) {
          nextVal = profile.company.trim();
        } else if (
          /(fonction|poste|qualité|qualite|role|job|titre\s*pro)/.test(key) &&
          profile.role.trim()
        ) {
          nextVal = profile.role.trim();
        } else if (/(ville|commune|city|lieu|fait\s*[àa])/.test(key) && profile.city.trim()) {
          nextVal = profile.city.trim();
        } else if (/(adresse|address|rue|domicile|voie)/.test(key) && profile.address.trim()) {
          nextVal = profile.address.trim();
        } else if (/(site|website|web|url)/.test(key) && profile.website.trim()) {
          nextVal = profile.website.trim();
        } else if (/(prénom|prenom|first_?name|given)/.test(key) && firstName) {
          nextVal = firstName;
        } else if (/(last_?name|surname|nom\s*de\s*famille)/.test(key) && lastName) {
          nextVal = lastName;
        } else if (
          /(nom\s*complet|full_?name|\bnom\b|\bname\b|signataire)/.test(key) &&
          profile.fullName.trim()
        ) {
          nextVal = profile.fullName.trim();
        } else if (/(\bdate\b|fait\s*le|jour)/.test(key)) {
          nextVal = todayStr;
        }

        if (nextVal) {
          filledCount += 1;
          return { ...field, value: nextVal };
        }
        return field;
      });

      if (filledCount === 0) {
        showToast(
          noticeString(language, 'fillDetailsFirst', { panel: t('autofill.title') })
        );
        return;
      }

      await handleApplyFormFields(updatedFields, false);
      showToast(
        noticeString(language, 'formFilled', { count: filledCount })
      );
    },
    [formFields, localeBcp47, language, handleApplyFormFields, showToast]
  );

  const handleHighlightAuditFinding = useCallback(
    (finding: LocalAuditFinding) => {
      const targetPage = pages[finding.pageIndex];
      if (!targetPage) return;
      navigateToPage(finding.pageIndex);
      if (finding.targetLine) {
        pushUndo();
        const line = finding.targetLine;
        const ann: PageAnnotation = {
          id: `ann_audit_hl_${Date.now()}`,
          pageId: targetPage.id,
          type: 'highlight',
          x: Math.max(0, line.x - 0.004),
          y: Math.max(0, line.y - 0.002),
          width: Math.min(1 - line.x, line.width + 0.008),
          height: Math.min(1 - line.y, line.height + 0.004),
          color: finding.severity === 'error' ? '#fb7185' : '#facc15',
          backgroundColor: 'transparent',
          snappedText: line.text,
          isTemporary: true,
        };
        setAnnotations((prev) => [...prev, ann]);
        setSelectedAnnotationId(ann.id);
      }
      setAiAuditOpen(false);
      showToast(tx`Point d’attention mis en évidence (Page ${finding.pageNumber})`);
    },
    [pages, navigateToPage, pushUndo, showToast]
  );

  const handleApplyAuditFindingFix = useCallback(
    (finding: LocalAuditFinding) => {
      const targetPage = pages[finding.pageIndex];
      if (!targetPage) return;
      navigateToPage(finding.pageIndex);

      if (finding.targetLine) {
        const line = finding.targetLine;
        const replacementText = finding.suggestedReplacement ?? line.text;
        const ratio =
          line.text.length > 0
            ? Math.max(1, replacementText.length / line.text.length)
            : 1.15;
        const expandedW = Math.min(0.96 - line.x, Math.max(line.width, line.width * ratio + 0.01));

        pushUndo();
        const existing = annotations.find(
          (a) =>
            a.pageId === targetPage.id &&
            a.isNativeTextEdit &&
            Math.abs(a.x - line.x) < 0.012 &&
            Math.abs(a.y - line.y) < 0.012
        );

        if (existing) {
          setAnnotations((prev) =>
            prev.map((a) =>
              a.id === existing.id
                ? { ...a, text: replacementText, width: Math.max(a.width, expandedW) }
                : a
            )
          );
          setSelectedAnnotationId(existing.id);
        } else {
          const editAnn: PageAnnotation = {
            id: `ann_audit_fix_${Date.now()}`,
            pageId: targetPage.id,
            type: 'text',
            isNativeTextEdit: true,
            originalText: line.text,
            text: replacementText,
            x: line.x,
            y: line.y,
            width: expandedW,
            height: line.height,
            fontSize: line.fontSizePt,
            fontFamily: line.fontFamily,
            fontWeight: line.fontWeight,
            fontStyle: line.fontStyle,
            color: '#0f172a',
            backgroundColor: '#ffffff',
          };
          setAnnotations((prev) => [...prev, editAnn]);
          setSelectedAnnotationId(editAnn.id);
        }
        setActiveTool('edit-pdf-text');
        setAiAuditOpen(false);
        showToast(
          finding.suggestedReplacement
            ? tx`Correction appliquée sur place (Page ${finding.pageNumber})`
            : tx`Ligne ouverte en édition directe (Page ${finding.pageNumber})`
        );
      } else {
        setActiveTool('edit-pdf-text');
        setAiAuditOpen(false);
      }
    },
    [pages, annotations, navigateToPage, pushUndo, showToast]
  );

  const handleReceiveQrSignature = useCallback(
    async (dataUrl: string, inkColor: string, saveToVault: boolean) => {
      const sigItem: SignatureItem = {
        id: `sig_qr_${Date.now()}`,
        name: `Mobile (${new Date().toLocaleTimeString(localeBcp47, {
          hour: '2-digit',
          minute: '2-digit',
        })})`,
        category: 'signature',
        mode: 'drawn',
        dataUrl,
        color: inkColor || '#0f172a',
        createdAt: Date.now(),
      };

      if (saveToVault) {
        persistVault([sigItem, ...vault]);
      }
      setPendingSignature(sigItem);

      if (pages.length === 0) {
        const blankBytes = await createBlankPagePdfBytes('portrait');
        const title = 'Signature Mobile';
        const { sourceDoc, pages: blankPages, metadata: blankMeta } = await inspectPdfBytes(
          blankBytes,
          `${title}.pdf`
        );
        const firstPage = blankPages[0];
        const newAnn: PageAnnotation = {
          id: `ann_qrsig_${Date.now()}`,
          pageId: firstPage.id,
          type: 'signature',
          x: 0.34,
          y: 0.68,
          width: 0.28,
          height: 0.1,
          imageDataUrl: dataUrl,
          signatureId: sigItem.id,
        };
        const newId = `tab_${Date.now()}_qr`;
        const newTab: WorkspaceTabItem = {
          id: newId,
          title,
          sourceDocs: [sourceDoc],
          pages: blankPages,
          annotations: [newAnn],
          activePageIndex: 0,
          metadata: { ...blankMeta, title },
          watermark,
          undoStack: [],
          redoStack: [],
          markdownSource: null,
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newId);
        setSourceDocs([sourceDoc]);
        setPages(blankPages);
        setAnnotations([newAnn]);
        setActivePageIndex(0);
        setSelectedAnnotationId(newAnn.id);
      } else {
        placeAnnotationOnActivePage('signature', 0.36, visibleMiddleOfActivePage() ?? 0.76, {
          imageDataUrl: dataUrl,
          signatureId: sigItem.id,
        });
      }

      setQrBridgeOpen(false);
      showToast(
        noticeString(language, 'mobileSignature')
      );
    },
    [
      localeBcp47,
      vault,
      persistVault,
      pages.length,
      watermark,
      placeAnnotationOnActivePage,
      visibleMiddleOfActivePage,
      language,
      showToast,
    ]
  );

  const handleReceiveQrScanPhoto = useCallback(
    async (dataUrl: string, scanTarget: 'scan-modal' | 'append-page') => {
      try {
        const fileName = `Scan-Mobile-A4-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.jpg`;
        const file = new File([dataUrlBytes(dataUrl)], fileName, { type: dataUrl.slice(5, dataUrl.indexOf(';')) || 'image/jpeg' });
        const dt = new DataTransfer();
        dt.items.add(file);
        // On the computer the tool waits for the document: opening one closes the tool already shown.
        if (deskLayout && scanTarget === 'scan-modal') pendingDeskTool.current = 'straighten';
        await handleFilesSelected(dt.files, pages.length > 0 ? 'merge' : 'new-tab');
        setQrBridgeOpen(false);
        if (!deskLayout && scanTarget === 'scan-modal') {
          setSmartStudioTab('smartphone-scan');
          setSmartStudioOpen(true);
        }
        showToast(
          noticeString(language, 'mobileScan')
        );
        return true;
      } catch (err) {
        pendingDeskTool.current = null;
        console.error('QR scan receive failed:', err);
        showToast(tx`Erreur lors de la réception de la photo mobile`);
        return false;
      }
    },
    [deskLayout, handleFilesSelected, pages.length, language, showToast]
  );

  const handleReceiveQrQuickNote = useCallback(
    (noteText: string) => {
      const clean = noteText.trim();
      if (!clean || pages.length === 0) return;
      void placeMention(clean, 0.5, 0.5, activePageIndex, { fontSize: 12, backgroundColor: '#fef9c3' });
      showToast(tx`Note reçue du smartphone (Page ${activePageIndex + 1})`);
    },
    [pages.length, activePageIndex, placeMention, showToast]
  );

  // Reset external drag overlay safely if drag leaves window or finishes anywhere
  useEffect(() => {
    const resetExternalDrag = () => {
      externalDragDepthRef.current = 0;
      setIsDraggingExternalFiles(false);
    };
    window.addEventListener('dragend', resetExternalDrag);
    window.addEventListener('drop', resetExternalDrag);
    window.addEventListener('blur', resetExternalDrag);
    return () => {
      window.removeEventListener('dragend', resetExternalDrag);
      window.removeEventListener('drop', resetExternalDrag);
      window.removeEventListener('blur', resetExternalDrag);
    };
  }, []);

  // Direct Workspace Clipboard Paste (Ctrl+V: Screenshots/Images, Copied Kaolu Annotations across Pages/Tabs, or Plain Text)
  useEffect(() => {
    const anyModalOpen =
      commandPaletteOpen ||
      settingsModalOpen ||
      sigModalOpen ||
      organizerOpen ||
      utilitiesOpen ||
      compareModalOpen ||
      enterpriseModalOpen ||
      smartStudioOpen ||
      shortcutsOpen ||
      bugReportOpen ||
      qrBridgeOpen ||
      lanTransferOpen ||
      batchStudioOpen ||
      aiAuditOpen ||
      officeExportOpen ||
      presentationDecorOpen ||
      autoParapheurOpen ||
      formsSignersOpen ||
      presentationStageOpen ||
      presExportOpen ||
      templateGalleryOpen ||
      autoRedactOpen ||
      printModalOpen ||
      searchableOcrOpen ||
      antiUsurpationOpen ||
      invoiceAccountingOpen ||
      mediaCompressorOpen ||
      Boolean(pendingEncryptedPdf) ||
      Boolean(unsavedPrompt) ||
      questionOpen;

    const onPaste = (e: ClipboardEvent) => {
      if (anyModalOpen) return;
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(targetEl?.isContentEditable)
      ) {
        return;
      }

      // Files (copied in the file explorer, several images, a PDF, a screenshot): same path as a
      // drop. A single image over an open document keeps its old meaning below (an annotation).
      const pasted = extractPastedFiles(e.clipboardData);
      const lone = pasted.files.length === 1 && pasted.files[0].type.startsWith('image/');
      if (pasted.files.length > 0 && !(lone && pages.length > 0)) {
        e.preventDefault();
        const dt = new DataTransfer();
        pasted.files.forEach((f) => dt.items.add(f));
        void handleFilesSelected(dt.files, pages.length === 0 ? 'new-tab' : 'merge');
        showToast(
          pasted.skipped > 0 ? t('paste.skipped') : `${t('paste.opened')} (${pasted.files.length})`
        );
        return;
      }

      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((it) => it.type.startsWith('image/'));
      if (imgItem) {
        const file = imgItem.getAsFile();
        if (file) {
          e.preventDefault();
          if (pages.length === 0) {
            const namedFile = new File(
              [file],
              `Capture-Presse-Papiers-${new Date()
                .toISOString()
                .slice(11, 19)
                .replace(/:/g, '')}.png`,
              { type: file.type || 'image/png' }
            );
            const dt = new DataTransfer();
            dt.items.add(namedFile);
            handleFilesSelected(dt.files, 'new-tab');
            showToast(tx`Image du presse-papiers ouverte comme nouveau PDF`);
            return;
          }

          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = reader.result as string;
            const probe = new Image();
            probe.onload = () => {
              const curPage = pages[activePageIndex];
              const pageAspect =
                curPage && curPage.height > 0 ? curPage.width / curPage.height : 0.707;
              const imgAspect =
                probe.naturalHeight > 0
                  ? probe.naturalWidth / probe.naturalHeight
                  : 1.4;
              const w = 0.34;
              const h = Math.max(
                0.05,
                Math.min(0.65, (w * pageAspect) / Math.max(0.2, imgAspect))
              );
              const { x: hx, y: hy } = lastHoverNormRef.current;
              placeAnnotationOnActivePage('image', hx, hy, {
                imageDataUrl: dataUrl,
                width: w,
                height: h,
              });
              showToast(
                tx`Image collée sur la Page ${activePageIndex + 1} (Ctrl+V)`
              );
            };
            probe.src = dataUrl;
          };
          reader.readAsDataURL(file);
          return;
        }
      }

      const plainText = e.clipboardData?.getData('text/plain') || '';
      if (
        copiedAnnotationRef.current &&
        (plainText === '__KAONA_ANNOTATION_CLIP__' || !plainText.trim()) &&
        pages.length > 0
      ) {
        e.preventDefault();
        const curPage = pages[activePageIndex];
        if (!curPage) return;
        pushUndo();
        const srcAnn = copiedAnnotationRef.current.ann;
        const offset = srcAnn.pageId === curPage.id ? 0.025 : 0;
        const nextX = Math.max(0.01, Math.min(1 - srcAnn.width, srcAnn.x + offset));
        const nextY = Math.max(0.01, Math.min(1 - srcAnn.height, srcAnn.y + offset));
        const dx = nextX - srcAnn.x;
        const dy = nextY - srcAnn.y;
        const cloned: PageAnnotation = {
          ...copyAnnotation(srcAnn, `ann_paste_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, curPage.id),
          x: nextX,
          y: nextY,
          ...(srcAnn.startPoint
            ? {
                startPoint: {
                  x: Math.max(0, Math.min(1, srcAnn.startPoint.x + dx)),
                  y: Math.max(0, Math.min(1, srcAnn.startPoint.y + dy)),
                },
              }
            : {}),
          ...(srcAnn.endPoint
            ? {
                endPoint: {
                  x: Math.max(0, Math.min(1, srcAnn.endPoint.x + dx)),
                  y: Math.max(0, Math.min(1, srcAnn.endPoint.y + dy)),
                },
              }
            : {}),
        };
        setAnnotations((prev) => [...prev, cloned]);
        setSelectedAnnotationId(cloned.id);
        showToast(tx`Élément collé sur la Page ${activePageIndex + 1}`);
        return;
      }

      const trimmed = plainText.trim();
      if (trimmed && trimmed !== '__KAONA_ANNOTATION_CLIP__' && pages.length > 0) {
        e.preventDefault();
        const { x: hx, y: hy } = lastHoverNormRef.current;
        void placeMention(trimmed.replace(/\r\n?/g, '\n'), hx, hy, activePageIndex, { fontSize: 13 });
        showToast(tx`Texte collé sur la Page ${activePageIndex + 1} (Ctrl+V)`);
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [
    commandPaletteOpen,
    settingsModalOpen,
    sigModalOpen,
    organizerOpen,
    utilitiesOpen,
    compareModalOpen,
    enterpriseModalOpen,
    smartStudioOpen,
    shortcutsOpen,
    bugReportOpen,
    qrBridgeOpen,
    lanTransferOpen,
    batchStudioOpen,
    aiAuditOpen,
    officeExportOpen,
    presentationDecorOpen,
    autoParapheurOpen,
    formsSignersOpen,
    presentationStageOpen,
    presExportOpen,
    templateGalleryOpen,
    autoRedactOpen,
    printModalOpen,
    searchableOcrOpen,
    antiUsurpationOpen,
    invoiceAccountingOpen,
    mediaCompressorOpen,
    pendingEncryptedPdf,
    unsavedPrompt,
    questionOpen,
    pages,
    activePageIndex,
    handleFilesSelected,
    placeMention,
    pushUndo,
    showToast,
    t,
  ]);

  // Keyboard shortcuts, Spacebar Hand-Pan & Precision Arrow-Key Nudge
  useEffect(() => {
    const anyModalOpen =
      commandPaletteOpen ||
      settingsModalOpen ||
      sigModalOpen ||
      organizerOpen ||
      utilitiesOpen ||
      compareModalOpen ||
      enterpriseModalOpen ||
      smartStudioOpen ||
      shortcutsOpen ||
      bugReportOpen ||
      qrBridgeOpen ||
      lanTransferOpen ||
      batchStudioOpen ||
      aiAuditOpen ||
      officeExportOpen ||
      presentationDecorOpen ||
      autoParapheurOpen ||
      formsSignersOpen ||
      presentationStageOpen ||
      presExportOpen ||
      templateGalleryOpen ||
      autoRedactOpen ||
      printModalOpen ||
      searchableOcrOpen ||
      antiUsurpationOpen ||
      invoiceAccountingOpen ||
      mediaCompressorOpen ||
      Boolean(pendingEncryptedPdf) ||
      Boolean(unsavedPrompt) ||
      questionOpen;

    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      const isInput =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(targetEl?.isContentEditable);

      const mod = e.ctrlKey || e.metaKey;

      // Universal Command Palette (Ctrl+K or F1)
      if ((mod && e.key.toLowerCase() === 'k') || e.key === 'F1') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }

      // Zen Reading Mode (F11) — hides all chrome, sidebars & toolbars
      if (e.key === 'F11' && !anyModalOpen && pages.length > 0) {
        e.preventDefault();
        setZenMode((v) => !v);
        return;
      }

      // Native Print Preview & System Print Studio (Ctrl+P)
      if (mod && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (pages.length > 0) {
          handleOpenPrintPreview();
        }
        return;
      }

      if (commandPaletteOpen) return;

      // Open file (Ctrl+O)
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openFileInputRef.current?.click();
        return;
      }

      // Open Settings (Ctrl+,)
      if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsInitialSection('app');
        setSettingsModalOpen((v) => !v);
        return;
      }

      // Copy native selected PDF text OR selected Kaolu annotation (Ctrl+C)
      if (mod && e.key.toLowerCase() === 'c' && !isInput && !anyModalOpen) {
        const selText = window.getSelection()?.toString().trim() || '';
        if (selText.length > 0) {
          // Let native browser copy proceed uninterrupted
          showToast(tx`Texte sélectionné copié dans le presse-papiers (Ctrl+C)`);
          return;
        }
        if (selectedAnnotationId) {
          const targetAnn = annotations.find((a) => a.id === selectedAnnotationId);
          if (targetAnn) {
            e.preventDefault();
            copiedAnnotationRef.current = {
              ann: { ...targetAnn },
              copiedAt: Date.now(),
            };
            navigator.clipboard
              ?.writeText('__KAONA_ANNOTATION_CLIP__')
              .catch(() => {});
            showToast(
              tx`Élément copié — Ctrl+V pour le coller sur n’importe quelle page ou onglet`
            );
            return;
          }
        }
      }

      // Close active tab (Ctrl+W)
      if (mod && e.key.toLowerCase() === 'w' && !anyModalOpen && activeTabId) {
        e.preventDefault();
        handleCloseTab(activeTabId);
        return;
      }

      // Switch tabs (Ctrl+Tab)
      if (e.ctrlKey && e.key === 'Tab' && tabs.length > 1 && !anyModalOpen) {
        e.preventDefault();
        const curIdx = tabs.findIndex((tb) => tb.id === activeTabId);
        const nextIdx = e.shiftKey
          ? (curIdx - 1 + tabs.length) % tabs.length
          : (curIdx + 1) % tabs.length;
        if (tabs[nextIdx]) {
          handleSwitchTab(tabs[nextIdx].id);
        }
        return;
      }

      if (mod && e.key.toLowerCase() === 'f' && pages.length > 0) {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (mod && e.key.toLowerCase() === 't') {
        e.preventDefault();
        openNewTabInputRef.current?.click();
      } else if (mod && e.key.toLowerCase() === 'z') {
        if (!isInput) {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        }
      } else if (mod && e.key.toLowerCase() === 'y') {
        if (!isInput) {
          e.preventDefault();
          handleRedo();
        }
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (pages.length > 0) {
          if (e.shiftKey) {
            handleSaveAsPdf();
          } else {
            handleSaveInPlaceOrPrompt();
          }
        }
      } else if (mod && (e.key === '=' || e.key === '+') && pages.length > 0) {
        e.preventDefault();
        setZoom((z) => Math.min(2.4, +(z + 0.15).toFixed(2)));
      } else if (mod && e.key === '-' && pages.length > 0) {
        e.preventDefault();
        setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)));
      } else if (mod && e.key === '\\' && pages.length > 0) {
        e.preventDefault();
        setSplitViewOpen((v) => !v);
      } else if (mod && e.key === '0' && pages.length > 0) {
        e.preventDefault();
        handleFitWidth();
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        !isInput &&
        !anyModalOpen &&
        selectedAnnotationId
      ) {
        e.preventDefault();
        handleDeleteAnnotation(selectedAnnotationId);
      } else if (mod && e.key.toLowerCase() === 'd' && !isInput && pages.length > 0) {
        e.preventDefault();
        if (selectedAnnotationId) {
          handleDuplicateAnnotation(selectedAnnotationId);
        } else {
          handleClonePage(activePageIndex);
        }
      } else if (e.key === 'Escape' && !e.defaultPrevented && !isInput && !anyModalOpen) {
        if (contextMenu) {
          setContextMenu(null);
        } else if (proStudiosMenuOpen) {
          setProStudiosMenuOpen(false);
        } else if (themeMenuOpen) {
          setThemeMenuOpen(false);
        } else if (activeTool !== 'select') {
          setActiveTool('select');
        } else if (selectedAnnotationId) {
          setSelectedAnnotationId(null);
        } else if (searchOpen) {
          setSearchOpen(false);
        } else if (zenMode) {
          setZenMode(false);
        }
      } else if (
        e.code === 'Space' &&
        !isInput &&
        !anyModalOpen &&
        !mod &&
        pages.length > 0
      ) {
        e.preventDefault();
        if (!e.repeat) {
          setIsSpacePanning(true);
        }
      } else if (
        !isInput &&
        !anyModalOpen &&
        !mod &&
        !e.altKey &&
        selectedAnnotationId &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 0.012 : 0.0025;
        const dx =
          e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy =
          e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const now = Date.now();
        if (now - lastNudgeUndoAtRef.current > 900) {
          pushUndo();
          lastNudgeUndoAtRef.current = now;
        }
        setAnnotations((prev) =>
          prev.map((a) =>
            a.id === selectedAnnotationId
              ? {
                  ...a,
                  x: Math.max(0, Math.min(1 - a.width, a.x + dx)),
                  y: Math.max(0, Math.min(1 - a.height, a.y + dy)),
                }
              : a
          )
        );
      } else if (!isInput && !anyModalOpen && !mod && !e.altKey && pages.length > 0) {
        const lower = e.key.toLowerCase();
        if (e.shiftKey && lower === 's') {
          e.preventDefault();
          setActiveTool((prev) => (prev === 'snippet' ? 'select' : 'snippet'));
          showToast(tx`Tracez un cadre sur la page pour épingler un extrait (Shift+S)`);
        } else if (lower === 'v') {
          e.preventDefault();
          setActiveTool('select');
        } else if (lower === 'h') {
          e.preventDefault();
          setActiveTool((prev) => (prev === 'pan' ? 'select' : 'pan'));
        } else if (lower === 't') {
          e.preventDefault();
          setActiveTool((prev) => (prev === 'text' ? 'select' : 'text'));
        } else if (lower === 'e') {
          e.preventDefault();
          setActiveTool((prev) =>
            prev === 'edit-pdf-text' ? 'select' : 'edit-pdf-text'
          );
        } else if (lower === 'b') {
          e.preventDefault();
          setActiveTool((prev) =>
            prev === 'blur-card' ? 'select' : 'blur-card'
          );
        } else if (lower === 'n') {
          e.preventDefault();
          setActiveTool((prev) =>
            prev === 'sticky-note' ? 'select' : 'sticky-note'
          );
        } else if (lower === 'm') {
          e.preventDefault();
          setActiveTool((prev) =>
            prev === 'measure' ? 'select' : 'measure'
          );
        } else if (e.key === '[') {
          e.preventDefault();
          setLeftSidebarCollapsed((v) => !v);
        } else if (e.key === ']') {
          e.preventDefault();
          setRightSidebarCollapsed((v) => !v);
        } else if (e.key === 'F5') {
          e.preventDefault();
          setPresentationStageOpen(true);
        } else if (e.key === '?' && !deskLayout) {
          e.preventDefault();
          setShortcutsOpen((v) => !v);
        }
      } else if (e.key === 'F5' && !anyModalOpen && pages.length > 0) {
        e.preventDefault();
        setPresentationStageOpen(true);
      } else if (e.key === '?' && !deskLayout && !isInput && !anyModalOpen) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePanning(false);
        setIsPanningDrag(false);
        panDragRef.current = null;
      }
    };

    const onBlur = () => {
      setIsSpacePanning(false);
      setIsPanningDrag(false);
      panDragRef.current = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    deskLayout,
    commandPaletteOpen,
    settingsModalOpen,
    sigModalOpen,
    organizerOpen,
    utilitiesOpen,
    compareModalOpen,
    enterpriseModalOpen,
    smartStudioOpen,
    shortcutsOpen,
    bugReportOpen,
    qrBridgeOpen,
    lanTransferOpen,
    batchStudioOpen,
    aiAuditOpen,
    officeExportOpen,
    presentationDecorOpen,
    autoParapheurOpen,
    formsSignersOpen,
    presentationStageOpen,
    presExportOpen,
    templateGalleryOpen,
    autoRedactOpen,
    printModalOpen,
    searchableOcrOpen,
    antiUsurpationOpen,
    invoiceAccountingOpen,
    mediaCompressorOpen,
    pendingEncryptedPdf,
    unsavedPrompt,
    questionOpen,
    contextMenu,
    proStudiosMenuOpen,
    zenMode,
    activeTabId,
    tabs,
    pages.length,
    themeMenuOpen,
    activeTool,
    searchOpen,
    annotations,
    handleCloseTab,
    handleSwitchTab,
    handleUndo,
    handleRedo,
    handleSaveInPlaceOrPrompt,
    handleSaveAsPdf,
    handleOpenPrintPreview,
    handleFitWidth,
    handleDeleteAnnotation,
    handleDuplicateAnnotation,
    handleClonePage,
    selectedAnnotationId,
    activePageIndex,
    pushUndo,
    showToast,
  ]);

  const activePage = pages[activePageIndex];
  const activeSourceDoc = activePage
    ? sourceDocs.find((s) => s.id === activePage.sourceDocId)
    : undefined;
  const sourceDocsMap = useMemo(() => {
    const map = new Map<string, LoadedSourceDoc>();
    for (const sd of sourceDocs) {
      map.set(sd.id, sd);
    }
    return map;
  }, [sourceDocs]);
  const annotationsByPage = useMemo(() => {
    const grouped: Record<string, PageAnnotation[]> = {};
    for (const ann of annotations) {
      if (!grouped[ann.pageId]) grouped[ann.pageId] = [];
      grouped[ann.pageId].push(ann);
    }
    return grouped;
  }, [annotations]);
  const activePageAnnotations = activePage
    ? annotations.filter((a) => a.pageId === activePage.id)
    : [];
  const selectedAnnotationObj = useMemo(
    () =>
      selectedAnnotationId
        ? annotations.find((a) => a.id === selectedAnnotationId) || null
        : null,
    [annotations, selectedAnnotationId]
  );

  const compressionBadgeLabel =
    exportSettings.format !== 'pdf'
      ? `${exportSettings.format.toUpperCase()} • ${Math.round(
          exportSettings.imageQuality * 100
        )}%`
      : exportSettings.compressionPreset === 'lossless'
      ? `PDF • ${t('export.preset.lossless')}`
      : exportSettings.compressionPreset === 'balanced'
      ? `PDF • ${t('export.preset.balanced')}`
      : exportSettings.compressionPreset === 'compact'
      ? `PDF • ${t('export.preset.compact')} (110 DPI)`
      : `PDF • ${t('export.preset.extreme')} (80 DPI)`;

  const activeToolHintText = useMemo(() => {
    if (isSpacePanning || activeTool === 'pan') return t('hint.pan');
    switch (activeTool) {
      case 'edit-pdf-text':
        return t('hint.editPdfText');
      case 'text':
        return t('hint.text');
      case 'date':
        return t('hint.date');
      case 'checkmark':
        return t('hint.checkmark');
      case 'cross':
        return t('hint.cross');
      case 'whiteout':
        return t('hint.whiteout');
      case 'redact':
        return t('hint.redact');
      case 'rectangle':
        return t('hint.rectangle');
      case 'ellipse':
        return t('hint.ellipse');
      case 'highlight':
        return t('hint.highlight');
      case 'strikethrough':
        return t('hint.strikethrough');
      case 'underline':
        return t('hint.underline');
      case 'sticky-note':
        return t('hint.stickyNote');
      case 'callout':
        return t('hint.callout');
      case 'arrow':
        return t('hint.arrow');
      case 'measure':
        return t('hint.measure');
      case 'freehand':
        return t('hint.freehand');
      case 'magic-eraser':
        return t('hint.magicEraser');
      case 'translate':
        return t('hint.translate');
      case 'crop':
        return t('hint.crop');
      case 'eyedropper':
        return t('hint.eyedropper');
      case 'blur-card':
        return t('hint.blurCard');
      case 'form-field':
        return t('hint.formField');
      case 'snippet':
        return language === 'fr'
          ? 'Tracez un rectangle pour épingler un extrait flottant (Shift+S)'
          : 'Drag a selection box to pin a floating snippet (Shift+S)';
      default:
        return null;
    }
  }, [activeTool, isSpacePanning, t, language]);

  // Unified Tools Catalog (shared between Right Sidebar "All Tools" tab & Ctrl+K Command Palette)
  const toolsCatalog = useMemo(
    () => [
      {
        id: 'anti-usurpation',
        categoryKey: 'tools.cat.security' as const,
        title:
          language === 'fr'
            ? 'Filigrane anti-usurpation et dossier'
            : 'Watermark against identity theft',
        desc:
          language === 'fr'
            ? 'Marque une pièce d’identité ou un justificatif au nom du destinataire, et réunit les pièces en un PDF'
            : 'Marks an ID or a supporting document with the recipient’s name, and puts the documents into one PDF',
        keywords:
          'filigrane anti usurpation identite cni passeport dossierfacile justificatif 2mo compression',
        icon: ShieldAlert,
        active: antiUsurpationOpen,
        onRun: () => setAntiUsurpationOpen(true),
      },
      {
        id: 'invoice-accounting',
        categoryKey: 'tools.cat.aiData' as const,
        title:
          language === 'fr'
            ? 'Trier et renommer des factures'
            : 'Sort and rename invoices',
        desc:
          language === 'fr'
            ? 'Extrait Date, Fournisseur, HT/TVA/TTC, détecte les doublons, renomme vos PDF et exporte CSV / Excel'
            : 'Batch extract Date, Vendor, VAT/Total, flag duplicates, rename PDFs & export CSV/Excel',
        keywords:
          'facture invoice comptabilite accounting renommage rename csv excel xls tva ttc doublon',
        icon: Receipt,
        active: invoiceAccountingOpen,
        onRun: () => setInvoiceAccountingOpen(true),
      },
      {
        id: 'media-compressor',
        categoryKey: 'tools.cat.convert' as const,
        title: t('mediaComp.title'),
        desc: t('mediaComp.desc'),
        keywords:
          'compresser compression photo image video iphone heic mp4 hevc reduire poids taille',
        icon: Minimize2,
        active: mediaCompressorOpen,
        onRun: () => setMediaCompressorOpen(true),
      },
      {
        id: 'pades-pkcs12',
        categoryKey: 'tools.cat.security' as const,
        title:
          language === 'fr'
            ? 'Signer avec un certificat (.p12)'
            : 'Sign with a certificate (.p12)',
        desc:
          language === 'fr'
            ? 'Signez avec votre certificat .p12 / .pfx, ou créez-en un sur cet ordinateur'
            : 'Sign with your .p12 / .pfx certificate, or create one on this computer',
        keywords: 'pades pkcs7 pkcs12 p12 pfx certificat x509 acrobat bandeau vert eidas',
        icon: BadgeCheck,
        active: enterpriseModalOpen && enterpriseTab === 'crypto-seal',
        onRun: () => {
          setEnterpriseTab('crypto-seal');
          setEnterpriseModalOpen(true);
        },
      },
      {
        id: 'split-view',
        categoryKey: 'tools.cat.layout' as const,
        title:
          language === 'fr'
            ? shortcutLabel('Deux documents côte à côte (Ctrl+\\)')
            : shortcutLabel('Two documents side by side (Ctrl+\\)'),
        desc:
          language === 'fr'
            ? 'Consultez une annexe du même PDF ou un autre onglet en parallèle avec défilement et zoom indépendants'
            : 'Compare another page of the same PDF or another open tab side by side',
        keywords: 'split view vue scindee scinder partagee cote a cote annexe reference double ecran',
        icon: Columns2,
        active: splitViewOpen,
        onRun: () => setSplitViewOpen((v) => !v),
      },
      {
        id: 'snippet-pin',
        categoryKey: 'tools.cat.aiData' as const,
        title:
          language === 'fr'
            ? 'Épingler un extrait (Shift+S)'
            : 'Pin an excerpt (Shift+S)',
        desc:
          language === 'fr'
            ? 'Découpez un tableau, article ou montant et gardez-le sous les yeux, avec son texte'
            : 'Cut out part of a page and keep it in view, with its text',
        keywords: 'snippet extrait epingle pin capture shift+s',
        icon: Pin,
        active: activeTool === 'snippet',
        onRun: () => setActiveTool((prev) => (prev === 'snippet' ? 'select' : 'snippet')),
      },
      {
        id: 'searchable-ocr',
        categoryKey: 'tools.cat.aiData' as const,
        title:
          language === 'fr'
            ? 'Rendre un scan cherchable (OCR)'
            : 'Make a scan searchable (OCR)',
        desc:
          language === 'fr'
            ? 'Ajoute le texte reconnu sous l’image : recherche, copie et surlignage deviennent possibles'
            : 'Adds the recognized text under the image, so you can search, copy and highlight',
        keywords:
          'ocr searchable cherchable scan multipage text layer couche texte tesseract ctrl+f copy',
        icon: ScanText,
        active: searchableOcrOpen,
        onRun: () => setSearchableOcrOpen(true),
      },
      {
        id: 'print-preview',
        categoryKey: 'tools.cat.layout' as const,
        title: shortcutLabel(language === 'fr' ? 'Aperçu et impression (Ctrl+P)' : 'Print preview (Ctrl+P)'),
        desc:
          language === 'fr'
            ? 'Voir les feuilles avant d’imprimer : taille réelle, économie d’encre, 2 pages par feuille'
            : 'See the sheets before printing: actual size, ink saver, 2 pages per sheet',
        keywords: 'print imprimer impression preview apercu ctrl+p 100% scale cerfa eco toner 2up copies',
        icon: Printer,
        active: printModalOpen,
        onRun: () => handleOpenPrintPreview(),
      },
      {
        id: 'template-gallery',
        categoryKey: 'tools.cat.layout' as const,
        title: t('tools.templateGallery'),
        desc: t('tools.templateGalleryDesc'),
        keywords: 'template modele devis quote facture invoice nda contract contrat keynote deck slides a4 16:9 autofill',
        icon: LayoutTemplate,
        active: templateGalleryOpen,
        onRun: () => setTemplateGalleryOpen(true),
      },
      {
        id: 'pptx-video-export',
        categoryKey: 'tools.cat.convert' as const,
        title: t('tools.pptxVideoExport'),
        desc: t('tools.pptxVideoExportDesc'),
        keywords: 'pptx powerpoint keynote video webm mp4 capsule transition ken burns animated export slides voiceover',
        icon: Film,
        active: presExportOpen,
        onRun: () => setPresExportOpen(true),
      },
      {
        id: 'smart-auto-redact',
        categoryKey: 'tools.cat.security' as const,
        title: t('tools.smartAutoRedact'),
        desc: t('tools.smartAutoRedactDesc'),
        keywords: 'auto redact caviardage rgpd gdpr pii email iban phone nir siret tva amount anonymize black out',
        icon: Shield,
        active: autoRedactOpen,
        onRun: () => setAutoRedactOpen(true),
      },
      {
        id: 'keynote-decor',
        categoryKey: 'tools.cat.layout' as const,
        title: t('tools.keynoteDecor'),
        desc: t('tools.keynoteDecorDesc'),
        keywords: 'keynote key pptx apple macos slides decor texture grain blur frosted glass spacing frame',
        icon: Presentation,
        active: presentationDecorOpen || Boolean(presentationDeck),
        onRun: () => setPresentationDecorOpen(true),
      },
      {
        id: 'office-export',
        categoryKey: 'tools.cat.convert' as const,
        title: t('tools.officeExport'),
        desc: t('tools.officeExportDesc'),
        keywords: 'word docx libreoffice odt writer rtf markdown html txt reconstruct export paragraphs tables',
        icon: FileOutput,
        active: officeExportOpen,
        onRun: () => setOfficeExportOpen(true),
      },
      {
        id: 'auto-parapheur',
        categoryKey: 'tools.cat.layout' as const,
        title: t('tools.autoParapheur'),
        desc: t('tools.autoParapheurDesc'),
        keywords: 'paraphe initials dater stamp contract all pages signature legal lu et approuve',
        icon: Stamp,
        active: autoParapheurOpen,
        onRun: () => setAutoParapheurOpen(true),
      },
      {
        id: 'acroform-builder',
        categoryKey: 'tools.cat.layout' as const,
        title: t('tools.acroformBuilder'),
        desc: t('tools.acroformBuilderDesc'),
        keywords: 'acroform form builder create interactive fillable field checkbox dropdown text signature',
        icon: FormInput,
        active: formsSignersOpen && formsSignersTab === 'acroform',
        onRun: () => {
          setFormsSignersTab('acroform');
          setFormsSignersOpen(true);
        },
      },
      {
        id: 'multi-signer',
        categoryKey: 'tools.cat.security' as const,
        title: t('tools.multiSigner'),
        desc: t('tools.multiSignerDesc'),
        keywords: 'multi signer signataires consolidate merge signed copies sha256 sign here callout',
        icon: Users,
        active: formsSignersOpen && formsSignersTab !== 'acroform',
        onRun: () => {
          setFormsSignersTab('multi-signer');
          setFormsSignersOpen(true);
        },
      },
      {
        id: 'presentation-stage',
        categoryKey: 'tools.cat.layout' as const,
        title: t('tools.presentationStage'),
        desc: t('tools.presentationStageDesc'),
        keywords: 'presentation f5 laser pointer spotlight focus meeting whiteboard fullscreen stage',
        icon: Presentation,
        active: presentationStageOpen,
        onRun: () => setPresentationStageOpen(true),
      },
      {
        id: 'batch-studio',
        categoryKey: 'tools.cat.convert' as const,
        title: t('tools.batchStudio'),
        desc: t('tools.batchStudioDesc'),
        keywords: 'batch lot multi files bulk compress watermark bates convert merge zip folder',
        icon: Layers,
        active: batchStudioOpen,
        onRun: () => setBatchStudioOpen(true),
      },
      ...(hasQrBridge
        ? [
          {
            id: 'qr-bridge',
            categoryKey: 'tools.cat.convert' as const,
            title: t('tools.qrBridge'),
            desc: t('tools.qrBridgeDesc'),
            keywords: 'qr bridge smartphone mobile wifi signature scan camera remote lan',
            icon: Wifi,
            active: qrBridgeOpen,
            onRun: () => setQrBridgeOpen(true),
          },
          ]
        : []),
      ...(hasLanTransfer
        ? [
          {
            id: 'lan-transfer',
            categoryKey: 'tools.cat.convert' as const,
            title: t('tools.lanTransfer'),
            desc: t('tools.lanTransferDesc'),
            keywords: 'lan send transfer localsend airdrop wifi folder envoi dossier appairer pair',
            icon: Wifi,
            active: lanTransferOpen,
            onRun: () => setLanTransferOpen(true),
          },
          ]
        : []),
      {
        id: 'scan-a4',
        categoryKey: 'tools.cat.convert' as const,
        title: t('tools.scanA4'),
        desc: t('tools.scanA4Desc'),
        keywords: 'scan photo smartphone a4 perspective contrast camera',
        icon: Smartphone,
        active: false,
        onRun: () => {
          setSmartStudioTab('smartphone-scan');
          setSmartStudioOpen(true);
        },
      },
      {
        id: 'id-card',
        categoryKey: 'tools.cat.convert' as const,
        title: t('tools.idCard'),
        desc: t('tools.idCardDesc'),
        keywords: 'id card passport cni recto verso identity',
        icon: IdCard,
        active: false,
        onRun: () => {
          setSmartStudioTab('recto-verso');
          setSmartStudioOpen(true);
        },
      },
      {
        id: 'markdown-studio',
        categoryKey: 'tools.cat.convert' as const,
        title: t('tools.markdown'),
        desc: t('tools.markdownDesc'),
        keywords: 'markdown md txt reader convert theme',
        icon: FileCode2,
        active: Boolean(markdownSource),
        onRun: () => {
          setUtilityTab('ocr-md');
          setUtilitiesOpen(true);
        },
      },
      {
        id: 'images-to-pdf',
        categoryKey: 'tools.cat.convert' as const,
        title: t('tools.imagesToPdf'),
        desc: t('tools.imagesToPdfDesc'),
        keywords: 'images png jpg webp convert extract',
        icon: ArrowLeftRight,
        active: false,
        onRun: () => {
          setUtilityTab('converter');
          setUtilitiesOpen(true);
        },
      },
      {
        id: 'smart-split',
        categoryKey: 'tools.cat.convert' as const,
        title: t('tools.split'),
        desc: t('tools.splitDesc'),
        keywords: 'split cut chapters size extract eco ink',
        icon: Scissors,
        active: exportSettings.colorFilter === 'eco-ink',
        onRun: () => {
          setSmartStudioTab('smart-split');
          setSmartStudioOpen(true);
        },
      },
      {
        id: 'magic-clean',
        categoryKey: 'tools.cat.convert' as const,
        title: t('tools.magicClean'),
        desc: t('tools.magicCleanDesc'),
        keywords: 'magic wand deskew straighten contrast paper scan bw',
        icon: Wand2,
        active: magic.enabled,
        onRun: () => {
          setUtilityTab('magic-scan');
          setUtilitiesOpen(true);
        },
      },
      {
        id: 'ai-audit',
        categoryKey: 'tools.cat.aiData' as const,
        title: t('tools.aiAudit'),
        desc: t('tools.aiAuditDesc'),
        keywords: 'ai audit fact check summary synthesis math invoice vat date siret iban ollama llm',
        icon: Cpu,
        active: aiAuditOpen,
        onRun: () => setAiAuditOpen(true),
      },
      {
        id: 'ocr',
        categoryKey: 'tools.cat.aiData' as const,
        title: t('tools.ocr'),
        desc: t('tools.ocrDesc'),
        keywords: 'ocr text recognition scan copy',
        icon: ScanText,
        active: false,
        onRun: () => {
          setUtilityTab('ocr-md');
          setUtilitiesOpen(true);
        },
      },
      {
        id: 'tables-csv',
        categoryKey: 'tools.cat.aiData' as const,
        title: t('tools.tables'),
        desc: t('tools.tablesDesc'),
        keywords: 'table excel csv tsv spreadsheet data',
        icon: Table,
        active: false,
        onRun: () => {
          setSmartStudioTab('tables');
          setSmartStudioOpen(true);
        },
      },
      {
        id: 'facturx',
        categoryKey: 'tools.cat.aiData' as const,
        title: t('tools.facturx'),
        desc: t('tools.facturxDesc'),
        keywords: 'facturx invoice xml attachments embedded images hd',
        icon: Receipt,
        active: false,
        onRun: () => {
          setSmartStudioTab('facturx-files');
          setSmartStudioOpen(true);
        },
      },
      {
        id: 'compare',
        categoryKey: 'tools.cat.aiData' as const,
        title: t('tools.compare'),
        desc: t('tools.compareDesc'),
        keywords: 'compare diff ab side by side overlay',
        icon: SplitSquareHorizontal,
        active: false,
        onRun: () => setCompareModalOpen(true),
      },
      {
        id: 'translate-page',
        categoryKey: 'tools.cat.aiData' as const,
        title: t('tools.translatePage'),
        desc: t('tools.translatePageDesc'),
        keywords: 'translate language page paragraph bilingual',
        icon: Languages,
        active: activeTool === 'translate',
        onRun: () => {
          if (pages.length > 0) {
            setActiveTool('translate');
          }
        },
      },
      {
        id: 'fonts-colors',
        categoryKey: 'tools.cat.aiData' as const,
        title: t('tool.eyedropper'),
        desc: t('hint.eyedropper'),
        keywords: 'font family color hex rgb cmyk eyedropper pipette',
        icon: Pipette,
        active: activeTool === 'eyedropper',
        onRun: () => {
          setSmartStudioTab('fonts-colors');
          setSmartStudioOpen(true);
        },
      },
      {
        id: 'crypto-seal',
        categoryKey: 'tools.cat.security' as const,
        title: t('tools.cryptoSeal'),
        desc: t('tools.cryptoSealDesc'),
        keywords: 'sha256 fingerprint hash empreinte sceau seal certificate verify signature',
        icon: ShieldCheck,
        active: Boolean(signatureVerification?.isSigned || cryptoSeal.enabled),
        onRun: () => {
          setEnterpriseTab('crypto-seal');
          setEnterpriseModalOpen(true);
        },
      },
      {
        id: 'password-encrypt',
        categoryKey: 'tools.cat.security' as const,
        title: t('tools.password'),
        desc: t('tools.passwordDesc'),
        keywords: 'password lock unlock encrypt decrypt security permissions rc4',
        icon: Lock,
        active: Boolean(exportSettings.passwordProtected),
        onRun: () => {
          setUtilityTab('security');
          setUtilitiesOpen(true);
        },
      },
      {
        id: 'sanitize-repair',
        categoryKey: 'tools.cat.security' as const,
        title: t('tools.sanitize'),
        desc: t('tools.sanitizeDesc'),
        keywords: 'sanitize anti tracking privacy metadata repair xref',
        icon: Shield,
        active: Boolean(exportSettings.sanitizeAntiTracking),
        onRun: () => {
          setUtilityTab('security');
          setUtilitiesOpen(true);
        },
      },
      {
        id: 'forms',
        categoryKey: 'tools.cat.layout' as const,
        title: t('tools.forms'),
        desc: t('tools.formsDesc'),
        keywords: 'form acroform cerfa fillable interactive fields',
        icon: FileSpreadsheet,
        active: formFields.length > 0,
        onRun: () => {
          setEnterpriseTab('forms');
          setEnterpriseModalOpen(true);
        },
      },
      {
        id: 'bates',
        categoryKey: 'tools.cat.layout' as const,
        title: t('tools.bates'),
        desc: t('tools.batesDesc'),
        keywords: 'bates legal header footer numbering piece',
        icon: Scale,
        active: Boolean(legalBates.enabled || legalBates.batesEnabled),
        onRun: () => {
          setEnterpriseTab('legal-bates');
          setEnterpriseModalOpen(true);
        },
      },
      {
        id: 'nup-booklet',
        categoryKey: 'tools.cat.layout' as const,
        title: t('tools.nupBooklet'),
        desc: t('tools.nupBookletDesc'),
        keywords: '2up 4up booklet print grid layout',
        icon: LayoutGrid,
        active: false,
        onRun: () => {
          setUtilityTab('converter');
          setUtilitiesOpen(true);
        },
      },
      {
        id: 'watermark',
        categoryKey: 'tools.cat.layout' as const,
        title: t('tools.watermark'),
        desc: t('tools.watermarkDesc'),
        keywords: 'watermark confidential diagonal stamp text',
        icon: Droplets,
        active: watermark.enabled,
        onRun: () => {
          setUtilityTab('watermark');
          setUtilitiesOpen(true);
        },
      },
      {
        id: 'qrcode',
        categoryKey: 'tools.cat.layout' as const,
        title: t('tools.qrCode'),
        desc: t('tools.qrCodeDesc'),
        keywords: 'qr code barcode url link wifi',
        icon: QrCode,
        active: false,
        onRun: () => {
          setUtilityTab('qrcode');
          setUtilitiesOpen(true);
        },
      },
    ],
    [
      t,
      language,
      printModalOpen,
      handleOpenPrintPreview,
      markdownSource,
      exportSettings.colorFilter,
      exportSettings.passwordProtected,
      exportSettings.sanitizeAntiTracking,
      magic.enabled,
      activeTool,
      pages.length,
      signatureVerification?.isSigned,
      cryptoSeal.enabled,
      formFields.length,
      legalBates.enabled,
      legalBates.batesEnabled,
      watermark.enabled,
      batchStudioOpen,
      qrBridgeOpen,
      lanTransferOpen,
      hasLanTransfer,
      aiAuditOpen,
      presentationDecorOpen,
      presentationDeck,
      officeExportOpen,
      autoParapheurOpen,
      formsSignersOpen,
      formsSignersTab,
      presentationStageOpen,
      templateGalleryOpen,
      presExportOpen,
      autoRedactOpen,
      searchableOcrOpen,
    ]
  );

  // Command Palette Actions (Ctrl+K)
  const commandPaletteActions = useMemo<CommandPaletteAction[]>(() => {
    const hasDoc = pages.length > 0;
    const list: CommandPaletteAction[] = [
      {
        id: 'view-zen-mode',
        title:
          language === 'fr'
            ? zenMode
              ? 'Quitter le Mode Lecture Zen'
              : 'Mode Lecture Zen (Plein espace sans barres)'
            : zenMode
            ? 'Exit Zen Reading Mode'
            : 'Zen Reading Mode (Distraction-free)',
        subtitle:
          language === 'fr'
            ? 'Masque les panneaux et barres pour lire PDF, EPUB, FB2 et CBZ confortablement'
            : 'Hides sidebars & toolbars for distraction-free reading',
        category: t('tool.group.navigate'),
        keywords: 'zen reading lecture plein ecran distraction free epub book f11',
        shortcut: 'F11',
        icon: BookMarked,
        disabled: !hasDoc,
        onExecute: () => setZenMode((v) => !v),
      },
      {
        id: 'view-two-page-spread',
        title:
          language === 'fr'
            ? spreadTwoPageMode
              ? 'Revenir en Vue 1 Page par rangée'
              : 'Vue Double Page Côte à Côte (Mode Livre)'
            : spreadTwoPageMode
            ? 'Switch to Single-Page Row View'
            : 'Two-Page Side-by-Side Book Spread',
        subtitle:
          language === 'fr'
            ? 'Affiche 2 pages côte à côte avec couverture isolée en Page 1'
            : 'Displays 2 pages side-by-side with solo cover page option',
        category: t('tool.group.navigate'),
        keywords: 'spread double page two 2 côte à côte livre book magazine cbz epub',
        icon: Columns2,
        disabled: !hasDoc || pages.length < 2,
        onExecute: () => setSpreadTwoPageMode((v) => !v),
      },
      {
        id: 'view-toggle-sidebars',
        title:
          language === 'fr'
            ? 'Plier / Déplier les panneaux latéraux'
            : 'Collapse / Expand Sidebars',
        subtitle:
          language === 'fr'
            ? 'Raccourcis [ (gauche) et ] (droite) pour gagner 572 px de largeur'
            : 'Shortcuts [ (left) and ] (right) to reclaim screen width',
        category: t('tool.group.navigate'),
        keywords: 'sidebar panel collapse hide toggle plier masquer barres [ ]',
        shortcut: '[ / ]',
        icon: PanelLeftClose,
        disabled: !hasDoc,
        onExecute: () => {
          const bothHidden = leftSidebarCollapsed && rightSidebarCollapsed;
          setLeftSidebarCollapsed(!bothHidden);
          setRightSidebarCollapsed(!bothHidden);
        },
      },
      {
        id: 'file-open',
        title: t('welcome.openFile'),
        subtitle: t('welcome.openFileDesc'),
        category: t('sidebar.open'),
        keywords: 'open file pdf docx odt xlsx csv html md image import',
        shortcut: 'Ctrl+O',
        icon: FolderOpen,
        onExecute: () => openFileInputRef.current?.click(),
      },
      {
        id: 'file-new-blank',
        title: t('welcome.newBlank'),
        subtitle: t('welcome.newBlankDesc'),
        category: t('sidebar.open'),
        keywords: 'blank new page a4 create',
        icon: FilePlus2,
        onExecute: () => handleCreateBlankTab(),
      },
      {
        id: 'file-merge',
        title: t('welcome.merge'),
        subtitle: t('welcome.mergeDesc'),
        category: t('sidebar.open'),
        keywords: 'merge combine join append pdf',
        icon: Layers,
        onExecute: () => mergeFileInputRef.current?.click(),
      },
      {
        id: 'file-demo',
        title: t('welcome.demoContract'),
        subtitle: t('welcome.demoContractDesc'),
        category: t('sidebar.open'),
        keywords: 'demo sample contract test',
        icon: Sparkles,
        onExecute: () => handleLoadSampleContract(),
      },
      {
        id: 'file-save-direct',
        title:
          language === 'fr'
            ? 'Enregistrer le fichier PDF (sur place)'
            : 'Save PDF File (in place)',
        subtitle:
          activeOriginFilePath ||
          (language === 'fr'
            ? 'Écrase directement le fichier ouvert ou demande l’emplacement'
            : 'Saves directly over opened file or prompts once'),
        category: t('inspector.tab.export'),
        keywords: 'save enregistrer direct inplace ctrl+s disk',
        shortcut: 'Ctrl+S',
        icon: Save,
        disabled: !hasDoc,
        onExecute: () => handleSaveInPlaceOrPrompt(),
      },
      {
        id: 'file-save-as',
        title:
          language === 'fr'
            ? 'Enregistrer sous… / Exporter'
            : 'Save As… / Export',
        subtitle: compressionBadgeLabel,
        category: t('inspector.tab.export'),
        keywords: 'save as export download pdf png jpg webp',
        shortcut: 'Ctrl+Shift+S',
        icon: Download,
        disabled: !hasDoc,
        onExecute: () => handleSaveAsPdf(),
      },
      {
        id: 'file-print',
        title:
          language === 'fr'
            ? 'Aperçu & Impression système…'
            : 'Print Preview & System Print…',
        subtitle:
          language === 'fr'
            ? 'Taille réelle, économie d’encre, 2 pages par feuille'
            : 'WYSIWYG preview, 100% scale, Eco-Toner, 2-Up',
        category: t('inspector.tab.export'),
        keywords: 'print imprimer impression preview ctrl+p',
        shortcut: 'Ctrl+P',
        icon: Printer,
        disabled: !hasDoc,
        onExecute: () => handleOpenPrintPreview(),
      },
      {
        id: 'tool-sign',
        title: t('tool.signature'),
        subtitle: t('inspector.signatures'),
        category: t('tool.group.signFill'),
        keywords: 'sign signature handwritten initials',
        icon: PenTool,
        disabled: !hasDoc,
        onExecute: () => {
          setSigModalCategory('signature');
          setSigModalOpen(true);
        },
      },
      {
        id: 'tool-edit-pdf-text',
        title: t('tool.editPdfText'),
        subtitle: t('hint.editPdfText'),
        category: t('tool.group.signFill'),
        keywords: 'edit modify replace native pdf text inline word line',
        shortcut: 'E',
        icon: FilePenLine,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('edit-pdf-text'),
      },
      {
        id: 'tool-text',
        title: t('tool.text'),
        subtitle: t('hint.text'),
        category: t('tool.group.signFill'),
        keywords: 'text write type box fill',
        shortcut: 'T',
        icon: Type,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('text'),
      },
      {
        id: 'tool-pan',
        title: t('tool.pan'),
        subtitle: t('hint.pan'),
        category: t('tool.group.navigate'),
        keywords: 'pan hand move drag scroll space',
        shortcut: 'H',
        icon: Hand,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('pan'),
      },
      {
        id: 'tool-highlight',
        title: t('tool.highlight'),
        subtitle: t('hint.highlight'),
        category: t('tool.group.annotate'),
        keywords: 'highlight marker yellow snap',
        icon: Highlighter,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('highlight'),
      },
      {
        id: 'tool-whiteout',
        title: t('tool.whiteout'),
        subtitle: t('hint.whiteout'),
        category: t('tool.group.annotate'),
        keywords: 'whiteout cover erase mask',
        icon: Eraser,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('whiteout'),
      },
      {
        id: 'tool-magic-eraser',
        title: t('tool.magicEraser'),
        subtitle: t('hint.magicEraser'),
        category: t('tool.group.annotate'),
        keywords: 'magic eraser chameleon stamp ink remove',
        icon: Sparkles,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('magic-eraser'),
      },
      {
        id: 'tool-blur-card',
        title: t('tool.blurCard'),
        subtitle: t('hint.blurCard'),
        category: t('tool.group.annotate'),
        keywords: 'blur frosted glass card decor texture',
        shortcut: 'B',
        icon: Layers,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('blur-card'),
      },
      {
        id: 'tool-form-field',
        title: t('tool.formField'),
        subtitle: t('hint.formField'),
        category: t('tool.group.signFill'),
        keywords: 'form field acroform fillable interactive input checkbox dropdown',
        icon: FormInput,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('form-field'),
      },
      {
        id: 'tool-sticky-note',
        title: t('tool.stickyNote'),
        subtitle: t('hint.stickyNote'),
        category: t('tool.group.annotate'),
        keywords: 'sticky note comment thread review reply pin post-it',
        shortcut: 'N',
        icon: MessageSquare,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('sticky-note'),
      },
      {
        id: 'tool-strikethrough',
        title: t('tool.strikethrough'),
        subtitle: t('hint.strikethrough'),
        category: t('tool.group.annotate'),
        keywords: 'strikethrough barrer rayer delete text review',
        icon: Strikethrough,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('strikethrough'),
      },
      {
        id: 'tool-underline',
        title: t('tool.underline'),
        subtitle: t('hint.underline'),
        category: t('tool.group.annotate'),
        keywords: 'underline souligner text line',
        icon: UnderlineIcon,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('underline'),
      },
      {
        id: 'tool-arrow',
        title: t('tool.arrow'),
        subtitle: t('hint.arrow'),
        category: t('tool.group.annotate'),
        keywords: 'arrow fleche pointer vector',
        icon: MoveUpRight,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('arrow'),
      },
      {
        id: 'tool-callout',
        title: t('tool.callout'),
        subtitle: t('hint.callout'),
        category: t('tool.group.annotate'),
        keywords: 'callout legende bulle flechee pointer box',
        icon: MessageSquarePlus,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('callout'),
      },
      {
        id: 'tool-ellipse',
        title: t('tool.ellipse'),
        subtitle: t('hint.ellipse'),
        category: t('tool.group.annotate'),
        keywords: 'ellipse circle cercle entourer shape',
        icon: Circle,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('ellipse'),
      },
      {
        id: 'tool-measure',
        title: t('tool.measure'),
        subtitle: t('hint.measure'),
        category: t('tool.group.inspect'),
        keywords: 'measure ruler regle distance mm cm m scale echelle',
        shortcut: 'M',
        icon: Ruler,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('measure'),
      },
      {
        id: 'tool-redact',
        title: t('tool.redact'),
        subtitle: t('hint.redact'),
        category: t('tool.group.annotate'),
        keywords: 'redact black out rgpd gdpr confidential',
        icon: Shield,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('redact'),
      },
      {
        id: 'tool-crop',
        title: t('tool.crop'),
        subtitle: t('hint.crop'),
        category: t('tool.group.inspect'),
        keywords: 'crop trim margins page',
        icon: Crop,
        disabled: !hasDoc,
        onExecute: () => setActiveTool('crop'),
      },
      {
        id: 'view-organizer',
        title: t('sidebar.grid'),
        subtitle: 'Reorder, split, clone or rotate pages visually',
        category: t('tool.group.navigate'),
        keywords: 'grid organizer pages sort reorder split',
        icon: LayoutGrid,
        disabled: !hasDoc,
        onExecute: () => setOrganizerOpen(true),
      },
      {
        id: 'view-fit-width',
        title: t('view.fitWidth'),
        category: t('tool.group.navigate'),
        keywords: 'zoom fit width 100%',
        shortcut: 'Ctrl+0',
        icon: Maximize2,
        disabled: !hasDoc,
        onExecute: () => handleFitWidth(),
      },
      {
        id: 'view-search',
        title: t('tool.search'),
        category: t('tool.group.inspect'),
        keywords: 'search find text rgpd email iban',
        shortcut: 'Ctrl+F',
        icon: Search,
        disabled: !hasDoc,
        onExecute: () => setSearchOpen(true),
      },
      {
        id: 'view-voice',
        title: t('app.voiceReader'),
        category: t('tool.group.inspect'),
        keywords: 'voice audio read aloud tts',
        icon: Volume2,
        disabled: !hasDoc,
        onExecute: () => setVoiceReaderOpen((v) => !v),
      },
      ...toolsCatalog.map((tc) => ({
        id: `cat-${tc.id}`,
        title: tc.title,
        subtitle: tc.desc,
        category: t(tc.categoryKey),
        keywords: tc.keywords,
        icon: tc.icon,
        onExecute: tc.onRun,
      })),
      {
        id: 'app-report-bug',
        title: t('app.reportBug'),
        subtitle: t('bugReport.subtitle'),
        category: t('app.settings'),
        keywords: 'bug report feedback issue crash kaonaia alert',
        icon: Bug,
        onExecute: () => setBugReportOpen(true),
      },
      {
        id: 'app-settings',
        title: t('app.settings'),
        subtitle: t('settings.subtitle'),
        category: t('app.settings'),
        keywords: 'settings preferences compression theme update',
        shortcut: 'Ctrl+,',
        icon: Sliders,
        onExecute: () => {
          setSettingsInitialSection('app');
          setSettingsModalOpen(true);
        },
      },
      {
        id: 'app-language',
        title: t('settings.languageTitle'),
        subtitle: `${getLanguageMeta(language).nativeName} (${language.toUpperCase()})`,
        category: t('app.settings'),
        keywords: 'language langue idioma sprache lingua english francais',
        icon: Globe,
        onExecute: () => {
          setSettingsInitialSection('app');
          setSettingsModalOpen(true);
        },
      },
      {
        id: 'nav-home',
        title: shellString(language, 'home'),
        category: shellString(language, 'groupLibrary'),
        keywords: 'home accueil tools outils',
        icon: House,
        onExecute: () => selectLibraryPane('tools'),
      },
      ...(hasDesktopLibrary
        ? [
            {
              id: 'nav-files',
              title: libraryString(language, 'tabFiles'),
              category: shellString(language, 'groupLibrary'),
              keywords: 'files fichiers explorer explorateur library bibliotheque',
              icon: FolderOpen,
              onExecute: () => selectLibraryPane('files'),
            },
          ]
        : []),
      {
        id: 'tool-scan-a4',
        title: t('welcome.scanA4'),
        category: shellString(language, 'groupTools'),
        keywords: 'scan phone smartphone a4 camera',
        icon: ScanText,
        onExecute: () => {
          setSmartStudioTab('smartphone-scan');
          setSmartStudioOpen(true);
        },
      },
      {
        id: 'tool-anti-usurpation',
        title: t('welcome.idWatermark'),
        category: shellString(language, 'groupTools'),
        keywords: 'watermark filigrane identity id usurpation',
        icon: ShieldAlert,
        onExecute: () => setAntiUsurpationOpen(true),
      },
      {
        id: 'tool-media-compress',
        title: t('mediaComp.shortTitle'),
        category: shellString(language, 'groupTools'),
        keywords: 'compress compresser media image photo video',
        icon: Minimize2,
        onExecute: () => setMediaCompressorOpen(true),
      },
      ...(hasDesktopLibrary
        ? [
            { id: 'clean-disk-map', title: diskString(language, 'button'), icon: PieChart, keywords: 'disk map espace taille space usage', onExecute: () => launchCleanup('disk') },
            { id: 'clean-duplicates', title: dupString(language, 'button'), icon: Copy, keywords: 'duplicates doublons', onExecute: () => launchCleanup('duplicates') },
            { id: 'clean-free-space', title: cleanupString(language, 'button'), icon: Sparkles, keywords: 'free space cleanup temp cache nettoyage', onExecute: () => launchCleanup('free') },
          ].map((c) => ({ ...c, category: shellString(language, 'groupCleanup') }))
        : []),
      ...SUPPORTED_LANGUAGES.map((langItem) => ({
        id: `set-lang-${langItem.code}`,
        title: `${langItem.nativeName} — ${langItem.englishName}`,
        subtitle: t('settings.languageTitle'),
        category: t('settings.languageTitle'),
        keywords: `language translate ui ${langItem.code} ${langItem.nativeName} ${langItem.englishName}`,
        icon: Globe,
        onExecute: () => {
          setLanguagePreference(langItem.code);
          showToast(`${langItem.nativeName} (${langItem.isoBadge})`);
        },
      })),
    ];
    return list;
  }, [
    pages.length,
    t,
    compressionBadgeLabel,
    toolsCatalog,
    language,
    activeOriginFilePath,
    handleCreateBlankTab,
    selectLibraryPane,
    launchCleanup,
    hasDesktopLibrary,
    handleLoadSampleContract,
    handleSaveInPlaceOrPrompt,
    handleSaveAsPdf,
    handleOpenPrintPreview,
    handleFitWidth,
    setLanguagePreference,
    showToast,
    zenMode,
    spreadTwoPageMode,
    leftSidebarCollapsed,
    rightSidebarCollapsed,
  ]);

  // The command list the shortcut host reads (ids, titles, built-in shortcuts, what to run).
  useEffect(() => {
    setShortcutCatalog(
      commandPaletteActions.map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        shortcut: a.shortcut,
        disabled: a.disabled,
        run: a.onExecute,
      }))
    );
  }, [commandPaletteActions]);

  // ── The window on a computer: one page at a time ──
  const D = (key: DeskKey) => deskText(language, key);
  const D2 = (key: DeskKey, vars: Record<string, string>) => deskText(language, key, vars);
  const utilityPages: Record<UtilityTab, string[]> = {
    converter: ['images', 'booklet'],
    'ocr-md': ['pageText', 'markdown'],
    'magic-scan': ['clean'],
    security: ['password', 'strip'],
    qrcode: ['qr'],
    stamps: ['stamps'],
    watermark: ['watermark'],
    metadata: ['properties'],
  };
  const studioPages: Record<SmartStudioTab, string[]> = {
    'smartphone-scan': ['straighten'],
    'fonts-colors': ['fonts'],
    tables: ['tables'],
    'facturx-files': ['einvoice', 'attachments'],
    'recto-verso': ['idCard'],
    'smart-split': ['split'],
  };
  const enterprisePages: Record<EnterpriseTab, string[]> = { 'crypto-seal': ['certificate', 'seal'], forms: ['fill'], 'legal-bates': ['numbers'] };
  // Each tool that opens as a page: the pages it can be, and how it closes.
  const deskWindows: Array<{ ids: string[]; open: boolean; close: () => void }> = [
    {
      ids: [settingsInitialSection === 'export' ? 'export' : 'settings'],
      open: settingsModalOpen,
      close: () => {
        setSettingsModalOpen(false);
        setSettingsInitialSection(undefined);
      },
    },
    { ids: ['organize'], open: organizerOpen, close: () => setOrganizerOpen(false) },
    { ids: ['compare'], open: compareModalOpen, close: () => setCompareModalOpen(false) },
    { ids: utilityPages[utilityTab], open: utilitiesOpen, close: () => setUtilitiesOpen(false) },
    { ids: enterprisePages[enterpriseTab], open: enterpriseModalOpen, close: () => setEnterpriseModalOpen(false) },
    { ids: studioPages[smartStudioTab], open: smartStudioOpen, close: () => setSmartStudioOpen(false) },
    { ids: ['batch'], open: batchStudioOpen, close: () => setBatchStudioOpen(false) },
    { ids: ['check'], open: aiAuditOpen, close: () => setAiAuditOpen(false) },
    { ids: ['word'], open: officeExportOpen, close: () => setOfficeExportOpen(false) },
    { ids: ['slides'], open: presentationDecorOpen, close: () => setPresentationDecorOpen(false) },
    { ids: ['initials'], open: autoParapheurOpen, close: () => setAutoParapheurOpen(false) },
    { ids: [formsSignersTab === 'acroform' ? 'form' : 'signers'], open: formsSignersOpen, close: () => setFormsSignersOpen(false) },
    { ids: ['slidesOut'], open: presExportOpen, close: () => setPresExportOpen(false) },
    { ids: ['templates'], open: templateGalleryOpen, close: () => setTemplateGalleryOpen(false) },
    { ids: ['hide'], open: autoRedactOpen, close: () => setAutoRedactOpen(false) },
    { ids: ['print'], open: printModalOpen, close: () => setPrintModalOpen(false) },
    { ids: ['invoices'], open: invoiceAccountingOpen, close: () => setInvoiceAccountingOpen(false) },
  ];
  const shownWindow = deskLayout ? deskWindows.find((w) => w.open) : undefined;
  const shownToolId = shownWindow ? (deskToolId && shownWindow.ids.includes(deskToolId) ? deskToolId : shownWindow.ids[0]) : null;
  const documentShown = pages.length > 0 && activeStudioModule !== 'library';
  const closeDeskTools = () => deskWindows.forEach((w) => w.open && w.close());

  // A tool that opens takes the place of the one shown.
  const openWindows = deskWindows.map((w, i) => (w.open ? i : -1)).filter((i) => i >= 0);
  const openBefore = useRef<number[]>([]);
  useEffect(() => {
    const fresh = openWindows.find((i) => !openBefore.current.includes(i));
    openBefore.current = openWindows;
    if (!deskLayout) return;
    if (openWindows.length === 0) setDeskToolId(null);
    if (fresh !== undefined && openWindows.length > 1) deskWindows.forEach((w, i) => i !== fresh && w.open && w.close());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openWindows.join(), deskLayout]);
  // Opening another document leaves the tool shown.
  const documentBefore = useRef(activeTabId);
  useEffect(() => {
    const changed = documentBefore.current !== activeTabId;
    documentBefore.current = activeTabId;
    if (deskLayout && changed && activeTabId) closeDeskTools();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTabId]);

  const openDeskPage = (page: DeskBasePage, before?: () => void) =>
    leavePage(() => {
      closeDeskTools();
      pendingDeskTool.current = null;
      before?.();
      setActiveStudioModule('library');
      setDeskPage(page);
    });
  openDeskPageRef.current = (page) => openDeskPage(page);
  // Sending has a page of its own: the two windows that others open lead to it.
  useEffect(() => {
    if (!deskLayout || (!lanTransferOpen && !qrBridgeOpen)) return;
    const tab: SendTab = qrBridgeOpen ? 'phone' : 'near';
    setLanTransferOpen(false);
    setQrBridgeOpen(false);
    openDeskPage('send', () => setSendTab(tab));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deskLayout, lanTransferOpen, qrBridgeOpen]);
  useEffect(() => {
    if (!deskLayout || (!antiUsurpationOpen && !mediaCompressorOpen)) return;
    const page = antiUsurpationOpen ? 'protect' : 'compress';
    setAntiUsurpationOpen(false);
    setMediaCompressorOpen(false);
    openDeskPage(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deskLayout, antiUsurpationOpen, mediaCompressorOpen]);
  useEffect(() => {
    if (!deskLayout || !searchableOcrOpen) return;
    setSearchableOcrOpen(false);
    openDeskPage('ocr');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deskLayout, searchableOcrOpen]);
  /** Files chosen in Files: the tool's page gets them, by path or as copies. */
  const takeToTool = async (tool: ExplorerTool, entries: FileToolRequest['entries'], existingByDir?: Map<string, string[]>) => {
    if (tool === 'convert') return openDeskPage('convert', () => setDeskConvert((c) => ({ paths: entries.map((e) => e.path), nonce: c.nonce + 1 })));
    if (tool !== 'merge' && tool !== 'compress' && tool !== 'protect' && tool !== 'send') return openFileTool(tool, entries, existingByDir);
    if (tool === 'send') {
      await window.kaonaDesktop?.sharing?.sendFromFiles(entries.map((e) => e.path));
      return openDeskPage('send', () => setSendTab((tab) => (tab === 'phone' ? 'near' : tab)));
    }
    const files: File[] = [];
    for (const entry of entries) {
      const read = await window.kaonaDesktop?.library?.readFile?.(entry.path);
      if (read?.ok && read.bytes) files.push(new File([read.bytes as BlobPart], read.name ?? entry.name));
      else showToast(D2(read?.error === 'too-large' ? 'tooHeavy' : 'badFile', { name: entry.name }));
    }
    if (files.length > 0) openDeskPage(tool, () => setDeskHanded({ page: tool, files, nonce: Date.now() }));
  };

  // The right-click menu of the computer and the Drop Shelf lead to a page, with their files.
  const takeAsked = async () => {
    const api = window.kaonaDesktop?.sharing;
    const asked = await api?.takeTool();
    if (!api || !asked) return;
    if (asked.tool === 'send') return openDeskPage('send', () => setSendTab((tab) => (tab === 'phone' ? 'near' : tab)));
    if (asked.tool === 'convert') return openDeskPage('convert', () => setDeskConvert((c) => ({ paths: asked.files.map((f) => f.path), nonce: c.nonce + 1 })));
    if (asked.tool === 'shelf') return;
    const page = asked.tool;
    const files: File[] = [];
    for (const f of asked.files) {
      const read = await api.readHanded(f.id);
      if (read.ok && read.bytes) files.push(new File([read.bytes as BlobPart], read.name ?? f.name));
      else showToast(D2(read.error === 'too-large' ? 'tooHeavy' : 'badFile', { name: f.name }));
    }
    if (files.length > 0) openDeskPage(page, () => setDeskHanded({ page, files, nonce: Date.now() }));
  };
  const takeAskedRef = useRef(takeAsked);
  takeAskedRef.current = takeAsked;
  useEffect(() => {
    if (!deskLayout) return;
    void takeAskedRef.current();
    return window.kaonaDesktop?.sharing?.onTool(() => void takeAskedRef.current());
  }, [deskLayout]);

  // Files dragged over the window: the shelf comes, and leaves again if nothing was put on it.
  useEffect(() => {
    const api = window.kaonaDesktop?.sharing;
    if (!api || !deskLayout || !shelfOnDrag()) return;
    if (isDraggingExternalFiles) {
      void api.dragging(true);
      return;
    }
    const timer = window.setTimeout(() => void api.dragging(false), SHELF_WAITS_MS);
    return () => window.clearTimeout(timer);
  }, [deskLayout, isDraggingExternalFiles]);

  const waiting = useSharing();
  useEffect(() => {
    if (desktopShell) void window.kaonaDesktop?.sharing?.setShelfLook(shelfLook(resolveAppearanceTokens(theme, appearancePrefs).bgHex));
  }, [theme, appearancePrefs]);

  const pickDocument = () => (tabs.length > 0 ? openNewTabInputRef : openFileInputRef).current?.click();
  const deskPlain: Record<string, () => void> = {
    organize: () => setOrganizerOpen(true),
    stamps: () => {
      setUtilityTab('stamps');
      setUtilitiesOpen(true);
    },
    properties: () => {
      setUtilityTab('metadata');
      setUtilitiesOpen(true);
    },
  };
  const deskAction = (def: DeskToolDef): (() => void) | undefined => (def.catalog ? toolsCatalog.find((c) => c.id === def.catalog)?.onRun : deskPlain[def.id]);
  const openFileTool = (id: FileToolId, entries: FileToolRequest['entries'] = [], existingByDir?: Map<string, string[]>) =>
    openDeskPage('filetool', () => setDeskFiles({ id, entries, existingByDir, nonce: Date.now() }));
  const runDeskTool = (def: DeskToolDef) => {
    if (def.files) {
      openFileTool(def.id as FileToolId);
      return;
    }
    if (def.needsDoc && pages.length === 0) {
      openDeskPage('start', () => setDeskStart(def.id));
      return;
    }
    leavePage(() => {
      closeDeskTools();
      setDeskToolId(def.id);
      if (def.needsDoc) setActiveStudioModule('develop');
      deskAction(def)?.();
    });
  };
  const pickForTool = (id: string) => {
    pendingDeskTool.current = id;
    const input = openFileInputRef.current;
    input?.addEventListener('cancel', () => (pendingDeskTool.current = null), { once: true });
    input?.click();
  };
  // The document asked for by a tool is open: the tool starts.
  useEffect(() => {
    const def = pages.length > 0 ? DESK_TOOLS.find((x) => x.id === pendingDeskTool.current) : undefined;
    if (!def) return;
    const timer = window.setTimeout(() => {
      pendingDeskTool.current = null;
      runDeskTool(def);
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages.length, activeTabId]);

  const deskEntries = new Map<string, DeskEntry>();
  if (deskLayout) {
    const add = (id: string, icon: DeskIcon, name: string, note: string, run: () => void) => deskEntries.set(id, { id, icon, name, note, run });
    add('open', FolderOpen, D('tOpen'), D('nOpen'), () => leavePage(pickDocument));
    add('blank', FilePlus2, D('tBlank'), D('nBlank'), () => leavePage(() => void handleCreateBlankTab()));
    if (hasQrBridge) add('phone', Smartphone, D('tPhone'), D('nPhone'), () => openDeskPage('send', () => setSendTab('phone')));
    add('home', House, shellString(language, 'home'), D('homeSub'), () => openDeskPage('home'));
    if (hasDesktopLibrary) add('files', FolderOpen, libraryString(language, 'tabFiles'), D('nFiles'), () => openDeskPage('files'));
    add('all', LayoutGrid, D('allTools'), D('searchTools'), () => openDeskPage('all'));
    add('merge', FilesIcon, D('merge'), D('nMerge'), () => openDeskPage('merge'));
    add('compress', Minimize2, D('compress'), D('nCompress'), () => openDeskPage('compress'));
    if (hasDesktopLibrary) add('convert', Repeat, D('convert'), D('nConvert'), () => openDeskPage('convert', () => setDeskConvert((c) => ({ paths: [], nonce: c.nonce + 1 }))));
    add('protect', ShieldCheck, D('protect'), D('nProtect'), () => openDeskPage('protect'));
    if (window.kaonaDesktop?.sharing) add('shelf', Inbox, 'Drop Shelf', D('nShelf'), () => void window.kaonaDesktop?.sharing?.toggleShelf());
    if (hasLanTransfer || hasQrBridge) add('send', Send, D('send'), D('nSend'), () => openDeskPage('send'));
    if (hasDesktopLibrary) {
      add('disk', PieChart, diskString(language, 'button'), D('nDisk'), () => openDeskPage('disk', () => setDeskFolder(null)));
      add('dup', Copy, dupString(language, 'button'), D('nDup'), () => openDeskPage('dup', () => setDeskFolder(null)));
      add('free', Sparkles, cleanupString(language, 'button'), D('nFree'), () => openDeskPage('free'));
    }
    for (const def of DESK_TOOLS) {
      if (def.files ? !hasDesktopLibrary : !deskAction(def)) continue;
      const icon = toolsCatalog.find((c) => c.id === def.catalog)?.icon ?? DESK_ICONS[def.id];
      add(def.id, icon, D(def.name), D(def.note), () => runDeskTool(def));
    }
  }
  const deskNav: DeskNavGroup[] = !deskLayout
    ? []
    : [
        { label: shellString(language, 'groupLibrary'), items: ['home', 'files', 'shelf'] },
        { label: shellString(language, 'groupTools'), items: ['all', 'merge', 'compress', 'convert', 'protect', 'send', ...deskPins] },
        { label: shellString(language, 'groupCleanup'), items: ['disk', 'dup', 'free'] },
      ]
        .map((g) => ({
          label: g.label,
          items: g.items.flatMap((id) => {
            const entry = deskEntries.get(id);
            return entry ? [{ ...entry, pinned: deskPins.includes(id), count: id === 'shelf' ? waiting.shelf.count : undefined }] : [];
          }),
        }))
        .filter((g) => g.items.length > 0);
  const pinDeskTool = (id: string) => {
    const next = deskPins.includes(id) ? deskPins.filter((x) => x !== id) : [...deskPins, id];
    setDeskPins(next);
    keep('pins', next);
  };
  const deskPageId = shownToolId ?? (documentShown ? activeTabId : deskPage === 'filetool' ? (deskFiles?.id ?? 'all') : deskPage === 'start' ? deskStart : deskPage);
  const deskNavIds = new Set(deskNav.flatMap((g) => g.items.map((x) => x.id)));
  const deskActive =
    deskPageId === 'settings' || deskPageId === activeTabId || deskNavIds.has(deskPageId) ? deskPageId : documentShown ? activeTabId : deskPageId === 'library' ? 'home' : 'all';

  let deskToolPlace: DeskPagePlace | null = null;
  if (shownToolId && deskToolHost) {
    const entry = deskEntries.get(shownToolId);
    const inNav = shownToolId === 'settings';
    deskToolPlace = {
      host: deskToolHost,
      title: entry?.name ?? (shownToolId === 'export' ? t('export.exportNow') : D('settings')),
      note: entry?.note,
      back: inNav ? undefined : { label: D('back'), onClick: () => leavePage(closeDeskTools) },
    };
  }

  const deskRecents: HomeRecent[] = !deskLayout
    ? []
    : recentDocs.map((r) => {
        const kept = libraryEntries.find((e) => (r.filePath ? e.filePath === r.filePath : e.name === r.name));
        return {
          id: r.id,
          name: r.name,
          ext: r.ext,
          when: r.lastOpenedAt,
          cover: kept?.coverDataUrl,
          favorite: kept?.isFavorite,
          open: () => leavePage(() => void handleReopenRecentDoc(r)),
          toggleFavorite: kept ? () => void handleToggleLibraryFavorite(kept.id, !kept.isFavorite) : undefined,
          remove: () => handleForgetRecentDoc(r.id),
        };
      });
  const deskDocuments = tabs.map((tb) => ({ id: tb.id, name: tb.title || 'Document', dirty: tb.id === activeTabId ? activeTabIsDirty : Boolean(tb.isDirty) }));
  // From the palette too, a page with unfinished work asks before it is left. Settings choices stay on the page.
  const deskPaletteActions = deskLayout
    ? commandPaletteActions.map((a) => (a.id.startsWith('set-') ? a : { ...a, onExecute: () => leavePage(a.onExecute) }))
    : commandPaletteActions;


  const filteredToolsCatalog = useMemo(() => {
    const q = toolsFilterQuery.trim().toLowerCase();
    if (!q) return toolsCatalog;
    return toolsCatalog.filter((item) =>
      `${item.title} ${item.desc} ${item.keywords}`.toLowerCase().includes(q)
    );
  }, [toolsCatalog, toolsFilterQuery]);

  /** Exports from a button, which shows the work and how it ended. */
  const exportFrom = (btn: HTMLButtonElement) => {
    if (btn.dataset.kaonaBusy) return;
    void confirmWork(btn, async (c) => {
      const outcome = await handleExportNow();
      if (outcome === 'failed') throw new Error('export');
      if (outcome === 'not-written') c?.reset();
    }, {
      busy: t('export.exporting'),
      done: t('motion.exported'),
      fail: t('motion.failed'),
      // handleExportNow plays "done" itself (also used by the keyboard shortcut)
      sound: false,
    }).catch(() => {});
  };
  const twoPageRow = spreadTwoPageMode && !continuousScrollMode;
  // Pages, outline and notes: a panel of their own on the phone, a narrow column of the document on a computer.
  const leftPanel = !zenMode && !leftSidebarCollapsed && (
            <aside
              style={{
                width: isMobileViewport ? 'min(286px, 86vw)' : deskLayout ? undefined : `${leftSideWidth}px`,
                paddingTop: isMobileViewport
                  ? 'calc(var(--k-safe-top, 0px) + 10px)'
                  : undefined,
                paddingBottom: isMobileViewport
                  ? 'calc(var(--k-safe-bottom, 0px) + 1rem)'
                  : undefined,
              }}
              data-list={leftSidebarMode}
              className={deskLayout ? 'desk-pl' : "k-glass-side k-side--doc max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:bg-[#0b0d14]/96 relative border-r flex flex-col shrink-0 md:pt-2"}
            >
              {!deskLayout && (
                <>
              {/* Kaolu Brand Header + Collapse Left Panel Button */}
              <div className="flex items-center justify-between px-3.5 pt-1 pb-3">
                <div className="brand px-1 pb-0">
                  <img
                    src="./app-icon.png"
                    alt=""
                    className="brand__logo pointer-events-none"
                  />
                  <span>
                    {BRAND_NAME} <span className="brand__light">{APP_WORD}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setLeftSidebarCollapsed(true)}
                  className="rounded-lg p-1 text-[var(--k-dim)] hover:text-white hover:bg-white/10 transition"
                  title={tx`Masquer le panneau gauche ([)`}
                >
                  <PanelLeftClose className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Primary Open & Merge Buttons */}
              <div className="px-3 pb-3 space-y-1.5 border-b border-white/8">
                <button
                  type="button"
                  onClick={() => openNewTabInputRef.current?.click()}
                  className="k-btn k-btn k-btn--icon--soft w-full justify-start py-2 px-3"
                  title={t('welcome.openFileDesc')}
                >
                  <FolderOpen className="h-4 w-4" />
                  <span className="truncate">{t('sidebar.open')}…</span>
                  <ShortcutKeys value="Ctrl+O" className="ms-auto" />
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => mergeFileInputRef.current?.click()}
                    className="k-btn text-xs py-1.5"
                    title={t('welcome.mergeDesc')}
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span className="truncate">{t('sidebar.merge')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrganizerOpen(true)}
                    className="k-btn text-xs py-1.5"
                    title="Visual Page Organizer"
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    <span className="truncate">
                      {t('sidebar.grid')} ({pages.length})
                    </span>
                  </button>
                </div>
              </div>
                </>
              )}

              {/* 3-Tab Toggle Header: Pages | Bookmarks | Review Notes */}
              <div className="px-3 pt-2 pb-1.5 space-y-1.5">
                {deskLayout ? (
                  <DocListHead
                    language={language}
                    value={leftSidebarMode}
                    counts={{ pages: pages.length, bookmarks: bookmarks.length, notes: reviewAnnotations.length }}
                    onChange={(id) => {
                      setLeftSidebarMode(id);
                      // The column has two widths: the page is fitted again once it has the new one.
                      requestAnimationFrame(() => requestAnimationFrame(() => fitPageToViewport(true)));
                    }}
                    onGrid={() => setOrganizerOpen(true)}
                    onBlank={() => handleInsertBlankPage(activePageIndex)}
                    onMerge={() => mergeFileInputRef.current?.click()}
                    onCopyAll={handleCloneEntireDocument}
                  />
                ) : (
                <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-black/30 p-0.5 border border-white/8">
                  <button
                    type="button"
                    onClick={() => setLeftSidebarMode('pages')}
                    className={`rounded-md py-1 px-1 text-[10.5px] font-medium transition truncate ${
                      leftSidebarMode === 'pages'
                        ? 'bg-white/10 text-[var(--k-fg)]'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                  >
                    {V('pagesTab', { count: pages.length })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftSidebarMode('bookmarks')}
                    className={`rounded-md py-1 px-1 text-[10.5px] font-medium transition truncate ${
                      leftSidebarMode === 'bookmarks'
                        ? 'bg-white/10 text-[var(--k-fg)]'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                    title={t('sidebar.bookmarks')}
                  >
                    {t('side.outline', { count: bookmarks.length })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftSidebarMode('notes')}
                    className={`rounded-md py-1 px-1 text-[10.5px] font-medium transition truncate ${
                      leftSidebarMode === 'notes'
                        ? 'bg-white/10 text-[var(--k-fg)]'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                    title={tx`Notes Post-it, surlignages et commentaires de relecture`}
                  >
                    {V('notesTab', { count: reviewAnnotations.length })}
                  </button>
                </div>
                )}

                {leftSidebarMode === 'pages' ? !deskLayout && (
                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleClonePage(activePageIndex)}
                      title={`${t('sidebar.clone')} (${shortcutLabel('Ctrl+D')})`}
                      className="k-btn py-1 px-2 text-[11px] justify-center"
                    >
                      + {t('sidebar.clone')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertBlankPage(activePageIndex)}
                      className="k-btn py-1 px-2 text-[11px] justify-center"
                    >
                      {t('sidebar.blankPage')}
                    </button>
                  </div>
                ) : leftSidebarMode === 'bookmarks' ? (
                  <div className="flex items-center justify-between px-0.5 pt-0.5">
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--k-dim)]">
                      {t('sidebar.bookmarks')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const label = `${t('sidebar.bookmarks')} P.${activePageIndex + 1}`;
                        setCustomBookmarks((prev) => [
                          ...prev,
                          {
                            id: `bm_custom_${Date.now()}`,
                            title: label,
                            pageIndex: activePageIndex,
                            level: 0,
                            isCustom: true,
                          },
                        ]);
                      }}
                      className="k-btn py-0.5 px-2 text-[11px]"
                    >
                      + P.{activePageIndex + 1}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-1 px-0.5 pt-0.5">
                    <label className="flex items-center gap-1.5 text-[10.5px] text-[var(--k-muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notesOnlyUnresolved}
                        onChange={(e) => setNotesOnlyUnresolved(e.target.checked)}
                        className="h-3 w-3 accent-[var(--k-accent)]"
                      />
                      <span>{tx`Non résolues`}</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleExportReviewSheetMarkdown}
                      disabled={reviewAnnotations.length === 0}
                      className="k-btn py-0.5 px-2 text-[10.5px]"
                      title={tx`Exporter toutes les notes et surlignages en fiche Markdown (.md)`}
                    >
                      {tx`Exporter .md`}
                    </button>
                  </div>
                )}
              </div>

              {/* Scrollable Page Thumbnails OR Clickable Bookmarks OR Review Notes */}
              <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-2">
                {leftSidebarMode === 'pages' ? (
                  pages.map((p, idx) => {
                    const srcDoc = sourceDocs.find((s) => s.id === p.sourceDocId);
                    const annCount = annotations.filter((a) => a.pageId === p.id).length;
                    return (
                      <PageThumbnail
                        key={p.id}
                        index={idx}
                        total={pages.length}
                        page={p}
                        sourceDoc={srcDoc}
                        magic={magic}
                        isActive={idx === activePageIndex}
                        annotations={annotations}
                        annotationCount={annCount}
                        compact={true}
                        slim={deskLayout}
                        onSelect={() => {
                          navigateToPage(idx);
                        }}
                        onClone={() => handleClonePage(idx)}
                        onRotate={() => handleRotatePage(idx)}
                        onDelete={() => handleDeletePage(idx)}
                        onMoveUp={() => idx > 0 && handleMovePage(idx, idx - 1)}
                        onMoveDown={() =>
                          idx < pages.length - 1 && handleMovePage(idx, idx + 1)
                        }
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            kind: 'thumbnail',
                            pageIdx: idx,
                          });
                        }}
                      />
                    );
                  })
                ) : leftSidebarMode === 'bookmarks' ? (
                  bookmarks.length === 0 ? (
                    <div className="k-glass-card p-3.5 text-center text-xs text-[var(--k-dim)] space-y-2">
                      <p>{t('sidebar.noBookmarks')}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomBookmarks((prev) => [
                            ...prev,
                            {
                              id: `bm_custom_${Date.now()}`,
                              title: `${t('sidebar.bookmarks')} — P.${activePageIndex + 1}`,
                              pageIndex: activePageIndex,
                              level: 0,
                              isCustom: true,
                            },
                          ]);
                        }}
                        className="k-btn k-btn--soft w-full text-[11px] py-1.5 justify-center"
                      >
                        + P.{activePageIndex + 1}
                      </button>
                    </div>
                  ) : (
                    bookmarks.map((bm) => {
                      const isCurrent = bm.pageIndex === activePageIndex;
                      return (
                        <div
                          key={bm.id}
                          onClick={() => {
                            navigateToPage(bm.pageIndex);
                          }}
                          style={{ marginInlineStart: `${bm.level * 10}px` }}
                          className={`k-glass-card group flex items-center justify-between px-3 py-2 text-xs cursor-pointer transition ${
                            isCurrent
                              ? 'border-[var(--k-accent)] bg-[rgba(var(--k-accent-rgb),0.15)]'
                              : 'hover:border-white/20'
                          }`}
                        >
                          <div className="truncate pr-2">
                            <span
                              className={`font-medium ${
                                isCurrent
                                  ? 'text-[var(--k-accent)] font-semibold'
                                  : 'text-white/90'
                              }`}
                            >
                              {bm.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-[var(--k-muted)]">
                              P.{bm.pageIndex + 1}
                            </span>
                            {bm.isCustom && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCustomBookmarks((prev) =>
                                    prev.filter((x) => x.id !== bm.id)
                                  );
                                }}
                                className="opacity-0 group-hover:opacity-100 text-rose-400 hover:text-rose-300 p-0.5"
                              >
                                <XIcon className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )
                ) : (
                  (() => {
                    const visibleNotes = reviewAnnotations.filter(
                      ({ ann }) => !notesOnlyUnresolved || !ann.noteResolved
                    );
                    if (visibleNotes.length === 0) {
                      return (
                        <div className="k-glass-card p-3.5 text-center text-xs text-[var(--k-dim)] space-y-2">
                          <p>{tx`Aucune note ou surlignage sur ce document.`}</p>
                          <button
                            type="button"
                            onClick={() => setActiveTool('sticky-note')}
                            className="k-btn k-btn--soft w-full text-[11px] py-1.5 justify-center"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>{tx`Poser une Note (N)`}</span>
                          </button>
                        </div>
                      );
                    }
                    return visibleNotes.map(({ ann, pageIndex }) => {
                      const isSel = ann.id === selectedAnnotationId;
                      const label =
                        ann.type === 'sticky-note'
                          ? ann.noteResolved
                            ? tx`Résolue`
                            : 'Note'
                          : ann.type === 'highlight'
                          ? tx`Surligné`
                          : ann.type === 'underline'
                          ? tx`Souligné`
                          : ann.type === 'strikethrough'
                          ? tx`Barré`
                          : tx`Légende`;
                      return (
                        <div
                          key={ann.id}
                          onClick={() => {
                            navigateToPage(pageIndex);
                            setSelectedAnnotationId(ann.id);
                          }}
                          className={`k-glass-card p-2.5 text-xs cursor-pointer transition space-y-1 ${
                            isSel
                              ? 'border-[var(--k-accent)] bg-[rgba(var(--k-accent-rgb),0.14)]'
                              : 'hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--k-accent)]">
                              {label}
                            </span>
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-[var(--k-muted)]">
                              P.{pageIndex + 1}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-white/85 line-clamp-2 leading-snug">
                            {touchedByRedaction(ann, annotations)
                              ? safetyString(language, 'coveredPassage')
                              : (ann.text || ann.snappedText || tx`(Zone annotée)`).trim()}
                          </p>
                          {(ann.noteAuthor || (ann.noteReplies && ann.noteReplies.length > 0)) && (
                            <div className="flex items-center justify-between text-[10px] text-[var(--k-dim)] pt-0.5">
                              <span className="truncate">{ann.noteAuthor || ''}</span>
                              {ann.noteReplies && ann.noteReplies.length > 0 && (
                                <span>{ann.noteReplies.length}{' '}{tx`rép.`}</span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    });
                  })()
                )}
              </div>

              {!deskLayout && (
                <>
              {/* Bottom Sidebar Footer */}
              <div className="p-3 border-t border-white/8 space-y-1.5 bg-black/20">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleCloneEntireDocument}
                    className="k-btn text-[11px] py-1.5 px-2 justify-center"
                    title={`${t('sidebar.clone')} PDF (2×)`}
                  >
                    <Copy className="h-3 w-3 text-[var(--k-accent)] shrink-0" />
                    <span className="truncate">2× PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeTabId) handleCloseTab(activeTabId);
                    }}
                    className="k-btn k-btn--ghost text-[11px] py-1.5 px-2 justify-center"
                    title={t('tabs.closeTab')}
                  >
                    <XIcon className="h-3 w-3 shrink-0" />
                    <span className="truncate">{t('sidebar.home')}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsInitialSection('app');
                      setSettingsModalOpen(true);
                    }}
                    className={`k-btn flex-1 min-w-0 justify-start py-2 px-3 text-xs ${
                      settingsModalOpen ? 'is-active' : ''
                    }`}
                    title={`${t('app.settings')} (${shortcutLabel('Ctrl+,')})`}
                  >
                    <Settings className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{t('app.settings')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBugReportOpen(true)}
                    className="k-btn k-btn--icon py-2 px-2.5 text-xs shrink-0 text-white/75 hover:text-amber-200"
                    title={t('bugReport.title')}
                    aria-label={t('bugReport.title')}
                  >
                    <Bug className="h-3.5 w-3.5 shrink-0" />
                  </button>
                </div>
              </div>

              {/* Sidebar Resize Handle */}
              <div
                onPointerDown={(e) => {
                  e.preventDefault();
                  const startX = e.clientX;
                  const startW = leftSideWidth;
                  const onMove = (ev: PointerEvent) => {
                    setLeftSideWidth(
                      Math.max(200, Math.min(360, startW + (ev.clientX - startX)))
                    );
                  };
                  const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                  };
                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', onUp);
                }}
                onDoubleClick={() => setLeftSideWidth(DEFAULT_LEFT_SIDE_WIDTH)}
                className="absolute top-0 bottom-0 -right-1 w-2 cursor-col-resize hover:bg-[var(--k-accent)]/40 transition z-20"
              />
                </>
              )}
            </aside>
          );

  return (
    <div
      onDragEnter={(e) => {
        if (
          e.dataTransfer.types.includes('application/x-kaona-signature') ||
          e.dataTransfer.types.includes('application/x-kaona-autofill')
        ) {
          return;
        }
        if (e.dataTransfer.types.includes('Files') && !isOwnDrag()) {
          e.preventDefault();
          externalDragDepthRef.current += 1;
          setIsDraggingExternalFiles(true);
        }
      }}
      onDragOver={(e) => {
        // Ignore internal signature/autofill drag-and-drop! Only show external file dropzone for real OS files.
        if (
          e.dataTransfer.types.includes('application/x-kaona-signature') ||
          e.dataTransfer.types.includes('application/x-kaona-autofill')
        ) {
          return;
        }
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDragLeave={(e) => {
        if (
          e.dataTransfer.types.includes('application/x-kaona-signature') ||
          e.dataTransfer.types.includes('application/x-kaona-autofill')
        ) {
          return;
        }
        externalDragDepthRef.current = Math.max(0, externalDragDepthRef.current - 1);
        if (externalDragDepthRef.current === 0) {
          setIsDraggingExternalFiles(false);
        }
      }}
      onDrop={(e) => {
        if (
          e.dataTransfer.types.includes('application/x-kaona-signature') ||
          e.dataTransfer.types.includes('application/x-kaona-autofill')
        ) {
          return;
        }
        e.preventDefault();
        externalDragDepthRef.current = 0;
        setIsDraggingExternalFiles(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && !isOwnDrag()) {
          handleFilesSelected(e.dataTransfer.files, 'replace');
        }
      }}
      className={`k-app-shell relative flex flex-col w-screen overflow-hidden select-none${
        desktopShell ? ' k-app-shell--desk' : ''
      }${windowControlsStyle === 'mac' ? ' k-app-shell--mac' : ''}`}
    >
      {/* Optional Zero-Banding TPDF Ambient Backdrop (disabled by default in 'solid' mode) */}
      {appearancePrefs.backgroundMode !== 'solid' && ambientDataUrl && (
        <div
          className={`k-ambient-backdrop ${
            appearancePrefs.backgroundMode === 'ambient-calm'
              ? 'k-ambient-backdrop--calm'
              : ''
          }`}
          aria-hidden="true"
        >
          <img src={ambientDataUrl} alt="" className="k-ambient-backdrop__img" />
        </div>
      )}

      {roundWindow && <WindowResizeHandles />}

      {/* TOP-RIGHT FRAMELESS KAOLU WINDOW BAR (.k-winbar — Desktop & Browser Extension) */}
      <div
        className="k-winbar"
        onDoubleClick={() => window.kaonaDesktop?.toggleMaximizeWindow()}
      >
        <div
          className={`k-winbar__title ${
            activeBrowserSourceUrl && pages.length > 0 ? 'k-winbar__title--interactive' : ''
          }`}
        >
          {activeBrowserSourceUrl && pages.length > 0 ? (
            <div className="relative">
              {(() => {
                const srcInfo = formatCompactWebSourceLabel(activeBrowserSourceUrl);
                return (
                  <button
                    type="button"
                    onClick={() => setBrowserSourceMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 px-2.5 py-0.5 text-[11px] text-[var(--k-fg)] transition cursor-pointer"
                    title={activeBrowserSourceUrl}
                  >
                    <Globe className="h-3 w-3 text-[var(--k-accent)] shrink-0" />
                    <span className="text-[var(--k-muted)] truncate max-w-[160px]">
                      {srcInfo.host}
                    </span>
                    <span className="opacity-40">/</span>
                    <span className="font-medium text-white truncate max-w-[180px]">
                      {srcInfo.shortPath}
                    </span>
                    <ChevronDown className="h-3 w-3 opacity-60 shrink-0" />
                  </button>
                );
              })()}

              {browserSourceMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-[85]"
                    onClick={() => setBrowserSourceMenuOpen(false)}
                  />
                  <div className="k-glass-modal k-menu absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-[90] w-72 rounded-xl border border-white/14 p-1.5 shadow-2xl text-start">
                    <div className="px-2.5 py-1.5 border-b border-white/8 mb-1">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--k-dim)] font-semibold">
                        {tx`Document ouvert depuis le web`}
                      </div>
                      <div className="text-[11px] text-white/85 truncate mt-0.5 font-mono">
                        {activeBrowserSourceUrl}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeBrowserSourceUrl).catch(() => {});
                        setBrowserSourceMenuOpen(false);
                        showToast(tx`Lien du PDF copié dans le presse-papiers`);
                      }}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-white/90 hover:bg-white/8 transition cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                      <span>{tx`Copier l’adresse source`}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBrowserSourceMenuOpen(false);
                        void handleSaveInPlaceOrPrompt();
                      }}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-white/90 hover:bg-white/8 transition cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      <span>{tx`Télécharger le PDF sur l’ordinateur`}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isHandoffToDesktopBusy}
                      onClick={() => {
                        void handleHandoffCurrentDocToDesktop();
                      }}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-white/90 hover:bg-white/8 transition cursor-pointer disabled:opacity-50"
                    >
                      <Laptop className="h-3.5 w-3.5 text-violet-300 shrink-0" />
                      <span>
                        {isHandoffToDesktopBusy
                          ? tx`Ouverture dans {appName} Bureau…`
                          : tx`Ouvrir dans l’app {appName} Bureau`}
                      </span>
                    </button>

                    <div className="my-1 border-t border-white/8" />

                    <button
                      type="button"
                      onClick={() => {
                        const target = activeBrowserSourceUrl;
                        setBrowserSourceMenuOpen(false);
                        void openUrlInNativeBrowserViewer(target);
                      }}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-[var(--k-muted)] hover:text-white hover:bg-white/8 transition cursor-pointer"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      <span>{tx`Voir dans le lecteur natif du navigateur`}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : deskLayout || (desktopShell && pages.length === 0) ? null : (
            <>
              <span>{pages.length > 0 ? metadata.title || APP_NAME : t('app.untitled')}</span>
              {pages.length > 0 && (
                <>
                  <span className="opacity-40">•</span>
                  <span className="text-[var(--k-accent)]">{compressionBadgeLabel}</span>
                </>
              )}
            </>
          )}
        </div>

        <div className="flex items-center">
          <div className={`k-winbtns${windowControlsStyle ? ` k-winbtns--${windowControlsStyle}` : ''}`}>
            {/* Native Minimize, Maximize/Restore, Close ONLY (Unified Kaolu Window Bar) */}
            {window.kaonaDesktop?.isDesktop && (
              <>
                {updateCheckResult?.available && !updateCheckResult.storeManaged && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsInitialSection('app');
                      setSettingsModalOpen(true);
                    }}
                    className="k-winbtn k-winbtn--update"
                    title={t('settings.updateAvailable', { version: updateCheckResult.version || '' })}
                    aria-label={t('settings.updateAvailable', { version: updateCheckResult.version || '' })}
                  >
                    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M6 1.5v6" />
                      <path d="m3.5 5 2.5 2.5L8.5 5" />
                      <path d="M1.5 9v1.5h9V9" />
                    </svg>
                    <span className="k-winbtn__dot" aria-hidden="true" />
                  </button>
                )}

              </>
            )}
            {windowControlsStyle && (
              <WindowControls
                style={windowControlsStyle}
                isMaximized={winState.isMaximized}
                labels={{
                  minimize: t('win.minimize'),
                  maximize: t('win.maximize'),
                  restore: t('win.restore'),
                  close: t('win.close'),
                }}
                onMinimize={() => window.kaonaDesktop?.minimizeWindow()}
                onToggleMaximize={() => window.kaonaDesktop?.toggleMaximizeWindow()}
                onClose={handleRequestWindowClose}
              />
            )}
          </div>
        </div>
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={openFileInputRef}
        type="file"
        accept=".pdf,.epub,.fb2,.cbz,.docx,.odt,.xlsx,.csv,.tsv,.html,.htm,.key,.pptx,.md,.markdown,.txt,image/*"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFilesSelected(e.target.files, 'replace');
            e.target.value = '';
          }
        }}
        className="hidden"
      />
      <input
        ref={openNewTabInputRef}
        type="file"
        multiple
        accept=".pdf,.epub,.fb2,.cbz,.docx,.odt,.xlsx,.csv,.tsv,.html,.htm,.key,.pptx,.md,.markdown,.txt,image/*"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFilesSelected(e.target.files, 'new-tab');
            e.target.value = '';
          }
        }}
        className="hidden"
      />
      <input
        ref={mergeFileInputRef}
        type="file"
        multiple
        accept=".pdf,.epub,.fb2,.cbz,.docx,.odt,.xlsx,.csv,.tsv,.html,.htm,.key,.pptx,.md,.markdown,.txt,image/*"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFilesSelected(e.target.files, 'merge');
            e.target.value = '';
          }
        }}
        className="hidden"
      />
      <input
        ref={presentationFileInputRef}
        type="file"
        accept=".key,.pptx"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFilesSelected(e.target.files, 'new-tab');
            e.target.value = '';
          }
        }}
        className="hidden"
      />
      <input
        ref={insertImageInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            placeAnnotationOnActivePage('image', 0.5, 0.5, {
              imageDataUrl: reader.result as string,
              width: 0.28,
              height: 0.18,
            });
          };
          reader.readAsDataURL(file);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* External File Drag & Drop Overlay (Replace vs Merge Choice) */}
      {isDraggingExternalFiles && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            externalDragDepthRef.current = 0;
            setIsDraggingExternalFiles(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              playKaonaSound('drop');
              handleFilesSelected(e.dataTransfer.files, 'replace');
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-8"
        >
          <div
            className={`grid grid-cols-1 ${
              pages.length > 0 ? 'sm:grid-cols-2 max-w-3xl' : 'max-w-lg'
            } gap-6 w-full`}
          >
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                externalDragDepthRef.current = 0;
                setIsDraggingExternalFiles(false);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  playKaonaSound('drop');
                  handleFilesSelected(e.dataTransfer.files, 'replace');
                }
              }}
              className="k-glass-card k-dropzone-active p-8 border-2 border-dashed border-[var(--k-accent)] flex flex-col items-center justify-center text-center space-y-3"
            >
              <FolderOpen className="k-drop-icon h-12 w-12 text-[var(--k-accent)]" />
              <div className="text-base font-semibold text-white">
                {t('welcome.openFile')}
              </div>
              <p className="text-xs text-[var(--k-dim)]">
                {t('welcome.dropHint')}
              </p>
            </div>

            {pages.length > 0 && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  externalDragDepthRef.current = 0;
                  setIsDraggingExternalFiles(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    playKaonaSound('drop');
                    handleFilesSelected(e.dataTransfer.files, 'merge');
                  }
                }}
                className="k-glass-card k-dropzone-active p-8 border-2 border-dashed border-white/30 flex flex-col items-center justify-center text-center space-y-3"
              >
                <FilePlus2 className="k-drop-icon h-12 w-12 text-[var(--k-accent)]" />
                <div className="text-base font-semibold text-white">
                  {t('welcome.merge')} ({pages.length} p.)
                </div>
                <p className="text-xs text-[var(--k-dim)]">
                  {t('welcome.mergeDesc')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ON A COMPUTER: SIDEBAR, THEN THE DOCUMENT OR ONE PAGE. ELSEWHERE THESE BOXES ARE NOT THERE. */}
      <div className={deskLayout ? 'desk' : 'contents'} style={{ '--desk-side-w': `${deskSide.width}px` } as React.CSSProperties}>
        {deskLayout && !zenMode && (
          <DeskSidebar
            language={language}
            active={deskActive}
            groups={deskNav}
            documents={deskDocuments}
            onDocument={(id) =>
              leavePage(() => {
                closeDeskTools();
                handleSwitchTab(id);
              })
            }
            onCloseDocument={(id) => handleCloseTab(id)}
            onOpen={() => leavePage(pickDocument)}
            onSettings={() =>
              leavePage(() => {
                closeDeskTools();
                setSettingsInitialSection('app');
                setSettingsModalOpen(true);
              })
            }
            onQuit={window.kaonaDesktop ? () => handleOutsideCloseRequest(true) : undefined}
            onUnpin={pinDeskTool}
            onEditShortcuts={() => setShortcutsOpen(true)}
            onLayout={setDeskSide}
            rail={deskSide.rail || narrowDesk}
            updateReady={Boolean(updateCheckResult?.available)}
          />
        )}
        <div className={deskLayout ? `desk__main${shownWindow ? ' has-tool' : ''}` : 'contents'}>
          <div className={deskLayout ? 'desk__base' : 'contents'}>
      {deskLayout && !documentShown ? (
        <>
          {deskPage === 'files' && hasDesktopLibrary ? (
            <LibraryExplorer
              onOpenPath={handleOpenLibraryPath}
              onOpenPayload={handleOpenLibraryPayload}
              onTool={(tool, entries, existingByDir) => void takeToTool(tool, entries, existingByDir)}
              onFolderTool={(tool, folder) => openDeskPage(tool, () => setDeskFolder(folder))}
              reloadNonce={libraryNonce}
              showToast={showToast}
            />
          ) : deskPage === 'all' ? (
            <AllToolsPage language={language} entries={deskEntries} pins={deskPins} onPin={pinDeskTool} />
          ) : deskPage === 'merge' ? (
            <MergePage language={language} asked={deskHanded?.page === 'merge' ? deskHanded : null} onOpenPdf={handleOpenGeneratedPdfInNewTab} onSaveBytes={saveThenTell} showToast={showToast} />
          ) : deskPage === 'ocr' ? (
            <OcrPage
              language={language}
              asked={deskHanded?.page === 'ocr' ? deskHanded : null}
              sourceDocs={sourceDocs}
              pages={pages}
              annotations={annotations}
              activePageIndex={activePageIndex}
              scans={scannedPageIndices}
              docTitle={outputTitle}
              onApply={(docs, words, count) => {
                handleApplySearchableDocs(docs, words, count);
                setActiveStudioModule('develop');
              }}
              onSaveBytes={saveThenTell}
              showToast={showToast}
            />
          ) : deskPage === 'compress' ? (
            <CompressPage language={language} asked={deskHanded?.page === 'compress' ? deskHanded : null} onOpenPdf={handleOpenGeneratedPdfInNewTab} onSaveBytes={saveThenTell} showToast={showToast} />
          ) : deskPage === 'protect' ? (
            <ProtectPage
              language={language}
              asked={deskHanded?.page === 'protect' ? deskHanded : null}
              sourceDocs={sourceDocs}
              pages={pages}
              annotations={annotations}
              docTitle={outputTitle}
              applicantName={cryptoSeal.signerFullName || ''}
              onHideParts={() => deskEntries.get('hide')?.run()}
              onOpenPdf={handleOpenGeneratedPdfInNewTab}
              onSaveBytes={saveThenTell}
              showToast={showToast}
            />
          ) : deskPage === 'convert' && hasDesktopLibrary ? (
            <ConvertPage language={language} asked={deskConvert} onChanged={() => setLibraryNonce((n) => n + 1)} showToast={showToast} />
          ) : deskPage === 'send' ? (
            <SendPage
              language={language}
              tab={sendTab}
              onTab={setSendTab}
              showToast={showToast}
              near={
                hasLanTransfer ? (
                  <Suspense fallback={null}>
                    <LanTransferModal isOpen onClose={() => openDeskPage('home')} />
                  </Suspense>
                ) : undefined
              }
              phone={
                hasQrBridge ? (
                  <Suspense fallback={null}>
                    <WirelessQrBridgeModal
                      isOpen
                      onClose={() => openDeskPage('home')}
                      onReceiveSignature={handleReceiveQrSignature}
                      onReceiveScanPhoto={handleReceiveQrScanPhoto}
                      onRemoteNavigate={(dir) => {
                        if (pages.length === 0) return;
                        navigateToPage(dir === 'next' ? activePageIndex + 1 : activePageIndex - 1);
                      }}
                      onReceiveQuickNote={handleReceiveQrQuickNote}
                    />
                  </Suspense>
                ) : undefined
              }
            />
          ) : deskPage === 'disk' && hasDesktopLibrary ? (
            <DiskPage language={language} asked={deskFolder} onDone={() => setLibraryNonce((n) => n + 1)} onFree={() => openDeskPage('free')} showToast={showToast} />
          ) : deskPage === 'dup' && hasDesktopLibrary ? (
            <DuplicatesPage language={language} asked={deskFolder} onDone={() => setLibraryNonce((n) => n + 1)} showToast={showToast} />
          ) : deskPage === 'free' && hasDesktopLibrary ? (
            <FreeSpacePage language={language} showToast={showToast} />
          ) : deskPage === 'filetool' && deskFiles?.id === 'rename' ? (
            <RenamePage key={deskFiles.nonce} language={language} asked={deskFiles.entries} existingByDir={deskFiles.existingByDir} onChanged={() => setLibraryNonce((n) => n + 1)} showToast={showToast} />
          ) : deskPage === 'filetool' && deskFiles && deskEntries.get(deskFiles.id) ? (
            <FileToolPage
              key={deskFiles.nonce}
              language={language}
              request={deskFiles}
              tool={deskEntries.get(deskFiles.id)!}
              onLeave={() => openDeskPage('files')}
              onChanged={() => setLibraryNonce((n) => n + 1)}
              showToast={showToast}
            />
          ) : deskPage === 'start' && deskEntries.get(deskStart) ? (
            <StartPage language={language} tool={deskEntries.get(deskStart)!} onBack={() => openDeskPage('all')} onPick={() => pickForTool(deskStart)} />
          ) : deskPage === 'library' ? (
            <div className="ku-main desk-library" data-testid="desk-library">
              <WelcomeHub
                recentDocs={recentDocs}
                libraryEntries={libraryEntries}
                onOpenFile={pickDocument}
                onCreateBlankPdf={handleCreateBlankTab}
                onMergeFiles={() => openDeskPage('merge')}
                hideQuickTools
                sourcesSlot={folderSourcesAvailable ? <SourcesPanel onOpenFile={handleOpenSourceFile} showToast={showToast} /> : undefined}
                onOpenSmartphoneScan={() => deskEntries.get('straighten')?.run()}
                onOpenMarkdownStudio={() => deskEntries.get('markdown')?.run()}
                onLoadDemoContract={handleLoadSampleContract}
                onReopenRecent={handleReopenRecentDoc}
                onReopenLibraryEntry={handleReopenLibraryEntry}
                onToggleLibraryFavorite={handleToggleLibraryFavorite}
                onRemoveLibraryEntry={handleRemoveLibraryEntry}
                onClearRecents={handleClearRecentDocs}
                onOpenCommandPalette={() => setCommandPaletteOpen(true)}
                onOpenLanguageSettings={() => {
                  setSettingsInitialSection('app');
                  setSettingsModalOpen(true);
                }}
                desktopShell
                selectedRecentId={selectedRecent?.id ?? null}
                onSelectRecent={(entry) => setSelectedRecentId(entry.id)}
              />
              {selectedRecent && (
                <DocDetailsPanel
                  entry={selectedRecent}
                  coverDataUrl={selectedRecentCover}
                  language={language}
                  localeBcp47={localeBcp47}
                  onOpen={(entry) => void handleReopenRecentDoc(entry)}
                  onSign={(entry) => {
                    void handleReopenRecentDoc(entry).then(() => {
                      setSigModalCategory('signature');
                      setSigModalOpen(true);
                    });
                  }}
                  onCompress={() => setMediaCompressorOpen(true)}
                />
              )}
            </div>
          ) : (
            <HomePage
              language={language}
              locale={localeBcp47}
              title={shellString(language, 'home')}
              entries={deskEntries}
              recents={deskRecents}
              onClearRecents={handleClearRecentDocs}
              onSeeAll={() => openDeskPage('library')}
              session={
                resumableSessionInfo
                  ? { title: resumableSessionInfo.tabTitles.join(' · '), onResume: () => void handleResumeSavedSession(), onDismiss: () => void handleDismissSavedSession() }
                  : null
              }
            />
          )}
        </>
      ) : pages.length === 0 || activeStudioModule === 'library' ? (
        <div className="relative z-10 flex-1 min-h-0 flex overflow-hidden">
          {!desktopShell && (
          <aside className="hidden md:flex k-glass-side border-r w-[var(--k-side-w)] flex-col shrink-0 pt-2">
            <div className="px-3.5 pt-1 pb-2">
              <div className="brand px-1 pb-2">
                <img
                  src="./app-icon.png"
                  alt=""
                  className="brand__logo pointer-events-none"
                />
                <span>
                  {BRAND_NAME} <span className="brand__light">{APP_WORD}</span>
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-1 space-y-1.5">
              {pages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveStudioModule('develop')}
                  className="k-btn k-btn--primary w-full justify-start py-2 px-3 text-xs mb-1"
                  title={tx`Revenir au document en cours`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span className="truncate">Atelier ({metadata.title || 'Document'})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => openFileInputRef.current?.click()}
                className="k-btn k-btn k-btn--icon--soft w-full justify-start py-2 px-3"
                title={t('welcome.openFileDesc')}
              >
                <FolderOpen className="h-4 w-4 text-[var(--k-accent)]" />
                <span className="truncate">{t('sidebar.open')}…</span>
                <ShortcutKeys value="Ctrl+O" className="ms-auto" />
              </button>

              <button
                type="button"
                onClick={handleCreateBlankTab}
                className="k-btn k-btn--ghost w-full justify-start py-2 px-3 text-xs"
              >
                <FileText className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                <span className="truncate">{t('welcome.newBlank')}</span>
              </button>

              <button
                type="button"
                onClick={() => mergeFileInputRef.current?.click()}
                className="k-btn k-btn--ghost w-full justify-start py-2 px-3 text-xs"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                <span className="truncate">{t('welcome.merge')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSmartStudioTab('smartphone-scan');
                  setSmartStudioOpen(true);
                }}
                className="k-btn k-btn--ghost w-full justify-start py-2 px-3 text-xs"
              >
                <ScanText className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                <span className="truncate">{t('welcome.scanA4')}</span>
              </button>

              <button
                type="button"
                onClick={() => setAntiUsurpationOpen(true)}
                className="k-btn k-btn--ghost w-full justify-start py-2 px-3 text-xs"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                <span className="truncate">{t('welcome.idWatermark')}</span>
              </button>

              <button
                type="button"
                onClick={() => setMediaCompressorOpen(true)}
                className="k-btn k-btn--ghost w-full justify-start py-2 px-3 text-xs"
              >
                <Minimize2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                <span className="truncate">{t('mediaComp.shortTitle')}</span>
              </button>
            </div>

            {/* Bottom-left Settings + discreet Report a Bug button */}
            <div className="p-3 border-t border-white/8 bg-black/20 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSettingsInitialSection('app');
                  setSettingsModalOpen(true);
                }}
                className={`k-btn flex-1 min-w-0 justify-start py-2 px-3 text-xs ${
                  settingsModalOpen ? 'is-active' : ''
                }`}
                title={`${t('app.settings')} (${shortcutLabel('Ctrl+,')})`}
              >
                <Settings className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t('app.settings')}</span>
              </button>
              <button
                type="button"
                onClick={() => setBugReportOpen(true)}
                className="k-btn k-btn--icon py-2 px-2.5 text-xs shrink-0 text-white/75 hover:text-amber-200"
                title={t('bugReport.title')}
                aria-label={t('bugReport.title')}
              >
                <Bug className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </aside>
          )}

          <div
            style={
              desktopShell
                ? undefined
                : { paddingTop: 'calc(var(--k-safe-top, 0px) + var(--k-winbar-h, 0px) + 4px)' }
            }
            className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden"
          >
            {/* Native iOS / Android top bar: the suite wordmark (.brand), Settings live in the tab bar */}
            <div className={`k-mbar ${mobileTabsShown ? 'hidden' : 'flex md:hidden'} items-center justify-between shrink-0`}>
              <div className="brand brand--bar">
                <img src="./app-icon.png" alt="" />
                <span>
                  {BRAND_NAME} <span className="brand__light">{APP_WORD}</span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                {pages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveStudioModule('develop')}
                    className="k-btn k-btn--primary"
                  >
                    <FileText className="h-4 w-4" />
                    <span>{t('mode.read')}</span>
                  </button>
                )}
              </div>
            </div>

            {hasDesktopLibrary && !desktopShell && (
              <div className="hidden md:flex px-4 pt-1 pb-2 shrink-0">
                <div className="k-seg k-seg--sm" role="radiogroup">
                  <span className="k-seg__th" />
                  {(['files', 'tools'] as const).map((pane) => (
                    <button
                      key={pane}
                      type="button"
                      role="radio"
                      aria-checked={libraryPane === pane}
                      onClick={() => selectLibraryPane(pane)}
                    >
                      <span className="k-lab">{libraryString(language, pane === 'files' ? 'tabFiles' : 'tabHome')}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}


            <div
              ref={mobileScrollRef}
              onScroll={
                mobileTabsShown ? (e) => setMobileScrolled(e.currentTarget.scrollTop > 2) : undefined
              }
              style={{
                paddingBottom: mobileTabsShown
                  ? MOBILE_TAB_BAR_CLEARANCE
                  : 'calc(var(--k-safe-bottom, 0px) + 2rem)',
                WebkitOverflowScrolling: 'touch',
              }}
              className={`flex-1 min-h-0 overflow-y-auto overscroll-y-contain ${
                hasDesktopLibrary && libraryPane === 'files' ? 'md:hidden' : ''
              }${mobileTabsShown && mobileHomeTab === 'home' && !librarySelection ? ' k-mscroll' : ''}`}
            >
              {/* Phone header, as in Kaolu Voice: the app name on the home, the tab title elsewhere */}
              {mobileTabsShown &&
                (mobileHomeTab === 'home' ? (
                  <MobileBrandHeader
                    trailing={
                      libraryEntries.length > 0 && !librarySelection ? (
                        <GlassCapsule
                          icon={<CircleCheck strokeWidth={2.2} />}
                          label={mobileString(language, 'selSelect')}
                          onClick={() => {
                            nativeTabBar.haptic('light');
                            setLibrarySelection(new Set());
                          }}
                        />
                      ) : undefined
                    }
                  />
                ) : (
                  <MobileTitleHeader
                    scrolled={mobileScrolled}
                    title={mobileString(
                      language,
                      mobileHomeTab === 'tools' ? 'toolsTitle' : mobileHomeTab === 'explore' ? 'exploreTitle' : 'tabCompress'
                    )}
                  />
                ))}
              {mobileTabsShown && mobileHomeTab === 'explore' ? (
                <MobileExploreView
                  onOpenFile={() => openFileInputRef.current?.click()}
                  sourcesSlot={
                    folderSourcesAvailable ? (
                      <SourcesPanel
                        onOpenFile={handleOpenSourceFile}
                        showToast={showToast}
                        onHashFile={(bytes, name) => setFileHashSheet({ initial: { bytes, name } })}
                      />
                    ) : undefined
                  }
                />
              ) : mobileTabsShown && mobileHomeTab === 'tools' ? (
                <MobileToolsView
                  onOpenFile={() => openFileInputRef.current?.click()}
                  onCreateBlankPdf={handleCreateBlankTab}
                  onMergeFiles={() => mergeFileInputRef.current?.click()}
                  onScanDocument={documentScannerUsable ? handleScanDocument : undefined}
                  onOpenTemplateGallery={() => setTemplateGalleryOpen(true)}
                  onOpenMarkdownStudio={() => {
                    setUtilityTab('ocr-md');
                    setUtilitiesOpen(true);
                  }}
                  onOpenKeynoteFile={() => presentationFileInputRef.current?.click()}
                  onOpenCompress={() => setMobileHomeTab('compress')}
                  onOpenPhotoLocation={nativeMediaToolsAvailable ? () => setPhotoLocationOpen(true) : undefined}
                  onOpenFileHash={() => setFileHashSheet({ initial: null })}
                  onOpenAntiUsurpation={() => setAntiUsurpationOpen(true)}
                  onOpenInvoiceAccounting={() => setInvoiceAccountingOpen(true)}
                  onOpenBatchStudio={() => setBatchStudioOpen(true)}
                  onLoadDemoContract={handleLoadSampleContract}
                />
              ) : mobileTabsShown && mobileHomeTab === 'compress' ? (
                <Suspense fallback={null}>
                  <MediaCompressorModal
                    embedded
                    isOpen
                    onClose={() => setMobileHomeTab('home')}
                    onSaveBytesToDisk={async (bytes, fileName, mimeType, ext) => {
                      await saveBytesToDisk(bytes, fileName, mimeType, ext);
                    }}
                    onOpenGeneratedPdfInWorkspace={(bytes, title) => {
                      setMobileHomeTab('home');
                      void handleOpenGeneratedPdfInNewTab(bytes, title);
                    }}
                    onNotify={showToast}
                  />
                </Suspense>
              ) : (
              <WelcomeHub
                recentDocs={recentDocs}
                libraryEntries={libraryEntries}
                onOpenFile={() => openFileInputRef.current?.click()}
                onCreateBlankPdf={handleCreateBlankTab}
                onMergeFiles={() => mergeFileInputRef.current?.click()}
                onScanDocument={documentScannerUsable ? handleScanDocument : undefined}
                hideQuickTools={mobileTabsShown}
                sourcesSlot={
                  // On the phone, Sources live in the Explore tab
                  folderSourcesAvailable && !mobileTabsShown ? (
                    <SourcesPanel onOpenFile={handleOpenSourceFile} showToast={showToast} />
                  ) : undefined
                }
                onOpenSmartphoneScan={() => {
                  setSmartStudioTab('smartphone-scan');
                  setSmartStudioOpen(true);
                }}
                onOpenMarkdownStudio={() => {
                  setUtilityTab('ocr-md');
                  setUtilitiesOpen(true);
                }}
                onLoadDemoContract={handleLoadSampleContract}
                onReopenRecent={handleReopenRecentDoc}
                onReopenLibraryEntry={handleReopenLibraryEntry}
                onToggleLibraryFavorite={handleToggleLibraryFavorite}
                onRemoveLibraryEntry={handleRemoveLibraryEntry}
                onClearRecents={handleClearRecentDocs}
                selectedIds={mobileTabsShown ? librarySelection : null}
                onSelectionChange={mobileTabsShown ? setLibrarySelection : undefined}
                onOpenCommandPalette={() => setCommandPaletteOpen(true)}
                onOpenBatchStudio={() => setBatchStudioOpen(true)}
                onOpenQrBridge={hasQrBridge ? () => setQrBridgeOpen(true) : undefined}
                onOpenKeynoteFile={() => presentationFileInputRef.current?.click()}
                onOpenTemplateGallery={() => setTemplateGalleryOpen(true)}
                onOpenAntiUsurpation={() => setAntiUsurpationOpen(true)}
                onOpenInvoiceAccounting={() => setInvoiceAccountingOpen(true)}
                onOpenMediaCompressor={() => setMediaCompressorOpen(true)}
                onOpenDiskMap={hasDesktopLibrary && desktopShell ? () => launchCleanup('disk') : undefined}
                onOpenDuplicates={hasDesktopLibrary && desktopShell ? () => launchCleanup('duplicates') : undefined}
                onOpenFreeSpace={hasDesktopLibrary && desktopShell ? () => launchCleanup('free') : undefined}
                resumableSession={resumableSessionInfo}
                onResumeSession={handleResumeSavedSession}
                onDismissSession={handleDismissSavedSession}
                onOpenLanguageSettings={() => {
                  setSettingsInitialSection('app');
                  setSettingsModalOpen(true);
                }}
                desktopShell={desktopShell && !isMobileViewport}
                selectedRecentId={desktopShell && !isMobileViewport ? selectedRecent?.id ?? null : null}
                onSelectRecent={
                  desktopShell && !isMobileViewport ? (entry) => setSelectedRecentId(entry.id) : undefined
                }
              />
              )}
            </div>
            {/* Layer of the tab pages drawn outside the scroller (Settings), under the tab bar */}
            {mobileTabsShown && <div ref={setMobileTabLayer} />}
            {mobileTabsShown && (
              <MobileTabBar
                active={mobileHomeTab}
                onSelect={(tab) => {
                  // Settings is a tab here: any other tab leaves it
                  setSettingsModalOpen(false);
                  setMobileHomeTab(tab);
                }}
                settingsOpen={settingsModalOpen}
                onOpenSettings={() => {
                  setSettingsInitialSection('app');
                  setSettingsModalOpen(true);
                }}
                actions={librarySelectionActions}
                onAction={(id) => void handleLibrarySelectionAction(id)}
              />
            )}
            {mobileTabsShown && librarySelection && librarySheet === 'move' && (
              <LibraryMoveSheet
                count={librarySelection.size}
                current={librarySelectionCollection}
                onPick={(target) => void handleMoveLibrarySelection(target)}
                onClose={() => setLibrarySheet(null)}
              />
            )}
            {mobileTabsShown && librarySelection && librarySheet === 'delete' && (
              <LibraryDeleteSheet
                count={librarySelection.size}
                onConfirm={() => void handleDeleteLibrarySelection()}
                onClose={() => setLibrarySheet(null)}
              />
            )}
          </div>

        </div>
      ) : (
        <div className={deskLayout ? `desk-page desk-docpage${!zenMode && !rightSidebarCollapsed ? ' has-aside' : ''}` : 'relative z-10 flex-1 min-h-0 flex overflow-hidden'} data-testid={deskLayout ? 'desk-document' : undefined}>
          {/* Mobile Drawer Backdrop when Left or Right Sidebar is opened on phone */}
          {isMobileViewport && !zenMode && (!leftSidebarCollapsed || !rightSidebarCollapsed) && (
            <div
              onClick={() => {
                setLeftSidebarCollapsed(true);
                setRightSidebarCollapsed(true);
              }}
              className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs md:hidden"
            />
          )}

          {!deskLayout && leftPanel}

          {/* CENTER COLUMN: DECLUTTERED TAB BAR + 4-MODE THEMATIC TOOLBAR + PDF/EBOOK WORKSPACE */}
          <div
            style={{
              paddingTop: zenMode
                ? 'calc(var(--k-safe-top, 0px) + 6px)'
                : deskLayout
                ? undefined
                : 'calc(var(--k-safe-top, 0px) + var(--k-winbar-h, 0px) + 6px)',
            }}
            className={deskLayout ? 'ku-main desk-page__main' : 'flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden'}
          >
            {/* MULTI-TAB BAR (DESKTOP) / NATIVE UNCLUTTERED READER HEADER (MOBILE) */}
            {!zenMode && (
              <>
                {/* MOBILE DOCUMENT TOP BAR (< 768px — Single Non-Overlapping Row) */}
                <div className="flex md:hidden items-center justify-between gap-2 px-3 py-1 shrink-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileSheet(null);
                        if (activeTabId) {
                          handleCloseTab(activeTabId);
                        }
                      }}
                      className="k-btn k-btn--icon shrink-0"
                      title={tx`Retour à la bibliothèque`}
                      aria-label={tx`Retour`}
                    >
                      <ArrowLeft className="rtl-flip h-4 w-4" />
                    </button>

                    <img
                      src="./app-icon.png"
                      alt=""
                      className="h-6 w-6 rounded-[6px] object-contain shrink-0 pointer-events-none"
                    />

                    <div className="min-w-0 flex items-center gap-1.5 flex-1">
                      <span className="text-[13px] font-semibold text-white truncate">
                        {metadata.title || 'Document'}
                      </span>
                      {activeTabIsDirty && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0 shadow-[0_0_6px_rgba(251,191,36,0.85)]"
                          title={tx`Modifications non enregistrées`}
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileSheet(null);
                        setSearchOpen((v) => !v);
                      }}
                      className={`h-8 w-8 rounded-full border flex items-center justify-center transition ${
                        searchOpen
                          ? 'bg-[rgba(var(--k-accent-rgb),0.18)] border-[var(--k-accent)]/45 text-[var(--k-accent)]'
                          : 'bg-white/[0.05] border-white/10 text-white/80 active:bg-white/12'
                      }`}
                      title={t('tool.search')}
                      aria-label={t('tool.search')}
                    >
                      <Search className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={handleMobileSharePdf}
                      className="h-8 w-8 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/85 active:bg-white/12 transition"
                      title={tx`Partager ou Enregistrer le PDF`}
                      aria-label={tx`Partager`}
                    >
                      <Share2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMobileSheet(null);
                        setSettingsInitialSection(undefined);
                        setSettingsModalOpen(true);
                      }}
                      className={`h-8 w-8 rounded-full border flex items-center justify-center transition ${
                        settingsModalOpen
                          ? 'bg-[rgba(var(--k-accent-rgb),0.18)] border-[var(--k-accent)]/45 text-[var(--k-accent)]'
                          : 'bg-white/[0.05] border-white/10 text-white/85 active:bg-white/12'
                      }`}
                      title={t('app.settings')}
                      aria-label={t('app.settings')}
                    >
                      <Settings className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {deskLayout && (
                  <DocHeader
                    language={language}
                    name={tabs.find((tb) => tb.id === activeTabId)?.title || metadata.title || 'Document'}
                    place={activeOriginFilePath}
                    dirty={activeTabIsDirty}
                    canUndo={undoStack.length > 0}
                    canRedo={redoStack.length > 0}
                    exporting={isExporting}
                    exportShown={!rightSidebarCollapsed && rightInspectorTab === 'export'}
                    listShown={!leftSidebarCollapsed}
                    panelShown={!rightSidebarCollapsed}
                    where={spreadTwoPageMode && activeSpreadRow.length === 2 ? `${activeSpreadRow[0] + 1}-${activeSpreadRow[1] + 1}` : String(activePageIndex + 1)}
                    pages={pages.length}
                    atStart={twoPageRow ? activeSpreadRowIdx <= 0 : activePageIndex === 0}
                    atEnd={twoPageRow ? activeSpreadRowIdx >= spreadRows.length - 1 : activePageIndex >= pages.length - 1}
                    onTurn={(by) => {
                      const row = spreadRows[activeSpreadRowIdx + by];
                      if (!twoPageRow) turnToPage(activePageIndex + by);
                      else if (row) turnToPage(row[0]);
                    }}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    onSave={() => void handleSaveInPlaceOrPrompt()}
                    onPrint={() => void handleOpenPrintPreview()}
                    onExport={() => {
                      const shown = !rightSidebarCollapsed && rightInspectorTab === 'export';
                      setRightInspectorTab(shown ? 'sign' : 'export');
                      setRightSidebarCollapsed(false);
                    }}
                    onList={() => setLeftSidebarCollapsed((v) => !v)}
                    onPanel={() => setRightSidebarCollapsed((v) => !v)}
                  />
                )}
                {/* DESKTOP ROW 1: TABS (LEFT) + UNDO/REDO, PAGE, ZOOM & ACTIONS (RIGHT). Without room for all, the last actions go to a second line. */}
                {!deskLayout && (
                <div className="hidden md:flex flex-wrap items-center justify-end gap-x-1.5 gap-y-1 mx-4 mt-0.5 mb-1.5 shrink-0">
                  {/* Desktop Multi-Tab Bar (kit 1.2.0 pill slides between Library and the open documents) */}
                  <div ref={studioTabsRef} className="k-pill-soft flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 min-w-0 grow basis-[180px]">
                    {leftSidebarCollapsed && (
                      <button
                        type="button"
                        onClick={() => setLeftSidebarCollapsed(false)}
                        className="k-btn k-btn--icon py-1 px-2 text-[11px] shrink-0 mr-1"
                        title={tx`Afficher le panneau gauche ([)`}
                      >
                        <PanelLeftOpen className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                      </button>
                    )}

                    {/* Dedicated Library (Bibliothèque) Tab */}
                    <button
                      type="button"
                      onClick={() => setActiveStudioModule((m) => (m === 'library' ? 'develop' : 'library'))}
                      aria-current={activeStudioModule === 'library' ? 'page' : undefined}
                      className={`group flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer border shrink-0 transition-colors ${
                        activeStudioModule === 'library'
                          ? 'border-[var(--k-accent)]/40 text-white font-semibold'
                          : 'bg-black/30 border-white/10 text-[var(--k-muted)] hover:text-white hover:bg-white/8'
                      }`}
                      title={`${t('studio.library')} (${libraryEntries.length})`}
                      aria-label={`${t('studio.library')} (${libraryEntries.length})`}
                    >
                      <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--k-accent)]" />
                    </button>

                    {tabs.map((tb) => {
                      const isActive = tb.id === activeTabId;
                      const isTabDirty = isActive
                        ? activeTabIsDirty
                        : Boolean(tb.isDirty);
                      const tabFilePath = isActive
                        ? activeOriginFilePath
                        : tb.originFilePath;
                      return (
                        <div
                          key={tb.id}
                          onClick={() => handleSwitchTab(tb.id)}
                          title={
                            tabFilePath
                              ? `${tb.title} — ${tabFilePath}${
                                  isTabDirty ? tx` • Non enregistré (Ctrl+S)` : ''
                                }`
                              : isTabDirty
                              ? tx`${tb.title} • Modifications non enregistrées (Ctrl+S)`
                              : tb.title
                          }
                          aria-current={isActive && activeStudioModule !== 'library' ? 'page' : undefined}
                          className={`group flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium cursor-pointer border shrink-0 transition-colors ${
                            isActive && activeStudioModule !== 'library'
                              ? 'border-[var(--k-accent)]/40 text-white'
                              : 'bg-black/25 border-white/6 text-[var(--k-muted)] hover:text-white hover:bg-white/6'
                          }`}
                        >
                          <FileText
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isActive ? 'text-[var(--k-accent)]' : 'text-white/40'
                            }`}
                          />
                          <span className="truncate max-w-[220px]">{tb.title}</span>
                          {isTabDirty && (
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0 shadow-[0_0_6px_rgba(251,191,36,0.85)]"
                              title={tx`Modifications non enregistrées (Ctrl+S)`}
                            />
                          )}
                          <span className="text-[10px] font-mono opacity-45">
                            {tb.pages.length}p
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleCloseTab(tb.id, e)}
                            className="rounded h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/35 hover:bg-white/15 hover:text-white transition"
                            title={t('tabs.closeTab')}
                          >
                            <XIcon className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => openNewTabInputRef.current?.click()}
                      className="k-btn k-btn--icon py-1 px-2 text-[11px] shrink-0"
                      title={t('tabs.openFileTitle')}
                    >
                      <Plus className="h-3 w-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setTemplateGalleryOpen(true)}
                      className={`k-btn k-btn--ghost py-1 px-2 text-[11px] shrink-0 ${
                        templateGalleryOpen ? 'is-active' : ''
                      }`}
                      title={t('tools.templateGalleryDesc')}
                    >
                      <LayoutTemplate className="h-3 w-3 text-[var(--k-accent)]" />
                      <span className="hidden 2xl:inline">{tx`Modèles`}</span>
                    </button>
                  </div>

                  {/* Desktop Unified Right Cluster: Undo/Redo + Page Nav + Zoom + Save/Print/Zen/Studios/Inspector. No box of its own: each group wraps with the tabs. */}
                  <div className="contents">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={handleUndo}
                        disabled={undoStack.length === 0}
                        title={t('view.undo')}
                        className="k-btn k-btn--icon py-1 px-1.5"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleRedo}
                        disabled={redoStack.length === 0}
                        title={t('view.redo')}
                        className="k-btn k-btn--icon py-1 px-1.5"
                      >
                        <Redo2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-0.5 rounded-lg bg-black/30 px-1.5 py-0.5 border border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          if (spreadTwoPageMode && !continuousScrollMode) {
                            const prevRow = spreadRows[activeSpreadRowIdx - 1];
                            if (prevRow) turnToPage(prevRow[0]);
                          } else {
                            turnToPage(activePageIndex - 1);
                          }
                        }}
                        disabled={
                          spreadTwoPageMode && !continuousScrollMode
                            ? activeSpreadRowIdx <= 0
                            : activePageIndex === 0
                        }
                        className="h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/60 hover:text-white disabled:opacity-25"
                        title={tx`Page précédente`}
                      >
                        <ChevronLeft className="rtl-flip h-3.5 w-3.5" />
                      </button>
                      <span className="text-[11px] font-medium text-white/90 px-1 font-mono">
                        {spreadTwoPageMode && activeSpreadRow.length === 2
                          ? `${activeSpreadRow[0] + 1}-${activeSpreadRow[1] + 1}/${pages.length}`
                          : `${activePageIndex + 1}/${pages.length}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (spreadTwoPageMode && !continuousScrollMode) {
                            const nextRow = spreadRows[activeSpreadRowIdx + 1];
                            if (nextRow) turnToPage(nextRow[0]);
                          } else {
                            turnToPage(activePageIndex + 1);
                          }
                        }}
                        disabled={
                          spreadTwoPageMode && !continuousScrollMode
                            ? activeSpreadRowIdx >= spreadRows.length - 1
                            : activePageIndex >= pages.length - 1
                        }
                        className="h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/60 hover:text-white disabled:opacity-25"
                        title={tx`Page suivante`}
                      >
                        <ChevronRight className="rtl-flip h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-0.5 rounded-lg bg-black/30 px-1.5 py-0.5 border border-white/10">
                      <button
                        type="button"
                        onClick={() =>
                          setZoom((z) => Math.max(0.25, +(z - 0.15).toFixed(2)))
                        }
                        className="h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/60 hover:text-white"
                        title={tx`Dézoomer (Ctrl+-)`}
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleFitWidth}
                        className="text-[11px] font-mono text-white/90 hover:text-[var(--k-accent)] w-10 text-center transition"
                        title={`${t('view.fitWidth')} (${shortcutLabel('Ctrl+0')})`}
                      >
                        {Math.round(zoom * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setZoom((z) => Math.min(3.0, +(z + 0.15).toFixed(2)))
                        }
                        className="h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/60 hover:text-white"
                        title={tx`Zoomer (Ctrl++)`}
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="h-3.5 w-px bg-white/10" />

                    <button
                      type="button"
                      onClick={handleSaveInPlaceOrPrompt}
                      disabled={isExporting || pages.length === 0}
                      className={`k-btn py-1 px-2.5 text-[11px] ${
                        activeTabIsDirty ? 'k-btn--soft border-amber-400/40' : ''
                      }`}
                      title={
                        activeOriginFilePath && /\.pdf$/i.test(activeOriginFilePath)
                          ? tx`Enregistrer sur place (Ctrl+S) → ${activeOriginFilePath} | Enregistrer sous : Ctrl+Shift+S`
                          : tx`Enregistrer le PDF (Ctrl+S) | Enregistrer sous : Ctrl+Shift+S`
                      }
                      aria-label={t('tb.save')}
                    >
                      <Save
                        className={`h-3.5 w-3.5 ${
                          activeTabIsDirty ? 'text-amber-300' : 'text-[var(--k-accent)]'
                        }`}
                      />
                      <span className="hidden 2xl:inline">
                        {t('tb.save')}
                      </span>
                      {activeTabIsDirty && (
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenPrintPreview}
                      disabled={pages.length === 0}
                      className={`k-btn py-1 px-2 text-[11px] ${
                        printModalOpen ? 'is-active' : ''
                      }`}
                      title={`${t('tb.print')} (${shortcutLabel('Ctrl+P')})`}
                      aria-label={t('tb.print')}
                    >
                      <Printer className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setZenMode(true)}
                      disabled={pages.length === 0}
                      className="k-btn py-1 px-2 text-[11px]"
                      title={tx`Mode Lecture Zen sans distraction (F11)`}
                      aria-label="Zen"
                    >
                      <BookMarked className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                    </button>

                    {/* Categorized Pro Studios Dropdown */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setProStudiosMenuOpen((v) => !v);
                        }}
                        className={`k-btn k-btn k-btn--icon--soft py-1 px-2.5 text-[11px] ${
                          proStudiosMenuOpen ? 'is-active' : ''
                        }`}
                        title={t('tb.workshops')}
                        aria-label={t('tb.workshops')}
                        aria-haspopup="menu"
                        aria-expanded={proStudiosMenuOpen}
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                        <ChevronDown className="h-3 w-3 opacity-70" />
                      </button>

                      {proStudiosMenuOpen && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="k-glass-modal max-md:fixed max-md:left-3 max-md:right-3 max-md:top-[calc(var(--k-safe-top,0px)+3.35rem)] max-md:w-auto md:absolute md:right-0 md:top-full md:mt-2 z-[75] w-[340px] max-h-[68dvh] overflow-y-auto p-3 rounded-2xl shadow-2xl border border-white/12 space-y-3"
                        >
                        <div className="space-y-1">
                          <div className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--k-dim)]">
                            {tx`Intelligence, OCR & Conformité`}
                          </div>
                          <div className="grid grid-cols-1 gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setProStudiosMenuOpen(false);
                                setSearchableOcrOpen(true);
                              }}
                              className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-start text-xs bg-[rgba(var(--k-accent-rgb),0.11)] hover:bg-[rgba(var(--k-accent-rgb),0.18)] border border-[var(--k-accent)]/30 text-white transition"
                            >
                              <span className="flex items-center gap-2 font-medium">
                                <ScanText className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                                {tx`PDF cherchable (OCR)`}
                              </span>
                              {scannedPageIndices.length > 0 && (
                                <span className="rounded-full bg-[var(--k-accent)] px-1.5 py-0.5 text-[9.5px] font-bold text-black">
                                  {scannedPageIndices.length} p.
                                </span>
                              )}
                            </button>
                            <div className="grid grid-cols-2 gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setProStudiosMenuOpen(false);
                                  setAiAuditOpen(true);
                                }}
                                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                              >
                                <Cpu className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                                <span className="truncate">{tx`Vérifications et synthèse`}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setProStudiosMenuOpen(false);
                                  setAutoRedactOpen(true);
                                }}
                                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                              >
                                <Shield className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                                <span className="truncate">Auto-RGPD</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setProStudiosMenuOpen(false);
                                  setAntiUsurpationOpen(true);
                                }}
                                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                              >
                                <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                                <span className="truncate">{t('welcome.idWatermark')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setProStudiosMenuOpen(false);
                                  setInvoiceAccountingOpen(true);
                                }}
                                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                              >
                                <Receipt className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                <span className="truncate">{tx`Factures & Compta`}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setProStudiosMenuOpen(false);
                                  setMediaCompressorOpen(true);
                                }}
                                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                              >
                                <Minimize2 className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                                <span className="truncate">{t('mediaComp.shortTitle')}</span>
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1 pt-2 border-t border-white/8">
                          <div className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--k-dim)]">
                            {tx`Conversion, Présentations & Réunion`}
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setProStudiosMenuOpen(false);
                                setOfficeExportOpen(true);
                              }}
                              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                            >
                              <FileOutput className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                              <span className="truncate">Word / LibreOffice</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setProStudiosMenuOpen(false);
                                setPresExportTab('pptx');
                                setPresExportOpen(true);
                              }}
                              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                            >
                              <Film className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                              <span className="truncate">{tx`PPTX / Vidéo`}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setProStudiosMenuOpen(false);
                                setPresentationDecorOpen(true);
                              }}
                              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                            >
                              <Presentation className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                              <span className="truncate">{tx`Présentations & Décor`}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setProStudiosMenuOpen(false);
                                setPresentationStageOpen(true);
                              }}
                              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                            >
                              <Maximize2 className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                              <span className="truncate">{tx`Scène Réunion (F5)`}</span>
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1 pt-2 border-t border-white/8">
                          <div className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--k-dim)]">
                            {tx`Signatures, lots et mobile`}
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setProStudiosMenuOpen(false);
                                setAutoParapheurOpen(true);
                              }}
                              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                            >
                              <Stamp className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                              <span className="truncate">{tx`Parapher les pages`}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setProStudiosMenuOpen(false);
                                setFormsSignersTab('multi-signer');
                                setFormsSignersOpen(true);
                              }}
                              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                            >
                              <Users className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                              <span className="truncate">{tx`Plusieurs signataires`}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setProStudiosMenuOpen(false);
                                setBatchStudioOpen(true);
                              }}
                              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                            >
                              <Layers className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                              <span className="truncate">Batch Studio</span>
                            </button>
                            {hasQrBridge && (
                              <button
                                type="button"
                                onClick={() => {
                                  setProStudiosMenuOpen(false);
                                  setQrBridgeOpen(true);
                                }}
                                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                              >
                                <Smartphone className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                                <span className="truncate">{t('welcome.qrBridgeShort')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setProStudiosMenuOpen(false);
                                setVoiceReaderOpen((prev) => !prev);
                              }}
                              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                            >
                              <Volume2 className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                              <span className="truncate">{t('app.voiceReader')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setProStudiosMenuOpen(false);
                                setEnterpriseTab(
                                  formFields.length > 0 ? 'forms' : 'crypto-seal'
                                );
                                setEnterpriseModalOpen(true);
                              }}
                              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] bg-black/25 hover:bg-white/10 text-white/85 hover:text-white border border-white/6 transition"
                            >
                              <ShieldCheck className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                              <span className="truncate">
                                {signatureVerification?.isSigned
                                  ? `Signatures (${signatureVerification.signatures.filter((sig) => sig.kind === 'pdf-signature').length})`
                                  : t('tools.cryptoSeal')}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setRightSidebarCollapsed((v) => !v)}
                    className="k-btn py-1 px-2 text-[11px]"
                    title={
                      rightSidebarCollapsed
                        ? tx`Afficher l’inspecteur droit (])`
                        : tx`Masquer l’inspecteur droit (])`
                    }
                  >
                    {rightSidebarCollapsed ? (
                      <PanelRightOpen className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                    ) : (
                      <PanelRightClose className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
                )}
              {/* Compact Mobile Multi-Tab Switcher Strip (only shown when > 1 document is open on < 768px) */}
              {tabs.length > 1 && (
                <div className="flex md:hidden items-center gap-1.5 mx-3 mb-1.5 overflow-x-auto no-scrollbar shrink-0">
                  {tabs.map((tb) => {
                    const isActive = tb.id === activeTabId;
                    const isTabDirty = isActive ? activeTabIsDirty : Boolean(tb.isDirty);
                    return (
                      <div
                        key={tb.id}
                        onClick={() => handleSwitchTab(tb.id)}
                        className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border shrink-0 transition ${
                          isActive
                            ? 'bg-white/12 border-[var(--k-accent)]/45 text-white'
                            : 'bg-black/30 border-white/8 text-[var(--k-muted)]'
                        }`}
                      >
                        <span className="truncate max-w-[120px]">{tb.title}</span>
                        {isTabDirty && (
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleCloseTab(tb.id, e)}
                          className="rounded-full p-0.5 text-white/45 active:text-white"
                        >
                          <XIcon className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => openNewTabInputRef.current?.click()}
                    className="k-btn k-btn--icon py-1 px-2 rounded-full text-[11px] shrink-0"
                    title={t('tabs.openFileTitle')}
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              )}
              </>
            )}

            {/* DESKTOP ROW 2: SINGLE-LINE THEMATIC STUDIO TOOLBAR (HIDDEN ON MOBILE — MOBILE USES BOTTOM SHEETS) */}
            {!zenMode && (
              <div className={deskLayout ? 'desk-dt' : "hidden md:flex k-glass-bar mx-4 mb-2 px-2.5 py-1 rounded-xl border items-center gap-1 shrink-0 min-w-0 flex-wrap"}>
                <div className="flex flex-wrap items-center gap-1 min-w-0">
                  {deskLayout ? (
                    <Seg
                      label={deskText(language, 'modes')}
                      value={toolbarCategory}
                      options={(['read', 'annotate', 'sign', 'edit'] as const).map((id) => ({ id, label: t(`mode.${id}`) }))}
                      onChange={(id) => {
                        setToolbarCategory(id);
                        // The tool of another mode is put down: its button is no longer there.
                        if (activeTool !== 'pan') setActiveTool('select');
                        if (rightInspectorTab === 'export') setRightInspectorTab('sign');
                      }}
                    />
                  ) : (
                  <div className="flex items-center rounded-lg bg-black/35 p-0.5 border border-white/10 mr-1">
                    {(
                      [
                        { id: 'read', label: t('mode.read') },
                        { id: 'annotate', label: t('mode.annotate') },
                        { id: 'sign', label: t('mode.sign') },
                        { id: 'edit', label: t('mode.edit') },
                      ] as const
                    ).map((cat) => {
                      const isCatActive = toolbarCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setToolbarCategory(cat.id)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                            isCatActive
                              ? 'bg-[rgba(var(--k-accent-rgb),0.18)] text-[var(--k-accent)] border border-[var(--k-accent)]/40 shadow-sm'
                              : 'text-[var(--k-muted)] hover:text-white border border-transparent'
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                  )}

                  {/* Always-accessible Select (V) */}
                  <button
                    type="button"
                    onClick={() => setActiveTool('select')}
                    className={`k-toolbtn ${
                      activeTool === 'select' && !isSpacePanning ? 'is-active' : ''
                    }`}
                    title={`${t('tool.select')} (V)`}
                  >
                    <MousePointer className="h-3.5 w-3.5" />
                    <span>{t('tool.select')}</span>
                  </button>

                  {/* MODE 1: LIRE (Clean Reader, 2-Page Book Spread, Reading Themes, Search & Searchable OCR) */}
                  {toolbarCategory === 'read' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) => (prev === 'pan' ? 'select' : 'pan'))
                        }
                        className={`k-toolbtn ${
                          activeTool === 'pan' || isSpacePanning ? 'is-active' : ''
                        }`}
                        title={`${t('tool.pan')} (H / Space)`}
                      >
                        <Hand className="h-3.5 w-3.5" />
                        <span>{t('tool.pan')}</span>
                      </button>

                      <div className="h-3.5 w-px bg-white/10 mx-0.5" />

                      {/* View Layout Switcher: Continu | 1 Page | Livre 2-Pages */}
                      {!deskLayout && pages.length > 1 && (
                        <div className="flex items-center rounded-lg bg-black/30 p-0.5 border border-white/8">
                          <button
                            type="button"
                            onClick={() => {
                              setSpreadTwoPageMode(false);
                              setContinuousScrollMode(true);
                            }}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                              continuousScrollMode && !spreadTwoPageMode
                                ? 'bg-white/12 text-white'
                                : 'text-[var(--k-dim)] hover:text-white'
                            }`}
                            title={V('continuousTip')}
                          >
                            {V('continuous')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSpreadTwoPageMode(false);
                              setContinuousScrollMode(false);
                            }}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                              !continuousScrollMode && !spreadTwoPageMode
                                ? 'bg-white/12 text-white'
                                : 'text-[var(--k-dim)] hover:text-white'
                            }`}
                            title={V('onePageTip')}
                          >
                            {V('onePage')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSpreadTwoPageMode((v) => !v)}
                            className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                              spreadTwoPageMode
                                ? 'bg-[rgba(var(--k-accent-rgb),0.18)] text-[var(--k-accent)]'
                                : 'text-[var(--k-dim)] hover:text-white'
                            }`}
                            title={tx`Vue Double Page Côte à Côte (Mode Livre / Magazine / EPUB / CBZ)`}
                          >
                            <Columns2 className="h-3 w-3" />
                            <span>{V('twoPages')}</span>
                          </button>
                        </div>
                      )}

                      {!deskLayout && spreadTwoPageMode && pages.length > 2 && (
                        <>
                          <button
                            type="button"
                            onClick={() => setCoverPageSolo((v) => !v)}
                            className={`k-toolbtn text-[11px] ${
                              coverPageSolo ? 'is-active' : ''
                            }`}
                            title={tx`Isoler la Page 1 comme page de couverture (puis pages 2-3, 4-5 côte à côte)`}
                          >
                            <span>{tx`Couverture seule`}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setContinuousScrollMode((v) => !v)}
                            className={`k-toolbtn text-[11px] ${
                              continuousScrollMode ? 'is-active' : ''
                            }`}
                            title={tx`Basculer entre défilement continu des doubles-pages et double-page unique`}
                          >
                            <span>{continuousScrollMode ? tx`Défilement` : tx`Planche fixe`}</span>
                          </button>
                        </>
                      )}

                      <div className="h-3.5 w-px bg-white/10 mx-0.5" />

                      {/* Reading Comfort / Visual Theme Picker */}
                      {!deskLayout && (
                      <button
                        type="button"
                        onClick={() => setThemeMenuOpen((v) => !v)}
                        className={`k-toolbtn ${
                          readingComfortMode !== 'normal' || themeMenuOpen
                            ? 'is-active'
                            : ''
                        }`}
                        title={t('tool.pageTheme')}
                      >
                        <Moon className="h-3.5 w-3.5" />
                        <span>
                          {themeShortLabel(
                            language,
                            readingComfortMode,
                            PAGE_VISUAL_THEMES.find((th) => th.id === readingComfortMode)?.shortLabel ||
                              t('tool.pageTheme')
                          )}
                        </span>
                      </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setMagnifierEnabled((prev) => !prev)}
                        className={`k-toolbtn ${magnifierEnabled ? 'is-active' : ''}`}
                        title={t('tool.loupe')}
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                        <span>{t('tool.loupe')}</span>
                      </button>

                      {magnifierEnabled && (
                        <KaonaSelect
                          value={magnifierZoom}
                          onChange={(e) => setMagnifierZoom(Number(e.target.value))}
                          className="k-input py-0.5 px-1.5 text-[11px] font-mono"
                        >
                          <option value={2.5}>2.5×</option>
                          <option value={3.2}>3.2×</option>
                          <option value={4.5}>4.5×</option>
                        </KaonaSelect>
                      )}

                      <button
                        type="button"
                        onClick={() => setSearchOpen((v) => !v)}
                        className={`k-toolbtn ${searchOpen ? 'is-active' : ''}`}
                        title={`${t('tool.search')} (${shortcutLabel('Ctrl+F')})`}
                      >
                        <Search className="h-3.5 w-3.5" />
                        <span>{t('tool.search')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSearchableOcrOpen(true)}
                        className={`k-toolbtn ${
                          searchableOcrOpen || scannedPageIndices.length > 0
                            ? 'k-toolbtn--accent'
                            : ''
                        }`}
                        title={tx`Rendre tout un PDF scanné cherchable (couche texte vectorielle invisible ISO 32000-1)`}
                      >
                        <ScanText className="h-3.5 w-3.5" />
                        <span>OCR PDF</span>
                      </button>

                      <div className="h-3.5 w-px bg-white/10 mx-0.5" />

                      <button
                        type="button"
                        onClick={() => setSplitViewOpen((v) => !v)}
                        className={`k-toolbtn ${splitViewOpen ? 'is-active' : ''}`}
                        title={V('splitTip')}
                      >
                        <SplitSquareHorizontal className="h-3.5 w-3.5" />
                        <span>{V('splitView')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'snippet' ? 'select' : 'snippet'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'snippet' ? 'is-active' : ''
                        }`}
                        title={tx`Épingler un extrait flottant avec son texte (Shift+S)`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                        <span>{V('excerpt')}</span>
                        {pinnedSnippets.length > 0 && (
                          <span className="rounded-full bg-[var(--k-accent)] px-1.5 py-0 text-[9.5px] font-bold text-black">
                            {pinnedSnippets.length}
                          </span>
                        )}
                      </button>
                      {deskLayout && (
                        <>
                          <button type="button" onClick={() => setVoiceReaderOpen((v) => !v)} className={`k-toolbtn ${voiceReaderOpen ? 'is-active' : ''}`} title={t('app.voiceReader')}>
                            <Volume2 className="h-3.5 w-3.5" />
                            <span>{t('app.voiceReader')}</span>
                          </button>
                          <button type="button" onClick={() => setZenMode(true)} className="k-toolbtn" title={`${deskText(language, 'fullScreen')} (F11)`}>
                            <Maximize2 className="h-3.5 w-3.5" />
                            <span>{deskText(language, 'fullScreen')}</span>
                          </button>
                        </>
                      )}
                    </>
                  )}

                  {/* MODE 2: ANNOTER (Highlight, Underline, Strike, Sticky Note, Pen, Shapes, Arrow, Callout, Translate) */}
                  {toolbarCategory === 'annotate' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'highlight' ? 'select' : 'highlight'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'highlight' ? 'is-active' : ''
                        }`}
                        title={t('hint.highlight')}
                      >
                        <Highlighter className="h-3.5 w-3.5" />
                        <span>{t('tool.highlight')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'underline' ? 'select' : 'underline'
                          )
                        }
                        className={`k-toolbtn px-2 ${
                          activeTool === 'underline' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.underline')} — ${t('hint.underline')}`}
                      >
                        <UnderlineIcon className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'strikethrough' ? 'select' : 'strikethrough'
                          )
                        }
                        className={`k-toolbtn px-2 ${
                          activeTool === 'strikethrough' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.strikethrough')} — ${t('hint.strikethrough')}`}
                      >
                        <Strikethrough className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'sticky-note' ? 'select' : 'sticky-note'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'sticky-note' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.stickyNote')} (N) — ${t('hint.stickyNote')}`}
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>{t('tool.stickyNote')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'freehand' ? 'select' : 'freehand'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'freehand' ? 'is-active' : ''
                        }`}
                        title={t('hint.freehand')}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>{t('tool.pen')}</span>
                      </button>

                      {!deskLayout && activeTool === 'freehand' && (
                        <div className="flex items-center gap-1.5 bg-black/35 px-2 py-0.5 rounded-lg border border-white/10">
                          <input aria-label={tx`Couleur du stylo`}
                            type="color"
                            value={freehandColor}
                            onChange={(e) => setFreehandColor(e.target.value)}
                            className="h-4 w-4 cursor-pointer bg-transparent border-0"
                          />
                          <input aria-label={tx`Épaisseur du stylo`}
                            type="range"
                            min={1}
                            max={10}
                            value={freehandStrokeWidth}
                            onChange={(e) =>
                              setFreehandStrokeWidth(Number(e.target.value))
                            }
                            className="w-12 accent-[var(--k-accent)]"
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'arrow' ? 'select' : 'arrow'
                          )
                        }
                        className={`k-toolbtn px-2 ${
                          activeTool === 'arrow' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.arrow')} — ${t('hint.arrow')}`}
                      >
                        <MoveUpRight className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'callout' ? 'select' : 'callout'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'callout' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.callout')} — ${t('hint.callout')}`}
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        <span>{t('tool.callout')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'rectangle' ? 'select' : 'rectangle'
                          )
                        }
                        className={`k-toolbtn px-2 ${
                          activeTool === 'rectangle' ? 'is-active' : ''
                        }`}
                        title={t('hint.rectangle')}
                      >
                        <SquareIcon className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'ellipse' ? 'select' : 'ellipse'
                          )
                        }
                        className={`k-toolbtn px-2 ${
                          activeTool === 'ellipse' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.ellipse')} — ${t('hint.ellipse')}`}
                      >
                        <Circle className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'translate' ? 'select' : 'translate'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'translate' ? 'is-active' : ''
                        }`}
                        title={t('hint.translate')}
                      >
                        <Languages className="h-3.5 w-3.5" />
                        <span>{t('tool.translate')}</span>
                      </button>

                      {!deskLayout && (
                        <>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'snippet' ? 'select' : 'snippet'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'snippet' ? 'is-active' : ''
                        }`}
                        title={tx`Épingler un extrait flottant avec son texte (Shift+S)`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                        <span>{V('excerpt')}</span>
                      </button>
                        </>
                      )}

                    </>
                  )}

                  {/* MODE 3: SIGNER & REMPLIR (Signature, Date, Check/Cross, Form Field, Stamp, Auto-Parapheur, Multi-Signer) */}
                  {toolbarCategory === 'sign' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const sig =
                            vault.find((v) => v.category === 'signature') ||
                            vault[0];
                          if (sig) {
                            setPendingSignature(sig);
                            setActiveTool((prev) =>
                              prev === 'signature' ? 'select' : 'signature'
                            );
                          } else {
                            setSigModalCategory('signature');
                            setSigModalOpen(true);
                          }
                        }}
                        onDoubleClick={() => {
                          setSigModalCategory('signature');
                          setSigModalOpen(true);
                        }}
                        className={`k-toolbtn k-toolbtn--accent ${
                          activeTool === 'signature' ? 'is-active' : ''
                        }`}
                        title={t('inspector.clickOrDragSignature', {
                          page: activePageIndex + 1,
                        })}
                      >
                        <PenTool className="h-3.5 w-3.5" />
                        <span>{t('tool.signature')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'date' ? 'select' : 'date'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'date' ? 'is-active' : ''
                        }`}
                        title={t('hint.date')}
                      >
                        <Calendar className="h-3.5 w-3.5" />
                        <span>{t('tool.date')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'checkmark' ? 'select' : 'checkmark'
                          )
                        }
                        className={`k-toolbtn px-2 ${
                          activeTool === 'checkmark' ? 'is-active' : ''
                        }`}
                        title={t('hint.checkmark')}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'cross' ? 'select' : 'cross'
                          )
                        }
                        className={`k-toolbtn px-2 ${
                          activeTool === 'cross' ? 'is-active' : ''
                        }`}
                        title={t('hint.cross')}
                      >
                        <XIcon className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'form-field' ? 'select' : 'form-field'
                          )
                        }
                        onDoubleClick={() => {
                          setFormsSignersTab('acroform');
                          setFormsSignersOpen(true);
                        }}
                        className={`k-toolbtn ${
                          activeTool === 'form-field' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.formField')} — ${t('hint.formField')}`}
                      >
                        <FormInput className="h-3.5 w-3.5" />
                        <span>{t('tool.formField')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setUtilityTab('stamps');
                          setUtilitiesOpen(true);
                        }}
                        className="k-toolbtn"
                        title={t('tool.stamp')}
                      >
                        <Stamp className="h-3.5 w-3.5" />
                        <span>{t('tool.stamp')}</span>
                      </button>

                      {!deskLayout && (
                        <>
                      <div className="h-3.5 w-px bg-white/10 mx-0.5" />

                      <button
                        type="button"
                        onClick={() => setAutoParapheurOpen(true)}
                        className="k-toolbtn"
                        title={t('tools.autoParapheurDesc')}
                      >
                        <Stamp className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                        <span>{t('sign.initials')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setFormsSignersTab('multi-signer');
                          setFormsSignersOpen(true);
                        }}
                        className="k-toolbtn"
                        title={t('tools.multiSignerDesc')}
                      >
                        <Users className="h-3.5 w-3.5" />
                        <span>{t('sign.signers')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEnterpriseTab('crypto-seal');
                          setEnterpriseModalOpen(true);
                        }}
                        className={`k-toolbtn ${
                          signatureVerification?.isSigned ? 'k-toolbtn--accent' : ''
                        }`}
                        title={tx`Signature PDF PKCS#7 détachée avec un certificat .p12 / .pfx, sans horodatage`}
                      >
                        <BadgeCheck className="h-3.5 w-3.5 text-emerald-400" />
                        <span>{t('sign.certificate')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAntiUsurpationOpen(true)}
                        className="k-toolbtn"
                        title={tx`Filigrane anti-usurpation d’identité & dossier justificatifs ≤ 2 Mo`}
                      >
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                        <span>{t('welcome.idWatermark')}</span>
                      </button>
                        </>
                      )}

                    </>
                  )}

                  {/* MODE 4: ÉDITER (Native PDF Text Edit, Text Box, Image, Erasers, Redact, Blur/Decor, Crop, Measure, Eyedropper) */}
                  {toolbarCategory === 'edit' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'edit-pdf-text'
                              ? 'select'
                              : 'edit-pdf-text'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'edit-pdf-text' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.editPdfText')} (E) — ${t('hint.editPdfText')}`}
                      >
                        <FilePenLine className="h-3.5 w-3.5" />
                        <span>{t('tool.editPdfText')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'text' ? 'select' : 'text'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'text' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.text')} (T) — ${t('hint.text')}`}
                      >
                        <Type className="h-3.5 w-3.5" />
                        <span>{t('tool.text')}</span>
                      </button>

                      {!deskLayout && (
                        <>
                      <button
                        type="button"
                        onClick={() => insertImageInputRef.current?.click()}
                        className="k-toolbtn"
                        title={t('tool.image')}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Image</span>
                      </button>
                        </>
                      )}


                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'whiteout' ? 'select' : 'whiteout'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'whiteout' ? 'is-active' : ''
                        }`}
                        title={t('hint.whiteout')}
                      >
                        <Eraser className="h-3.5 w-3.5" />
                        <span>{t('tool.whiteout')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'magic-eraser' ? 'select' : 'magic-eraser'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'magic-eraser' ? 'is-active' : ''
                        }`}
                        title={t('hint.magicEraser')}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{t('tool.magicEraser')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'redact' ? 'select' : 'redact'
                          )
                        }
                        onDoubleClick={() => setAutoRedactOpen(true)}
                        className={`k-toolbtn ${
                          activeTool === 'redact' ? 'is-active' : ''
                        }`}
                        title={tx`${t('hint.redact')} (Double-clic : ${t('tools.smartAutoRedact')})`}
                      >
                        <Shield className="h-3.5 w-3.5" />
                        <span>{t('tool.redact')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'blur-card' ? 'select' : 'blur-card'
                          )
                        }
                        onDoubleClick={() => setPresentationDecorOpen(true)}
                        className={`k-toolbtn ${
                          activeTool === 'blur-card' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.blurCard')} (B) — ${t('hint.blurCard')}`}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        <span>{t('tool.blurCard')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'crop' ? 'select' : 'crop'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'crop' ? 'is-active' : ''
                        }`}
                        title={t('hint.crop')}
                      >
                        <Crop className="h-3.5 w-3.5" />
                        <span>{t('tool.crop')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'measure' ? 'select' : 'measure'
                          )
                        }
                        className={`k-toolbtn ${
                          activeTool === 'measure' ? 'is-active' : ''
                        }`}
                        title={`${t('tool.measure')} (M) — ${t('hint.measure')}`}
                      >
                        <Ruler className="h-3.5 w-3.5" />
                        <span>{t('tool.measure')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTool((prev) =>
                            prev === 'eyedropper' ? 'select' : 'eyedropper'
                          )
                        }
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setSmartStudioTab('fonts-colors');
                          setSmartStudioOpen(true);
                        }}
                        className={`k-toolbtn px-2 ${
                          activeTool === 'eyedropper' ? 'is-active' : ''
                        }`}
                        title={t('hint.eyedropper')}
                      >
                        <Pipette className="h-3.5 w-3.5" />
                      </button>

                      {!deskLayout && (
                        <>
                      <label
                        className={`k-toolbtn cursor-pointer select-none ${
                          magic.ultraReadableBw ? 'is-active' : ''
                        }`}
                        title={t('export.color.bw')}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(magic.ultraReadableBw)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setMagic((prev) => ({
                              ...prev,
                              enabled: checked ? true : prev.enabled,
                              ultraReadableBw: checked,
                            }));
                          }}
                          className="h-3 w-3 accent-[var(--k-accent)] cursor-pointer"
                        />
                        <span>B&amp;W</span>
                      </label>
                        </>
                      )}

                    </>
                  )}
                </div>
                {deskLayout && (
                  <div className="desk-dt__end">
                    <button type="button" className="k-toolbtn" onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.15).toFixed(2)))} title={tx`Dézoomer (Ctrl+-)`}>
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" className="desk-dt__n" onClick={handleFitWidth} title={`${t('view.fitWidth')} (${shortcutLabel('Ctrl+0')})`}>
                      {Math.round(zoom * 100)} %
                    </button>
                    <button type="button" className="k-toolbtn" onClick={() => setZoom((z) => Math.min(3.0, +(z + 0.15).toFixed(2)))} title={tx`Zoomer (Ctrl++)`}>
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* DESKTOP PAGE THEME POPOVER (OUTSIDE OVERFLOW-X BAR SO IT NEVER CLIPS) */}
            {!zenMode && themeMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="k-glass-modal mx-4 mb-2 p-2.5 rounded-xl border border-white/12 shadow-2xl shrink-0 hidden md:block"
              >
                <div className="flex items-center justify-between px-1 pb-1.5 mb-1.5 border-b border-white/8">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--k-dim)]">
                    {t('tool.pageTheme')}
                  </span>
                  <button aria-label={tx`Fermer`}
                    type="button"
                    onClick={() => setThemeMenuOpen(false)}
                    className="text-white/45 hover:text-white p-0.5"
                  >
                    <XIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5">
                  {PAGE_VISUAL_THEMES.map((th) => {
                    const isSelected = readingComfortMode === th.id;
                    return (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => {
                          handleSelectVisualTheme(th.id);
                          setThemeMenuOpen(false);
                        }}
                        className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start transition border ${
                          isSelected
                            ? 'bg-[rgba(var(--k-accent-rgb),0.14)] border-[var(--k-accent)]/50 text-white'
                            : 'bg-black/25 border-white/6 text-white/80 hover:bg-white/8 hover:text-white'
                        }`}
                      >
                        <span
                          style={{
                            backgroundColor: th.swatchBg,
                            borderColor: th.swatchAccent,
                          }}
                          className="h-3.5 w-3.5 rounded-full border-2 shrink-0"
                        />
                        <span className="text-xs font-medium truncate">{th.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* MOBILE ACTIVE TOOL FLOATING BAR (SHOWN ONLY WHEN DRAWING / PLACING AN ELEMENT ON < 768px) */}
            {!zenMode && activeTool !== 'select' && (
              <div className="flex md:hidden items-center justify-between gap-2 mx-3 mb-1.5 px-3 py-1.5 rounded-xl border border-[var(--k-accent)]/40 bg-[rgba(var(--k-accent-rgb),0.13)] text-xs shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2 w-2 rounded-full bg-[var(--k-accent)] shrink-0" />
                  <span className="font-semibold text-white truncate">
                    {activeTool === 'signature'
                      ? tx`Touchez la page pour signer`
                      : activeTool === 'freehand'
                      ? tx`Stylo actif`
                      : activeTool === 'highlight'
                      ? tx`Surligneur actif`
                      : tx`Outil : ${activeTool}`}
                  </span>
                  {activeTool === 'freehand' && (
                    <input aria-label={tx`Couleur du stylo`}
                      type="color"
                      value={freehandColor}
                      onChange={(e) => setFreehandColor(e.target.value)}
                      className="h-5 w-5 rounded cursor-pointer bg-transparent border-0 shrink-0"
                    />
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    className="k-btn k-btn--icon py-1 px-2 text-[11px]"
                    title={t('view.undo')}
                  >
                    <Undo2 className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTool('select')}
                    className="k-btn k-btn--primary py-1 px-2.5 text-[11px] font-semibold"
                  >
                    <Check className="h-3 w-3" />
                    <span>{tx`Terminé`}</span>
                  </button>
                </div>
              </div>
            )}

            {/* AUTO-DETECTED SCANNED PDF BANNER (1-CLICK SEARCHABLE OCR) */}
            {!zenMode &&
              scannedPageIndices.length > 0 &&
              !scanBannerDismissedForTab[activeTabId] && (
                <div className="mx-3 sm:mx-4 mb-1.5 sm:mb-2 px-3 py-1.5 rounded-xl border border-[var(--k-accent)]/35 bg-[rgba(var(--k-accent-rgb),0.1)] flex items-center justify-between gap-2 text-xs shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <ScanText className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                    <span className="text-white/90 truncate">
                      <strong>{tx`Scan détecté`}</strong> ({scannedPageIndices.length} p.)
                      <span className="hidden md:inline">
                        {' '}{tx`— ajoutez une couche texte invisible pour activer la recherche et la copie.`}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSearchableOcrOpen(true)}
                      className="k-btn k-btn--primary py-1 px-2.5 text-[11px] font-semibold"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>OCR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setScanBannerDismissedForTab((prev) => ({
                          ...prev,
                          [activeTabId]: true,
                        }))
                      }
                      className="rounded p-1 text-white/45 hover:text-white hover:bg-white/10 transition"
                      title={tx`Masquer`}
                    >
                      <XIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

          {/* CONTEXTUAL INTERACTIVE TOOL HINT BANNER (DESKTOP ONLY) */}
          {!zenMode && (activeToolHintText || activeTool === 'signature') && (!deskLayout || activeTool !== 'select') && (
            <div className={deskLayout ? 'desk-hint' : 'hidden md:flex mx-4 mb-2 px-3 py-1.5 rounded-xl border border-[var(--k-accent)]/30 bg-[rgba(var(--k-accent-rgb),0.08)] items-center justify-between gap-2 text-xs shrink-0'}>
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--k-accent)] shrink-0" />
                <span className="text-white/90 truncate">
                  {activeTool === 'signature'
                    ? t('inspector.clickOrDragSignature', {
                        page: activePageIndex + 1,
                      })
                    : activeToolHintText}
                </span>
              </div>
              {activeTool !== 'select' && (
                <button
                  type="button"
                  onClick={() => setActiveTool('select')}
                  className="k-btn py-0.5 px-2 text-[10.5px] shrink-0"
                >
                  <span>{t('hint.escCancel')}</span>
                </button>
              )}
            </div>
          )}

          {/* CONTEXTUAL MARKDOWN (.MD) READER & LIVE THEME BAR (AUTOMATICALLY SHOWN WHEN VIEWING A .MD FILE) */}
          {!zenMode && markdownSource && (
            <div className="k-glass-bar mx-4 mb-2 px-3 py-1.5 rounded-xl border flex flex-col gap-2 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[var(--k-accent)] flex items-center gap-1.5 mr-1">
                    <FileCode2 className="h-3.5 w-3.5" />
                    {tx`Lecteur Markdown (.MD)`}
                  </span>

                  {/* 8 Instant Visual Theme Swatches */}
                  <div className="flex flex-wrap items-center gap-1 rounded-lg bg-black/30 p-0.5 border border-white/8">
                    {PAGE_VISUAL_THEMES.map((th) => {
                      const active = readingComfortMode === th.id;
                      return (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => handleSelectVisualTheme(th.id)}
                          title={th.description}
                          className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                            active
                              ? 'bg-white/14 text-white border border-[var(--k-accent)]/50'
                              : 'text-[var(--k-muted)] hover:text-white hover:bg-white/6 border border-transparent'
                          }`}
                        >
                          <span
                            style={{
                              backgroundColor: th.swatchBg,
                              borderColor: th.swatchAccent,
                            }}
                            className="h-2.5 w-2.5 rounded-full border shrink-0"
                          />
                          <span>{themeShortLabel(language, th.id, th.shortLabel)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Font Size, Page Orientation, Live Edit & Windows File Association */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="k-seg k-seg--sm" role="radiogroup">
                    <span className="k-seg__th" />
                    {(['compact', 'normal', 'large'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        role="radio"
                        aria-checked={(markdownSource.fontScale || 'normal') === sz}
                        onClick={() =>
                          handleUpdateMarkdownPresentation(
                            readingComfortMode,
                            sz,
                            markdownSource.orientation || 'portrait'
                          )
                        }
                        title={tx`Ajuster la taille de police du Markdown`}
                      >
                        <span className="k-lab">{sz === 'compact' ? 'A-' : sz === 'normal' ? 'A' : 'A+'}</span>
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const nextOrient =
                        markdownSource.orientation === 'landscape'
                          ? 'portrait'
                          : 'landscape';
                      handleUpdateMarkdownPresentation(
                        readingComfortMode,
                        markdownSource.fontScale || 'normal',
                        nextOrient
                      );
                    }}
                    className="k-btn py-1 px-2 text-[11px]"
                    title={tx`Basculer entre A4 Portrait et A4 Paysage (idéal pour les grands tableaux et blocs de code)`}
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>
                      {markdownSource.orientation === 'landscape'
                        ? tx`Paysage`
                        : 'Portrait'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMdLiveEditorOpen((v) => !v)}
                    className={`k-btn py-1 px-2.5 text-[11px] ${
                      mdLiveEditorOpen ? 'is-active' : ''
                    }`}
                    title={tx`Modifier le texte Markdown en direct`}
                  >
                    <Pencil className="h-3 w-3" />
                    <span>{tx`Éditer .MD`}</span>
                  </button>

                  {window.kaonaDesktop?.associateFilesWindows && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await window.kaonaDesktop?.associateFilesWindows({
                          openDefaultAppsSettings: true,
                        });
                        showToast(
                          res?.message ||
                            tx`{appName} associé aux fichiers .MD et .PDF dans Windows`
                        );
                      }}
                      className="k-btn k-btn--soft py-1 px-2.5 text-[11px]"
                      title={tx`Définir {appName} comme application par défaut dans Windows pour ouvrir les fichiers .MD`}
                    >
                      <Check className="h-3 w-3" />
                      <span>{tx`Ouvrir .MD par défaut`}</span>
                    </button>
                  )}
                </div>
              </div>

              {mdLiveEditorOpen && (
                <div className="pt-1 border-t border-white/8 space-y-2">
                  <textarea
                    value={markdownSource.rawText}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setMarkdownSource((prev) => editMarkdown(prev, nextVal));
                      setActiveTabIsDirty(true);
                    }}
                    rows={7}
                    className="k-input w-full font-mono text-xs leading-relaxed p-2.5"
                    placeholder={tx`# Modifiez votre fichier Markdown ici...`}
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setMdLiveEditorOpen(false)}
                      className="k-btn py-1 px-2.5 text-[11px]"
                    >
                      {tx`Fermer l’éditeur`}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const rendered = await handleUpdateMarkdownPresentation(
                          readingComfortMode,
                          markdownSource.fontScale || 'normal',
                          markdownSource.orientation || 'portrait',
                          markdownSource.rawText,
                          markdownSource.title
                        );
                        if (rendered) showToast(tx`Pages PDF mises à jour depuis le Markdown`);
                      }}
                      className="k-btn k-btn--primary py-1 px-3 text-[11px]"
                    >
                      <Check className="h-3 w-3" />
                      {tx`Actualiser le rendu`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* CONTEXTUAL SMART AUTO-SNAP HIGHLIGHTER BAR */}
          {(activeTool === 'highlight' ||
            annotations.some((a) => a.type === 'highlight' && a.isTemporary)) && (
            <div className="k-glass-bar mx-4 mb-2 px-3 py-1.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[var(--k-accent)] flex items-center gap-1.5">
                  <Highlighter className="h-3.5 w-3.5" />
                  {tx`Surligneur`}
                </span>

                <label className="flex items-center gap-1.5 rounded-lg bg-black/30 border border-white/8 px-2 py-0.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={highlightAutoSnap}
                    onChange={(e) => setHighlightAutoSnap(e.target.checked)}
                    className="h-3 w-3 accent-[var(--k-accent)]"
                  />
                  <span className="text-[11px] text-[var(--k-muted)]">
                    {tx`Auto-Snap Texte`}
                  </span>
                </label>

                <div className="flex items-center rounded-lg bg-black/35 p-0.5 border border-white/8">
                  <button
                    type="button"
                    onClick={() => setHighlightIsTemporary(false)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      !highlightIsTemporary
                        ? 'bg-white/12 text-white'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                  >
                    Permanent
                  </button>
                  <button
                    type="button"
                    onClick={() => setHighlightIsTemporary(true)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      highlightIsTemporary
                        ? 'bg-white/12 text-white'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                  >
                    {tx`Temporaire`}
                  </button>
                </div>

                <div className="flex items-center gap-1 pl-1">
                  {['#facc15', '#4ade80', '#38bdf8', '#f472b6', '#fb923c'].map(
                    (c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setHighlightColor(c)}
                        style={{ backgroundColor: c }}
                        className={`h-3.5 w-3.5 rounded-full border ${
                          highlightColor === c
                            ? 'border-white scale-110 ring-1 ring-white/50'
                            : 'border-black/40 opacity-70 hover:opacity-100'
                        }`}
                        title={tx`Couleur ${c}`}
                      />
                    )
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {annotations.some((a) => a.type === 'highlight') && (
                  <button
                    type="button"
                    onClick={async () => {
                      const report = await safeRedactionReport({ sourceDocs, pages, annotations });
                      const texts = annotations
                        .filter((a) => a.type === 'highlight' && (a.snappedText || a.text))
                        .map((a) => report.note(a, a.snappedText || a.text || ''))
                        .filter(Boolean)
                        .join('\n');
                      if (texts) {
                        navigator.clipboard.writeText(texts).catch(() => {});
                        showToast(tx`Texte surligné copié dans le presse-papiers`);
                      } else {
                        showToast(
                          tx`Tracez un surlignage sur du texte avec Auto-Snap activé pour pouvoir le copier`
                        );
                      }
                    }}
                    className="k-btn py-1 px-2 text-[11px]"
                  >
                    <Copy className="h-3 w-3" />
                    {tx`Copier le texte`}
                  </button>
                )}

                {annotations.some(
                  (a) => a.type === 'highlight' && a.isTemporary
                ) && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        pushUndo();
                        setAnnotations((prev) =>
                          prev.map((a) =>
                            a.type === 'highlight' && a.isTemporary
                              ? { ...a, isTemporary: false }
                              : a
                          )
                        );
                        showToast(
                          tx`Tous les surlignages temporaires sont désormais permanents`
                        );
                      }}
                      className="k-btn k-btn--soft py-1 px-2 text-[11px]"
                    >
                      {tx`Rendre permanent`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushUndo();
                        setAnnotations((prev) =>
                          prev.map((a) =>
                            a.type === 'highlight' && a.isTemporary
                              ? {
                                  ...a,
                                  type: 'redact',
                                  isTemporary: false,
                                  color: '#f8fafc',
                                  backgroundColor: '#09090b',
                                }
                              : a
                          )
                        );
                        showToast(noticeString(language, 'highlightsRedacted'));
                      }}
                      className="k-btn py-1 px-2 text-[11px]"
                    >
                      {tx`Caviarder`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushUndo();
                        setAnnotations((prev) =>
                          prev.filter(
                            (a) => !(a.type === 'highlight' && a.isTemporary)
                          )
                        );
                        showToast(tx`Surlignages temporaires effacés`);
                      }}
                      className="k-btn k-btn--ghost py-1 px-2 text-[11px]"
                    >
                      <Trash2 className="h-3 w-3" />
                      {tx`Effacer`}
                    </button>
                  </>
                )}

                {activeTool === 'highlight' && (
                  <button
                    type="button"
                    onClick={() => setActiveTool('select')}
                    className="k-btn k-btn k-btn--icon--ghost p-1"
                    title={tx`Quitter le mode surligneur`}
                  >
                    <XIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* CONTEXTUAL MAGIC CHAMELEON ERASER BAR */}
          {activeTool === 'magic-eraser' && (
            <div className="k-glass-bar mx-4 mb-2 px-3 py-1.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[var(--k-accent)] flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  {tx`Gomme Caméléon`}
                </span>

                <div className="flex flex-wrap items-center rounded-lg bg-black/35 p-0.5 border border-white/8 gap-0.5">
                  <button
                    type="button"
                    onClick={() => setMagicEraserMode('chameleon-grain')}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      magicEraserMode === 'chameleon-grain'
                        ? 'bg-white/12 text-white'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                  >
                    {tx`Fond & Grain Papier Auto`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMagicEraserMode('remove-colored-ink')}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      magicEraserMode === 'remove-colored-ink'
                        ? 'bg-white/12 text-white'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                  >
                    {tx`Retirer Tampon/Stylo (Garder Texte Noir)`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMagicEraserMode('feather-inpaint')}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      magicEraserMode === 'feather-inpaint'
                        ? 'bg-white/12 text-white'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                  >
                    {tx`Lissage Doux`}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {annotations.some((a) => a.type === 'magic-eraser') && (
                  <button
                    type="button"
                    onClick={() => {
                      pushUndo();
                      setAnnotations((prev) =>
                        prev.filter((a) => a.type !== 'magic-eraser')
                      );
                      showToast(tx`Patchs Gomme Magique retirés`);
                    }}
                    className="k-btn k-btn--ghost py-1 px-2 text-[11px]"
                  >
                    <Trash2 className="h-3 w-3" />
                    {tx`Effacer les patchs`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTool('select')}
                  className="k-btn k-btn k-btn--icon--ghost p-1"
                  title={tx`Quitter le mode Gomme Magique`}
                >
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* CONTEXTUAL VISUAL PARAGRAPH TRANSLATOR ("SUR PLACE") BAR */}
          {(activeTool === 'translate' ||
            annotations.some((a) => a.type === 'translation')) && (
            <div className="k-glass-bar mx-4 mb-2 px-3 py-1.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[var(--k-accent)] flex items-center gap-1.5">
                  <Languages className="h-3.5 w-3.5" />
                  {tx`Traducteur`}
                </span>

                <div className="flex items-center gap-1 rounded-lg bg-black/35 px-2 py-0.5 border border-white/8">
                  <KaonaSelect
                    value={translateSourceLang}
                    onChange={(e) => setTranslateSourceLang(e.target.value)}
                    className="bg-transparent text-[11px] text-white font-medium focus:outline-none cursor-pointer"
                    title={tx`Langue source du document`}
                  >
                    <option value="auto" className="bg-slate-900">
                      {tx`Détection Auto`}
                    </option>
                    {TRANSLATION_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code} className="bg-slate-900">
                        {l.label}
                      </option>
                    ))}
                  </KaonaSelect>
                  <span className="text-[var(--k-accent)] font-bold px-1">→</span>
                  <KaonaSelect
                    value={translateTargetLang}
                    onChange={(e) =>
                      setTranslateTargetLang(
                        e.target.value as TranslationLanguageCode
                      )
                    }
                    className="bg-transparent text-[11px] text-[var(--k-accent)] font-semibold focus:outline-none cursor-pointer"
                    title={tx`Langue cible de la traduction`}
                  >
                    {TRANSLATION_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code} className="bg-slate-900">
                        {l.label}
                      </option>
                    ))}
                  </KaonaSelect>
                </div>

                <div className="flex items-center rounded-lg bg-black/35 p-0.5 border border-white/8">
                  <button
                    type="button"
                    onClick={() => setTranslateDisplayMode('in-place')}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      translateDisplayMode === 'in-place'
                        ? 'bg-white/12 text-white'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                  >
                    {tx`Sur Place`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTranslateDisplayMode('bilingual-card')}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      translateDisplayMode === 'bilingual-card'
                        ? 'bg-white/12 text-white'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                  >
                    {tx`Bulle Bilingue`}
                  </button>
                </div>

                <div className="flex items-center rounded-lg bg-black/35 p-0.5 border border-white/8">
                  <button
                    type="button"
                    onClick={() => setTranslateIsTemporary(false)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      !translateIsTemporary
                        ? 'bg-white/12 text-white'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                  >
                    {tx`Gravé PDF`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTranslateIsTemporary(true)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      translateIsTemporary
                        ? 'bg-white/12 text-white'
                        : 'text-[var(--k-dim)] hover:text-white'
                    }`}
                  >
                    {tx`Temporaire`}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isTranslatingFullPage}
                  onClick={handleTranslateFullActivePage}
                  className="k-btn k-btn--soft py-1 px-2.5 text-[11px]"
                >
                  <Sparkles className="h-3 w-3" />
                  {isTranslatingFullPage
                    ? tx`Traduction en cours…`
                    : tx`Traduire toute la Page ${activePageIndex + 1}`}
                </button>

                {annotations.some((a) => a.type === 'translation') && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const allTranslated = annotations
                          .filter((a) => a.type === 'translation' && a.text)
                          .map((a) => a.text)
                          .join('\n\n');
                        if (allTranslated) {
                          navigator.clipboard.writeText(allTranslated).catch(() => {});
                          showToast(tx`Toutes les traductions ont été copiées`);
                        }
                      }}
                      className="k-btn py-1 px-2 text-[11px]"
                    >
                      <Copy className="h-3 w-3" />
                      {tx`Copier`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushUndo();
                        setAnnotations((prev) =>
                          prev.filter((a) => a.type !== 'translation')
                        );
                        showToast(tx`Calques de traduction retirés`);
                      }}
                      className="k-btn k-btn--ghost py-1 px-2 text-[11px]"
                    >
                      <Trash2 className="h-3 w-3" />
                      {tx`Effacer`}
                    </button>
                  </>
                )}

                {activeTool === 'translate' && (
                  <button
                    type="button"
                    onClick={() => setActiveTool('select')}
                    className="k-btn k-btn k-btn--icon--ghost p-1"
                    title={tx`Quitter le mode traducteur`}
                  >
                    <XIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* FLOATING FULL-TEXT SEARCH & RGPD 1-CLICK REDACT/HIGHLIGHT BAR (Ctrl+F) */}
          {searchOpen && (
            <div className="k-glass-bar mx-4 mb-2 px-3 py-1.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex items-center">
                  <Search className="h-3.5 w-3.5 text-[var(--k-accent)] absolute left-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleRunSearch(searchQuery, 'text');
                      }
                    }}
                    placeholder={tx`Rechercher un mot, nom, montant (Entrée)…`}
                    className="rounded-lg border border-white/12 bg-black/45 pl-8 pr-3 py-1 text-xs text-white w-60 focus:border-[var(--k-accent)] focus:outline-none"
                    autoFocus
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleRunSearch(searchQuery, 'text')}
                  className="k-btn k-btn--soft py-1 px-2.5 text-xs"
                >
                  {tx`Chercher`}
                </button>

                <div className="h-3.5 w-px bg-white/10 mx-0.5" />

                <span className="text-[10.5px] text-[var(--k-dim)] font-semibold uppercase">
                  {tx`RGPD :`}
                </span>
                {[
                  { id: 'rgpd-email', label: 'Emails' },
                  { id: 'rgpd-phone', label: tx`Téléphones` },
                  { id: 'rgpd-iban', label: 'IBAN' },
                  { id: 'rgpd-nir', label: tx`N° Sécu` },
                ].map((pat) => (
                  <button
                    key={pat.id}
                    type="button"
                    onClick={() =>
                      handleRunSearch(
                        '',
                        pat.id as 'rgpd-email' | 'rgpd-phone' | 'rgpd-iban' | 'rgpd-nir'
                      )
                    }
                    className="k-btn py-1 px-2 text-[11px]"
                  >
                    {pat.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {searchMatches.length > 0 && (
                  <>
                    <div className="flex items-center gap-1 rounded-lg bg-black/35 px-2 py-0.5 border border-white/10 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          const prevIdx =
                            (activeMatchIdx - 1 + searchMatches.length) %
                            searchMatches.length;
                          setActiveMatchIdx(prevIdx);
                          showSearchMatch(searchMatches[prevIdx]);
                        }}
                        aria-label={tx`Occurrence précédente`}
                        className="h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/70 hover:text-white"
                      >
                        <ChevronLeft className="rtl-flip h-3.5 w-3.5" />
                      </button>
                      <span className="font-mono text-[11px] text-[var(--k-accent)] px-1">
                        {activeMatchIdx + 1}/{searchMatches.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdx = (activeMatchIdx + 1) % searchMatches.length;
                          setActiveMatchIdx(nextIdx);
                          showSearchMatch(searchMatches[nextIdx]);
                        }}
                        aria-label={tx`Occurrence suivante`}
                        className="h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/70 hover:text-white"
                      >
                        <ChevronRight className="rtl-flip h-3.5 w-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleBatchHighlightOrRedactMatches('highlight')}
                      className="k-btn py-1 px-2 text-[11px]"
                    >
                      <Highlighter className="h-3 w-3" />
                      {tx`Tout surligner (`}{searchMatches.length})
                    </button>

                    <button
                      type="button"
                      onClick={() => handleBatchHighlightOrRedactMatches('redact')}
                      className="k-btn k-btn--soft py-1 px-2 text-[11px]"
                    >
                      <Shield className="h-3 w-3" />
                      {tx`Tout caviarder (`}{searchMatches.length})
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchMatches([]);
                  }}
                  className="k-btn k-btn k-btn--icon--ghost p-1"
                  title={tx`Fermer la recherche`}
                >
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* CENTER PDF CANVAS VIEWPORT + OPTIONAL SPLIT VIEW PANE */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
          {deskLayout && leftPanel}
          <main
            ref={mainViewportRef}
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                touchSwipeStartRef.current = null;
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                pinchZoomRef.current = {
                  startDist: Math.max(20, Math.hypot(dx, dy)),
                  startZoom: zoom,
                };
                return;
              }
              if (e.touches.length !== 1) {
                touchSwipeStartRef.current = null;
                return;
              }
              if (activeTool !== 'select' && activeTool !== 'pan') {
                touchSwipeStartRef.current = null;
                return;
              }
              const el = e.currentTarget;
              const t0 = e.touches[0];
              touchSwipeStartRef.current = {
                x: t0.clientX,
                y: t0.clientY,
                time: Date.now(),
                startScrollLeft: el.scrollLeft,
                maxScrollLeft: Math.max(0, el.scrollWidth - el.clientWidth),
              };
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchZoomRef.current) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.max(12, Math.hypot(dx, dy));
                const ratio = dist / pinchZoomRef.current.startDist;
                const nextZoom = Math.max(
                  0.25,
                  Math.min(3.0, +(pinchZoomRef.current.startZoom * ratio).toFixed(2))
                );
                setZoom(nextZoom);
              }
            }}
            onTouchEnd={(e) => {
              if (e.touches.length < 2) {
                pinchZoomRef.current = null;
              }
              const start = touchSwipeStartRef.current;
              touchSwipeStartRef.current = null;
              if (!start || pages.length <= 1 || continuousScrollMode) return;
              const tEnd = e.changedTouches[0];
              if (!tEnd) return;
              const dx = tEnd.clientX - start.x;
              const dy = tEnd.clientY - start.y;
              const elapsed = Date.now() - start.time;
              if (elapsed < 650 && Math.abs(dx) > 58 && Math.abs(dx) > Math.abs(dy) * 1.6) {
                // Only turn page when horizontal pan is already at the corresponding edge (so zoomed pages pan freely!)
                if (
                  dx < 0 &&
                  activePageIndex < pages.length - 1 &&
                  start.startScrollLeft >= start.maxScrollLeft - 8
                ) {
                  turnToPage(activePageIndex + 1);
                } else if (
                  dx > 0 &&
                  activePageIndex > 0 &&
                  start.startScrollLeft <= 8
                ) {
                  turnToPage(activePageIndex - 1);
                }
              }
            }}
            onTouchCancel={() => {
              pinchZoomRef.current = null;
              touchSwipeStartRef.current = null;
            }}
            onPointerDown={(e) => {
              if (activeTool === 'pan' || isSpacePanning || e.button === 1) {
                e.preventDefault();
                const el = mainViewportRef.current;
                if (!el) return;
                setIsPanningDrag(true);
                panDragRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  scrollLeft: el.scrollLeft,
                  scrollTop: el.scrollTop,
                };
              }
            }}
            onPointerMove={(e) => {
              if (!panDragRef.current || !mainViewportRef.current) return;
              const dx = e.clientX - panDragRef.current.startX;
              const dy = e.clientY - panDragRef.current.startY;
              mainViewportRef.current.scrollLeft = panDragRef.current.scrollLeft - dx;
              mainViewportRef.current.scrollTop = panDragRef.current.scrollTop - dy;
            }}
            onPointerUp={() => {
              if (panDragRef.current) {
                panDragRef.current = null;
                setIsPanningDrag(false);
              }
            }}
            onPointerLeave={() => {
              if (panDragRef.current) {
                panDragRef.current = null;
                setIsPanningDrag(false);
              }
            }}
            onScroll={(e) => {
              if (
                !continuousScrollMode ||
                pages.length <= 1 ||
                isProgrammaticScrollRef.current
              ) {
                return;
              }
              const container = e.currentTarget;
              const containerRect = container.getBoundingClientRect();
              const focusLineY = containerRect.top + containerRect.height * 0.36;

              let bestIdx = activePageIndex;
              let bestDist = Infinity;

              for (let idx = 0; idx < pages.length; idx++) {
                const el = pageContainerRefs.current.get(idx);
                if (!el) continue;
                const r = el.getBoundingClientRect();
                if (r.top <= focusLineY && r.bottom >= focusLineY) {
                  bestIdx = idx;
                  bestDist = 0;
                  break;
                }
                const dist = Math.min(
                  Math.abs(r.top - focusLineY),
                  Math.abs(r.bottom - focusLineY)
                );
                if (dist < bestDist) {
                  bestDist = dist;
                  bestIdx = idx;
                }
              }

              if (bestIdx !== activePageIndex) {
                setActivePageIndex(bestIdx);
              }
            }}
            onWheel={(e) => {
              // Smooth Ctrl+Wheel / Pinch Zoom!
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.1 : -0.1;
                setZoom((z) =>
                  Math.max(0.25, Math.min(3.0, +(z + delta).toFixed(2)))
                );
                return;
              }

              // In Single-Page / Single-Spread view, scrolling past the bottom or top edge automatically switches to the next/previous page or spread!
              if (continuousScrollMode || pages.length <= 1) return;
              const el = e.currentTarget;
              const now = Date.now();
              if (now - lastWheelPageTurnRef.current < 280) return;

              const atBottom =
                el.scrollTop + el.clientHeight >= el.scrollHeight - 8;
              const atTop = el.scrollTop <= 8;

              if (e.deltaY > 25 && atBottom) {
                const nextIdx = spreadTwoPageMode
                  ? spreadRows[activeSpreadRowIdx + 1]?.[0]
                  : activePageIndex < pages.length - 1
                  ? activePageIndex + 1
                  : undefined;
                if (typeof nextIdx === 'number') {
                  lastWheelPageTurnRef.current = now;
                  playKaonaFilesSound('page');
                  setActivePageIndex(nextIdx);
                  setSelectedAnnotationId(null);
                  requestAnimationFrame(() => {
                    if (mainViewportRef.current) {
                      mainViewportRef.current.scrollTop = 0;
                    }
                  });
                }
              } else if (e.deltaY < -25 && atTop) {
                const prevIdx = spreadTwoPageMode
                  ? spreadRows[activeSpreadRowIdx - 1]?.[0]
                  : activePageIndex > 0
                  ? activePageIndex - 1
                  : undefined;
                if (typeof prevIdx === 'number') {
                  lastWheelPageTurnRef.current = now;
                  playKaonaFilesSound('page');
                  setActivePageIndex(prevIdx);
                  setSelectedAnnotationId(null);
                  requestAnimationFrame(() => {
                    if (mainViewportRef.current) {
                      mainViewportRef.current.scrollTop =
                        mainViewportRef.current.scrollHeight;
                    }
                  });
                }
              }
            }}
            style={{
              paddingBottom: isMobileViewport
                ? zenMode
                  ? 'calc(var(--k-safe-bottom, 0px) + 5.25rem)'
                  : 'calc(var(--k-safe-bottom, 0px) + 5.75rem)'
                : undefined,
              WebkitOverflowScrolling: 'touch',
            }}
            className={`flex-1 min-h-0 overflow-auto p-2 sm:p-6 transition-colors ${
              lightBackdrop ? 'bg-[#d8dbe2]/85' : 'bg-transparent'
            } ${
              isPanningDrag
                ? 'cursor-grabbing'
                : activeTool === 'pan' || isSpacePanning
                ? 'cursor-grab'
                : ''
            }`}
          >
            {pages.length > 0 ? (
              continuousScrollMode && spreadRows.length > 1 ? (
                <div className="w-fit mx-auto flex flex-col items-center gap-6 pb-16">
                  {spreadRows.map((row) => {
                    const isPairedRow = row.length > 1;
                    const rowZoom = isPairedRow
                      ? Math.max(0.42, +(zoom * 0.78).toFixed(2))
                      : zoom;

                    return (
                      <div
                        key={row.map((idx) => pages[idx]?.id || idx).join('_')}
                        className="flex items-start justify-center gap-2 relative"
                      >
                        {row.map((pIdx, posInRow) => {
                          const pageItem = pages[pIdx];
                          if (!pageItem) return null;
                          const srcDoc = sourceDocs.find(
                            (s) => s.id === pageItem.sourceDocId
                          );
                          const pageAnns = annotations.filter(
                            (a) => a.pageId === pageItem.id
                          );
                          const isCurrentPage = pIdx === activePageIndex;

                          return (
                            <React.Fragment key={pageItem.id}>
                              {isPairedRow && posInRow === 1 && (
                                <div
                                  className="self-stretch w-1.5 rounded-full bg-gradient-to-r from-black/50 via-white/12 to-black/50 my-7 pointer-events-none shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <div
                                ref={(node) => {
                                  if (node) pageContainerRefs.current.set(pIdx, node);
                                  else pageContainerRefs.current.delete(pIdx);
                                }}
                                onContextMenu={(e) => {
                                  if (activeTool === 'eyedropper') return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const nx = Math.max(
                                    0.05,
                                    Math.min(0.84, (e.clientX - rect.left) / Math.max(1, rect.width))
                                  );
                                  const ny = Math.max(
                                    0.05,
                                    Math.min(0.88, (e.clientY - rect.top) / Math.max(1, rect.height))
                                  );
                                  setActivePageIndex(pIdx);
                                  setContextMenu({
                                    x: e.clientX,
                                    y: e.clientY,
                                    kind: 'canvas',
                                    pageIdx: pIdx,
                                    normX: nx,
                                    normY: ny,
                                  });
                                }}
                                className="flex flex-col items-center gap-1.5"
                              >
                                <div className="flex items-center justify-between w-full px-1">
                                  <span
                                    className={`text-[10.5px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md border transition ${
                                      isCurrentPage
                                        ? 'bg-[rgba(var(--k-accent-rgb),0.14)] border-[var(--k-accent)]/40 text-[var(--k-accent)] font-semibold'
                                        : 'bg-black/30 border-white/8 text-[var(--k-dim)]'
                                    }`}
                                  >
                                    {t('sidebar.pages')} {pIdx + 1} / {pages.length}
                                  </span>
                                  {pageAnns.length > 0 && (
                                    <span className="text-[10px] font-mono text-[var(--k-muted)]">
                                      {t('app.elementsCount', { count: pageAnns.length })}
                                    </span>
                                  )}
                                </div>

                                <VirtualizedPageSlot
                                  page={pageItem}
                                  pageIndex={pIdx}
                                  activePageIndex={activePageIndex}
                                  totalPages={pages.length}
                                  zoom={rowZoom}
                                  scrollRoot={mainViewportRef.current}
                                >
                                  <PdfPageEditor
                                    page={pageItem}
                                    pageNumber={pIdx + 1}
                                    sourceDoc={srcDoc}
                                    zoom={rowZoom}
                                    activeTool={isSpacePanning ? 'pan' : activeTool}
                                    annotations={pageAnns}
                                    selectedAnnotationId={selectedAnnotationId}
                                    watermark={watermark}
                                    magic={magic}
                                    readingComfortMode={readingComfortMode}
                                    searchMatches={searchMatches.filter(
                                      (m) => m.pageId === pageItem.id
                                    )}
                                    activeSearchMatchId={
                                      searchMatches[activeMatchIdx]?.id || null
                                    }
                                    freehandColor={freehandColor}
                                    freehandStrokeWidth={freehandStrokeWidth}
                                    magnifierEnabled={magnifierEnabled}
                                    magnifierZoom={magnifierZoom}
                                    highlightAutoSnap={highlightAutoSnap}
                                    highlightIsTemporary={highlightIsTemporary}
                                    highlightColor={highlightColor}
                                    magicEraserMode={magicEraserMode}
                                    translateSourceLang={translateSourceLang}
                                    translateTargetLang={translateTargetLang}
                                    translateDisplayMode={translateDisplayMode}
                                    translateIsTemporary={translateIsTemporary}
                                    isActivePage={isCurrentPage}
                                    onActivatePage={() => {
                                      if (activePageIndex !== pIdx) {
                                        setActivePageIndex(pIdx);
                                      }
                                    }}
                                    onSelectAnnotation={setSelectedAnnotationId}
                                    onUpdateAnnotation={handleUpdateAnnotation}
                                    onCommitUndoSnapshot={pushUndo}
                                    onDeleteAnnotation={handleDeleteAnnotation}
                                    onDuplicateAnnotation={handleDuplicateAnnotation}
                                    onApplyAnnotationToAllPages={
                                      handleApplyAnnotationToAllPages
                                    }
                                    onCanvasClickPlace={(nx, ny) =>
                                      handleCanvasClickPlace(nx, ny, pIdx)
                                    }
                                    onDropSignatureAt={(sigId, nx, ny) =>
                                      handleDropSignatureAt(sigId, nx, ny, pIdx)
                                    }
                                    onDropAutofillTextAt={(txt, nx, ny) =>
                                      handleDropAutofillTextAt(txt, nx, ny, pIdx)
                                    }
                                    onApplyCropBox={handleApplyCropBox}
                                    onAutoCropPage={handleAutoCropPage}
                                    onAddAnnotation={(ann) => {
                                      pushUndo();
                                      if (activePageIndex !== pIdx) {
                                        setActivePageIndex(pIdx);
                                      }
                                      setAnnotations((prev) => [...prev, ann]);
                                      setSelectedAnnotationId(ann.id);
                                    }}
                                    onSampleColorAndFont={(sample) => {
                                      setInspectedSamples((prev) => [
                                        sample,
                                        ...prev.slice(0, 29),
                                      ]);
                                      showToast(
                                        sample.fontFamilyClean
                                          ? `${sample.hex} • ${sample.fontFamilyClean} (${sample.fontSizePt}pt)`
                                          : `${sample.hex} (${sample.rgb})`
                                      );
                                    }}
                                    onTranslateStatus={showToast}
                                    inlineFormValues={inlineFormValues[pageItem.sourceDocId]}
                                    onChangeInlineFormField={handleInlineFormWidgetChange}
                                    onJumpToSourcePage={handleJumpToSourcePage}
                                    onPointerHoverNormalized={(nx, ny) => {
                                      lastHoverNormRef.current = { x: nx, y: ny };
                                    }}
                                    authorName={cryptoSeal.signerFullName || tx`Relecteur`}
                                    onCaptureSnippet={handleCaptureSnippet}
                                  />
                                </VirtualizedPageSlot>
                              </div>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              ) : activeSpreadRow.length > 0 ? (
                <div className="w-fit mx-auto flex items-start gap-2 pb-14">
                  {activeSpreadRow.map((pIdx, posInRow) => {
                    const pageItem = pages[pIdx];
                    if (!pageItem) return null;
                    const isPairedSpread = activeSpreadRow.length > 1;
                    const spreadZoom = isPairedSpread
                      ? Math.max(0.42, +(zoom * 0.78).toFixed(2))
                      : zoom;
                    const srcDoc = sourceDocs.find(
                      (s) => s.id === pageItem.sourceDocId
                    );
                    const pageAnns = annotations.filter(
                      (a) => a.pageId === pageItem.id
                    );
                    const isCurrentPage = pIdx === activePageIndex;

                    return (
                      <React.Fragment key={pageItem.id}>
                        {isPairedSpread && posInRow === 1 && (
                          <div
                            className="self-stretch w-1.5 rounded-full bg-gradient-to-r from-black/50 via-white/12 to-black/50 my-2 pointer-events-none shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <div
                          ref={(node) => {
                            if (node) pageContainerRefs.current.set(pIdx, node);
                            else pageContainerRefs.current.delete(pIdx);
                          }}
                          onContextMenu={(e) => {
                            if (activeTool === 'eyedropper') return;
                            e.preventDefault();
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const nx = Math.max(
                              0.05,
                              Math.min(0.84, (e.clientX - rect.left) / Math.max(1, rect.width))
                            );
                            const ny = Math.max(
                              0.05,
                              Math.min(0.88, (e.clientY - rect.top) / Math.max(1, rect.height))
                            );
                            setActivePageIndex(pIdx);
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              kind: 'canvas',
                              pageIdx: pIdx,
                              normX: nx,
                              normY: ny,
                            });
                          }}
                        >
                          <PdfPageEditor
                            page={pageItem}
                            pageNumber={pIdx + 1}
                            sourceDoc={srcDoc}
                            zoom={spreadZoom}
                            activeTool={isSpacePanning ? 'pan' : activeTool}
                            annotations={pageAnns}
                            selectedAnnotationId={selectedAnnotationId}
                            watermark={watermark}
                            magic={magic}
                            readingComfortMode={readingComfortMode}
                            searchMatches={searchMatches.filter(
                              (m) => m.pageId === pageItem.id
                            )}
                            activeSearchMatchId={
                              searchMatches[activeMatchIdx]?.id || null
                            }
                            freehandColor={freehandColor}
                            freehandStrokeWidth={freehandStrokeWidth}
                            magnifierEnabled={magnifierEnabled}
                            magnifierZoom={magnifierZoom}
                            highlightAutoSnap={highlightAutoSnap}
                            highlightIsTemporary={highlightIsTemporary}
                            highlightColor={highlightColor}
                            magicEraserMode={magicEraserMode}
                            translateSourceLang={translateSourceLang}
                            translateTargetLang={translateTargetLang}
                            translateDisplayMode={translateDisplayMode}
                            translateIsTemporary={translateIsTemporary}
                            isActivePage={isCurrentPage}
                            onActivatePage={() => {
                              if (activePageIndex !== pIdx) {
                                setActivePageIndex(pIdx);
                              }
                            }}
                            onSelectAnnotation={setSelectedAnnotationId}
                            onUpdateAnnotation={handleUpdateAnnotation}
                            onCommitUndoSnapshot={pushUndo}
                            onDeleteAnnotation={handleDeleteAnnotation}
                            onDuplicateAnnotation={handleDuplicateAnnotation}
                            onApplyAnnotationToAllPages={
                              handleApplyAnnotationToAllPages
                            }
                            onCanvasClickPlace={(nx, ny) =>
                              handleCanvasClickPlace(nx, ny, pIdx)
                            }
                            onDropSignatureAt={(sigId, nx, ny) =>
                              handleDropSignatureAt(sigId, nx, ny, pIdx)
                            }
                            onDropAutofillTextAt={(txt, nx, ny) =>
                              handleDropAutofillTextAt(txt, nx, ny, pIdx)
                            }
                            onApplyCropBox={handleApplyCropBox}
                            onAutoCropPage={handleAutoCropPage}
                            onAddAnnotation={(ann) => {
                              pushUndo();
                              if (activePageIndex !== pIdx) {
                                setActivePageIndex(pIdx);
                              }
                              setAnnotations((prev) => [...prev, ann]);
                              setSelectedAnnotationId(ann.id);
                            }}
                            onSampleColorAndFont={(sample) => {
                              setInspectedSamples((prev) => [
                                sample,
                                ...prev.slice(0, 29),
                              ]);
                              showToast(
                                sample.fontFamilyClean
                                  ? `${sample.hex} • ${sample.fontFamilyClean} (${sample.fontSizePt}pt)`
                                  : `${sample.hex} (${sample.rgb})`
                              );
                            }}
                            onTranslateStatus={showToast}
                            inlineFormValues={inlineFormValues[pageItem.sourceDocId]}
                            onChangeInlineFormField={handleInlineFormWidgetChange}
                            onJumpToSourcePage={handleJumpToSourcePage}
                            onPointerHoverNormalized={(nx, ny) => {
                              lastHoverNormRef.current = { x: nx, y: ny };
                            }}
                            authorName={cryptoSeal.signerFullName || tx`Relecteur`}
                            onCaptureSnippet={handleCaptureSnippet}
                          />
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              ) : null
            ) : null}
          </main>

          {splitViewOpen && pages.length > 0 && (
            <SplitReferencePane
              currentDocLabel={metadata.title || tx`Document actif`}
              currentSourceDocs={sourceDocs}
              currentPages={pages}
              currentAnnotations={annotations}
              otherTabOptions={tabs
                .filter((tb) => tb.id !== activeTabId)
                .map((tb) => ({
                  id: tb.id,
                  label: tb.title,
                  sourceDocs: tb.sourceDocs,
                  pages: tb.pages,
                  annotations: tb.annotations,
                }))}
              initialPageIndex={Math.min(pages.length - 1, activePageIndex + 1)}
              readingComfortMode={readingComfortMode}
              magic={magic}
              onSyncJumpMainToPage={(pageIdx) => navigateToPage(pageIdx)}
              onClose={() => setSplitViewOpen(false)}
            />
          )}
          </div>

          {/* ZEN READING MODE FLOATING BOTTOM HUD (F11 / ESC) */}
          {zenMode && pages.length > 0 && (
            <div
              style={{
                bottom: 'calc(var(--k-safe-bottom, 0px) + 1.1rem)',
              }}
              className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-40 flex items-center justify-center px-3 w-full max-w-xl"
            >
              <div className="pointer-events-auto k-glass-modal rounded-2xl px-3 py-1.5 border border-white/15 shadow-2xl flex flex-wrap items-center gap-2 text-xs">
                {/* Page / Spread Navigation */}
                <div className="flex items-center gap-1 rounded-lg bg-black/35 px-1.5 py-0.5 border border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      if (spreadTwoPageMode && !continuousScrollMode) {
                        const prevRow = spreadRows[activeSpreadRowIdx - 1];
                        if (prevRow) navigateToPage(prevRow[0]);
                      } else {
                        navigateToPage(activePageIndex - 1);
                      }
                    }}
                    disabled={
                      spreadTwoPageMode && !continuousScrollMode
                        ? activeSpreadRowIdx <= 0
                        : activePageIndex === 0
                    }
                    className="h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/70 hover:text-white disabled:opacity-25"
                    title={tx`Page précédente`}
                  >
                    <ChevronLeft className="rtl-flip h-3.5 w-3.5" />
                  </button>
                  <span className="font-mono text-[11px] text-white/95 px-1">
                    {spreadTwoPageMode && activeSpreadRow.length === 2
                      ? `${activeSpreadRow[0] + 1}-${activeSpreadRow[1] + 1}/${pages.length}`
                      : `${activePageIndex + 1}/${pages.length}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (spreadTwoPageMode && !continuousScrollMode) {
                        const nextRow = spreadRows[activeSpreadRowIdx + 1];
                        if (nextRow) navigateToPage(nextRow[0]);
                      } else {
                        navigateToPage(activePageIndex + 1);
                      }
                    }}
                    disabled={
                      spreadTwoPageMode && !continuousScrollMode
                        ? activeSpreadRowIdx >= spreadRows.length - 1
                        : activePageIndex >= pages.length - 1
                    }
                    className="h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/70 hover:text-white disabled:opacity-25"
                    title={tx`Page suivante`}
                  >
                    <ChevronRight className="rtl-flip h-3.5 w-3.5" />
                  </button>
                </div>

                {/* 1-Page vs 2-Page Book Spread */}
                {pages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSpreadTwoPageMode((v) => !v)}
                    className={`k-btn py-1 px-2 text-[11px] ${
                      spreadTwoPageMode ? 'is-active' : ''
                    }`}
                    title={tx`Basculer entre 1 Page et Vue Livre 2 Pages côte à côte`}
                  >
                    <Columns2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                    <span>{spreadTwoPageMode ? V('twoPages') : V('onePage')}</span>
                  </button>
                )}

                {/* Quick Reading Theme Cycler */}
                <button
                  type="button"
                  onClick={() => {
                    const cycle: ReadingComfortMode[] = [
                      'normal',
                      'claude-warm',
                      'dark-paper',
                      'oled-black',
                    ];
                    const curIdx = cycle.indexOf(readingComfortMode);
                    const nextMode = cycle[(curIdx + 1) % cycle.length];
                    handleSelectVisualTheme(nextMode);
                  }}
                  className="k-btn py-1 px-2 text-[11px]"
                  title={tx`Changer le thème de confort de lecture (Clair / Ivoire Livre / Sombre / OLED)`}
                >
                  <Moon className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                  <span>
                    {themeShortLabel(
                      language,
                      readingComfortMode,
                      PAGE_VISUAL_THEMES.find((th) => th.id === readingComfortMode)?.shortLabel || t('tool.pageTheme')
                    )}
                  </span>
                </button>

                {/* Zoom Controls */}
                <div className="flex items-center gap-0.5 rounded-lg bg-black/35 px-1.5 py-0.5 border border-white/10">
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((z) => Math.max(0.25, +(z - 0.15).toFixed(2)))
                    }
                    className="h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/70 hover:text-white"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleFitWidth}
                    className="font-mono text-[11px] text-white/90 hover:text-[var(--k-accent)] px-1"
                    title={tx`Ajuster à la largeur (Ctrl+0)`}
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((z) => Math.min(3.0, +(z + 0.15).toFixed(2)))
                    }
                    className="h-6 w-6 inline-flex items-center justify-center shrink-0 text-white/70 hover:text-white"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Neural Voice Reader Toggle */}
                <button
                  type="button"
                  onClick={() => setVoiceReaderOpen((v) => !v)}
                  className={`k-btn py-1 px-2 text-[11px] ${
                    voiceReaderOpen ? 'is-active' : ''
                  }`}
                  title={tx`Lecture vocale neurale`}
                >
                  <Volume2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                  <span>{tx`Voix`}</span>
                </button>

                {/* Exit Zen Mode */}
                <button
                  type="button"
                  onClick={() => setZenMode(false)}
                  className="k-btn k-btn--primary py-1 px-2.5 text-[11px] font-semibold"
                  title={tx`Quitter le Mode Lecture Zen (F11 ou Échap)`}
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>{tx`Quitter Zen`}</span>
                </button>
              </div>
            </div>
          )}

          {/* VOICE READER & AUDIO SYNTHESIS BAR (NEURAL & MULTI-LANGUAGE) */}
          <VoiceReaderBar
            isOpen={voiceReaderOpen}
            sourceDocs={sourceDocs}
            pages={pages}
            annotations={annotations}
            activePageIndex={activePageIndex}
            onSelectPageIndex={setActivePageIndex}
            onClose={() => setVoiceReaderOpen(false)}
          />
        </div>

        {/* RIGHT GLASS INSPECTOR SIDEBAR (COLLAPSIBLE VIA ']', HIDDEN IN ZEN MODE) */}
        {deskLayout && !zenMode && !rightSidebarCollapsed && (
          <DocPanel
            language={language}
            mode={toolbarCategory}
            exporting={rightInspectorTab === 'export'}
            page={activePageIndex + 1}
            pages={pages.length}
            size={sourceDocs.length === 1 ? formatBytes(sourceDocs[0].bytes.byteLength) : ''}
            signed={Boolean(signatureVerification?.isSigned)}
            layout={spreadTwoPageMode ? 'two' : continuousScrollMode ? 'scroll' : 'one'}
            onLayout={(id) => {
              setSpreadTwoPageMode(id === 'two');
              if (id !== 'two') setContinuousScrollMode(id === 'scroll');
            }}
            coverAlone={coverPageSolo}
            onCoverAlone={setCoverPageSolo}
            spreadScroll={continuousScrollMode}
            onSpreadScroll={setContinuousScrollMode}
            theme={readingComfortMode}
            onTheme={handleSelectVisualTheme}
            marker={highlightColor}
            onMarker={setHighlightColor}
            pen={{ color: freehandColor, width: freehandStrokeWidth }}
            onPen={(pen) => {
              setFreehandColor(pen.color);
              setFreehandStrokeWidth(pen.width);
            }}
            signatures={vault}
            onPlaceSignature={(sig) => {
              setPendingSignature(sig);
              const small = sig.category === 'initials';
              placeAnnotationOnActivePage(sig.category, small ? 0.78 : 0.32, visibleMiddleOfActivePage() ?? (small ? 0.84 : 0.76), { imageDataUrl: sig.dataUrl, signatureId: sig.id });
            }}
            onNewSignature={(how) => {
              setSigModalCategory('signature');
              setSigModalMode(how);
              setSigModalOpen(true);
            }}
            onFromPhone={hasQrBridge ? () => setQrBridgeOpen(true) : undefined}
            details={
              <AutofillVaultPanel
                activePageNumber={activePageIndex + 1}
                fillableFormFieldCount={formFields.filter((f) => f.type === 'text').length}
                onPlaceSnippetText={handlePlaceAutofillSnippet}
                onAutofillPdfForms={handleAutofillPdfForms}
              />
            }
            onSigners={() => {
              setFormsSignersTab('multi-signer');
              setFormsSignersOpen(true);
            }}
            onCertificate={() => {
              setEnterpriseTab('crypto-seal');
              setEnterpriseModalOpen(true);
            }}
            onInitials={() => setAutoParapheurOpen(true)}
            blackWhite={Boolean(magic.ultraReadableBw)}
            onBlackWhite={(on) => setMagic((prev) => ({ ...prev, enabled: on ? true : prev.enabled, ultraReadableBw: on }))}
            onRotate={() => handleRotatePage(activePageIndex)}
            onDuplicatePage={() => handleClonePage(activePageIndex)}
            onDeletePage={() => handleDeletePage(activePageIndex)}
            onBlank={() => handleInsertBlankPage(activePageIndex)}
            onMerge={() => mergeFileInputRef.current?.click()}
            onImage={() => insertImageInputRef.current?.click()}
            items={activePageAnnotations}
            itemName={(type) => layerName(language, t, type)}
            selected={selectedAnnotationObj ?? null}
            onSelect={setSelectedAnnotationId}
            onCopyItem={handleDuplicateAnnotation}
            onEveryPage={handleApplyAnnotationToAllPages}
            onKeep={(item) => {
              pushUndo();
              handleUpdateAnnotation(item.id, { isTemporary: !item.isTemporary });
            }}
            onDeleteItem={handleDeleteAnnotation}
            onClearTemporary={() => {
              pushUndo();
              setAnnotations((prev) => prev.filter((a) => !(a.pageId === activePage?.id && a.isTemporary)));
            }}
            settings={exportSettings}
            onSettings={(next, save = true) => {
              setExportSettings(next);
              if (save) persistAppSettings({ exportSettings: next });
            }}
            canLock={isPdfPasswordProtectionAvailable()}
            onOffice={() => setOfficeExportOpen(true)}
            onMoreExport={() => {
              setSettingsInitialSection('export');
              setSettingsModalOpen(true);
            }}
            onCloseExport={() => setRightInspectorTab('sign')}
            exportNow={exportFrom}
            onMoreTools={() => openDeskPage('all')}
          />
        )}
        {!deskLayout && !zenMode && !rightSidebarCollapsed && (
          <aside
            style={{
              paddingTop: isMobileViewport
                ? 'calc(var(--k-safe-top, 0px) + 10px)'
                : undefined,
              paddingBottom: isMobileViewport
                ? 'calc(var(--k-safe-bottom, 0px) + 1rem)'
                : undefined,
            }}
            className="k-glass-side max-md:fixed max-md:inset-y-0 max-md:right-0 max-md:z-50 max-md:w-[min(328px,90vw)] max-md:bg-[#0b0d14]/96 w-[328px] border-l flex flex-col shrink-0"
          >
          {/* Top slot kept clear for the window buttons on desktop (no line through them) */}
          <div className="h-[var(--k-winbar-h,38px)] shrink-0 hidden md:block" />

          {/* Mobile Drawer Header */}
          <div className="flex md:hidden items-center justify-between px-3.5 py-2 border-b border-white/8 shrink-0">
            <span className="text-xs font-semibold text-white">{tx`Inspecteur & Export`}</span>
            <button
              type="button"
              onClick={() => setRightSidebarCollapsed(true)}
              className="h-7 w-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-[var(--k-muted)] active:text-white"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 3-Tab Segmented Header */}
          <div className="px-3 pt-2.5 pb-2 border-b border-white/8">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/35 p-0.5 border border-white/8">
              {(
                [
                  { id: 'sign', label: t('inspector.tab.sign') },
                  { id: 'tools', label: t('inspector.tab.tools') },
                  { id: 'export', label: t('inspector.tab.export') },
                ] as const
              ).map((tb) => {
                const active = rightInspectorTab === tb.id;
                return (
                  <button
                    key={tb.id}
                    type="button"
                    onClick={() => setRightInspectorTab(tb.id)}
                    className={`rounded-lg py-1.5 px-1.5 text-[11px] font-medium transition truncate ${
                      active
                        ? 'bg-white/12 text-white border border-[var(--k-accent)]/40 shadow-sm'
                        : 'text-[var(--k-dim)] hover:text-white border border-transparent'
                    }`}
                  >
                    {tb.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Tab Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {rightInspectorTab === 'sign' && (
              <>
                {/* Signature & Initials Vault */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold uppercase tracking-widest text-[var(--k-dim)] flex items-center gap-1.5">
                      <PenTool className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                      {t('inspector.signatures')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSigModalCategory('signature');
                        setSigModalMode('drawn');
                        setSigModalOpen(true);
                      }}
                      className="k-btn py-0.5 px-2 text-[11px]"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{t('inspector.newSignature')}</span>
                    </button>
                  </div>

                  {vault.length === 0 ? (
                    <div className="k-glass-card p-3.5 text-center space-y-2.5">
                      <p className="text-xs text-[var(--k-dim)] leading-relaxed">
                        {t('inspector.emptyVault')}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSigModalCategory('signature');
                          setSigModalMode('drawn');
                          setSigModalOpen(true);
                        }}
                        className="k-btn k-btn--soft w-full justify-center py-1.5 text-xs"
                      >
                        <PenTool className="h-3.5 w-3.5" />
                        <span>{t('inspector.createMySignature')}</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="text-[11px] text-[var(--k-dim)] leading-snug">
                        {t('inspector.clickOrDragSignature', {
                          page: activePageIndex + 1,
                        })}
                      </p>
                      <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
                        {vault.map((sig) => (
                          <div
                            key={sig.id}
                            draggable={true}
                            onDragStart={(e) => {
                              e.dataTransfer.setData(
                                'application/x-kaona-signature',
                                sig.id
                              );
                              e.dataTransfer.effectAllowed = 'copy';
                            }}
                            onClick={() => {
                              setPendingSignature(sig);
                              placeAnnotationOnActivePage(
                                sig.category,
                                sig.category === 'initials' ? 0.78 : 0.32,
                                visibleMiddleOfActivePage() ?? (sig.category === 'initials' ? 0.84 : 0.76),
                                {
                                  imageDataUrl: sig.dataUrl,
                                  signatureId: sig.id,
                                }
                              );
                            }}
                            className="k-glass-card group relative p-2.5 cursor-grab active:cursor-grabbing"
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-xs font-medium text-white/90 flex items-center gap-1 truncate max-w-[175px]">
                                <GripVertical className="h-3.5 w-3.5 text-white/35 shrink-0" />
                                {sig.name}
                              </span>
                              <span className="text-[9.5px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/8 text-[var(--k-accent)]">
                                {sig.category}
                              </span>
                            </div>
                            <div className="h-11 w-full rounded-lg bg-white/95 p-1.5 flex items-center justify-center overflow-hidden shadow-inner">
                              <img
                                src={sig.dataUrl}
                                alt={sig.name}
                                draggable={false}
                                className="max-h-full max-w-full object-contain pointer-events-none select-none"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {/* Quick 3-mode Signature Creator */}
                  <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSigModalCategory('signature');
                        setSigModalMode('drawn');
                        setSigModalOpen(true);
                      }}
                      className="k-btn k-btn--soft k-btn--stack text-[10.5px]"
                    >
                      <PenTool className="h-3.5 w-3.5" />
                      <span>{t('tool.pen')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSigModalCategory('signature');
                        setSigModalMode('lettered');
                        setSigModalOpen(true);
                      }}
                      className="k-btn k-btn--stack text-[10.5px]"
                    >
                      <Type className="h-3.5 w-3.5" />
                      <span>{t('tool.text')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSigModalCategory('signature');
                        setSigModalMode('uploaded');
                        setSigModalOpen(true);
                      }}
                      className="k-btn k-btn--stack text-[10.5px]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{t('tool.image')}</span>
                    </button>
                  </div>

                  {/* Quick Wireless Smartphone Signature / Scan Button */}
                  {hasQrBridge && (
                    <button
                      type="button"
                      onClick={() => setQrBridgeOpen(true)}
                      className="k-btn w-full justify-center py-1.5 text-[11px] mt-1"
                      title={t('tools.qrBridgeDesc')}
                    >
                      <Smartphone className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                      <span>{t('tools.qrBridge')}</span>
                    </button>
                  )}
                </div>

                {/* Saved contact details and phrases: click, drag, or fill the form */}
                <div className="pt-2 border-t border-white/8">
                  <AutofillVaultPanel
                    activePageNumber={activePageIndex + 1}
                    fillableFormFieldCount={
                      formFields.filter((f) => f.type === 'text').length
                    }
                    onPlaceSnippetText={handlePlaceAutofillSnippet}
                    onAutofillPdfForms={handleAutofillPdfForms}
                  />
                </div>

                {/* Selected Element Quick Inspector */}
                {selectedAnnotationObj && (
                  <div className="k-glass-card p-3 space-y-2.5 border-[var(--k-accent)]/40">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--k-accent)]">
                        {t('inspector.selectedItem')} • {layerName(language, t, selectedAnnotationObj.type)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedAnnotationId(null)}
                        className="text-white/45 hover:text-white p-0.5"
                      >
                        <XIcon className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleDuplicateAnnotation(selectedAnnotationObj.id)
                        }
                        className="k-btn text-[11px] py-1 justify-center"
                      >
                        <Copy className="h-3 w-3" />
                        <span>{t('inspector.duplicate')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleApplyAnnotationToAllPages(selectedAnnotationObj.id)
                        }
                        className="k-btn text-[11px] py-1 justify-center"
                      >
                        <Layers className="h-3 w-3" />
                        <span>All ({pages.length}p)</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          pushUndo();
                          handleUpdateAnnotation(selectedAnnotationObj.id, {
                            isTemporary: !selectedAnnotationObj.isTemporary,
                          });
                        }}
                        className="k-btn text-[11px] py-1 justify-center"
                      >
                        <span>
                          {selectedAnnotationObj.isTemporary
                            ? t('inspector.makePermanent')
                            : t('inspector.makeTemporary')}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteAnnotation(selectedAnnotationObj.id)
                        }
                        className="k-btn text-[11px] py-1 justify-center text-rose-400 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>{t('inspector.delete')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Placed Elements on Active Page */}
                <div className="pt-2 border-t border-white/8">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10.5px] font-semibold uppercase tracking-widest text-[var(--k-dim)]">
                      {t('inspector.layersTitle', { page: activePageIndex + 1 })} (
                      {activePageAnnotations.length})
                    </span>
                    {activePageAnnotations.some((a) => a.isTemporary) && (
                      <button
                        type="button"
                        onClick={() => {
                          pushUndo();
                          setAnnotations((prev) =>
                            prev.filter(
                              (a) => !(a.pageId === activePage?.id && a.isTemporary)
                            )
                          );
                        }}
                        className="text-[10.5px] text-[var(--k-accent)] hover:underline"
                      >
                        {t('inspector.clearTemp', {
                          count: activePageAnnotations.filter((a) => a.isTemporary)
                            .length,
                        })}
                      </button>
                    )}
                  </div>

                  {activePageAnnotations.length === 0 ? (
                    <div className="k-glass-card p-3.5 text-center text-xs text-[var(--k-dim)]">
                      {t('inspector.noLayers')}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {activePageAnnotations.map((ann) => (
                        <div
                          key={ann.id}
                          onClick={() => setSelectedAnnotationId(ann.id)}
                          className={`k-glass-card flex items-center justify-between px-2.5 py-2 text-xs cursor-pointer ${
                            ann.id === selectedAnnotationId
                              ? 'border-[var(--k-accent)] bg-[rgba(var(--k-accent-rgb),0.14)]'
                              : ''
                          }`}
                        >
                          <div className="truncate pr-2 flex items-center gap-1.5">
                            <span className="font-semibold text-[var(--k-accent)]">
                              {layerName(language, t, ann.type)}
                            </span>
                            {ann.isTemporary && (
                              <span className="text-[9.5px] px-1 py-0.2 rounded bg-white/10 text-white/60">
                                temp
                              </span>
                            )}
                            {ann.text && (
                              <span className="text-[var(--k-muted)] truncate max-w-[110px]">
                                « {ann.text.slice(0, 16)} »
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleApplyAnnotationToAllPages(ann.id);
                              }}
                              className="rounded p-1 text-white/55 hover:text-white hover:bg-white/10"
                            >
                              <Layers className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteAnnotation(ann.id);
                              }}
                              className="rounded p-1 text-rose-400 hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {rightInspectorTab === 'tools' && (
              <div className="space-y-3.5">
                {/* Search / Filter Tools */}
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[var(--k-dim)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={toolsFilterQuery}
                    onChange={(e) => setToolsFilterQuery(e.target.value)}
                    placeholder={t('tools.searchPlaceholder')}
                    className="k-input k-input--icon w-full pr-7 py-1.5 text-xs"
                  />
                  {toolsFilterQuery && (
                    <button
                      type="button"
                      onClick={() => setToolsFilterQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-white/45 hover:text-white"
                    >
                      <XIcon className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {/* Categorized Pro, Smart & Enterprise Tools */}
                {(
                  [
                    'tools.cat.convert',
                    'tools.cat.aiData',
                    'tools.cat.security',
                    'tools.cat.layout',
                  ] as const
                ).map((catKey) => {
                  const items = filteredToolsCatalog.filter(
                    (it) => it.categoryKey === catKey
                  );
                  if (items.length === 0) return null;
                  return (
                    <div key={catKey} className="space-y-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-widest text-[var(--k-dim)] px-0.5">
                        {t(catKey)}
                      </div>
                      <div className="space-y-1">
                        {items.map((item) => {
                          const IconComp = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={item.onRun}
                              className={`k-glass-card w-full flex items-start gap-2.5 p-2.5 text-start transition ${
                                item.active
                                  ? 'border-[var(--k-accent)]/60 bg-[rgba(var(--k-accent-rgb),0.1)]'
                                  : ''
                              }`}
                            >
                              <div className="h-7 w-7 rounded-lg bg-white/[0.05] border border-white/8 flex items-center justify-center shrink-0 mt-0.5">
                                <IconComp className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-medium text-white truncate">
                                  {item.title}
                                </div>
                                <div className="text-[10.5px] text-[var(--k-dim)] leading-snug line-clamp-1">
                                  {item.desc}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {rightInspectorTab === 'export' && (
              <div className="space-y-3.5 text-xs">
                {/* Output Format */}
                <div className="space-y-1.5">
                  <label className="block text-[10.5px] font-semibold uppercase tracking-widest text-[var(--k-dim)]">
                    {t('export.format')}
                  </label>
                  <div className="k-seg k-seg--sm k-seg--fill uppercase" role="radiogroup">
<span className="k-seg__th" />
                    {(['pdf', 'png', 'jpeg', 'webp'] as ExportFormat[]).map(
                      (fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => {
                            const next = { ...exportSettings, format: fmt };
                            setExportSettings(next);
                            persistAppSettings({ exportSettings: next });
                          }}
                          role="radio"
 aria-checked={exportSettings.format === fmt}
                        >
<span className="k-lab">{fmt}</span>
</button>
                      )
                    )}
                  </div>
                </div>

                {/* Compression Preset */}
                {exportSettings.format === 'pdf' && (
                  <div className="space-y-1.5">
                    <label className="block text-[10.5px] font-semibold uppercase tracking-widest text-[var(--k-dim)]">
                      {t('export.compression')}
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'lossless', label: t('export.preset.lossless'), sub: '300 DPI' },
                          { id: 'balanced', label: t('export.preset.balanced'), sub: '150 DPI' },
                          { id: 'compact', label: t('export.preset.compact'), sub: '110 DPI' },
                          { id: 'extreme', label: t('export.preset.extreme'), sub: '80 DPI' },
                        ] as Array<{ id: CompressionPreset; label: string; sub: string }>
                      ).map((pr) => (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={() => {
                            const next = {
                              ...exportSettings,
                              compressionPreset: pr.id,
                            };
                            setExportSettings(next);
                            persistAppSettings({ exportSettings: next });
                          }}
                          className={`k-glass-card p-2 text-start ${
                            exportSettings.compressionPreset === pr.id
                              ? 'border-[var(--k-accent)] bg-[rgba(var(--k-accent-rgb),0.12)]'
                              : ''
                          }`}
                        >
                          <div className="font-medium text-white text-xs truncate">
                            {pr.label}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--k-dim)]">
                            {pr.sub}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Color / Ink Filter */}
                <div className="space-y-1.5">
                  <label className="block text-[10.5px] font-semibold uppercase tracking-widest text-[var(--k-dim)]">
                    {t('export.colorFilter')}
                  </label>
                  <KaonaSelect
                    value={exportSettings.colorFilter || 'normal'}
                    onChange={(e) => {
                      const next = {
                        ...exportSettings,
                        colorFilter: e.target.value as ColorFilterMode,
                      };
                      setExportSettings(next);
                      persistAppSettings({ exportSettings: next });
                    }}
                    className="k-input w-full py-1.5 px-2.5 text-xs"
                  >
                    <option value="normal">{t('export.color.normal')}</option>
                    <option value="grayscale">{t('export.color.grayscale')}</option>
                    <option value="eco-ink">{t('export.color.eco')}</option>
                    <option value="scanner-bw">{t('export.color.bw')}</option>
                  </KaonaSelect>
                </div>

                {/* Quick Toggles */}
                <div className="space-y-2 pt-1">
                  <label className="k-glass-card flex items-center justify-between p-2.5 cursor-pointer">
                    <span className="text-white/90">{t('export.flatten')}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(exportSettings.flattenSignatures)}
                      onChange={(e) => {
                        const next = {
                          ...exportSettings,
                          flattenSignatures: e.target.checked,
                        };
                        setExportSettings(next);
                        persistAppSettings({ exportSettings: next });
                      }}
                      className="h-3.5 w-3.5 accent-[var(--k-accent)]"
                    />
                  </label>

                  <label className="k-glass-card flex items-center justify-between p-2.5 cursor-pointer">
                    <span className="text-white/90">{t('export.sanitize')}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(exportSettings.sanitizeAntiTracking)}
                      onChange={(e) => {
                        const next = {
                          ...exportSettings,
                          sanitizeAntiTracking: e.target.checked,
                        };
                        setExportSettings(next);
                        persistAppSettings({ exportSettings: next });
                      }}
                      className="h-3.5 w-3.5 accent-[var(--k-accent)]"
                    />
                  </label>

                  {isPdfPasswordProtectionAvailable() && (
                  <div className="k-glass-card p-2.5 space-y-2">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-white/90">{t('export.password')}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(exportSettings.passwordProtected)}
                        onChange={(e) => {
                          const next = {
                            ...exportSettings,
                            passwordProtected: e.target.checked,
                          };
                          setExportSettings(next);
                        }}
                        className="h-3.5 w-3.5 accent-[var(--k-accent)]"
                      />
                    </label>
                    {exportSettings.passwordProtected && (
                      <input
                        type="password"
                        value={exportSettings.userPassword || ''}
                        onChange={(e) => {
                          const next = {
                            ...exportSettings,
                            userPassword: e.target.value,
                          };
                          setExportSettings(next);
                        }}
                        placeholder={t('export.passwordPlaceholder')}
                        className="k-input w-full py-1.5 px-2.5 text-xs"
                      />
                    )}
                  </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSettingsInitialSection('export');
                    setSettingsModalOpen(true);
                  }}
                  className="k-btn w-full py-1.5 text-xs justify-center"
                >
                  <Sliders className="h-3.5 w-3.5" />
                  <span>{t('export.moreOptions')}</span>
                </button>
              </div>
            )}
          </div>

          {/* Bottom Pinned Export & Language/Settings Summary Card */}
          <div className="p-3.5 border-t border-white/8 bg-black/25 space-y-2">
            <button
              type="button"
              onClick={() => {
                setSettingsInitialSection('export');
                setSettingsModalOpen(true);
              }}
              className="k-glass-card w-full p-2.5 flex items-center justify-between text-start hover:border-[var(--k-accent)]/60"
            >
              <div className="min-w-0 pr-2">
                <div className="text-[10px] uppercase tracking-wider text-[var(--k-dim)] font-semibold">
                  {t('export.compression')}
                </div>
                <div className="text-xs font-semibold text-white mt-0.5 truncate">
                  {compressionBadgeLabel}
                </div>
              </div>
              <Sliders className="h-4 w-4 text-[var(--k-accent)] shrink-0" />
            </button>

            <button
              type="button"
              onClick={(e) => exportFrom(e.currentTarget)}
              disabled={pages.length === 0}
              aria-busy={isExporting}
              className="k-btn k-btn--primary w-full py-2.5 text-xs font-semibold"
            >
              {/* Children stay the same while exporting: KaonaMotion.confirm shows the progress */}
              <Download className="h-4 w-4" />
              {`${t('export.exportNow')} (${exportSettings.format.toUpperCase()})`}
            </button>
          </div>
        </aside>
        )}
        </div>
      )}
          </div>
          {deskLayout && <div ref={setDeskToolHost} className="desk__tool" />}
        </div>
      </div>

      <ShortcutsHost language={language} />
      <QuestionHost onOpenChange={setQuestionOpen} />

      {/* UNIVERSAL COMMAND PALETTE MODAL (Ctrl+K) */}
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPaletteModal
        isOpen={commandPaletteOpen}
        actions={deskPaletteActions}
        onClose={() => setCommandPaletteOpen(false)}
      />
        </Suspense>
      )}

      {/* SHORTCUTS HELP MODAL */}
      {shortcutsOpen && (
        <DialogOverlay onDismiss={() => setShortcutsOpen(false)}
          onClick={() => setShortcutsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="k-glass-modal w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-sm font-semibold text-white">
                {t('app.shortcuts')}
              </h3>
              <button aria-label={tx`Fermer`}
                type="button"
                onClick={() => setShortcutsOpen(false)}
                className="k-btn k-btn k-btn--icon--ghost p-1"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5 text-xs max-h-[68vh] overflow-y-auto pr-1">
              {[
                ['Ctrl + K / F1', t('app.commandPalette')],
                ['Ctrl + O', t('welcome.openFile')],
                ['Ctrl + S / Ctrl + Shift + S', tx`Enregistrer sur place / Enregistrer sous…`],
                ['Ctrl + P', tx`Aperçu avant impression & Impression`],
                ['F11', tx`Mode Lecture Zen sans barres`],
                ['[ / ]', tx`Masquer / Afficher les panneaux latéraux`],
                ['Ctrl + C / Ctrl + V', tx`Copier sélection ou calque / Coller image ou texte`],
                ['Ctrl + ,', t('app.settings')],
                ['Ctrl + F', t('tool.search')],
                ['Ctrl + T / Ctrl + W', `${t('tabs.openFileTitle')} / ${t('tabs.closeTab')}`],
                ['V / H / E / T', `${t('tool.select')} / ${t('tool.pan')} / ${t('tool.editPdfText')} / ${t('tool.text')}`],
                ['N / M', `${t('tool.stickyNote')} / ${t('tool.measure')}`],
                ['Space (Hold)', t('tool.pan')],
                ['Ctrl + Wheel / Ctrl + 0', `Zoom / ${t('view.fitWidth')}`],
                ['↑ ↓ ← → (+ Shift)', 'Nudge selected element'],
                ['Ctrl + Z / Ctrl + Y', `${t('view.undo')} / ${t('view.redo')}`],
                ['Ctrl + D', `${t('inspector.duplicate')} / ${t('sidebar.clone')}`],
                ['Del / Backspace', t('inspector.delete')],
                ['Esc', t('hint.escCancel')],
              ].map(([k, desc]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-3 py-1.5 border-b border-white/5"
                >
                  <span className="text-[var(--k-muted)] truncate">{desc}</span>
                  <ShortcutKeys value={k} className="shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </DialogOverlay>
      )}

      {/* SETTINGS, LANGUAGE & EXPORT COMPRESSION MODAL */}
      {shownToolId === 'settings' && deskToolHost && createPortal(
        <SettingsPage
        theme={theme}
        appearancePrefs={appearancePrefs}
        lightBackdrop={lightBackdrop}
        exportSettings={exportSettings}
        launchAtStartup={launchAtStartup}
        autoUpdate={autoUpdate}
        appVersion={appVersion}
        isWindowsStore={isWindowsStore}
        isCheckingUpdate={isCheckingUpdate}
        isInstallingUpdate={isInstallingUpdate}
        updateProgressPercent={updateProgressPercent}
        onChangeTheme={(nextTheme) => {
          const resetCustom: AppearancePreferences = {
            ...appearancePrefs,
            customBgColor: null,
          };
          setTheme(nextTheme);
          setAppearancePrefs(resetCustom);
          persistAppSettings({ theme: nextTheme, appearancePrefs: resetCustom });
        }}
        onUpdateAppearancePrefs={handleUpdateAppearancePrefs}
        onResetAppearance={handleResetAppearance}
        onToggleLightBackdrop={(nextLb) => {
          setLightBackdrop(nextLb);
          persistAppSettings({ lightBackdrop: nextLb });
        }}
        onUpdateExportSettings={(next) => {
          setExportSettings(next);
          persistAppSettings({ exportSettings: next });
        }}
        onToggleAutoUpdate={(nextAu) => {
          setAutoUpdate(nextAu);
          persistAppSettings({ autoUpdate: nextAu });
        }}
        onToggleLaunchAtStartup={async (next) => {
          setLaunchAtStartup(next);
          if (window.kaonaDesktop?.setAutoLaunch) {
            const res = await window.kaonaDesktop.setAutoLaunch(next).catch(() => null);
            if (res && typeof res.enabled === 'boolean') {
              setLaunchAtStartup(res.enabled);
            }
          }
        }}
        onCheckUpdateNow={() => handleCheckUpdateNow(false)}
        onInstallUpdateNow={handleInstallUpdateNow}
        onOpenBugReport={() => setBugReportOpen(true)}
        update={updateCheckResult}
        />,
        deskToolHost
      )}
      {settingsModalOpen && shownToolId !== 'settings' && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <SettingsExportModal
        isOpen={settingsModalOpen}
        asTab={mobileTabsShown}
        tabLayer={mobileTabLayer}
        initialSection={settingsInitialSection}
        exportSettings={exportSettings}
        sourceDocs={sourceDocs}
        pages={pages}
        annotations={annotations}
        watermark={watermark}
        metadata={metadata}
        magic={magic}
        theme={theme}
        appearancePrefs={appearancePrefs}
        ambientPreviewDataUrl={ambientDataUrl}
        lightBackdrop={lightBackdrop}
        autoUpdate={autoUpdate}
        launchAtStartup={launchAtStartup}
        appVersion={appVersion}
        updateCheckResult={updateCheckResult}
        isWindowsStore={isWindowsStore}
        isCheckingUpdate={isCheckingUpdate}
        isInstallingUpdate={isInstallingUpdate}
        updateProgressPercent={updateProgressPercent}
        onClose={() => {
          setSettingsModalOpen(false);
          setSettingsInitialSection(undefined);
        }}
        onUpdateExportSettings={(next) => {
          setExportSettings(next);
          persistAppSettings({ exportSettings: next });
        }}
        onChangeTheme={(nextTheme) => {
          const resetCustom: AppearancePreferences = {
            ...appearancePrefs,
            customBgColor: null,
          };
          setTheme(nextTheme);
          setAppearancePrefs(resetCustom);
          persistAppSettings({ theme: nextTheme, appearancePrefs: resetCustom });
        }}
        onUpdateAppearancePrefs={handleUpdateAppearancePrefs}
        onResetAppearance={handleResetAppearance}
        onToggleLightBackdrop={(nextLb) => {
          setLightBackdrop(nextLb);
          persistAppSettings({ lightBackdrop: nextLb });
        }}
        onToggleAutoUpdate={(nextAu) => {
          setAutoUpdate(nextAu);
          persistAppSettings({ autoUpdate: nextAu });
        }}
        onToggleLaunchAtStartup={async (next) => {
          setLaunchAtStartup(next);
          if (window.kaonaDesktop?.setAutoLaunch) {
            const res = await window.kaonaDesktop.setAutoLaunch(next).catch(() => null);
            if (res && typeof res.enabled === 'boolean') {
              setLaunchAtStartup(res.enabled);
            }
          }
        }}
        onCheckUpdateNow={() => handleCheckUpdateNow(false)}
        onInstallUpdateNow={handleInstallUpdateNow}
        onTriggerExportNow={handleExportNow}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenBugReport={() => setBugReportOpen(true)}
      />
        </Suspense>
        </AsPage>
      )}

      {/* SIGNATURE & INITIALS STUDIO MODAL */}
      {sigModalOpen && (
        <Suspense fallback={null}>
          <SignatureModal
        isOpen={sigModalOpen}
        initialCategory={sigModalCategory}
        initialMode={sigModalMode}
        vault={vault}
        onClose={() => setSigModalOpen(false)}
        onSaveSignature={(item, placeImmediately) => {
          const next = [item, ...vault];
          persistVault(next);
          setPendingSignature(item);
          setSigModalOpen(false);
          if (placeImmediately) {
            placeAnnotationOnActivePage(
              item.category,
              item.category === 'initials' ? 0.78 : 0.32,
              visibleMiddleOfActivePage() ?? (item.category === 'initials' ? 0.84 : 0.76),
              {
                imageDataUrl: item.dataUrl,
                signatureId: item.id,
              }
            );
            showToast(
              tx`« ${item.name} » enregistrée et apposée sur la Page ${activePageIndex + 1}`
            );
          } else {
            showToast(tx`« ${item.name} » enregistrée dans vos signatures`);
          }
        }}
        onImportVaultItems={(imported) => {
          const existingIds = new Set(vault.map((v) => v.id));
          const fresh = imported.filter((it) => it && it.dataUrl && !existingIds.has(it.id));
          if (fresh.length > 0) {
            const merged = [...fresh, ...vault];
            persistVault(merged);
            showToast(tx`${fresh.length} signature(s) importée(s)`);
          }
        }}
        onSelectFromVault={(item) => {
          setPendingSignature(item);
          setSigModalOpen(false);
          placeAnnotationOnActivePage(
            item.category,
            item.category === 'initials' ? 0.78 : 0.32,
            visibleMiddleOfActivePage() ?? (item.category === 'initials' ? 0.84 : 0.76),
            {
              imageDataUrl: item.dataUrl,
              signatureId: item.id,
            }
          );
          showToast(tx`« ${item.name} » apposée sur la page`);
        }}
        onDeleteFromVault={(id) => {
          const next = vault.filter((v) => v.id !== id);
          persistVault(next);
          showToast(tx`Signature supprimée`);
        }}
      />
        </Suspense>
      )}

      {/* VISUAL PAGE ORGANIZER MODAL */}
      {organizerOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <PageOrganizerModal
        isOpen={organizerOpen}
        pages={pages}
        sourceDocs={sourceDocs}
        annotations={annotations}
        activePageIndex={activePageIndex}
        onClose={() => setOrganizerOpen(false)}
        onSelectPage={(idx) => setActivePageIndex(idx)}
        onClonePage={handleClonePage}
        onCloneEntireDocument={handleCloneEntireDocument}
        onRotatePage={handleRotatePage}
        onDeletePage={handleDeletePage}
        onMovePage={handleMovePage}
        onReversePages={handleReversePages}
        onInsertBlankPage={handleInsertBlankPage}
        onMergeFiles={(files) => handleFilesSelected(files, 'merge')}
        onExtractPagesToPdf={handleExtractPagesToPdf}
        onSplitAllPagesToZip={handleSplitAllPagesToZip}
      />
        </Suspense>
        </AsPage>
      )}

      {/* VISUAL PDF COMPARATOR MODAL (SPLIT A/B, SIDE-BY-SIDE, OVERLAY, PIXEL DIFF) */}
      {compareModalOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <ComparePdfModal
        isOpen={compareModalOpen}
        docASources={sourceDocs}
        docAPages={pages}
        docAAnnotations={annotations}
        docATitle={metadata.title || 'Document A'}
        initialPageIndex={activePageIndex}
        onClose={() => setCompareModalOpen(false)}
      />
        </Suspense>
        </AsPage>
      )}

      {/* PRO UTILITIES MODAL (CONVERTER, OCR/MD, MAGIC SCAN, SECURITY, QR CODE, STAMPS, WATERMARK, METADATA) */}
      {utilitiesOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <UtilitiesModal
        isOpen={utilitiesOpen}
        initialTab={utilityTab}
        sourceDocs={sourceDocs}
        pages={pages}
        annotations={annotations}
        watermark={watermark}
        metadata={metadata}
        magic={magic}
        activePageIndex={activePageIndex}
        passwordProtected={Boolean(exportSettings.passwordProtected)}
        userPassword={exportSettings.userPassword || ''}
        allowPrinting={exportSettings.allowPrinting !== false}
        allowCopying={exportSettings.allowCopying !== false}
        allowModifying={Boolean(exportSettings.allowModifying)}
        sanitizeAntiTracking={Boolean(exportSettings.sanitizeAntiTracking)}
        onClose={() => setUtilitiesOpen(false)}
        onUpdateWatermark={setWatermark}
        onUpdateMetadata={setMetadata}
        onUpdateMagic={setMagic}
        onUpdatePageDeskew={handleUpdatePageDeskew}
        onTriggerAutoDeskew={handleTriggerAutoDeskew}
        onTriggerAutoCrop={handleAutoCropPage}
        onActivateManualCropTool={() => setActiveTool('crop')}
        onPlaceStampDataUrl={(dataUrl) => {
          setPendingStampUrl(dataUrl);
          placeAnnotationOnActivePage('stamp', 0.68, 0.74, {
            imageDataUrl: dataUrl,
          });
          showToast(tx`Tampon apposé sur la Page ${activePageIndex + 1}`);
        }}
        onPlaceQrCodeDataUrl={(dataUrl) => {
          placeAnnotationOnActivePage('image', 0.78, 0.78, {
            imageDataUrl: dataUrl,
            width: 0.2,
            height: 0.16,
          });
          showToast(tx`QR Code apposé sur la Page ${activePageIndex + 1}`);
        }}
        onConvertImagesToPdf={handleConvertImagesToPdf}
        onConvertMarkdownToPdf={handleConvertMarkdownToPdf}
        onQuickExportFormat={handleQuickExportFormat}
        onExportTwoUpPdf={handleExportTwoUpPdf}
        onExportFourUpPdf={handleExportFourUpPdf}
        onExportBookletPdf={handleExportBookletPdf}
        onUpdateSecuritySettings={(patch) => {
          const next = { ...exportSettings, ...patch };
          setExportSettings(next);
          persistAppSettings({ exportSettings: next });
        }}
        onExportProtectedPdfNow={handleExportNow}
        onUnlockProtectedPdfFile={handleUnlockProtectedPdfFile}
        onSanitizeAndRepairCurrentPdf={handleSanitizeAndRepairCurrentPdf}
        onSaveExtractedBytes={(bytes, name, mimeType, ext) => saveBytesToDisk(bytes, name, mimeType, ext)}
      />
        </Suspense>
        </AsPage>
      )}

      {/* ENTERPRISE SUITE MODAL (PADES VERIFIER, CRYPTO SEAL SHA-256, ACROFORM FILLER, LEGAL BATES) */}
      {enterpriseModalOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <EnterpriseSuiteModal
        isOpen={enterpriseModalOpen}
        initialTab={enterpriseTab}
        docTitle={metadata.title || 'Document'}
        verification={signatureVerification}
        fingerprint={fileFingerprint({ sourceDocs, pages, originFilePath: activeOriginFilePath, written: writtenFilesRef.current.get(activeTabId) })}
        formFields={formFields}
        cryptoSeal={cryptoSeal}
        legalBates={legalBates}
        onClose={() => setEnterpriseModalOpen(false)}
        onUpdateCryptoSeal={setCryptoSeal}
        onPlaceVisualCryptoSealOnPage={handlePlaceVisualCryptoSealOnPage}
        onExportCryptographicallySealedPdf={handleExportCryptographicallySealedPdf}
        onSignWorkspaceWithPades={handleSignWorkspaceWithPades}
        onApplyFormFields={handleApplyFormFields}
        onUpdateLegalBates={setLegalBates}
        onExportWithLegalBatesNow={handleExportWithLegalBatesNow}
      />
        </Suspense>
        </AsPage>
      )}

      {/* SMART STUDIO MODAL v1.5 (SMARTPHONE SCAN A4, FONTS & EYEDROPPER, TABLES TO CSV, FACTUR-X & HD IMAGES, RECTO-VERSO CNI, SMART SPLIT & ECO-INK) */}
      {smartStudioOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <SmartStudioModal
        isOpen={smartStudioOpen}
        initialTab={smartStudioTab}
        sourceDocs={sourceDocs}
        pages={pages}
        annotations={annotations}
        bookmarks={bookmarks}
        activePageIndex={activePageIndex}
        docTitle={outputTitle}
        currentColorFilter={exportSettings.colorFilter || 'normal'}
        inspectedSamples={inspectedSamples}
        onClearInspectedSamples={() => setInspectedSamples([])}
        onActivateEyedropperTool={() => {
          setActiveTool('eyedropper');
          showToast(
            tx`Pipette activée — cliquez sur une couleur ou un texte du PDF pour l’analyser`
          );
        }}
        onReplaceCurrentPageWithPdfBytes={handleReplaceCurrentPageWithPdfBytes}
        onClose={() => setSmartStudioOpen(false)}
        onChangeColorFilter={(mode) => {
          const next = { ...exportSettings, colorFilter: mode };
          setExportSettings(next);
          persistAppSettings({ exportSettings: next });
          showToast(
            mode === 'eco-ink'
              ? tx`Économie d’encre activée`
              : mode === 'bw-1bit'
              ? tx`Noir et blanc pur (1 bit) activé`
              : tx`Filtre couleur : ${mode}`
          );
        }}
        onCompileCurrentWorkspacePdf={() =>
          exportWorkspaceToPdfBytes({
            sourceDocs,
            pages,
            annotations,
            watermark,
            metadata,
            exportSettings,
            magic,
          })
        }
        onSaveBytesToDisk={async (bytes, defaultFilename, filters) => {
          const ext =
            filters?.[0]?.extensions?.[0] ||
            defaultFilename.split('.').pop() ||
            'pdf';
          const mime =
            ext === 'pdf'
              ? 'application/pdf'
              : ext === 'csv'
              ? 'text/csv;charset=utf-8'
              : ext === 'tsv'
              ? 'text/tab-separated-values;charset=utf-8'
              : ext === 'xml'
              ? 'application/xml'
              : ext === 'zip'
              ? 'application/zip'
              : ext === 'png'
              ? 'image/png'
              : ext === 'jpg' || ext === 'jpeg'
              ? 'image/jpeg'
              : 'application/octet-stream';
          return saveThenTell(bytes, defaultFilename, mime, ext);
        }}
        onOpenGeneratedPdfInNewTab={handleOpenGeneratedPdfInNewTab}
        onShowToast={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* BROWSER EXTENSION LOADING / FILE PERMISSION OVERLAY */}
      {(extensionLoadingUrl || extensionLoadError) && (
        <div className="fixed inset-0 z-[135] flex items-center justify-center bg-black/80 backdrop-blur-xl p-4">
          <div className="k-glass-modal w-full max-w-md rounded-2xl border border-white/15 p-6 text-center space-y-4 shadow-2xl">
            {extensionLoadingUrl ? (
              <>
                <div className="mx-auto h-12 w-12 rounded-2xl bg-[rgba(var(--k-accent-rgb),0.14)] border border-[rgba(var(--k-accent-rgb),0.35)] flex items-center justify-center text-[var(--k-accent)]">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-white">
                    {tx`Ouverture dans {appName}…`}
                  </h3>
                  <p className="text-xs text-[var(--k-dim)] break-all line-clamp-2 font-mono">
                    {extensionLoadingUrl}
                  </p>
                </div>
              </>
            ) : extensionLoadError ? (
              <>
                <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
                  <AlertTriangle className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold text-white">
                    {extensionLoadError.errorCode === 'FILE_SCHEME_NOT_ALLOWED'
                      ? tx`Autorisation fichiers locaux requise`
                      : tx`Impossible de charger directement ce document`}
                  </h3>
                  <p className="text-xs text-[var(--k-muted)] leading-relaxed">
                    {extensionLoadError.errorCode === 'REDIRECT_BLOCKED'
                      ? plainFact(language, 'redirectBlocked')
                      : extensionLoadError.message}
                  </p>
                </div>
                <div className="flex flex-col gap-2 pt-1">
                  {extensionLoadError.errorCode === 'FILE_SCHEME_NOT_ALLOWED' ? (
                    <button
                      type="button"
                      onClick={() => openExtensionDetailsSettings()}
                      className="k-btn k-btn-accent w-full py-2.5 justify-center text-xs font-semibold"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      <span>{tx`Ouvrir les détails de l’extension {appName}`}</span>
                    </button>
                  ) : extensionLoadError.errorCode === 'REDIRECT_BLOCKED' ? null : (
                    <button
                      type="button"
                      onClick={() => {
                        const url = extensionLoadError.sourceUrl;
                        setExtensionLoadError(null);
                        void openUrlInNativeBrowserViewer(url);
                      }}
                      className="k-btn k-btn-accent w-full py-2.5 justify-center text-xs font-semibold"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{tx`Ouvrir dans le lecteur natif du navigateur`}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setExtensionLoadError(null)}
                    className="k-btn w-full py-2 justify-center text-xs"
                  >
                    {tx`Aller à l’accueil {appName} Studio`}
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* REPORT A BUG MODAL → KAONAIA PRIVATE ALERT RELAY */}
      {bugReportOpen && (
        <Suspense fallback={null}>
          <BugReportModal
        isOpen={bugReportOpen}
        onClose={() => setBugReportOpen(false)}
        appVersion={appVersion}
        platformLabel={isBrowserExtensionRuntime() ? 'chrome-extension' : undefined}
        diagnosticsSummary={{
          theme,
          openTabsCount: tabs.length,
          activePagesCount: pages.length,
          activeTool,
          isBrowserExtension: isBrowserExtensionRuntime(),
        }}
      />
        </Suspense>
      )}

      {/* LAN SEND kaona-lan/1 (paired devices, TLS 1.3 mutual) */}
      {!deskLayout && lanTransferOpen && (
        <Suspense fallback={null}>
          <LanTransferModal isOpen={lanTransferOpen} onClose={() => setLanTransferOpen(false)} />
        </Suspense>
      )}

      {/* WIRELESS QR SMARTPHONE BRIDGE MODAL (LAN WI-FI, ZERO CLOUD) */}
      {!deskLayout && qrBridgeOpen && (
        <Suspense fallback={null}>
          <WirelessQrBridgeModal
        isOpen={qrBridgeOpen}
        onClose={() => setQrBridgeOpen(false)}
        onReceiveSignature={handleReceiveQrSignature}
        onReceiveScanPhoto={handleReceiveQrScanPhoto}
        onRemoteNavigate={(dir) => {
          if (pages.length === 0) return;
          navigateToPage(dir === 'next' ? activePageIndex + 1 : activePageIndex - 1);
        }}
        onReceiveQuickNote={handleReceiveQrQuickNote}
      />
        </Suspense>
      )}

      {/* UNLIMITED MULTI-FILE BATCH STUDIO MODAL */}
      {batchStudioOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <BatchStudioModal
        isOpen={batchStudioOpen}
        onClose={() => setBatchStudioOpen(false)}
        onOpenMergedPdfInWorkspace={(mergedBytes, mergedName) => {
          setBatchStudioOpen(false);
          handleOpenGeneratedPdfInNewTab(mergedBytes, mergedName);
        }}
      />
        </Suspense>
        </AsPage>
      )}

      {/* LOCAL AI AUDIT, SYNTHESIS & FACT-CHECKING STUDIO MODAL */}
      {aiAuditOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <LocalAiAuditModal
        isOpen={aiAuditOpen}
        onClose={() => setAiAuditOpen(false)}
        sourceDocs={sourceDocs}
        pages={pages}
        annotations={annotations}
        onJumpToPage={(pIdx) => {
          navigateToPage(pIdx);
          setAiAuditOpen(false);
        }}
        onHighlightFindingOnPdf={handleHighlightAuditFinding}
        onApplyFindingFixOnPdf={handleApplyAuditFindingFix}
        onLaunchOcrModal={() => {
          setAiAuditOpen(false);
          setSearchableOcrOpen(true);
        }}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v1.9.0: RECONSTRUCTION & EXPORT TO WORD (.DOCX), LIBREOFFICE (.ODT), RTF, MARKDOWN, HTML & TXT */}
      {officeExportOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <OfficeExportModal
        isOpen={officeExportOpen}
        onClose={() => setOfficeExportOpen(false)}
        pages={pages}
        sourceDocsMap={sourceDocsMap}
        annotationsByPage={annotationsByPage}
        metadata={metadata}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v1.9.0: .KEY / .PPTX PRESENTATION STUDIO & VISUAL DECOR (FRAMES, SPACING, GRAIN, FROSTED BLUR) */}
      {presentationDecorOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <PresentationDecorStudioModal
        isOpen={presentationDecorOpen}
        onClose={() => setPresentationDecorOpen(false)}
        pages={pages}
        activePageId={activePage?.id || null}
        deckState={presentationDeck}
        onSelectPage={(pageId) => {
          const idx = pages.findIndex((p) => p.id === pageId);
          if (idx >= 0) navigateToPage(idx);
        }}
        onApplyPageDecor={handleApplyPageDecor}
        onAddAnnotationToActivePage={(ann) => {
          if (!activePage) return;
          handleAddAnnotationToSpecificPage(activePage.id, ann);
        }}
        onActivateTool={(tool) => setActiveTool(tool)}
        onMovePage={(index, direction) => handleMovePage(index, index + direction)}
        onClonePage={handleClonePage}
        onAddBlankSlide16x9={handleAddBlankSlide16x9}
        onOpenPresentationFilePicker={() => presentationFileInputRef.current?.click()}
        onOpenPresentationExport={() => {
          setPresentationDecorOpen(false);
          setPresExportTab('pptx');
          setPresExportOpen(true);
        }}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v1.9.0: SMART MULTI-PAGE AUTO-PARAPHEUR (COLLISION AVOIDANCE) & OFFICIAL DATER STAMP */}
      {autoParapheurOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <AutoParapheurModal
        isOpen={autoParapheurOpen}
        onClose={() => setAutoParapheurOpen(false)}
        pages={pages}
        sourceDocsMap={sourceDocsMap}
        annotations={annotations}
        signatures={vault}
        onApplyBatchAnnotations={handleApplyBatchAnnotations}
        onOpenSignatureVault={() => {
          setAutoParapheurOpen(false);
          setSigModalCategory('initials');
          setSigModalOpen(true);
        }}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v1.9.0: INTERACTIVE ACROFORM BUILDER + MULTI-SIGNER PREPARATION & CONSOLIDATION STUDIO */}
      {formsSignersOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <FormsAndSignersModal
        isOpen={formsSignersOpen}
        initialTab={formsSignersTab}
        onClose={() => setFormsSignersOpen(false)}
        pages={pages}
        activePageId={activePage?.id || null}
        annotationsByPage={annotationsByPage}
        onAddAnnotationToPage={handleAddAnnotationToSpecificPage}
        onDeleteAnnotationFromPage={(_pageId, annId) => handleDeleteAnnotation(annId)}
        onActivateTool={(tool) => setActiveTool(tool)}
        onTriggerExportModal={() => {
          setFormsSignersOpen(false);
          setExportSettings((prev) => ({
            ...prev,
            format: 'pdf',
            flattenSignatures: false,
          }));
          setSettingsInitialSection('export');
          setSettingsModalOpen(true);
        }}
        onImportConsolidatedPdfBytes={(bytes, fileName) => {
          setFormsSignersOpen(false);
          handleOpenGeneratedPdfInNewTab(bytes, fileName);
        }}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v1.9.0: FULLSCREEN PRESENTATION & MEETING REVIEW STAGE (LASER POINTER, SPOTLIGHT, WHITEBOARD PEN) */}
      {presentationStageOpen && (
        <Suspense fallback={null}>
          <PresentationStageModal
        isOpen={presentationStageOpen}
        onClose={() => setPresentationStageOpen(false)}
        pages={pages}
        activePageIndex={activePageIndex}
        onChangePageIndex={(nextIdx) => navigateToPage(nextIdx, false)}
        sourceDocsMap={sourceDocsMap}
        annotationsByPage={annotationsByPage}
        magic={magic}
        deckState={presentationDeck}
        onCommitWhiteboardStrokesToPdf={handleApplyBatchAnnotations}
        onOpenQrRemoteBridge={hasQrBridge ? () => setQrBridgeOpen(true) : undefined}
        onNotify={showToast}
      />
        </Suspense>
      )}

      {/* v2.0.0: PRESENTATION & VIDEO EXPORT STUDIO (.PPTX NATIVE OPENXML + 60FPS ANIMATED .WEBM CAPSULE) */}
      {presExportOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <PresentationExportModal
        isOpen={presExportOpen}
        initialTab={presExportTab}
        onClose={() => setPresExportOpen(false)}
        sourceDocs={sourceDocs}
        pages={pages}
        annotations={annotations}
        watermark={watermark}
        metadata={metadata}
        magic={magic}
        deckState={presentationDeck}
        onSaveBytesToDisk={saveThenTell}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v2.0.0: READY-MADE A4 & 16:9 TEMPLATE GALLERY PRE-WIRED WITH SMART AUTOFILL VAULT */}
      {templateGalleryOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <TemplateGalleryModal
        isOpen={templateGalleryOpen}
        hasActiveDocument={pages.length > 0}
        localeBcp47={localeBcp47}
        onClose={() => setTemplateGalleryOpen(false)}
        onOpenGeneratedTemplate={handleOpenGeneratedTemplate}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v2.0.0: 1-CLICK LOCAL AI / GDPR SMART AUTO-REDACT STUDIO (REVERSIBLE OR IRREVERSIBLE FLATTEN + PURGE) */}
      {autoRedactOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <SmartAutoRedactModal
        isOpen={autoRedactOpen}
        onClose={() => setAutoRedactOpen(false)}
        sourceDocs={sourceDocs}
        sourceDocsMap={sourceDocsMap}
        pages={pages}
        annotations={annotations}
        watermark={watermark}
        metadata={metadata}
        magic={magic}
        exportSettings={exportSettings}
        onApplyBatchAnnotations={handleApplyBatchAnnotations}
        onJumpToPage={(pageIdx) => navigateToPage(pageIdx)}
        onSaveBytesToDisk={(bytes, name, mime, ext) => saveThenTell(bytes, name, mime, ext, ext === 'pdf')}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v2.1.0: WYSIWYG PRINT PREVIEW & SYSTEM PRINT STUDIO (CTRL+P) */}
      {printModalOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <PrintPreviewModal
        isOpen={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        sourceDocs={sourceDocs}
        pages={pages}
        annotations={annotations}
        watermark={watermark}
        metadata={metadata}
        magic={magic}
        activePageIndex={activePageIndex}
        onNotify={(msg) => showToast(msg)}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v2.1.0: UNSAVED CHANGES CONFIRMATION GUARD MODAL (CLOSE DIRTY TAB OR WINDOW) */}
      {unsavedPrompt && (
        <DialogOverlay onDismiss={() => setUnsavedPrompt(null)}
          onClick={() => setUnsavedPrompt(null)}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="k-glass-modal w-full max-w-md p-6 space-y-4 border border-amber-400/25 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-4.5 w-4.5 text-amber-300" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-semibold text-white">
                  {leaveString(language, 'unsavedTitle')}
                </h3>
                <p className="text-xs text-[var(--k-muted)] leading-relaxed">
                  {unsavedPrompt.kind === 'close-tab'
                    ? unsavedTabQuestion(language, unsavedPrompt.title)
                    : unsavedQuitQuestion(language, unsavedPrompt.dirtyCount)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setUnsavedPrompt(null)}
                className="k-btn k-btn--ghost py-1.5 px-3 text-xs"
              >
                {t('common.cancel')}
              </button>

              <button
                type="button"
                onClick={() => {
                  const current = unsavedPrompt;
                  setUnsavedPrompt(null);
                  if (current.kind === 'close-tab') {
                    forceCloseTab(current.tabId);
                  } else {
                    if (current.quit) void window.kaonaDesktop?.quitApp?.();
                    else window.kaonaDesktop?.closeWindow();
                  }
                }}
                className="k-btn py-1.5 px-3 text-xs text-rose-300 border-rose-400/25 hover:bg-rose-500/15"
              >
                {leaveString(language, 'discard')}
              </button>

              <button
                type="button"
                disabled={isExporting}
                onClick={async () => {
                  const current = unsavedPrompt;
                  const ok = await handleSaveInPlaceOrPrompt();
                  if (!ok) return;
                  setUnsavedPrompt(null);
                  if (current.kind === 'close-tab') {
                    forceCloseTab(current.tabId);
                  } else {
                    if (current.quit) void window.kaonaDesktop?.quitApp?.();
                    else window.kaonaDesktop?.closeWindow();
                  }
                }}
                className="k-btn k-btn--primary py-1.5 px-3.5 text-xs font-semibold"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{leaveString(language, 'saveClose')}</span>
              </button>
            </div>
          </div>
        </DialogOverlay>
      )}

      {/* v2.2.0: RIGHT-CLICK CONTEXT MENU (PAGE THUMBNAILS & PDF CANVAS) */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            left: Math.max(
              10,
              Math.min(
                contextMenu.x,
                (typeof window !== 'undefined' ? window.innerWidth : 1280) - 252
              )
            ),
            top: Math.max(
              10,
              Math.min(
                contextMenu.y,
                (typeof window !== 'undefined' ? window.innerHeight : 800) - 340
              )
            ),
          }}
          className="fixed z-[92] w-60 k-glass-modal rounded-xl p-1.5 border border-white/15 shadow-2xl text-xs space-y-0.5"
        >
          <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-[var(--k-dim)] border-b border-white/8 mb-0.5">
            {tx`Page`}{' '}{contextMenu.pageIdx + 1}{' '}{tx`sur`}{' '}{pages.length}
          </div>

          {contextMenu.kind === 'canvas' && (
            <>
              <button
                type="button"
                onClick={() => {
                  const nx = contextMenu.normX ?? 0.35;
                  const ny = contextMenu.normY ?? 0.35;
                  const pIdx = contextMenu.pageIdx;
                  setContextMenu(null);
                  placeAnnotationOnActivePage('sticky-note', nx, ny, undefined, pIdx);
                }}
                className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-white/90 hover:bg-white/10 hover:text-white transition"
              >
                <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                <span>{tx`Ajouter une note post-it ici`}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const nx = contextMenu.normX ?? 0.3;
                  const ny = contextMenu.normY ?? 0.35;
                  const pIdx = contextMenu.pageIdx;
                  setContextMenu(null);
                  placeAnnotationOnActivePage('text', nx, ny, undefined, pIdx);
                }}
                className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-white/90 hover:bg-white/10 hover:text-white transition"
              >
                <Type className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                <span>{tx`Ajouter une zone de texte ici`}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const nx = contextMenu.normX ?? 0.32;
                  const ny = contextMenu.normY ?? 0.76;
                  const pIdx = contextMenu.pageIdx;
                  setContextMenu(null);
                  const sig =
                    pendingSignature ||
                    vault.find((v) => v.category === 'signature') ||
                    vault[0];
                  if (sig) {
                    placeAnnotationOnActivePage(
                      sig.category,
                      nx,
                      ny,
                      { imageDataUrl: sig.dataUrl, signatureId: sig.id },
                      pIdx
                    );
                  } else {
                    setActivePageIndex(pIdx);
                    setSigModalCategory('signature');
                    setSigModalOpen(true);
                  }
                }}
                className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-white/90 hover:bg-white/10 hover:text-white transition"
              >
                <PenTool className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                <span>{tx`Apposer ma signature ici`}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const pIdx = contextMenu.pageIdx;
                  setContextMenu(null);
                  setActivePageIndex(pIdx);
                  setActiveTool('edit-pdf-text');
                }}
                className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-white/90 hover:bg-white/10 hover:text-white transition"
              >
                <FilePenLine className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
                <span>{tx`Modifier le texte natif (E)`}</span>
              </button>

              <div className="h-px bg-white/8 my-1" />
            </>
          )}

          <button
            type="button"
            onClick={() => {
              const pIdx = contextMenu.pageIdx;
              setContextMenu(null);
              setActivePageIndex(pIdx);
              setSearchableOcrOpen(true);
            }}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-white/90 hover:bg-white/10 hover:text-white transition"
          >
            <ScanText className="h-3.5 w-3.5 text-[var(--k-accent)] shrink-0" />
            <span>{tx`Rendre cherchable par OCR…`}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const pIdx = contextMenu.pageIdx;
              setContextMenu(null);
              handleRotatePage(pIdx);
            }}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-white/90 hover:bg-white/10 hover:text-white transition"
          >
            <RotateCw className="h-3.5 w-3.5 text-white/70 shrink-0" />
            <span>{tx`Pivoter la page de 90°`}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const pIdx = contextMenu.pageIdx;
              setContextMenu(null);
              handleClonePage(pIdx);
            }}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-white/90 hover:bg-white/10 hover:text-white transition"
          >
            <Copy className="h-3.5 w-3.5 text-white/70 shrink-0" />
            <span>{tx`Dupliquer la page`}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const pIdx = contextMenu.pageIdx;
              setContextMenu(null);
              handleInsertBlankPage(pIdx + 1);
            }}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-white/90 hover:bg-white/10 hover:text-white transition"
          >
            <Plus className="h-3.5 w-3.5 text-white/70 shrink-0" />
            <span>{tx`Insérer une page vierge après`}</span>
          </button>

          {pages.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                setSpreadTwoPageMode((v) => !v);
              }}
              className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-white/90 hover:bg-white/10 hover:text-white transition"
            >
              <Columns2 className="h-3.5 w-3.5 text-white/70 shrink-0" />
              <span>
                {spreadTwoPageMode ? tx`Revenir en Vue 1 Page` : tx`Activer Vue Livre 2 Pages`}
              </span>
            </button>
          )}

          {pages.length > 1 && (
            <>
              <div className="h-px bg-white/8 my-1" />
              <button
                type="button"
                onClick={() => {
                  const pIdx = contextMenu.pageIdx;
                  setContextMenu(null);
                  handleDeletePage(pIdx);
                }}
                className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-rose-300 hover:bg-rose-500/15 transition"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>{tx`Supprimer cette page`}</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Capture effect, then the native scanner result: name, optional OCR, Open / Save to… */}
      {scanFx && (
        <ScanBloomFx
          base64={scanFx.pages[0].base64}
          width={scanFx.pages[0].width}
          height={scanFx.pages[0].height}
          onCovered={() => setScanSession(scanFx)}
          onDone={() => setScanFx(null)}
        />
      )}
      {scanSession && (
        <Suspense fallback={null}>
          <ScanReadyModal
            pages={scanSession.pages}
            truncated={scanSession.truncated}
            onClose={() => setScanSession(null)}
            onOpenPdf={handleOpenScannedPdf}
            onNotify={showToast}
          />
        </Suspense>
      )}

      {/* v2.2.0: MULTI-PAGE SEARCHABLE PDF OCR STUDIO (INVISIBLE ISO 32000-1 3 Tr VECTOR TEXT LAYER) */}
      {searchableOcrOpen && !deskLayout && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <SearchableOcrModal
        isOpen={searchableOcrOpen}
        onClose={() => setSearchableOcrOpen(false)}
        sourceDocs={sourceDocs}
        pages={pages}
        annotations={annotations}
        activePageIndex={activePageIndex}
        scannedPageIndices={scannedPageIndices}
        docTitle={outputTitle}
        onApplySearchableDocs={handleApplySearchableDocs}
        onSaveExtractedMarkdown={(bytes, fileName) => {
          saveBytesToDisk(bytes, fileName, 'text/markdown;charset=utf-8', 'md');
        }}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v2.2.0: INSTANT PASSWORD PROMPT MODAL WHEN OPENING AN ENCRYPTED PDF */}
      {pendingEncryptedPdf && (
        <Suspense fallback={null}>
          <PasswordPromptModal
        key={pendingEncryptedPdfs.length}
        pendingRequest={pendingEncryptedPdf}
        onClose={() => setPendingEncryptedPdfs((prev) => prev.slice(1))}
        onUnlockSubmit={handleUnlockPendingEncryptedPdf}
      />
        </Suspense>
      )}

      {/* v2.3.0: PIN-ABLE SNIPPET CARDS DOCK (SHIFT+S) */}
      <PinnedSnippetsDock
        snippets={pinnedSnippets}
        onJumpToPage={(pageNumber) => navigateToPage(Math.max(0, pageNumber - 1))}
        onRemoveSnippet={(id) =>
          setPinnedSnippets((prev) => prev.filter((s) => s.id !== id))
        }
        onUpdateSnippet={(id, patch) =>
          setPinnedSnippets((prev) =>
            prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
          )
        }
        onClearAll={() => setPinnedSnippets([])}
        onToast={showToast}
      />

      {/* v2.3.0: ANTI-USURPATION OFFICIAL WATERMARK & SUPPORTING DOSSIER STUDIO (<= 2 MB) */}
      {antiUsurpationOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <AntiUsurpationModal
        isOpen={antiUsurpationOpen}
        onClose={() => setAntiUsurpationOpen(false)}
        sourceDocs={sourceDocs}
        pages={pages}
        annotations={annotations}
        docTitle={outputTitle}
        defaultApplicantName={cryptoSeal.signerFullName || ''}
        onOpenGeneratedPdfInWorkspace={(bytes, title) => {
          setAntiUsurpationOpen(false);
          handleOpenGeneratedPdfInNewTab(bytes, title);
        }}
        onSavePdfToDisk={(bytes, fileName) => saveThenTell(bytes, fileName, 'application/pdf', 'pdf')}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v2.3.0: LOCAL ACCOUNTING INVOICE BATCH PARSER, RENAMER & CSV/EXCEL EXPORTER */}
      {invoiceAccountingOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <InvoiceAccountingModal
        isOpen={invoiceAccountingOpen}
        onClose={() => setInvoiceAccountingOpen(false)}
        onSaveBytesToDisk={saveThenTell}
        onOpenInvoiceInWorkspace={(bytes, fileName) => {
          setInvoiceAccountingOpen(false);
          handleOpenGeneratedPdfInNewTab(bytes, fileName);
        }}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* v2.4.2: HARDWARE PHOTO & VIDEO COMPRESSOR (NATIVE iOS AVFOUNDATION/IMAGEIO + WEB) */}
      {mediaCompressorOpen && (
        <AsPage place={deskToolPlace}>
        <Suspense fallback={null}>
          <MediaCompressorModal
        isOpen={mediaCompressorOpen}
        onClose={() => setMediaCompressorOpen(false)}
        onSaveBytesToDisk={async (bytes, fileName, mimeType, ext) => {
          await saveBytesToDisk(bytes, fileName, mimeType, ext);
        }}
        onOpenGeneratedPdfInWorkspace={(bytes, title) => {
          setMediaCompressorOpen(false);
          void handleOpenGeneratedPdfInNewTab(bytes, title);
        }}
        onNotify={showToast}
      />
        </Suspense>
        </AsPage>
      )}

      {/* Phone tools reached from the Tools and Explore tabs */}
      {photoLocationOpen && (
        <Suspense fallback={null}>
          <PhotoLocationSheet onClose={() => setPhotoLocationOpen(false)} showToast={showToast} />
        </Suspense>
      )}
      {fileHashSheet && (
        <Suspense fallback={null}>
          <FileHashSheet
            initial={fileHashSheet.initial}
            onClose={() => setFileHashSheet(null)}
            showToast={showToast}
          />
        </Suspense>
      )}

      {/* v2.3.4: NATIVE MOBILE / iOS & ANDROID 5-TAB READER DOCK + STRUCTURED GRID BOTTOM SHEETS (ZERO HORIZONTAL SWIPING) */}
      {isMobileViewport && pages.length > 0 && !zenMode && (
        <>
          {mobileSheet && (
            <>
              <div
                onClick={() => setMobileSheet(null)}
                className="fixed inset-0 z-30 bg-black/45 md:hidden"
              />
              <div
                style={{
                  bottom: 'calc(max(0.5rem, var(--k-safe-bottom, 0px)) + 3.9rem)',
                }}
                onClick={(e) => e.stopPropagation()}
                className="fixed left-2.5 right-2.5 z-40 k-glass-modal rounded-2xl border border-white/14 shadow-[0_24px_60px_rgba(0,0,0,0.88)] p-3.5 max-h-[60dvh] overflow-y-auto space-y-3 md:hidden"
              >
                {/* Sheet 1: LIRE & AFFICHAGE */}
                {mobileSheet === 'read' && (
                  <>
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-semibold text-white">
                        {tx`Affichage & Lecture`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMobileSheet(null)}
                        className="h-6 w-6 rounded-full bg-white/8 flex items-center justify-center text-white/70"
                      >
                        <XIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Page & Zoom Controls */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex items-center justify-between rounded-xl bg-white/[0.04] border border-white/10 px-2 py-1.5">
                        <button
                          type="button"
                          onClick={() => navigateToPage(activePageIndex - 1)}
                          disabled={activePageIndex === 0}
                          className="p-1 text-white/80 disabled:opacity-25"
                        >
                          <ChevronLeft className="rtl-flip h-4 w-4" />
                        </button>
                        <span className="text-xs font-mono font-semibold text-white">
                          {activePageIndex + 1} / {pages.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => navigateToPage(activePageIndex + 1)}
                          disabled={activePageIndex >= pages.length - 1}
                          className="p-1 text-white/80 disabled:opacity-25"
                        >
                          <ChevronRight className="rtl-flip h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between rounded-xl bg-white/[0.04] border border-white/10 px-2 py-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setZoom((z) => Math.max(0.25, +(z - 0.12).toFixed(2)))
                          }
                          className="p-1 text-white/80"
                        >
                          <ZoomOut className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => fitPageToViewport(false)}
                          className="text-[11px] font-mono font-semibold text-[var(--k-accent)] px-1"
                        >
                          {tx`Ajuster (`}{Math.round(zoom * 100)}%)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setZoom((z) => Math.min(3.0, +(z + 0.12).toFixed(2)))
                          }
                          className="p-1 text-white/80"
                        >
                          <ZoomIn className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Reading Layout */}
                    {pages.length > 1 && (
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--k-dim)] mb-1.5">
                          {tx`Mode de défilement`}
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSpreadTwoPageMode(false);
                              setContinuousScrollMode(true);
                            }}
                            className={`rounded-xl py-2 px-2 text-[11px] font-medium border transition ${
                              continuousScrollMode && !spreadTwoPageMode
                                ? 'bg-[rgba(var(--k-accent-rgb),0.16)] border-[var(--k-accent)]/50 text-white'
                                : 'bg-white/[0.03] border-white/8 text-[var(--k-muted)]'
                            }`}
                          >
                            {tx`Continu`}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSpreadTwoPageMode(false);
                              setContinuousScrollMode(false);
                            }}
                            className={`rounded-xl py-2 px-2 text-[11px] font-medium border transition ${
                              !continuousScrollMode && !spreadTwoPageMode
                                ? 'bg-[rgba(var(--k-accent-rgb),0.16)] border-[var(--k-accent)]/50 text-white'
                                : 'bg-white/[0.03] border-white/8 text-[var(--k-muted)]'
                            }`}
                          >
                            {tx`Page par page`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSpreadTwoPageMode((v) => !v)}
                            className={`rounded-xl py-2 px-2 text-[11px] font-medium border transition ${
                              spreadTwoPageMode
                                ? 'bg-[rgba(var(--k-accent-rgb),0.16)] border-[var(--k-accent)]/50 text-white'
                                : 'bg-white/[0.03] border-white/8 text-[var(--k-muted)]'
                            }`}
                          >
                            {tx`Double page`}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Paper Comfort Themes */}
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--k-dim)] mb-1.5">
                        {t('tint.title')}
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: 'normal', label: t('tint.light'), bg: '#ffffff' },
                            { id: 'claude-warm', label: t('tint.ivory'), bg: '#f7f2e7' },
                            { id: 'dark-paper', label: t('tint.dark'), bg: '#181a20' },
                            { id: 'oled-black', label: 'OLED', bg: '#000000' },
                          ] as const
                        ).map((pt) => (
                          <button
                            key={pt.id}
                            type="button"
                            onClick={() => handleSelectVisualTheme(pt.id)}
                            className={`rounded-xl py-2 px-1.5 text-[11px] font-medium border flex flex-col items-center gap-1 transition ${
                              readingComfortMode === pt.id
                                ? 'bg-[rgba(var(--k-accent-rgb),0.16)] border-[var(--k-accent)]/50 text-white'
                                : 'bg-white/[0.03] border-white/8 text-[var(--k-muted)]'
                            }`}
                          >
                            <span
                              style={{ backgroundColor: pt.bg }}
                              className="h-3.5 w-3.5 rounded-full border border-white/30"
                            />
                            <span>{pt.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Zen & Voice */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setZenMode(true);
                        }}
                        className="k-btn py-2 justify-center text-xs"
                      >
                        <Maximize2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                        <span>{tx`Plein écran Zen`}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setVoiceReaderOpen((v) => !v);
                        }}
                        className="k-btn py-2 justify-center text-xs"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                        <span>{tx`Lecture vocale`}</span>
                      </button>
                    </div>
                  </>
                )}

                {/* Sheet 2: ANNOTER */}
                {mobileSheet === 'annotate' && (
                  <>
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-semibold text-white">
                        {tx`Annoter & Relire`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleUndo}
                          disabled={undoStack.length === 0}
                          className="k-btn k-btn--icon py-1 px-2 text-[11px]"
                        >
                          <Undo2 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={handleRedo}
                          disabled={redoStack.length === 0}
                          className="k-btn k-btn--icon py-1 px-2 text-[11px]"
                        >
                          <Redo2 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setMobileSheet(null)}
                          className="h-6 w-6 rounded-full bg-white/8 flex items-center justify-center text-white/70"
                        >
                          <XIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { tool: 'highlight', label: tx`Surligner`, icon: Highlighter },
                          { tool: 'freehand', label: tx`Stylo`, icon: Pencil },
                          { tool: 'sticky-note', label: 'Note', icon: MessageSquare },
                          { tool: 'underline', label: tx`Souligner`, icon: UnderlineIcon },
                          { tool: 'strikethrough', label: tx`Barrer`, icon: Strikethrough },
                          { tool: 'callout', label: tx`Encadré`, icon: MessageSquarePlus },
                          { tool: 'arrow', label: tx`Flèche`, icon: MoveUpRight },
                          { tool: 'rectangle', label: 'Rectangle', icon: SquareIcon },
                          { tool: 'translate', label: tx`Traduire`, icon: Languages },
                        ] as const
                      ).map((item) => {
                        const Icon = item.icon;
                        const active = activeTool === item.tool;
                        return (
                          <button
                            key={item.tool}
                            type="button"
                            onClick={() => {
                              setToolbarCategory('annotate');
                              setActiveTool(active ? 'select' : item.tool);
                              setMobileSheet(null);
                            }}
                            className={`rounded-xl p-2.5 flex flex-col items-center gap-1.5 border text-[11px] font-medium transition ${
                              active
                                ? 'bg-[rgba(var(--k-accent-rgb),0.18)] border-[var(--k-accent)] text-white'
                                : 'bg-white/[0.03] border-white/10 text-white/85 active:bg-white/10'
                            }`}
                          >
                            <Icon className="h-4 w-4 text-[var(--k-accent)]" />
                            <span className="truncate max-w-full">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {/* Sheet 3: SIGNER & REMPLIR */}
                {mobileSheet === 'sign' && (
                  <>
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-semibold text-white">
                        {tx`Signer & Remplir`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMobileSheet(null)}
                        className="h-6 w-6 rounded-full bg-white/8 flex items-center justify-center text-white/70"
                      >
                        <XIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          const sig =
                            vault.find((v) => v.category === 'signature') || vault[0];
                          if (sig) {
                            setPendingSignature(sig);
                            setActiveTool('signature');
                          } else {
                            setSigModalCategory('signature');
                            setSigModalOpen(true);
                          }
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-[var(--k-accent)]/45 bg-[rgba(var(--k-accent-rgb),0.14)] text-[11px] font-semibold text-white"
                      >
                        <PenTool className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('mode.sign')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setSigModalCategory('signature');
                          setSigModalOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Plus className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sign.vault')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setAutoParapheurOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Stamp className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sign.initials')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setActiveTool('date');
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Calendar className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sign.date')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setActiveTool('checkmark');
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Check className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sign.check')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setActiveTool('text');
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Type className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sign.text')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setUtilityTab('stamps');
                          setUtilitiesOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Stamp className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sign.stamp')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setEnterpriseTab('crypto-seal');
                          setEnterpriseModalOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <BadgeCheck className="h-4 w-4 text-emerald-400" />
                        <span className="truncate max-w-full">{t('sign.certificate')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setAntiUsurpationOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <ShieldAlert className="h-4 w-4 text-amber-400" />
                        <span className="truncate max-w-full">{t('sign.idWatermark')}</span>
                      </button>
                    </div>
                  </>
                )}

                {/* Sheet 4: OUTILS, ÉDITION & STUDIOS PRO */}
                {mobileSheet === 'tools' && (
                  <>
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-semibold text-white">
                        {t('sheet.toolsTitle')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMobileSheet(null)}
                        className="h-6 w-6 rounded-full bg-white/8 flex items-center justify-center text-white/70"
                      >
                        <XIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {documentScannerUsable && (
                        <button
                          type="button"
                          onClick={handleScanDocument}
                          className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-[var(--k-accent)]/40 bg-[rgba(var(--k-accent-rgb),0.1)] text-[11px] font-medium text-white/90"
                        >
                          <ScanLine className="h-4 w-4 text-[var(--k-accent)]" />
                          <span className="truncate max-w-full">{t('scan.buttonShort')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setSearchableOcrOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <ScanText className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">OCR PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setActiveTool('edit-pdf-text');
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <FilePenLine className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sheet.editText')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setActiveTool('magic-eraser');
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Eraser className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sheet.eraser')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setAutoRedactOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Shield className="h-4 w-4 text-rose-400" />
                        <span className="truncate max-w-full">{t('sheet.autoGdpr')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setActiveTool('crop');
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Crop className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sheet.crop')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setOrganizerOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <LayoutGrid className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sheet.organize')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setOfficeExportOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <FileOutput className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sheet.toWord')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setAiAuditOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Cpu className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sheet.aiAudit')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setMediaCompressorOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/85"
                      >
                        <Minimize2 className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sheet.photoVideo')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileSheet(null);
                          setSettingsInitialSection('export');
                          setSettingsModalOpen(true);
                        }}
                        className="rounded-xl p-2.5 flex flex-col items-center gap-1.5 border border-[var(--k-accent)]/45 bg-[rgba(var(--k-accent-rgb),0.14)] text-[11px] font-semibold text-white"
                      >
                        <Download className="h-4 w-4 text-[var(--k-accent)]" />
                        <span className="truncate max-w-full">{t('sheet.export')}</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}

          <nav
            style={{
              bottom: 'max(0.5rem, var(--k-safe-bottom, 0px))',
            }}
            className="fixed left-2.5 right-2.5 z-40 k-glass-modal rounded-2xl border border-white/14 shadow-[0_16px_44px_rgba(0,0,0,0.85)] p-1 grid grid-cols-5 gap-1 text-[10.5px] md:hidden"
          >
            <button
              type="button"
              onClick={() =>
                setMobileSheet((prev) => (prev === 'read' ? null : 'read'))
              }
              className={`flex flex-col items-center gap-0.5 py-1.5 rounded-xl transition ${
                mobileSheet === 'read'
                  ? 'bg-[rgba(var(--k-accent-rgb),0.18)] text-[var(--k-accent)] font-semibold'
                  : 'text-white/80 active:bg-white/10'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              <span>{t('mode.read')}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setMobileSheet((prev) =>
                  prev === 'annotate' ? null : 'annotate'
                )
              }
              className={`flex flex-col items-center gap-0.5 py-1.5 rounded-xl transition ${
                mobileSheet === 'annotate'
                  ? 'bg-[rgba(var(--k-accent-rgb),0.18)] text-[var(--k-accent)] font-semibold'
                  : 'text-white/80 active:bg-white/10'
              }`}
            >
              <Highlighter className="h-4 w-4" />
              <span>{t('mode.annotate')}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setMobileSheet((prev) => (prev === 'sign' ? null : 'sign'))
              }
              className={`flex flex-col items-center gap-0.5 py-1.5 rounded-xl transition ${
                mobileSheet === 'sign' || activeTool === 'signature'
                  ? 'bg-[rgba(var(--k-accent-rgb),0.18)] text-[var(--k-accent)] font-semibold'
                  : 'text-white/80 active:bg-white/10'
              }`}
            >
              <PenTool className="h-4 w-4" />
              <span>{t('mode.sign')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileSheet(null);
                setLeftSidebarCollapsed((v) => !v);
              }}
              className={`flex flex-col items-center gap-0.5 py-1.5 rounded-xl transition ${
                !leftSidebarCollapsed
                  ? 'bg-[rgba(var(--k-accent-rgb),0.18)] text-[var(--k-accent)] font-semibold'
                  : 'text-white/80 active:bg-white/10'
              }`}
            >
              <Layers className="h-4 w-4" />
              <span>
                {activePageIndex + 1}/{pages.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setMobileSheet((prev) => (prev === 'tools' ? null : 'tools'))
              }
              className={`flex flex-col items-center gap-0.5 py-1.5 rounded-xl transition ${
                mobileSheet === 'tools'
                  ? 'bg-[rgba(var(--k-accent-rgb),0.18)] text-[var(--k-accent)] font-semibold'
                  : 'text-white/80 active:bg-white/10'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
              <span>{t('mode.tools')}</span>
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
