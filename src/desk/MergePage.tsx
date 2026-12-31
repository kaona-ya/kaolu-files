import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Files, FileText, GripVertical, Image as ImageIcon, Loader2, Plus, X } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { SetSwitch } from '../components/KaoluUi';
import { compressMediaQueueItem, DEFAULT_MEDIA_COMPRESSOR_SETTINGS, inspectWebMediaFile } from '../utils/mediaCompressor';
import { shortFileName } from '../utils/documentFileName';
import { withExportPassword } from '../utils/exportPassword';
import { mergeFiles } from '../utils/mergeFiles';
import { mergePlan, pagesOfRange } from '../utils/mergePlan';
import { convertImageFileToPdfBytes, formatBytes } from '../utils/pdfEngine';
import { isProtectedPdfError, loadWritablePdf } from '../utils/pdfProtection';
import { moved } from './deskModel';
import { deskText } from './deskStrings';
import type { FilesRequest } from './filesRequest';
import { guardPage } from './pageHost';
import { DeskPage, Facts, Line, Seg } from './parts';

interface Item {
  id: string;
  file: File;
  image: boolean;
  /** 0 until the file is read. */
  pages: number;
  range: string;
  error?: string;
}

interface Props {
  language: AppLanguageCode;
  asked?: FilesRequest | null;
  onOpenPdf: (bytes: Uint8Array, title: string) => Promise<void> | void;
  onSaveBytes: (bytes: Uint8Array, name: string, mimeType: string, ext: string) => Promise<boolean>;
  showToast: (message: string) => void;
}

const isImage = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name);
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
/** Share of the size that is left, seen on scans; text pages shrink less. */
const LEFT = { original: 1, balanced: 0.45, compact: 0.28 };

