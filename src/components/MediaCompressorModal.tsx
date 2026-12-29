import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import {
  X,
  Image as ImageIcon,
  Film,
  Sparkles,
  Download,
  Share2,
  Trash2,
  Check,
  Loader2,
  FolderOpen,
  FilePlus2,
  ShieldCheck,
  ArrowDownToLine,
  Eye,
  Minimize2,
  FileText,
  Music,
  Ban,
} from 'lucide-react';
import {
  cleanupIosMediaCache,
  compressMediaQueueItem,
  estimateNativeMediaBytes,
  DEFAULT_MEDIA_COMPRESSOR_SETTINGS,
  formatDurationLabel,
  hasNativeIosMediaCompressor,
  inspectWebMediaFile,
  nativeMediaPlatform,
  pickIosCameraRollMedia,
  pickIosFilesMedia,
  readCompressedQueueItemBytes,
  saveIosCompressedToPhotos,
  shareIosCompressedFiles,
  subscribeNativeCompressionProgress,
  type MediaCompressorSettings,
  type MediaQueueItem,
  type PickedNativeMediaItem,
} from '../utils/mediaCompressor';
import { formatBytes } from '../utils/pdfEngine';
import {
  extractPastedFiles,
  isAbortError,
  parseTargetMb,
  TARGET_MB_PRESETS,
} from '../utils/targetSize';
import { estimateCompressedSize, type EstimatePlatform, type SizeEstimate } from '../utils/compressEstimate';
import { useI18n } from '../i18n/I18nContext';
import { mobileString, type MobileStringKey } from '../i18n/mobileStrings';
import { confirmWork, playKaonaSound, type KaonaConfirmInstance } from '../utils/kaonaKit';
import { tx } from '../i18n/phrases';
import { DialogOverlay } from './DialogOverlay';

interface MediaCompressorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveBytesToDisk: (
    bytes: Uint8Array,
    fileName: string,
    mimeType: string,
    ext: string
  ) => Promise<void>;
  onOpenGeneratedPdfInWorkspace: (bytes: Uint8Array, title: string) => void;
  onNotify: (msg: string) => void;
  /** Rendered as the phone's Compress tab: no overlay, no close button. */
  embedded?: boolean;
}

/** One setting: its name on the left, the control on the right (or under it when wide). */
const SettingRow: React.FC<{ label: string; stacked?: boolean; children: React.ReactNode }> = ({
  label,
  stacked,
  children,
}) => (
  <div className={stacked ? 'space-y-1.5' : 'flex items-center justify-between gap-3 min-h-[34px]'}>
    <span className="block text-[12px] text-[var(--k-muted)] shrink-0">{label}</span>
    {stacked ? children : <div className="min-w-0 flex justify-end">{children}</div>}
  </div>
);

