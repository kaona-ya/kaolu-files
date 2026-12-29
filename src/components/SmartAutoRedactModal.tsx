import { BRAND_SLUG } from '../config/brand.ts';
import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Shield,
  Search,
  Eye,
  EyeOff,
  CheckSquare,
  Square,
  Download,
  Lock,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import type {
  DocumentMetadata,
  ExportSettings,
  LoadedSourceDoc,
  MagicEnhancementConfig,
  PageAnnotation,
  PageDescriptor,
  WatermarkConfig,
} from '../types/pdf';
import {
  type AutoRedactCandidate,
  type AutoRedactCategory,
  type RedactVisualStyle,
  AUTO_REDACT_CATEGORIES,
  buildRedactionAnnotations,
  compileDestructivelyRedactedPdfBytes,
  withNewRedactions,
  scanWorkspaceForAutoRedaction,
} from '../utils/smartAutoRedactEngine';
import { formatBytes } from '../utils/pdfEngine';
import { useI18n } from '../i18n/I18nContext';
import { refusalText } from '../utils/failureText';
import { visibleElsewhereNotice } from '../i18n/safetyStrings';
import { safeRedactionReport } from '../utils/redactionReport';
import { KaonaSelect } from './KaonaSelect';
import { tx } from '../i18n/phrases';
import { plainFact } from '../i18n/plainFactStrings';
import { DialogOverlay } from './DialogOverlay';

interface SmartAutoRedactModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceDocs: LoadedSourceDoc[];
  sourceDocsMap: Map<string, LoadedSourceDoc>;
  pages: PageDescriptor[];
  annotations: PageAnnotation[];
  watermark: WatermarkConfig;
  metadata: DocumentMetadata;
  magic?: MagicEnhancementConfig;
  /** La protection par mot de passe choisie pour les exports PDF. */
  exportSettings: ExportSettings;
  onApplyBatchAnnotations: (byPage: Record<string, PageAnnotation[]>) => void;
  onJumpToPage: (pageIndex: number) => void;
  /** False when nothing was written: no success to announce. */
  onSaveBytesToDisk: (
    bytes: Uint8Array,
    suggestedName: string,
    mimeType: string,
    ext: string
  ) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