export function MergePage({ language, asked, onOpenPdf, onSaveBytes, showToast }: Props) {
  const T = (key: Parameters<typeof deskText>[1], vars?: Record<string, string | number>) => deskText(language, key, vars);
  const [items, setItems] = useState<Item[]>([]);
  const [name, setName] = useState(() => T('mergeName'));
  const [pageSize, setPageSize] = useState<'original' | 'a4' | 'letter'>('original');
  const [quality, setQuality] = useState<'original' | 'balanced' | 'compact'>('original');
  const [contents, setContents] = useState(false);
  const [bookmarks, setBookmarks] = useState(true);
  const [numbers, setNumbers] = useState(false);
  const [blank, setBlank] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState('');
  const [openIt, setOpenIt] = useState(true);
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [over, setOver] = useState(-1);
  const dragged = useRef(-1);
  const input = useRef<HTMLInputElement>(null);

  const add = (list: Iterable<File>) => {
    const fresh = [...list]
      .filter((f) => isPdf(f) || isImage(f))
      .map((file): Item => ({ id: crypto.randomUUID(), file, image: !isPdf(file), pages: isPdf(file) ? 0 : 1, range: '' }));
    setItems((prev) => [...prev, ...fresh]);
    for (const it of fresh) {
      if (it.image) continue;
      void it.file
        .arrayBuffer()
        .then((buf) => loadWritablePdf(new Uint8Array(buf), { updateMetadata: false }))
        .then((doc) => ({ pages: doc.getPageCount() }))
        .catch((err: unknown) => ({ error: T(isProtectedPdfError(err) ? 'lockedFile' : 'badFile', { name: it.file.name }) }))
        .then((read) => setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, ...read } : x))));
    }
  };
  const seen = useRef(0);
  useEffect(() => {
    if (!asked || asked.nonce === seen.current) return;
    seen.current = asked.nonce;
    add(asked.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  const working = Boolean(busy);
  const busyNow = useRef(working);
  busyNow.current = working;
  // While the file is being made, nothing else opens over it.
  useEffect(() => guardPage({ atRisk: () => busyNow.current, ask: () => undefined }), []);

  const usable = items.filter((x) => !x.error);
  const plan = useMemo(
    () =>
      mergePlan(
        usable.map((x) => ({ id: x.id, name: x.file.name, pages: x.pages, range: x.range })),
        { contents, blankAfterOdd: blank }
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, contents, blank]
  );
  const weight = usable.reduce((sum, x) => sum + x.file.size * (x.pages ? (pagesOfRange(x.range, x.pages)?.length ?? 0) / x.pages : 1), 0) * LEFT[quality];
  const ready = usable.length > 1 && Boolean(plan) && usable.every((x) => x.pages > 0) && (!locked || Boolean(password.trim())) && !working;

  const run = async () => {
    if (!ready) return;
    let at = '';
    try {
      const files = [];
      for (const [i, x] of usable.entries()) {
        at = x.file.name;
        setBusy(`${i + 1} / ${usable.length}`);
        let bytes: Uint8Array;
        let source = x.file;
        if (quality !== 'original') {
          const settings = {
            ...DEFAULT_MEDIA_COMPRESSOR_SETTINGS,
            targetMaxMb: 0,
            imageFormat: 'jpeg' as const,
            imageQuality: quality === 'balanced' ? 0.82 : 0.66,
            imageMaxDimension: quality === 'balanced' ? 2400 : 1600,
            pdfPreset: quality,
          };
          const done = await compressMediaQueueItem(await inspectWebMediaFile(source), settings);
          if (done.outputBlob && done.outputBlob.size < source.size) source = new File([done.outputBlob], source.name, { type: done.outputMimeType });
          if (done.outputPreviewUrl) URL.revokeObjectURL(done.outputPreviewUrl);
        }
        bytes = x.image ? await convertImageFileToPdfBytes(source) : new Uint8Array(await source.arrayBuffer());
        files.push({ id: x.id, name: x.file.name, pages: x.pages, range: x.range, bytes });
      }
      at = '';
      const title = name.trim() || T('mergeName');
      const merged = await mergeFiles(files, {
        title,
        pageSize,
        contents,
        contentsTitle: T('contents'),
        rtl: language === 'ar',
        bookmarks,
        numbers,
        blankAfterOdd: blank,
        removeHidden: hidden,
      });
      const bytes = await withExportPassword(merged, { passwordProtected: locked, userPassword: password, allowPrinting: true, allowCopying: true, allowModifying: true });
      const saved = await onSaveBytes(bytes, shortFileName(`${title.replace(/\.pdf$/i, '')}.pdf`), 'application/pdf', 'pdf');
      busyNow.current = false;
      setBusy('');
      if (saved && openIt && !locked) await onOpenPdf(merged, title);
    } catch (err) {
      setBusy('');
      showToast(at ? T('badFile', { name: at }) : err instanceof Error ? err.message : String(err));
    }
  };

  const drop = (e: React.DragEvent) => {
    if (dragged.current >= 0 || !e.dataTransfer.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    add(e.dataTransfer.files);
  };

  return (
    <DeskPage
      testId="desk-merge"
      title={T('merge')}
      note={T('mergeSub')}
      aside={
        <>
          <h2>{T('fileName')}</h2>
          <input className="desk-field" value={name} aria-label={T('fileName')} onChange={(e) => setName(e.target.value)} />
          <h2>{T('pageSize')}</h2>
          <Seg
            label={T('pageSize')}
            value={pageSize}
            onChange={setPageSize}
            options={[
              { id: 'original', label: T('original') },
              { id: 'a4', label: 'A4' },
              { id: 'letter', label: 'Letter' },
            ]}
          />
          <h2>{T('quality')}</h2>
          <Seg
            label={T('quality')}
            value={quality}
            onChange={setQuality}
            options={[
              { id: 'original', label: T('original') },
              { id: 'balanced', label: T('balanced') },
              { id: 'compact', label: T('compact') },
            ]}
          />
          <h2>{T('inDoc')}</h2>
          <Line label={T('mToc')}>
            <SetSwitch label={T('mToc')} value={contents} onChange={setContents} />
          </Line>
          <Line label={T('mMarks')}>
            <SetSwitch label={T('mMarks')} value={bookmarks} onChange={setBookmarks} />
          </Line>
          <Line label={T('mNumbers')}>
            <SetSwitch label={T('mNumbers')} value={numbers} onChange={setNumbers} />
          </Line>
          <Line label={T('mBlank')} note={T('mBlankNote')}>
            <SetSwitch label={T('mBlank')} value={blank} onChange={setBlank} />
          </Line>
          <h2>{T('beforeShare')}</h2>
          <Line label={T('dropHidden')}>
            <SetSwitch label={T('dropHidden')} value={hidden} onChange={setHidden} />
          </Line>
          <Line label={T('askPassword')}>
            <SetSwitch label={T('askPassword')} value={locked} onChange={setLocked} />
          </Line>
          {locked && <input className="desk-field" type="password" autoComplete="new-password" value={password} placeholder={T('password')} aria-label={T('password')} onChange={(e) => setPassword(e.target.value)} />}
          {!locked && (
            <Line label={T('openAfter')}>
              <SetSwitch label={T('openAfter')} value={openIt} onChange={setOpenIt} />
            </Line>
          )}
        </>
      }
      foot={
        <>
          <Facts
            rows={[
              [T('format'), pageSize === 'original' ? 'PDF' : `PDF, ${pageSize === 'a4' ? 'A4' : 'Letter'}`],
              [T('pages'), usable.length ? (plan?.total ?? '?') : '0'],
              [T('size'), usable.length ? T('about', { size: formatBytes(weight) }) : '0'],
            ]}
          />
          <button type="button" className="ku-btn ku-btn--accent" disabled={!ready} onClick={run}>
            {working ? <Loader2 size={16} className="animate-spin" /> : <Files size={16} />}
            {working ? `${T('working')} ${busy}` : T('mergeN', { n: usable.length })}
          </button>
        </>
      }
    >
      <div onDragOver={(e) => dragged.current < 0 && e.preventDefault()} onDrop={drop} className="desk-stack">
        {items.length > 0 && (
          <div className="desk-card" role="list">
            {items.map((x, i) => {
              const bad = !x.error && x.pages > 0 && !pagesOfRange(x.range, x.pages);
              return (
                <div
                  key={x.id}
                  role="listitem"
                  className={`desk-row${over === i ? ' is-over' : ''}`}
                  draggable={!working && editing !== x.id}
                  onDragStart={(e) => {
                    dragged.current = i;
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('application/x-kaona-order', x.id);
                  }}
                  onDragOver={(e) => {
                    if (dragged.current < 0) return;
                    e.preventDefault();
                    setOver(i);
                  }}
                  onDragLeave={() => setOver(-1)}
                  onDrop={(e) => {
                    if (dragged.current < 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setItems(moved(items, dragged.current, i));
                    dragged.current = -1;
                    setOver(-1);
                  }}
                  onDragEnd={() => {
                    dragged.current = -1;
                    setOver(-1);
                  }}
                >
                  <GripVertical size={16} className="desk-grip" aria-hidden="true" />
                  <span className="desk-ico">{x.image ? <ImageIcon size={17} strokeWidth={1.7} /> : <FileText size={17} strokeWidth={1.7} />}</span>
                  <div className="desk-row__t">
                    <b>{x.file.name}</b>
                    <small>{x.error ?? `${x.pages ? T('pagesN', { n: x.pages }) : '…'}, ${formatBytes(x.file.size)}`}</small>
                  </div>
                  {x.pages > 1 &&
                    (editing === x.id || x.range ? (
                      <input
                        className="desk-field desk-range"
                        autoFocus={editing === x.id && !x.range}
                        value={x.range}
                        aria-label={T('pagesHint')}
                        aria-invalid={bad}
                        data-ku-tip={T('pagesHint')}
                        placeholder="1-3, 7"
                        onFocus={() => setEditing(x.id)}
                        onBlur={() => setEditing(null)}
                        onChange={(e) => setItems((prev) => prev.map((y) => (y.id === x.id ? { ...y, range: e.target.value } : y)))}
                      />
                    ) : (
                      <button type="button" className="ku-btn desk-quiet" data-ku-tip={T('pagesHint')} onClick={() => setEditing(x.id)}>
                        {T('allPages')}
                      </button>
                    ))}
                  <button type="button" className="ku-btn desk-quiet is-icon" aria-label={T('moveUp')} data-ku-tip={T('moveUp')} disabled={i === 0 || working} onClick={() => setItems(moved(items, i, i - 1))}>
                    <ArrowUp size={15} />
                  </button>
                  <button type="button" className="ku-btn desk-quiet is-icon" aria-label={T('moveDown')} data-ku-tip={T('moveDown')} disabled={i === items.length - 1 || working} onClick={() => setItems(moved(items, i, i + 1))}>
                    <ArrowDown size={15} />
                  </button>
                  <button type="button" className="ku-btn desk-quiet is-icon" aria-label={T('remove')} data-ku-tip={T('remove')} disabled={working} onClick={() => setItems(items.filter((y) => y.id !== x.id))}>
                    <X size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <button type="button" className={`desk-drop${items.length ? '' : ' is-tall'}`} disabled={working} onClick={() => input.current?.click()}>
          <Plus size={17} />
          {T('addFiles')}
        </button>
        <p className="desk-muted">{T('mergeIn')}</p>
        <input
          ref={input}
          type="file"
          multiple
          accept=".pdf,image/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
    </DeskPage>
  );
}
