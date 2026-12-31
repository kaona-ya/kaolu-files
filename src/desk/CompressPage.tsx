import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Eye, FileText, Film, FolderOpen, Image as ImageIcon, Loader2, Minimize2, Plus, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { DialogOverlay } from '../components/DialogOverlay';
import type { AppLanguageCode } from '../i18n/translations';
import { SetFold, SetRange, SetSwitch } from '../components/KaoluUi';
import { estimateCompressedSize } from '../utils/compressEstimate';
import { compressMediaQueueItem, DEFAULT_MEDIA_COMPRESSOR_SETTINGS, inspectWebMediaFile, readCompressedQueueItemBytes, type MediaCompressorSettings, type MediaQueueItem } from '../utils/mediaCompressor';
import { formatBytes } from '../utils/pdfEngine';
import { extractPastedFiles, isAbortError, parseTargetMb, TARGET_MB_PRESETS } from '../utils/targetSize';
import { PDF_DPI, QUALITIES, qualityOf, VIDEO_LINES, type Quality } from './compressPlan';
import type { DeskIcon } from './deskModel';
import { deskText } from './deskStrings';
import type { FilesRequest } from './filesRequest';
import { saveFiles, type SaveOne } from './output';
import { guardPage } from './pageHost';
import { DeskPage, Line, Seg } from './parts';

interface Props {
  language: AppLanguageCode;
  asked?: FilesRequest | null;
  onOpenPdf: (bytes: Uint8Array, title: string) => Promise<void> | void;
  onSaveBytes: SaveOne;
  showToast: (message: string) => void;
}

const TAKES = /\.(pdf|jpe?g|png|webp|heic|heif|bmp|mp4|mov|m4v|webm|mkv|avi|3gp)$/i;
const KIND_ICON: Record<string, DeskIcon> = { pdf: FileText, video: Film, image: ImageIcon };
const LANES: Quality[] = ['highest', 'balanced', 'compact', 'smallest'];