export const SmartAutoRedactModal: React.FC<SmartAutoRedactModalProps> = ({
  isOpen,
  onClose,
  sourceDocs,
  sourceDocsMap,
  pages,
  annotations,
  watermark,
  metadata,
  magic,
  exportSettings,
  onApplyBatchAnnotations,
  onJumpToPage,
  onSaveBytesToDisk,
  onNotify,
}) => {
  const { language } = useI18n();
  const [candidates, setCandidates] = useState<AutoRedactCandidate[]>([]);
  const [unreadablePages, setUnreadablePages] = useState<number[]>([]);
  const [scanFailed, setScanFailed] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [customTermsRaw, setCustomTermsRaw] = useState<string>('');
  const [revealClearText, setRevealClearText] = useState<boolean>(false);
  const [visualStyle, setVisualStyle] = useState<RedactVisualStyle>('solid-black');
  const [flattenAllPages, setFlattenAllPages] = useState<boolean>(false);
  const [isExportingHard, setIsExportingHard] = useState<boolean>(false);
  const [filterCat, setFilterCat] = useState<AutoRedactCategory | 'all'>('all');

  const runScan = async (termsOverride?: string) => {
    if (pages.length === 0) return;
    setIsScanning(true);
    try {
      const found = await scanWorkspaceForAutoRedaction({
        pages,
        sourceDocsMap,
        customTermsRaw: termsOverride ?? customTermsRaw,
      });
      setCandidates(found.candidates);
      setUnreadablePages(found.unreadablePages);
      setScanFailed(false);
    } catch (err) {
      setCandidates([]);
      setUnreadablePages([]);
      setScanFailed(true);
      console.error('Auto-redact scan error:', err);
    } finally {
      setIsScanning(false);
    }
  };

  useEffect(() => {
    if (isOpen && pages.length > 0) {
      runScan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, pages.length]);

  const countsByCategory = useMemo(() => {
    const counts: Record<string, { total: number; selected: number }> = {};
    for (const c of AUTO_REDACT_CATEGORIES) {
      counts[c.id] = { total: 0, selected: 0 };
    }
    for (const item of candidates) {
      if (!counts[item.category]) counts[item.category] = { total: 0, selected: 0 };
      counts[item.category].total += 1;
      if (item.selected) counts[item.category].selected += 1;
    }
    return counts;
  }, [candidates]);

  const visibleCandidates = useMemo(() => {
    if (filterCat === 'all') return candidates;
    return candidates.filter((c) => c.category === filterCat);
  }, [candidates, filterCat]);

  const selectedCandidates = useMemo(
    () => candidates.filter((c) => c.selected),
    [candidates]
  );

  if (!isOpen) return null;

  const toggleCategorySelection = (catId: AutoRedactCategory) => {
    const stat = countsByCategory[catId];
    if (!stat || stat.total === 0) return;
    const targetState = stat.selected < stat.total;
    setCandidates((prev) =>
      prev.map((c) => (c.category === catId ? { ...c, selected: targetState } : c))
    );
  };

  const handleApplyToWorkspace = () => {
    if (selectedCandidates.length === 0) return;
    const byPage = buildRedactionAnnotations(selectedCandidates, visualStyle);
    onApplyBatchAnnotations(byPage);
    onNotify(
      tx`${selectedCandidates.length} zone(s) sensible(s) caviardée(s) sur le document (annulable via Ctrl+Z)`
    );
    onClose();
  };

  const handleExportHardRedactedPdf = async () => {
    if (selectedCandidates.length === 0 && !annotations.some((a) => a.type === 'redact')) {
      return;
    }
    setIsExportingHard(true);
    try {
      const byPage = buildRedactionAnnotations(selectedCandidates, visualStyle);
      const safeBytes = await compileDestructivelyRedactedPdfBytes({
        sourceDocs,
        pages,
        existingAnnotations: annotations,
        newRedactionsByPage: byPage,
        watermark,
        metadata,
        magic,
        flattenAllPages,
        password: exportSettings,
      });

      const baseName =
        (metadata.title || `document-${BRAND_SLUG}`)
          .replace(/[^a-zA-Z0-9_\u00C0-\u017F-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'document';

      const report = await safeRedactionReport({ sourceDocs, pages, annotations: withNewRedactions(annotations, byPage) });
      const notice = visibleElsewhereNotice(language, report.visibleElsewhere);
      if (notice) onNotify(notice);
      const saved = await onSaveBytesToDisk(
        safeBytes,
        report.fileName(`${baseName}-caviarde-rgpd.pdf`),
        'application/pdf',
        'pdf'
      );
      if (!saved) return;
      onNotify(
        tx`PDF définitivement caviardé & purgé exporté (${formatBytes(safeBytes.byteLength)}) !${notice && ` ${notice}`}`
      );
    } catch (err) {
      console.error('Hard redaction export failed:', err);
      onNotify(refusalText(err, language) ?? tx`Erreur lors de l’export du PDF définitivement caviardé`);
    } finally {
      setIsExportingHard(false);
    }
  };

  return (
    <DialogOverlay onDismiss={onClose} unsaved={isExportingHard}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="k-glass-modal w-full max-w-4xl rounded-2xl border border-white/12 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 shrink-0 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-300">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                {tx`Trouver et caviarder les données personnelles`}
                <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {tx`100 % Hors-Ligne`}
                </span>
              </h2>
              <p className="text-xs text-white/55">
                {tx`Détection au sous-mot près sur les`}{' '}{pages.length}{' '}{tx`page(s) : e-mails, téléphones, IBAN, NIR/SIRET, montants, noms et mots-clés personnalisés`}
              </p>
            </div>
          </div>

          <button data-dialog-close aria-label={tx`Fermer`}
            type="button"
            onClick={onClose}
            className="k-btn k-btn--icon p-1.5 rounded-lg text-white/60 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {/* Custom Keywords / Regex Search Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-white/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={tx`Mots-clés, noms propres ou /regex/ à caviarder en plus (séparés par des virgules)…`}
                value={customTermsRaw}
                onChange={(e) => setCustomTermsRaw(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') runScan(customTermsRaw);
                }}
                className="k-input k-input--icon w-full pr-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              disabled={isScanning}
              onClick={() => runScan(customTermsRaw)}
              className="k-btn py-2 px-3.5 text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              {tx`Analyser (`}{pages.length} p.)
            </button>
          </div>

          <div className="space-y-1 text-xs text-white/70">
            <p>{plainFact(language, 'redactHelp')}</p>
            {!isScanning && scanFailed && (
              <p role="alert" className="text-amber-200">{plainFact(language, 'redactScanFailed')}</p>
            )}
            {!isScanning && unreadablePages.length > 0 && (
              <p role="alert" className="text-amber-200">
                {plainFact(language, 'redactNoText', { pages: unreadablePages.join(', ') })}
              </p>
            )}
          </div>

          {/* Category Toggle Pills */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                {tx`Catégories détectées (cliquez pour cocher/décocher un groupe)`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFilterCat('all')}
                  className={`text-[11px] ${
                    filterCat === 'all'
                      ? 'text-[var(--k-accent)] font-semibold'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  {tx`Voir tout (`}{candidates.length})
                </button>
                <span className="text-white/20">•</span>
                <button
                  type="button"
                  onClick={() => setRevealClearText((v) => !v)}
                  className="text-[11px] text-white/70 hover:text-white flex items-center gap-1"
                >
                  {revealClearText ? (
                    <>
                      <EyeOff className="h-3 w-3" />{' '}{tx`Masquer les valeurs`}
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3" />{' '}{tx`Afficher en clair`}
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {AUTO_REDACT_CATEGORIES.map((cat) => {
                const stat = countsByCategory[cat.id] || { total: 0, selected: 0 };
                const activeSome = stat.selected > 0;
                return (
                  <div
                    key={cat.id}
                    className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 transition ${
                      activeSome
                        ? 'border-rose-400/45 bg-rose-500/10'
                        : 'border-white/10 bg-white/[0.02]'
                    } ${stat.total === 0 ? 'opacity-50' : ''}`}
                  >
                    <button
                      type="button"
                      disabled={stat.total === 0}
                      onClick={() => toggleCategorySelection(cat.id)}
                      className="flex items-center gap-2 text-start min-w-0 flex-1"
                    >
                      {activeSome ? (
                        <CheckSquare className="h-3.5 w-3.5 text-rose-300 shrink-0" />
                      ) : (
                        <Square className="h-3.5 w-3.5 text-white/40 shrink-0" />
                      )}
                      <span className="text-xs font-medium text-white leading-tight">
                        {cat.label}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setFilterCat((prev) => (prev === cat.id ? 'all' : cat.id))
                      }
                      title={tx`Filtrer l’affichage sur cette catégorie`}
                      className="rounded-md bg-black/35 px-1.5 py-0.5 text-[10.5px] font-mono text-white/80 hover:text-[var(--k-accent)] shrink-0"
                    >
                      {stat.selected}/{stat.total}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Detected Occurrences List */}
          <div className="rounded-xl border border-white/10 bg-black/25 overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/8 bg-white/[0.02]">
              <span className="text-xs font-semibold text-white/80">
                {plainFact(language, 'redactSelected', { selected: String(selectedCandidates.length), total: String(candidates.length) })}
              </span>
              <div className="flex items-center gap-2.5 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    setCandidates((prev) => prev.map((c) => ({ ...c, selected: true })))
                  }
                  className="text-[var(--k-accent)] hover:underline"
                >
                  {tx`Tout cocher`}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCandidates((prev) => prev.map((c) => ({ ...c, selected: false })))
                  }
                  className="text-white/55 hover:text-white"
                >
                  {tx`Tout décocher`}
                </button>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-white/6">
              {isScanning ? (
                <div className="py-10 text-center text-xs text-white/60">
                  {tx`Analyse locale des`}{' '}{pages.length}{' '}{tx`page(s) en cours…`}
                </div>
              ) : visibleCandidates.length === 0 ? (
                <div className="py-10 text-center text-xs text-white/50">
                  {scanFailed || unreadablePages.length === pages.length
                    ? '—'
                    : plainFact(language, 'redactNoneFound')}
                </div>
              ) : (
                visibleCandidates.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2 hover:bg-white/[0.03] transition"
                  >
                    <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCandidates((prev) =>
                            prev.map((c) =>
                              c.id === item.id || (item.splitId && c.splitId === item.splitId) ? { ...c, selected: checked } : c
                            )
                          );
                        }}
                        className="h-3.5 w-3.5 accent-rose-500 shrink-0"
                      />
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white/80 shrink-0">
                        {item.categoryLabel}
                      </span>
                      <span className="text-xs font-mono font-semibold text-rose-200 truncate">
                        <bdi>{revealClearText ? item.matchedText : item.maskedPreview}</bdi>
                      </span>
                      {revealClearText && (
                        <span className="text-[11px] text-white/45 truncate hidden sm:inline">
                          « <bdi>{item.contextSnippet}</bdi> »
                        </span>
                      )}
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        onJumpToPage(item.pageNumber - 1);
                      }}
                      className="text-[11px] font-mono text-[var(--k-accent)] hover:underline flex items-center gap-1 shrink-0"
                      title={tx`Aller à cette page en arrière-plan`}
                    >
                      <span>p.{item.pageNumber}</span>
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Style & Anti-Extraction Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-white/55 mb-1">
                {tx`Apparence des blocs de caviardage`}
              </label>
              <KaonaSelect
                value={visualStyle}
                onChange={(e) => setVisualStyle(e.target.value as RedactVisualStyle)}
                className="k-input w-full py-1.5 px-2.5 text-xs"
              >
                <option value="solid-black">{tx`Noir Caviardage Opaque (Standard)`}</option>
                <option value="label-confidential">
                  {tx`Noir + mention [CONFIDENTIEL]`}
                </option>
                <option value="label-rgpd">{tx`Noir + mention [RGPD]`}</option>
                <option value="clean-whiteout">{tx`Masquage Blanc Propre`}</option>
              </KaonaSelect>
            </div>

            <div className="flex flex-col justify-center">
              <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-white/85 mt-2 sm:mt-4">
                <input
                  type="checkbox"
                  checked={flattenAllPages}
                  onChange={(e) => setFlattenAllPages(e.target.checked)}
                  className="h-3.5 w-3.5 accent-rose-500"
                />
                <Lock className="h-3.5 w-3.5 text-rose-300 shrink-0" />
                <span>{tx`Aplatir 100 % des pages à l’export sécurisé`}</span>
              </label>
              <p className="text-[10.5px] text-white/45 mt-1 pl-5">
                {plainFact(language, 'redactPagesAsImages')}
              </p>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isExportingHard}
              onClick={onClose}
              className="k-btn py-2 px-3.5 text-xs"
            >
              {tx`Annuler`}
            </button>

            <button
              type="button"
              disabled={selectedCandidates.length === 0 || isExportingHard}
              onClick={handleApplyToWorkspace}
              className="k-btn py-2.5 px-4 text-xs font-semibold flex items-center gap-1.5"
            >
              <Shield className="h-3.5 w-3.5 text-rose-300" />
              {tx`Poser ${selectedCandidates.length} caviardage(s) sur le PDF (Ctrl+Z)`}
            </button>

            <button
              type="button"
              disabled={
                (selectedCandidates.length === 0 &&
                  !annotations.some((a) => a.type === 'redact')) ||
                isExportingHard
              }
              onClick={handleExportHardRedactedPdf}
              className="k-btn k-btn--primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
            >
              <Download className="h-4 w-4" />
              {isExportingHard
                ? tx`Destruction du flux texte & purge…`
                : tx`Exporter PDF Définitivement Caviardé`}
            </button>
          </div>
        </div>
      </div>
    </DialogOverlay>
  );
};