export const MediaCompressorModal: React.FC<MediaCompressorModalProps> = ({
  isOpen,
  onClose,
  onSaveBytesToDisk,
  onOpenGeneratedPdfInWorkspace,
  onNotify,
  embedded = false,
}) => {
  const { t, language } = useI18n();
  const m = useCallback((key: MobileStringKey) => mobileString(language, key), [language]);
  // Native compressor on iPhone (AVFoundation) or Android (MediaCodec); the name predates Android
  const isNativeIos = useMemo(() => hasNativeIosMediaCompressor(), []);
  const isAndroid = useMemo(() => nativeMediaPlatform() === 'android', []);

  const [settings, setSettings] = useState<MediaCompressorSettings>(() => ({
    ...DEFAULT_MEDIA_COMPRESSOR_SETTINGS,
  }));
  const [queue, setQueue] = useState<MediaQueueItem[]>([]);
  const [isPicking, setIsPicking] = useState<boolean>(false);
  const [isCompressingBatch, setIsCompressingBatch] = useState<boolean>(false);
  // Kit 1.2.0 confirm on "Compress all": filled as the queue items finish
  const compressConfirmRef = useRef<KaonaConfirmInstance | null>(null);
  useEffect(() => {
    const c = compressConfirmRef.current;
    if (!c || queue.length === 0) return;
    const finished = queue.filter((q) => q.status === 'done' || q.status === 'error').length;
    c.progress(finished / queue.length);
  }, [queue]);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  // Max-size field text (free typing); the parsed value lives in settings.targetMaxMb
  const [targetText, setTargetText] = useState<string>('');
  // Aborts the running batch: the current item is dropped cleanly, the next ones are not started
  const abortRef = useRef<AbortController | null>(null);
  const [isBuildingPdf, setIsBuildingPdf] = useState<boolean>(false);
  const [previewItem, setPreviewItem] = useState<{
    title: string;
    kind: 'image' | 'video' | 'pdf' | 'audio';
    url: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // PDFs on the phone: the web engine compresses them (it can aim at a size)
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  // Subscribe to real-time hardware AVAssetExportSession / ImageIO progress events on iOS
  useEffect(() => {
    if (!isOpen || !isNativeIos) return;
    let unsub: (() => void) | null = null;
    void subscribeNativeCompressionProgress((itemId, progress) => {
      setQueue((prev) =>
        prev.map((it) =>
          it.id === itemId && it.status === 'compressing' ? { ...it, progress } : it
        )
      );
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      unsub?.();
    };
  }, [isOpen, isNativeIos]);

  const appendNativeItems = useCallback((items: PickedNativeMediaItem[]) => {
    if (!items || items.length === 0) return;
    const mapped: MediaQueueItem[] = items.map((p) => ({
      id: p.id,
      fileName: p.fileName,
      kind: p.kind,
      originalBytes: p.originalBytes,
      width: p.width,
      height: p.height,
      durationSec: p.durationSec,
      thumbnailDataUrl: p.thumbnailDataUrl || undefined,
      nativeLocalPath: p.localPath,
      status: 'pending',
      progress: 0,
    }));
    setQueue((prev) => [...prev, ...mapped]);
  }, []);

  const handlePickFromIosCameraRoll = async (filter: 'all' | 'images' | 'videos' = 'all') => {
    if (isPicking) return;
    setIsPicking(true);
    try {
      const picked = await pickIosCameraRollMedia(filter);
      appendNativeItems(picked);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : tx`Impossible d’ouvrir la photothèque.`
      );
    } finally {
      setIsPicking(false);
    }
  };

  const handlePickFromIosFiles = async (filter: 'all' | 'audio' = 'all') => {
    if (isPicking) return;
    setIsPicking(true);
    try {
      const picked = await pickIosFilesMedia(filter);
      appendNativeItems(picked);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : tx`Impossible d’ouvrir Fichiers.`);
    } finally {
      setIsPicking(false);
    }
  };

  const handleAddWebFiles = useCallback(async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList || []).filter(
      (f) =>
        f.type === 'application/pdf' ||
        f.type.startsWith('image/') ||
        f.type.startsWith('video/') ||
        /\.(pdf|jpe?g|png|webp|heic|heif|bmp|mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(f.name)
    );
    if (arr.length === 0) return;
    playKaonaSound('drop');
    setIsPicking(true);
    try {
      const inspected = await Promise.all(arr.map((f) => inspectWebMediaFile(f)));
      setQueue((prev) => [...prev, ...inspected]);
    } finally {
      setIsPicking(false);
    }
  }, []);

  // Ctrl+V / Cmd+V adds the copied files or screenshots to the queue (same filter as a drop)
  useEffect(() => {
    if (!isOpen || isNativeIos) return;
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      const { files, skipped } = extractPastedFiles(e.clipboardData);
      if (files.length === 0) return;
      e.preventDefault();
      void handleAddWebFiles(files);
      if (skipped > 0) onNotify(t('mediaComp.pasteSkipped'));
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [isOpen, isNativeIos, handleAddWebFiles, onNotify, t]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const handleCancelBatch = () => {
    playKaonaSound('cancel');
    abortRef.current?.abort();
  };

  const handleCompressAll = async () => {
    if (isCompressingBatch) return;
    const targets = queue.filter((q) => q.status === 'pending' || q.status === 'error');
    const itemsToProcess = targets.length > 0 ? targets : queue;
    if (itemsToProcess.length === 0) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setIsCompressingBatch(true);
    let wasCanceled = false;
    try {
      for (const item of itemsToProcess) {
        if (controller.signal.aborted) {
          wasCanceled = true;
          break;
        }
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: 'compressing', progress: 5, errorMessage: undefined }
              : q
          )
        );
        try {
          const patch = await compressMediaQueueItem(item, settings, (pct) => {
            setQueue((prev) =>
              prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q))
            );
          }, controller.signal);
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    ...patch,
                    status: 'done',
                    progress: 100,
                    savedToPhotos: false,
                  }
                : q
            )
          );
        } catch (err) {
          if (isAbortError(err) || controller.signal.aborted) {
            // Canceled: the item goes back to the queue, nothing partial is kept
            wasCanceled = true;
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id ? { ...q, status: 'pending', progress: 0, errorMessage: undefined } : q
              )
            );
            break;
          }
          playKaonaSound('error');
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: 'error',
                    progress: 0,
                    errorMessage:
                      err instanceof Error ? err.message : tx`Erreur de compression`,
                  }
                : q
            )
          );
        }
      }
      if (wasCanceled) {
        onNotify(t('mediaComp.canceled'));
      } else {
        playKaonaSound('done');
        onNotify(tx`Compression terminée`);
      }
    } finally {
      abortRef.current = null;
      setIsCompressingBatch(false);
    }
  };

  const handleRecompressReset = () => {
    playKaonaSound('cancel');
    setQueue((prev) =>
      prev.map((it) => ({
        ...it,
        status: 'pending',
        progress: 0,
        errorMessage: undefined,
      }))
    );
  };

  const handleSaveItemToPhotos = async (item: MediaQueueItem) => {
    if (!item.nativeOutputPath) return;
    try {
      await saveIosCompressedToPhotos(item.nativeOutputPath, item.kind);
      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, savedToPhotos: true } : q))
      );
      onNotify(tx`« ${item.outputFileName || item.fileName} » enregistré dans Photos`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : tx`Impossible d’enregistrer dans Photos.`
      );
    }
  };

  const handleSaveAllToPhotos = async () => {
    const doneItems = queue.filter(
      (q) =>
        q.status === 'done' &&
        q.nativeOutputPath &&
        !q.savedToPhotos &&
        (q.kind !== 'audio' || isAndroid)
    );
    if (doneItems.length === 0) return;
    let count = 0;
    for (const item of doneItems) {
      if (!item.nativeOutputPath) continue;
      try {
        await saveIosCompressedToPhotos(item.nativeOutputPath, item.kind);
        count++;
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, savedToPhotos: true } : q))
        );
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : tx`Autorisation Photos requise.`
        );
        break;
      }
    }
    if (count > 0) {
      onNotify(tx`${count} élément(s) enregistré(s) dans votre photothèque`);
    }
  };

  const handleExportItem = async (item: MediaQueueItem) => {
    if (isNativeIos && item.nativeOutputPath) {
      try {
        await shareIosCompressedFiles([item.nativeOutputPath]);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : tx`Échec du partage.`);
      }
      return;
    }

    const payload = await readCompressedQueueItemBytes(item);
    if (!payload) return;
    const ext = (payload.fileName.split('.').pop() || 'bin').toLowerCase();
    await onSaveBytesToDisk(payload.bytes, payload.fileName, payload.mimeType, ext);
  };

  const handleShareAllNative = async () => {
    const paths = queue
      .filter((q) => q.status === 'done' && q.nativeOutputPath)
      .map((q) => q.nativeOutputPath!);
    if (paths.length === 0) return;
    try {
      await shareIosCompressedFiles(paths);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : tx`Échec du partage.`);
    }
  };

  const handleBuildLightweightPdfFromImages = async () => {
    const doneImages = queue.filter((q) => q.status === 'done' && q.kind === 'image');
    if (doneImages.length === 0 || isBuildingPdf) return;
    setIsBuildingPdf(true);
    try {
      const pdfDoc = await PDFDocument.create();
      for (const item of doneImages) {
        const data = await readCompressedQueueItemBytes(item);
        if (!data) continue;
        const isJpeg =
          data.mimeType === 'image/jpeg' || /\.jpe?g$/i.test(data.fileName);

        let embeddedImg;
        if (isJpeg) {
          embeddedImg = await pdfDoc.embedJpg(data.bytes);
        } else {
          // Convert HEIC/WebP compressed image cleanly via canvas/img to JPEG so pdf-lib keeps it ultra-compact
          const blob = new Blob([new Uint8Array(data.bytes)], { type: data.mimeType });
          const blobUrl = URL.createObjectURL(blob);
          const jpgBytes = await new Promise<Uint8Array>((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
              const c = document.createElement('canvas');
              c.width = img.width;
              c.height = img.height;
              const ctx = c.getContext('2d')!;
              ctx.drawImage(img, 0, 0);
              URL.revokeObjectURL(blobUrl);
              c.toBlob(
                async (jb) => {
                  if (!jb) {
                    reject(new Error('JPEG conversion failed'));
                    return;
                  }
                  resolve(new Uint8Array(await jb.arrayBuffer()));
                },
                'image/jpeg',
                0.85
              );
            };
            img.onerror = () => {
              URL.revokeObjectURL(blobUrl);
              reject(new Error('Image decode failed'));
            };
            img.src = blobUrl;
          });
          embeddedImg = await pdfDoc.embedJpg(jpgBytes);
        }

        const page = pdfDoc.addPage([embeddedImg.width, embeddedImg.height]);
        page.drawImage(embeddedImg, {
          x: 0,
          y: 0,
          width: embeddedImg.width,
          height: embeddedImg.height,
        });
      }

      const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
      onOpenGeneratedPdfInWorkspace(
        pdfBytes,
        `Photos_Compressees_${doneImages.length}p.pdf`
      );
      onNotify(tx`PDF léger créé (${formatBytes(pdfBytes.byteLength)})`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : tx`Erreur création PDF.`);
    } finally {
      setIsBuildingPdf(false);
    }
  };

  const handleOpenPreview = async (item: MediaQueueItem) => {
    if (item.outputPreviewUrl) {
      setPreviewItem({
        title: item.outputFileName || item.fileName,
        kind: item.kind,
        url: item.outputPreviewUrl,
      });
      return;
    }
    if (item.kind === 'pdf' && item.webFile) {
      const blobUrl = URL.createObjectURL(item.webFile);
      setPreviewItem({
        title: item.outputFileName || item.fileName,
        kind: 'pdf',
        url: blobUrl,
      });
      return;
    }
    if (item.kind === 'image' && item.nativeOutputPath) {
      const data = await readCompressedQueueItemBytes(item);
      if (data) {
        const blobUrl = URL.createObjectURL(
          new Blob([new Uint8Array(data.bytes)], { type: data.mimeType })
        );
        setPreviewItem({
          title: item.outputFileName || item.fileName,
          kind: 'image',
          url: blobUrl,
        });
        return;
      }
    }
    if (item.thumbnailDataUrl) {
      setPreviewItem({
        title: item.outputFileName || item.fileName,
        kind: 'image',
        url: item.thumbnailDataUrl,
      });
    }
  };

  const handleClearQueue = () => {
    queue.forEach((it) => {
      if (it.outputPreviewUrl) URL.revokeObjectURL(it.outputPreviewUrl);
    });
    setQueue([]);
    void cleanupIosMediaCache();
  };

  const handleRemoveItem = (id: string) => {
    setQueue((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target?.outputPreviewUrl) URL.revokeObjectURL(target.outputPreviewUrl);
      if (target) {
        const paths = [target.nativeLocalPath, target.nativeOutputPath].filter(
          (p): p is string => Boolean(p)
        );
        if (paths.length > 0) void cleanupIosMediaCache(paths);
      }
      return prev.filter((x) => x.id !== id);
    });
  };

  const stats = useMemo(() => {
    const done = queue.filter((q) => q.status === 'done');
    const origDone = done.reduce((acc, q) => acc + (q.originalBytes || 0), 0);
    const compDone = done.reduce((acc, q) => acc + (q.compressedBytes || 0), 0);
    const savedBytes = Math.max(0, origDone - compDone);
    const pct = origDone > 0 ? Math.round((savedBytes / origDone) * 100) : 0;
    const hasPending = queue.some((q) => q.status === 'pending' || q.status === 'error');
    const hasImages = queue.some((q) => q.kind === 'image');
    const hasVideos = queue.some((q) => q.kind === 'video');
    const hasPdfs = queue.some((q) => q.kind === 'pdf');
    const hasAudio = queue.some((q) => q.kind === 'audio');
    const doneImageCount = done.filter((q) => q.kind === 'image').length;
    const donePdfCount = done.filter((q) => q.kind === 'pdf').length;
    return {
      doneCount: done.length,
      origDone,
      compDone,
      savedBytes,
      pct,
      hasPending,
      hasImages,
      hasVideos,
      hasPdfs,
      hasAudio,
      doneImageCount,
      donePdfCount,
    };
  }, [queue]);

  // Size expected for each file before it is compressed: the size asked for when the engine can aim
  // at one, otherwise a figure measured by the native compressor (photos, videos on iPhone) or a forecast
  const estPlatform: EstimatePlatform = isAndroid ? 'android' : isNativeIos ? 'ios' : 'web';
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const measureKey = `${settings.videoPreset}|${settings.preferHevc}|${settings.imageQuality}|${settings.imageMaxDimension}|${settings.imageFormat}`;
  const pendingNativeIds = queue
    .filter((q) => q.status === 'pending' && q.nativeLocalPath && (q.kind === 'image' || q.kind === 'video'))
    .map((q) => q.id)
    .join(',');
  useEffect(() => {
    if (!isOpen || !isNativeIos || isAndroid || !pendingNativeIds) return;
    let canceled = false;
    const timer = window.setTimeout(async () => {
      const ids = pendingNativeIds.split(',').slice(0, 12);
      for (const id of ids) {
        const item = queue.find((q) => q.id === id);
        if (!item || canceled) continue;
        const bytes = await estimateNativeMediaBytes(item, settings);
        if (canceled) return;
        setMeasured((prev) => ({ ...prev, [`${id}|${measureKey}`]: bytes }));
      }
    }, 350);
    return () => {
      canceled = true;
      window.clearTimeout(timer);
    };
    // queue and settings are read through the two keys above
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isNativeIos, isAndroid, pendingNativeIds, measureKey]);

  const estimateFor = useCallback(
    (item: MediaQueueItem): SizeEstimate | null => {
      const base = estimateCompressedSize(item, settings, estPlatform);
      if (base?.source === 'target') return base;
      const fromNative = measured[`${item.id}|${measureKey}`];
      if (fromNative > 0) return { bytes: Math.min(fromNative, item.originalBytes || fromNative), source: 'estimate' };
      return base;
    },
    [settings, estPlatform, measured, measureKey]
  );

  const pendingEstimate = useMemo(() => {
    let from = 0;
    let to = 0;
    let count = 0;
    for (const q of queue) {
      if (q.status !== 'pending' && q.status !== 'error') continue;
      const est = estimateFor(q);
      if (!est) continue;
      from += q.originalBytes || 0;
      to += est.bytes;
      count++;
    }
    return count > 0 ? { from, to, count } : null;
  }, [queue, estimateFor]);

  const targetOn = settings.targetMaxMb > 0;
  const unit = m('unitMb');

  if (!isOpen) return null;

  const pickerButton = (
    key: string,
    label: string,
    Icon: typeof ImageIcon,
    onClick: () => void,
    primary = false
  ) => (
    <button
      key={key}
      type="button"
      disabled={isPicking}
      onClick={onClick}
      className={`k-btn${primary ? ' k-btn--primary' : ''} k-comp-pick w-full min-w-0 px-3 justify-start text-[13px] font-semibold gap-2`}
    >
      {isPicking && primary ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
      ) : (
        <Icon className="h-4 w-4 shrink-0 text-[var(--k-accent)]" />
      )}
      <span className="min-w-0 text-start leading-tight">{label}</span>
    </button>
  );

  return (
    <DialogOverlay onDismiss={embedded ? undefined : onClose} unsaved={isCompressingBatch || isBuildingPdf}
      onClick={embedded ? undefined : onClose}
      className={
        embedded
          ? 'w-full max-w-2xl mx-auto px-3.5 py-2'
          : 'fixed inset-0 z-[120] flex items-center justify-center bg-black/92 sm:bg-black/80 backdrop-blur-xl px-3 sm:px-4'
      }
      style={
        embedded
          ? undefined
          : {
              paddingTop: 'max(14px, calc(var(--k-safe-top, 0px) + 8px))',
              paddingBottom: 'max(14px, calc(var(--k-safe-bottom, 0px) + 8px))',
            }
      }
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleAddWebFiles(e.dataTransfer.files);
          }
        }}
        className={`${embedded ? 'k-comp-embedded' : 'k-glass-modal max-h-full sm:max-h-[90vh]'} w-full max-w-3xl overflow-hidden flex flex-col transition ${
          isDragging ? 'ring-2 ring-[var(--k-accent)]' : ''
        }`}
      >
        {/* Header: on the phone tab, the title lives in the header held at the top of the tab */}
        {embedded ? (
          <div className="px-1 pb-1">
            <p className="text-[12.5px] text-[var(--k-muted)] leading-snug">
              {isAndroid ? m('subtitleAndroid') : isNativeIos ? t('mediaComp.subtitleIos') : t('mediaComp.subtitleWeb')}
            </p>
          </div>
        ) : (
        <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[rgba(var(--k-accent-rgb),0.15)] border border-[rgba(var(--k-accent-rgb),0.35)] flex items-center justify-center text-[var(--k-accent)] shrink-0">
              <Minimize2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                {t('mediaComp.title')}
              </h2>
              <p className="text-[11px] text-[var(--k-dim)] truncate">
                {isAndroid
                  ? m('subtitleAndroid')
                  : isNativeIos
                    ? t('mediaComp.subtitleIos')
                    : t('mediaComp.subtitleWeb')}
              </p>
            </div>
          </div>

          <button data-dialog-close
            type="button"
            onClick={onClose}
            aria-label={t('settings.close')}
            className="h-8 w-8 rounded-full bg-white/[0.06] hover:bg-white/12 border border-white/10 flex items-center justify-center text-[var(--k-muted)] hover:text-white transition shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        )}

        {/* Body */}
        <div
          className={`${embedded ? 'pt-3 space-y-4' : 'p-4 sm:p-5 space-y-4 overflow-y-auto'} flex-1`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* Picker Strip */}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/*,video/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleAddWebFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleAddWebFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />

          {isNativeIos ? (
            <section className="space-y-1.5">
              <h2 className="k-comp-label">{m('compAdd')}</h2>
              <div className="grid grid-cols-2 gap-2">
                {pickerButton(
                  'photos',
                  isAndroid ? m('pickGalleryShort') : m('pickPhotosShort'),
                  ImageIcon,
                  () => void handlePickFromIosCameraRoll('all'),
                  true
                )}
                {pickerButton('files', m('pickFilesShort'), FolderOpen, () => void handlePickFromIosFiles('all'))}
                {pickerButton('audio', m('pickAudioShort'), Music, () => void handlePickFromIosFiles('audio'))}
                {pickerButton('pdf', m('pickPdf'), FileText, () => pdfInputRef.current?.click())}
              </div>
            </section>
          ) : (
            <button
              type="button"
              disabled={isPicking}
              onClick={() => fileInputRef.current?.click()}
              className="w-full rounded-xl border border-dashed border-white/20 hover:border-[var(--k-accent)]/60 bg-white/[0.02] hover:bg-white/[0.05] py-4 px-4 flex flex-col items-center justify-center gap-1.5 text-center transition cursor-pointer"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                {isPicking ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--k-accent)]" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[var(--k-accent)]" />
                )}
                <span>{t('mediaComp.pickWeb')}</span>
              </div>
              <span className="text-[11px] text-[var(--k-dim)]">
                {t('comp.formatsLocal')}
              </span>
            </button>
          )}

          {/* Maximum size: every engine that can aim at one (on Android, PDFs only) */}
          <section className="k-glass-card k-comp-card space-y-2.5">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
              <ArrowDownToLine className="h-4 w-4 text-[var(--k-accent)] shrink-0" />
              <span>{t('mediaComp.target')}</span>
            </div>
            <div className="k-seg k-seg--sm k-seg--fill" role="radiogroup" aria-label={t('mediaComp.target')}>
              <span className="k-seg__th" />
              <button
                role="radio"
                aria-checked={settings.targetMaxMb === 0}
                type="button"
                disabled={isCompressingBatch}
                onClick={() => {
                  setTargetText('');
                  setSettings((s) => ({ ...s, targetMaxMb: 0 }));
                }}
              >
                <span className="k-lab">{t('mediaComp.targetOff')}</span>
              </button>
              {TARGET_MB_PRESETS.map((mb) => (
                <button
                  role="radio"
                  aria-checked={settings.targetMaxMb === mb}
                  key={mb}
                  type="button"
                  disabled={isCompressingBatch}
                  onClick={() => {
                    setTargetText(String(mb));
                    setSettings((s) => ({ ...s, targetMaxMb: mb }));
                  }}
                >
                  <span className="k-lab">{mb} {unit}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <label className="k-comp-field">
                <span className="text-[var(--k-dim)]">≤</span>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={isCompressingBatch}
                  value={targetText}
                  placeholder="3,5"
                  aria-label={t('mediaComp.target')}
                  onChange={(e) => {
                    setTargetText(e.target.value);
                    setSettings((s) => ({ ...s, targetMaxMb: parseTargetMb(e.target.value) }));
                  }}
                />
                <span className="text-[var(--k-dim)]">{unit}</span>
              </label>
              <p className="min-w-0 flex-1 text-[11px] leading-snug text-[var(--k-dim)]">
                {isAndroid ? m('targetPdfOnly') : targetOn ? m('targetNote') : t('mediaComp.targetHint')}
              </p>
            </div>
          </section>

          {/* Settings per kind of file */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* PDF Compression Preset Card */}
            {(queue.length === 0 || stats.hasPdfs) && (
              <div className="k-glass-card k-comp-card space-y-2.5">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
                  <FileText className="h-4 w-4 text-[var(--k-accent)] shrink-0" />
                  <span>PDF</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'lossless', label: t('export.preset.lossless'), sub: 'Obj. streams' },
                      { id: 'balanced', label: t('export.preset.balanced'), sub: '150 DPI' },
                      { id: 'compact', label: t('export.preset.compact'), sub: '120 DPI' },
                      { id: 'extreme', label: t('export.preset.extreme'), sub: '90 DPI' },
                    ] as const
                  ).map((p) => {
                    const active = (settings.pdfPreset || 'balanced') === p.id;
                    return (
                      <button className="k-btn k-opt w-full" aria-pressed={active}
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({ ...s, pdfPreset: p.id }))
                        }
                      >
                        <div className="text-[11px] font-semibold truncate">{p.label}</div>
                        <div className="text-[9.5px] opacity-70 truncate">{p.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Video Preset Card */}
            {(queue.length === 0 || stats.hasVideos) && (
              <div className="k-glass-card k-comp-card space-y-2.5">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
                  <Film className="h-4 w-4 text-[var(--k-accent)] shrink-0" />
                  <span>{t('mediaComp.videoSettings')}</span>
                </div>

                <SettingRow label={m('rowResolution')} stacked>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'compact', label: '540p', sub: t('comp.maxGain') },
                        { id: 'balanced', label: '720p HD', sub: t('comp.balanced') },
                        { id: 'high', label: '1080p', sub: t('comp.highQuality') },
                      ] as const
                    ).map((p) => {
                      const active = settings.videoPreset === p.id;
                      return (
                        <button className="k-btn k-opt w-full" aria-pressed={active}
                          key={p.id}
                          type="button"
                          onClick={() =>
                            setSettings((s) => ({ ...s, videoPreset: p.id }))
                          }
                        >
                          <div className="text-[11px] font-semibold">{p.label}</div>
                          <div className="text-[9.5px] opacity-70 truncate">{p.sub}</div>
                        </button>
                      );
                    })}
                  </div>
                </SettingRow>

                {isNativeIos && !isAndroid && (
                  <SettingRow label={m('rowCodec')}>
                    <div className="k-seg k-seg--sm shrink-0 flex-nowrap" role="radiogroup" aria-label={m('rowCodec')}>
                      <span className="k-seg__th" />
                      {([false, true] as const).map((hevc) => (
                        <button
                          key={String(hevc)}
                          type="button"
                          role="radio"
                          aria-checked={settings.preferHevc === hevc}
                          onClick={() => setSettings((s) => ({ ...s, preferHevc: hevc }))}
                        >
                          <span className="k-lab">{hevc ? 'HEVC' : 'H.264'}</span>
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                )}

                <div className="flex justify-end">
                  {isNativeIos ? (
                    // Native export: the position follows the "No GPS/EXIF" setting (also shown on the Photo card)
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({ ...s, stripExif: !s.stripExif }))
                      }
                      aria-pressed={settings.stripExif}
                      className={`k-btn shrink-0 ${settings.stripExif ? 'k-btn--soft' : ''}`}
                      title={t('comp.videoLocationHint')}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>
                        {settings.stripExif
                          ? t('comp.videoLocationRemoved')
                          : t('comp.videoLocationKept')}
                      </span>
                    </button>
                  ) : (
                    // Browser: the video is re-recorded, no metadata from the source ever follows
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium shrink-0 text-emerald-200">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>{t('comp.videoLocationRemoved')}</span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Image / Photo Settings Card */}
            {(queue.length === 0 || stats.hasImages) && (
              <div className="k-glass-card k-comp-card space-y-2.5">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
                  <ImageIcon className="h-4 w-4 text-[var(--k-accent)] shrink-0" />
                  <span>{t('mediaComp.photoSettings')}</span>
                </div>

                <SettingRow label={m('rowFormat')}>
                  <div className="k-seg k-seg--sm shrink-0 flex-nowrap" role="radiogroup" aria-label={m('rowFormat')}>
                    <span className="k-seg__th" />
                    {(isNativeIos && !isAndroid
                      ? (['jpeg', 'heic'] as const)
                      : (['jpeg', 'webp'] as const)
                    ).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        role="radio"
                        aria-checked={settings.imageFormat === fmt}
                        onClick={() =>
                          setSettings((s) => ({ ...s, imageFormat: fmt }))
                        }
                      >
                        <span className="k-lab uppercase">{fmt}</span>
                      </button>
                    ))}
                  </div>
                </SettingRow>

                <SettingRow label={m('rowLongestSide')} stacked>
                  <div className="k-seg k-seg--sm k-seg--fill" role="radiogroup" aria-label={m('rowLongestSide')}>
                    <span className="k-seg__th" />
                    {[
                      { val: 1024, label: '1024' },
                      { val: 1280, label: '1280' },
                      { val: 1920, label: '1920' },
                      { val: 2560, label: '2560' },
                      { val: 0, label: 'Orig.' },
                    ].map((d) => {
                      const active = settings.imageMaxDimension === d.val;
                      return (
                        <button role="radio" aria-checked={active}
                          key={d.val}
                          type="button"
                          onClick={() =>
                            setSettings((s) => ({ ...s, imageMaxDimension: d.val }))
                          }
                        >
                          <span className="k-lab">{d.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </SettingRow>

                <SettingRow label={`${m('rowQuality')} ${Math.round(settings.imageQuality * 100)} %`}>
                  <input
                    type="range"
                    min={30}
                    max={92}
                    step={2}
                    value={Math.round(settings.imageQuality * 100)}
                    aria-label={m('rowQuality')}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        imageQuality: Number(e.target.value) / 100,
                      }))
                    }
                    className="w-[150px] max-w-full accent-[var(--k-accent)] h-1.5"
                  />
                </SettingRow>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({ ...s, stripExif: !s.stripExif }))
                    }
                    className={`k-btn shrink-0 ${settings.stripExif ? 'k-btn--soft' : ''}`}
                    aria-pressed={settings.stripExif}
                    title={tx`Supprimer coordonnées GPS et métadonnées appareil photo`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>{t('comp.noGps')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Audio Card (native only: AAC through AVFoundation / MediaCodec) */}
            {isNativeIos && (queue.length === 0 || stats.hasAudio) && (
              <div className="k-glass-card k-comp-card space-y-2.5">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
                  <Music className="h-4 w-4 text-[var(--k-accent)] shrink-0" />
                  <span>{m('audioCard')}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'compact', label: m('audioCompact'), sub: '64 kbps' },
                      { id: 'balanced', label: m('audioBalanced'), sub: '128 kbps' },
                      { id: 'high', label: m('audioHigh'), sub: '192 kbps' },
                    ] as const
                  ).map((p) => {
                    const active = settings.audioPreset === p.id;
                    return (
                      <button className="k-btn k-opt w-full" aria-pressed={active}
                        key={p.id}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, audioPreset: p.id }))}
                      >
                        <div className="text-[11px] font-semibold truncate">{p.label}</div>
                        <div className="text-[9.5px] opacity-70 truncate">{p.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Size expected before compressing, updated with every setting */}
          {pendingEstimate && (
            <div className="k-glass-card k-comp-card flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="text-[12px] text-[var(--k-muted)]">{m('estimateTotal')}</span>
              <span className="text-[13px] text-white tabular-nums">
                <span className="text-[var(--k-dim)]">{formatBytes(pendingEstimate.from)}</span>
                <span className="text-white/40"> → </span>
                <strong className="font-semibold">
                  {targetOn ? '≤ ' : '≈ '}
                  {formatBytes(pendingEstimate.to)}
                </strong>
              </span>
            </div>
          )}

          {/* Total Savings Banner */}
          {stats.doneCount > 0 && (
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-emerald-100">
                <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>
                  <strong>{formatBytes(stats.origDone)}</strong> →{' '}
                  <strong className="text-emerald-300">
                    {formatBytes(stats.compDone)}
                  </strong>
                </span>
              </div>
              <span className="rounded-full bg-emerald-400/20 border border-emerald-400/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                −{stats.pct} % ({formatBytes(stats.savedBytes)}{' '}{tx`économisés)`}
              </span>
            </div>
          )}

          {/* Queue Items List */}
          {queue.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--k-dim)]">
                  {tx`${queue.length} média(s)`}
                </span>
                <div className="flex items-center gap-2">
                  {stats.doneCount > 0 && !stats.hasPending && (
                    <button
                      type="button"
                      onClick={handleRecompressReset}
                      className="text-[11px] text-[var(--k-accent)] hover:underline"
                    >
                      {tx`Recalculer avec nouveaux réglages`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearQueue}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--k-dim)] hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>{tx`Tout vider`}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {queue.map((item) => {
                  const pctSaved =
                    item.compressedBytes !== undefined && item.originalBytes > 0
                      ? Math.round(
                          ((item.originalBytes - item.compressedBytes) /
                            item.originalBytes) *
                            100
                        )
                      : null;
                  return (
                    <div
                      key={item.id}
                      className="k-glass-card p-2.5 flex items-center gap-3"
                    >
                      {/* Thumbnail */}
                      <div className="relative h-12 w-12 rounded-lg bg-black/50 border border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                        {item.thumbnailDataUrl ? (
                          <img
                            src={item.thumbnailDataUrl}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : item.kind === 'video' ? (
                          <Film className="h-5 w-5 text-[var(--k-accent)]" />
                        ) : item.kind === 'pdf' ? (
                          <FileText className="h-5 w-5 text-rose-400" />
                        ) : item.kind === 'audio' ? (
                          <Music className="h-5 w-5 text-[var(--k-accent)]" />
                        ) : (
                          <ImageIcon className="h-5 w-5 text-[var(--k-accent)]" />
                        )}
                        <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 text-[8px] font-bold uppercase text-white">
                          {item.kind === 'video' || item.kind === 'audio'
                            ? formatDurationLabel(item.durationSec) || (item.kind === 'audio' ? 'AUD' : 'VID')
                            : item.kind === 'pdf'
                            ? `${item.durationSec || 1}P`
                            : 'IMG'}
                        </span>
                      </div>

                      {/* Details & Progress */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-medium text-white truncate">
                            {item.fileName}
                          </span>
                          {item.width > 0 && item.height > 0 && (
                            <span className="text-[10px] font-mono text-[var(--k-dim)] shrink-0">
                              {item.width}×{item.height}
                            </span>
                          )}
                        </div>

                        {item.status === 'compressing' ? (
                          <div className="space-y-1">
                            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                              <div
                                style={{ width: `${Math.max(8, item.progress)}%` }}
                                className="h-full bg-[var(--k-accent)] transition-all duration-150"
                              />
                            </div>
                            <div className="text-[10px] text-[var(--k-accent)] font-mono">
                              Compression… {item.progress}%
                            </div>
                          </div>
                        ) : item.status === 'done' &&
                          item.compressedBytes !== undefined ? (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="text-[var(--k-dim)] line-through">
                              {formatBytes(item.originalBytes)}
                            </span>
                            <span className="text-white/40">→</span>
                            <span className="font-semibold text-emerald-300">
                              {formatBytes(item.compressedBytes)}
                            </span>
                            {item.targetBytes !== undefined && item.targetReached === false && (
                              <span className="rounded-full px-1.5 py-0 text-[9.5px] font-bold bg-amber-500/20 text-amber-300">
                                {t('mediaComp.targetMissed').replace('{size}', formatBytes(item.targetBytes))}
                              </span>
                            )}
                            {pctSaved !== null && (
                              <span
                                className={`rounded-full px-1.5 py-0 text-[9.5px] font-bold ${
                                  pctSaved > 0
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-white/10 text-slate-300'
                                }`}
                              >
                                {pctSaved >= 0 ? `−${pctSaved}%` : `+${Math.abs(pctSaved)}%`}
                              </span>
                            )}
                          </div>
                        ) : item.status === 'error' ? (
                          <div className="text-[10.5px] text-rose-300 line-clamp-2">
                            {item.errorMessage || tx`Erreur`}
                          </div>
                        ) : (
                          (() => {
                            const est = estimateFor(item);
                            return (
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] tabular-nums">
                                <span className="text-[var(--k-dim)]">{formatBytes(item.originalBytes)}</span>
                                {est && (
                                  <>
                                    <span className="text-white/40">→</span>
                                    <span className="font-semibold text-white/90">
                                      {est.source === 'target'
                                        ? m('targetAim').replace('{size}', formatBytes(est.bytes))
                                        : `≈ ${formatBytes(est.bytes)}`}
                                    </span>
                                    {est.source === 'estimate' && (
                                      <span className="text-[var(--k-dim)]">{m('estimated')}</span>
                                    )}
                                    {est.targetUnlikely && (
                                      <span className="rounded-full px-1.5 text-[9.5px] font-bold bg-amber-500/20 text-amber-300">
                                        {m('targetUnlikely').replace('{size}', formatBytes(est.bytes))}
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            );
                          })()
                        )}
                      </div>

                      {/* Item Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        {item.status === 'done' && (
                          <>
                            {item.kind === 'pdf' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const data = await readCompressedQueueItemBytes(item);
                                  if (data) {
                                    onOpenGeneratedPdfInWorkspace(data.bytes, data.fileName);
                                    onClose();
                                  }
                                }}
                                title={tx`Ouvrir dans l’atelier {appName}`}
                                className="h-8 w-8 rounded-lg bg-[rgba(var(--k-accent-rgb),0.2)] hover:bg-[rgba(var(--k-accent-rgb),0.35)] border border-[rgba(var(--k-accent-rgb),0.5)] flex items-center justify-center text-[var(--k-accent)]"
                              >
                                <FolderOpen className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {(item.outputPreviewUrl ||
                              item.kind === 'image' ||
                              item.kind === 'pdf') && (
                              <button
                                type="button"
                                onClick={() => void handleOpenPreview(item)}
                                title={tx`Aperçu`}
                                className="h-8 w-8 rounded-lg bg-white/[0.05] hover:bg-white/12 border border-white/10 flex items-center justify-center text-white/80"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {isNativeIos && item.nativeOutputPath && (item.kind !== 'audio' || isAndroid) && (
                              <button
                                type="button"
                                onClick={() => void handleSaveItemToPhotos(item)}
                                title={isAndroid ? m('saveGallery') : tx`Enregistrer dans Photos iPhone`}
                                className={`h-8 w-8 rounded-lg border flex items-center justify-center transition ${
                                  item.savedToPhotos
                                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                                    : 'bg-white/[0.05] hover:bg-white/12 border-white/10 text-white/85'
                                }`}
                              >
                                {item.savedToPhotos ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <ArrowDownToLine className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => void handleExportItem(item)}
                              title={isNativeIos ? tx`Partager / Fichiers` : tx`Télécharger`}
                              className="h-8 w-8 rounded-lg bg-[rgba(var(--k-accent-rgb),0.16)] hover:bg-[rgba(var(--k-accent-rgb),0.26)] border border-[rgba(var(--k-accent-rgb),0.4)] flex items-center justify-center text-[var(--k-accent)]"
                            >
                              {isNativeIos ? (
                                <Share2 className="h-3.5 w-3.5" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          title={tx`Retirer`}
                          className="h-8 w-8 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 border border-white/8 flex items-center justify-center text-[var(--k-dim)] hover:text-rose-300"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {queue.length > 0 && (
          <div className="px-4 sm:px-5 py-3 border-t border-white/10 bg-black/25 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                const btn = e.currentTarget;
                if (btn.dataset.kaonaBusy || isCompressingBatch) return;
                void confirmWork(btn, (c) => {
                  compressConfirmRef.current = c;
                  return handleCompressAll();
                }, {
                  busy: t('mediaComp.compressing'),
                  done: t('motion.compressed'),
                  fail: t('motion.failed'),
                })
                  .catch(() => {})
                  .finally(() => {
                    compressConfirmRef.current = null;
                  });
              }}
              aria-busy={isCompressingBatch}
              className="k-btn k-btn--primary py-2.5 px-4 text-xs font-semibold flex-1 sm:flex-initial justify-center gap-2"
            >
              {/* Children stay the same while compressing: KaonaMotion.confirm shows progress */}
              <Minimize2 className="h-4 w-4" />
              <span>{`${t('mediaComp.compressAll')} (${queue.length})`}</span>
            </button>

            {isCompressingBatch && (
              <button
                type="button"
                onClick={handleCancelBatch}
                className="k-btn py-2.5 px-3 text-xs font-semibold justify-center gap-1.5"
              >
                <Ban className="h-4 w-4" />
                <span>{t('mediaComp.cancel')}</span>
              </button>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {isNativeIos && stats.doneCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleSaveAllToPhotos()}
                    className="k-btn py-2 px-3 text-xs gap-1.5"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{isAndroid ? m('saveGallery') : t('mediaComp.saveAllPhotos')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareAllNative()}
                    className="k-btn py-2 px-3 text-xs gap-1.5"
                  >
                    <Share2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                    <span>{tx`Partager`}</span>
                  </button>
                </>
              )}

              {stats.donePdfCount > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    const firstDonePdf = queue.find((q) => q.kind === 'pdf' && q.status === 'done');
                    if (firstDonePdf) {
                      const data = await readCompressedQueueItemBytes(firstDonePdf);
                      if (data) {
                        onOpenGeneratedPdfInWorkspace(data.bytes, data.fileName);
                        onClose();
                      }
                    }
                  }}
                  className="k-btn k-btn--primary py-2 px-3 text-xs gap-1.5"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>{tx`Ouvrir dans l’atelier`}</span>
                </button>
              )}

              {stats.doneImageCount > 0 && (
                <button
                  type="button"
                  disabled={isBuildingPdf}
                  onClick={() => void handleBuildLightweightPdfFromImages()}
                  className="k-btn py-2 px-3 text-xs gap-1.5"
                >
                  {isBuildingPdf ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--k-accent)]" />
                  ) : (
                    <FilePlus2 className="h-3.5 w-3.5 text-[var(--k-accent)]" />
                  )}
                  <span>{tx`Créer un PDF`}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Preview Lightbox */}
      {previewItem && (
        <DialogOverlay onDismiss={() => setPreviewItem(null)}
          onClick={() => setPreviewItem(null)}
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/90 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full rounded-2xl border border-white/15 bg-[#0e1017] overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-white truncate">
                {previewItem.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="h-7 w-7 rounded-full bg-white/10 flex items-center justify-center text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-3 flex items-center justify-center bg-black max-h-[75vh]">
              {previewItem.kind === 'video' ? (
                <video
                  src={previewItem.url}
                  controls
                  playsInline
                  className="max-h-[70vh] w-full rounded-lg"
                />
              ) : previewItem.kind === 'pdf' ? (
                <iframe
                  src={previewItem.url}
                  title={previewItem.title}
                  className="h-[70vh] w-full rounded-lg border-0 bg-white"
                />
              ) : (
                <img
                  src={previewItem.url}
                  alt={previewItem.title}
                  className="max-h-[70vh] w-auto object-contain rounded-lg"
                />
              )}
            </div>
          </div>
        </DialogOverlay>
      )}
    </DialogOverlay>
  );
};