export function CompressPage({ language, asked, onOpenPdf, onSaveBytes, showToast }: Props) {
  const T = (key: Parameters<typeof deskText>[1], vars?: Record<string, string | number>) => deskText(language, key, vars);
  const [settings, setSettings] = useState<MediaCompressorSettings>({ ...DEFAULT_MEDIA_COMPRESSOR_SETTINGS });
  const [queue, setQueue] = useState<MediaQueueItem[]>([]);
  const [limit, setLimit] = useState('0');
  const [ownLimit, setOwnLimit] = useState('');
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [look, setLook] = useState<{ name: string; video: boolean; url: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const set = (patch: Partial<MediaCompressorSettings>) => setSettings((s) => ({ ...s, ...patch }));

  const add = useCallback(async (list: Iterable<File>) => {
    const files = [...list].filter((f) => TAKES.test(f.name) || /^(image|video)\/|application\/pdf/.test(f.type));
    if (files.length === 0) return;
    setReading(true);
    try {
      const read = await Promise.all(files.map(inspectWebMediaFile));
      setQueue((prev) => [...prev, ...read]);
    } finally {
      setReading(false);
    }
  }, []);
  const seen = useRef(0);
  useEffect(() => {
    if (!asked || asked.nonce === seen.current) return;
    seen.current = asked.nonce;
    void add(asked.files);
  }, [asked, add]);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input, textarea, [contenteditable]')) return;
      const { files } = extractPastedFiles(e.clipboardData);
      if (files.length === 0) return;
      e.preventDefault();
      void add(files);
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [add]);

  const atRisk = useRef(false);
  atRisk.current = busy || saving;
  useEffect(() => {
    const off = guardPage({ atRisk: () => atRisk.current, ask: () => undefined });
    return () => {
      off();
      abort.current?.abort();
    };
  }, []);
  const urls = useRef<MediaQueueItem[]>([]);
  urls.current = queue;
  useEffect(() => () => urls.current.forEach((x) => x.outputPreviewUrl && URL.revokeObjectURL(x.outputPreviewUrl)), []);

  // Another setting: what was made with the previous one no longer counts.
  const settingsKey = JSON.stringify(settings);
  useEffect(() => {
    setQueue((prev) =>
      prev.some((x) => x.status !== 'pending') ? prev.map((x) => (x.status === 'pending' ? x : { ...x, status: 'pending', progress: 0, errorMessage: undefined, outputBlob: undefined, compressedBytes: undefined })) : prev
    );
  }, [settingsKey]);

  const patchItem = (id: string, patch: Partial<MediaQueueItem>) => setQueue((prev) => prev.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const expected = useMemo(
    () => new Map(queue.map((x) => [x.id, x.compressedBytes !== undefined && x.status === 'done' ? { bytes: x.compressedBytes, targetUnlikely: x.targetReached === false } : estimateCompressedSize(x, settings, 'web')])),
    [queue, settings]
  );
  const before = queue.reduce((sum, x) => sum + x.originalBytes, 0);
  const after = queue.reduce((sum, x) => sum + (expected.get(x.id)?.bytes ?? x.originalBytes), 0);
  const allDone = queue.length > 0 && queue.every((x) => x.status === 'done');

  const save = async (done: MediaQueueItem[]) => {
    setSaving(true);
    try {
      const files = [];
      for (const x of done) {
        const out = await readCompressedQueueItemBytes(x);
        if (out) files.push({ name: out.fileName, bytes: out.bytes, mimeType: out.mimeType });
      }
      const written = await saveFiles(files, onSaveBytes);
      if (written && written > 1) showToast(T('savedN', { n: written }));
    } catch (err) {
      showToast(T('notWritten', { name: err instanceof Error ? err.message : '' }));
    } finally {
      setSaving(false);
    }
  };

  const run = async () => {
    if (busy || queue.length === 0) return;
    if (allDone) return save(queue);
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    const done: MediaQueueItem[] = queue.filter((x) => x.status === 'done');
    try {
      for (const item of queue) {
        if (item.status === 'done') continue;
        if (controller.signal.aborted) break;
        patchItem(item.id, { status: 'compressing', progress: 5, errorMessage: undefined });
        try {
          const made = await compressMediaQueueItem(item, settings, (progress) => patchItem(item.id, { progress }), controller.signal);
          const next: MediaQueueItem = { ...item, ...made, status: 'done', progress: 100 };
          patchItem(item.id, next);
          done.push(next);
        } catch (err) {
          if (isAbortError(err) || controller.signal.aborted) {
            patchItem(item.id, { status: 'pending', progress: 0 });
            break;
          }
          patchItem(item.id, { status: 'error', progress: 0, errorMessage: T('badFile', { name: item.fileName }) });
        }
      }
    } finally {
      abort.current = null;
      setBusy(false);
    }
    if (!controller.signal.aborted && done.length > 0) await save(done);
  };

  const closeLook = () => {
    if (look) URL.revokeObjectURL(look.url);
    setLook(null);
  };
  const quality = qualityOf(settings);
  const pickLimit = (id: string) => {
    setLimit(id);
    if (id !== 'own') set({ targetMaxMb: Number(id) });
    else set({ targetMaxMb: parseTargetMb(ownLimit) });
  };
  const dpi = PDF_DPI[settings.pdfPreset];
  const lines = `${VIDEO_LINES[settings.videoPreset]}p`;
  const iq = Math.round(settings.imageQuality * 100);
  const side = settings.imageMaxDimension;
  const changes: Array<[DeskIcon, string, string, string]> = [
    [ImageIcon, T('photos'), side ? T('atMostPx', { n: side }) : T('samePx'), `${settings.imageFormat === 'webp' ? 'WebP' : 'JPEG'}, ${iq}`],
    [FileText, 'PDF', dpi ? T('pdfAt', { n: dpi }) : T('pdfSame'), 'PDF'],
    [Film, T('videos'), T('atMost', { n: lines }), 'MP4'],
  ];
  const lane = (label: string, control: ReactNode) => (
    <div className="desk-lane">
      <span>{label}</span>
      {control}
    </div>
  );

  return (
    <DeskPage
      testId="desk-compress"
      title={T('compress')}
      note={T('compressSub')}
      aside={
        <fieldset disabled={busy} className="desk-plain">
          <h2>{T('quality')}</h2>
          <div className="desk-q" role="radiogroup" aria-label={T('quality')}>
            {LANES.map((q) => (
              <button key={q} type="button" role="radio" aria-checked={quality === q} onClick={() => set(QUALITIES[q])}>
                <b>{T(`q.${q}`)}</b>
                <small>{T(`qn.${q}`)}</small>
              </button>
            ))}
          </div>
          <h2>{T('noAbove')}</h2>
          <Seg label={T('noAbove')} value={limit} options={[{ id: '0', label: T('off') }, ...TARGET_MB_PRESETS.map((n) => ({ id: String(n), label: String(n) })), { id: 'own', label: '…' }]} onChange={pickLimit} />
          {limit === 'own' && (
            <input
              className="desk-field desk-gap"
              inputMode="decimal"
              value={ownLimit}
              placeholder="3.5"
              aria-label={T('noAbove')}
              autoFocus
              onChange={(e) => {
                setOwnLimit(e.target.value);
                set({ targetMaxMb: parseTargetMb(e.target.value) });
              }}
            />
          )}
          {settings.targetMaxMb > 0 && <p className="desk-muted desk-gap">{T('limitNote', { n: settings.targetMaxMb })}</p>}
          <h2>{T('byType')}</h2>
          <div className="desk-folds">
            <SetFold title={T('photos')} note={`${side || T('original')}, ${iq}`}>
              <Seg
                label={T('format')}
                value={settings.imageFormat === 'webp' ? 'webp' : 'jpeg'}
                options={[
                  { id: 'jpeg', label: 'JPEG' },
                  { id: 'webp', label: 'WebP' },
                ]}
                onChange={(imageFormat) => set({ imageFormat })}
              />
              {lane(
                T('longSide'),
                <Seg
                  label={T('longSide')}
                  value={String(side)}
                  options={[...['1024', '1280', '1920', '2560'].map((id) => ({ id, label: id })), { id: '0', label: 'Max' }]}
                  onChange={(id) => set({ imageMaxDimension: Number(id) })}
                />
              )}
              {lane(T('quality'), <SetRange label={T('quality')} min={30} max={92} step={1} unit="" value={iq} onChange={(v) => set({ imageQuality: v / 100 })} />)}
            </SetFold>
            <SetFold title="PDF" note={dpi ? `${dpi} dpi` : T('original')}>
              <Seg
                label="PDF"
                value={settings.pdfPreset}
                options={(['extreme', 'compact', 'balanced', 'lossless'] as const).map((id) => ({ id, label: PDF_DPI[id] ? String(PDF_DPI[id]) : T('original') }))}
                onChange={(pdfPreset) => set({ pdfPreset })}
              />
            </SetFold>
            <SetFold title={T('videos')} note={lines}>
              <Seg label={T('videos')} value={settings.videoPreset} options={(['compact', 'balanced', 'high'] as const).map((id) => ({ id, label: `${VIDEO_LINES[id]}p` }))} onChange={(videoPreset) => set({ videoPreset })} />
            </SetFold>
          </div>
          <h2>{T('privacy')}</h2>
          <Line label={T('dropPlace')}>
            <SetSwitch label={T('dropPlace')} value={settings.stripExif} onChange={(stripExif) => set({ stripExif })} />
          </Line>
          <p className="desk-muted desk-gap">{T('keepsFiles')}</p>
        </fieldset>
      }
      foot={
        <>
          {queue.length > 0 && (
            <div className="desk-sum">
              <span>{T(allDone ? 'became' : 'becomes', { size: formatBytes(before) })}</span>
              <b>{formatBytes(after)}</b>
            </div>
          )}
          {busy ? (
            <button type="button" className="ku-btn" onClick={() => abort.current?.abort()}>
              <Loader2 size={16} className="animate-spin" />
              {T('stop')}
            </button>
          ) : (
            <button type="button" className="ku-btn ku-btn--accent" disabled={queue.length === 0 || reading || saving} onClick={run}>
              <Minimize2 size={16} />
              {allDone ? T('saveN', { n: queue.length }) : T('compressN', { n: queue.length })}
            </button>
          )}
        </>
      }
    >
      <div
        className="desk-stack"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          e.stopPropagation();
          void add(e.dataTransfer.files);
        }}
      >
        {queue.length > 0 && (
          <div className="desk-card">
            {queue.map((x) => {
              const Icon = KIND_ICON[x.kind] ?? FileText;
              const est = expected.get(x.id);
              const left = x.status === 'compressing' ? x.progress / 100 : est && x.originalBytes ? Math.min(1, est.bytes / x.originalBytes) : 1;
              return (
                <div key={x.id} className="desk-row">
                  <span className="desk-ico">{x.thumbnailDataUrl ? <img src={x.thumbnailDataUrl} alt="" /> : <Icon size={17} strokeWidth={1.7} />}</span>
                  <div className="desk-row__t">
                    <b>{x.fileName}</b>
                    <small>{x.status === 'error' ? x.errorMessage : est?.targetUnlikely ? T('cannotFit', { size: formatBytes(est.bytes) }) : formatBytes(x.originalBytes)}</small>
                  </div>
                  {(est || x.status === 'compressing') && (
                    <span className={`desk-meter${x.status === 'compressing' ? ' is-on' : ''}`} aria-hidden="true">
                      <i style={{ width: `${Math.max(4, left * 100)}%` }} />
                    </span>
                  )}
                  <span className="desk-n">{x.status === 'compressing' ? `${Math.round(x.progress)} %` : est ? (x.status === 'done' ? formatBytes(est.bytes) : T('about', { size: formatBytes(est.bytes) })) : ''}</span>
                  {x.status === 'done' && (
                    <button
                      type="button"
                      className="ku-btn desk-quiet is-icon"
                      aria-label={T(x.kind === 'pdf' ? 'openAfter' : 'see')}
                      data-ku-tip={T(x.kind === 'pdf' ? 'openAfter' : 'see')}
                      onClick={async () => {
                        const out = await readCompressedQueueItemBytes(x);
                        if (!out) return;
                        if (x.kind === 'pdf') await onOpenPdf(out.bytes, out.fileName);
                        else setLook({ name: out.fileName, video: x.kind === 'video', url: URL.createObjectURL(new Blob([out.bytes as BlobPart], { type: out.mimeType })) });
                      }}
                    >
                      {x.kind === 'pdf' ? <FolderOpen size={15} /> : <Eye size={15} />}
                    </button>
                  )}
                  <button
                    type="button"
                    className="ku-btn desk-quiet is-icon"
                    aria-label={T('remove')}
                    data-ku-tip={T('remove')}
                    disabled={busy}
                    onClick={() => {
                      if (x.outputPreviewUrl) URL.revokeObjectURL(x.outputPreviewUrl);
                      setQueue((prev) => prev.filter((y) => y.id !== x.id));
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <button type="button" className={`desk-drop${queue.length ? '' : ' is-tall'}`} disabled={busy || reading} onClick={() => input.current?.click()}>
          {reading ? <Loader2 size={17} className="animate-spin" /> : <Plus size={17} />}
          {T('addFiles')}
        </button>
        <section>
          <h2 className="desk-h">{T('willChange')}</h2>
          <div className="desk-card">
            {changes.map(([Icon, kind, what, format]) => (
              <div key={kind} className="desk-row is-slim">
                <Icon size={16} strokeWidth={1.7} />
                <b className="desk-kind">{kind}</b>
                <span className="desk-row__t desk-muted">{what}</span>
                <span className="desk-n">{format}</span>
              </div>
            ))}
          </div>
        </section>
        <input
          ref={input}
          type="file"
          multiple
          accept="application/pdf,image/*,video/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void add([...e.target.files]);
            e.target.value = '';
          }}
        />
        {look &&
          createPortal(
            <DialogOverlay onDismiss={closeLook} onClick={closeLook} className="desk-look" aria-label={look.name}>
              {look.video ? <video src={look.url} controls autoPlay onClick={(e) => e.stopPropagation()} /> : <img src={look.url} alt={look.name} />}
            </DialogOverlay>,
            document.body
          )}
      </div>
    </DeskPage>
  );
}
