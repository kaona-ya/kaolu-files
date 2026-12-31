import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, FileText, Film, Folder, FolderOpen, Image as ImageIcon, Loader2, Music, Plus, Repeat, X } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import type { ConvertInfo } from '../types/pdf';
import { convertString } from './convertStrings';
import { SetFold, SetRange, SetSwitch } from '../components/KaoluUi';
import { documentAs, readDocument, type TextFormat } from '../utils/convertDocument';
import { mergeFiles } from '../utils/mergeFiles';
import { formatBytes } from '../utils/pdfEngine';
import { isProtectedPdfError, loadWritablePdf } from '../utils/pdfProtection';
import { CONVERTIBLE_EXT, exampleBytes, FAMILIES, FAMILY_IDS, familyOf, FIRST_CHOICE, isAlready, type ConvertChoice, type Family } from './convertPlan';
import type { DeskIcon } from './deskModel';
import { deskText, type DeskKey } from './deskStrings';
import { guardPage } from './pageHost';
import { DeskPage, Line, Seg } from './parts';
import { eachPagePicture } from './pdfPreview';

interface Item {
  path: string;
  name: string;
  ext: string;
  family: Family;
  size: number;
  state?: 'wait' | 'run' | 'done' | 'error';
  progress?: number;
  note?: string;
}

interface Props {
  language: AppLanguageCode;
  /** Files chosen in the Files page. */
  asked: { paths: string[]; nonce: number };
  onChanged: () => void;
  showToast: (message: string) => void;
}

const ICON: Record<Family, DeskIcon> = { audio: Music, video: Film, image: ImageIcon, doc: FileText };
const NAME: Record<Family, DeskKey> = { audio: 'sound', video: 'videos', image: 'photos', doc: 'documents' };
const EXAMPLE: Record<Family, DeskKey> = { audio: 'ex.audio', video: 'ex.video', image: 'ex.image', doc: 'ex.doc' };
const fileName = (path: string) => path.split(/[\\/]/).pop() || path;

export function ConvertPage({ language, asked, onChanged, showToast }: Props) {
  const T = (key: DeskKey, vars?: Record<string, string | number>) => deskText(language, key, vars);
  const C = (key: Parameters<typeof convertString>[1], vars?: Record<string, string | number>) => convertString(language, key, vars);
  const desktop = window.kaonaDesktop;
  const api = desktop?.library;
  const [items, setItems] = useState<Item[]>([]);
  const [family, setFamily] = useState<Family>('audio');
  const [to, setTo] = useState<Record<Family, string>>({ audio: 'mp3', video: 'mp4', image: 'jpg', doc: 'pdf' });
  const [choice, setChoice] = useState<ConvertChoice>(FIRST_CHOICE);
  const [folder, setFolder] = useState<string | null>(null);
  const [info, setInfo] = useState<ConvertInfo | null>(null);
  const [wrongFfmpeg, setWrongFfmpeg] = useState(false);
  const [busy, setBusy] = useState(false);
  const stopped = useRef(false);
  const set = (patch: Partial<ConvertChoice>) => {
    setChoice((c) => ({ ...c, ...patch }));
    setItems((prev) => prev.map((x) => ({ ...x, state: undefined, note: undefined })));
  };
  useEffect(() => void api?.convertInfo().then(setInfo), [api]);

  const add = (found: Array<{ path: string; size?: number }>) => {
    const fresh = found.flatMap(({ path, size }): Item[] => {
      const name = fileName(path);
      const ext = (name.includes('.') ? name.split('.').pop()! : '').toLowerCase();
      const kind = familyOf(ext);
      return kind ? [{ path, name, ext, family: kind, size: size ?? 0 }] : [];
    });
    if (fresh.length === 0) return;
    setItems((prev) => [...prev, ...fresh.filter((x) => !prev.some((y) => y.path === x.path))]);
    setFamily(fresh[0].family);
  };
  const pick = async () => {
    const res = await api?.pickFiles?.(CONVERTIBLE_EXT);
    if (res?.entries) add(res.entries);
  };
  const seen = useRef(0);
  useEffect(() => {
    if (asked.nonce === seen.current) return;
    seen.current = asked.nonce;
    add(asked.paths.map((path) => ({ path })));
  }, [asked]);

  const atRisk = useRef(false);
  atRisk.current = busy;
  useEffect(() => guardPage({ atRisk: () => atRisk.current, ask: () => undefined }), []);

  const patch = (path: string, change: Partial<Item>) => setItems((prev) => prev.map((x) => (x.path === path ? { ...x, ...change } : x)));
  const canMake = (f: Family, target: string) => f === 'doc' || !info || info.presets.includes(target);
  const ready = items.filter((x) => x.state !== 'done' && canMake(x.family, to[x.family]) && !isAlready(x.ext, to[x.family]));

  const errorText = (code: string | undefined, name: string) => {
    if (code === 'too-large' || code === 'too-long' || code === 'too-many-pixels') return C('refused');
    if (code === 'timeout' || code === 'stalled') return C('timedOut');
    if (code === 'locked') return T('lockedFile', { name });
    if (code === 'canceled') return undefined;
    return T('notConverted');
  };

  const convertDocument = async (x: Item) => {
    const target = to.doc;
    const read = await api?.readFile?.(x.path);
    if (!read?.ok || !read.bytes) throw new Error(read?.error);
    const doc = await readDocument(new File([read.bytes as BlobPart], x.name));
    const write = async (bytes: Uint8Array, page?: number) => {
      const res = await api?.convertWrite?.({ sourcePath: x.path, ext: target, buffer: bytes, page, dirPath: folder ?? undefined });
      if (!res?.ok) throw new Error(res?.error);
      return bytes.byteLength;
    };
    if (target === 'jpg' || target === 'png') {
      let sum = 0;
      await eachPagePicture(doc.pdf, choice.dpi, target === 'jpg' ? 'image/jpeg' : 'image/png', async (picture, page, total) => {
        if (stopped.current) throw new Error('canceled');
        sum += await write(picture, total > 1 ? page : undefined);
        patch(x.path, { progress: page / total });
      });
      return sum;
    }
    if (target !== 'pdf') return write(await documentAs(doc, x.name, target as TextFormat));
    if (choice.pageSize === 'original') return write(doc.pdf);
    const count = (await loadWritablePdf(doc.pdf)).getPageCount();
    const source = { id: x.path, name: x.name, bytes: doc.pdf, pages: count, range: '' };
    return write(
      await mergeFiles([source], {
        title: x.name.replace(/\.[^.]+$/, ''),
        pageSize: choice.pageSize,
        contents: false,
        contentsTitle: '',
        bookmarks: false,
        numbers: false,
        blankAfterOdd: false,
        removeHidden: false,
      })
    );
  };

  const run = async () => {
    if (!api || busy || ready.length === 0) return;
    const todo = [...ready];
    stopped.current = false;
    setBusy(true);
    let good = 0;
    const media = todo.filter((x) => x.family !== 'doc');
    todo.forEach((x) => patch(x.path, { state: 'wait', note: undefined, progress: 0 }));
    const off = api.onConvertProgress((p) => {
      const x = media[p.index];
      if (x) patch(x.path, { state: 'run', progress: p.fraction });
      if (p.index > 0) patch(media[p.index - 1].path, { state: 'done' });
    });
    try {
      if (media.length > 0) {
        const { dpi: _dpi, pageSize: _pageSize, ...options } = choice;
        const res = await api.convert(
          media.map((x) => ({ path: x.path, preset: to[x.family], options })),
          folder ?? undefined
        );
        for (const [i, x] of media.entries()) {
          const r = res.results[i];
          if (r?.ok) good++;
          const canceled = r?.error === 'canceled';
          patch(x.path, r?.ok ? { state: 'done', note: r.bytes ? formatBytes(r.bytes) : undefined } : { state: canceled ? undefined : 'error', note: errorText(r?.error ?? res.error, x.name) });
        }
      }
      for (const x of todo.filter((y) => y.family === 'doc')) {
        if (stopped.current) {
          patch(x.path, { state: undefined });
          continue;
        }
        patch(x.path, { state: 'run', progress: 0.3 });
        try {
          patch(x.path, { state: 'done', note: formatBytes(await convertDocument(x)) });
          good++;
        } catch (err) {
          const code = isProtectedPdfError(err) ? 'locked' : err instanceof Error ? err.message : '';
          patch(x.path, { state: code === 'canceled' ? undefined : 'error', note: errorText(code, x.name) });
        }
      }
      if (good > 0) onChanged();
      showToast(good < todo.length && !stopped.current ? `${C('done', { count: good })}. ${C('failed', { count: todo.length - good })}` : C('done', { count: good }));
    } finally {
      off();
      setBusy(false);
    }
  };
  const stop = () => {
    stopped.current = true;
    void api?.cancelConvert();
  };

  const target = to[family];
  const lossy = ['mp3', 'm4a', 'opus'].includes(target);
  const sound = lossy || target === 'wav' || target === 'flac';
  const picture = target === 'jpg' || target === 'png' || target === 'webp';
  const noQuality = <p className="desk-muted">{T('keepsAll', { n: target.toUpperCase() })}</p>;

  return (
    <DeskPage
      testId="desk-convert"
      title={T('convert')}
      note={T('convertSub')}
      aside={
        <fieldset disabled={busy} className="desk-plain">
          <h2 className="desk-to">{T('famTo', { family: T(NAME[family]), n: target.toUpperCase() })}</h2>
          <p className="desk-muted">{T(`to.${target}` as DeskKey)}</p>
          {sound && (
            <>
              <h2>{T('soundQuality')}</h2>
              {lossy ? <Seg label={T('soundQuality')} value={String(choice.kbps)} options={['128', '192', '256', '320'].map((id) => ({ id, label: id }))} onChange={(id) => set({ kbps: Number(id) })} /> : noQuality}
              <Line label={T('sameVolume')}>
                <SetSwitch label={T('sameVolume')} value={choice.sameVolume} onChange={(sameVolume) => set({ sameVolume })} />
              </Line>
              {family === 'audio' && (
                <Line label={T('keepTags')}>
                  <SetSwitch label={T('keepTags')} value={choice.keepTags} onChange={(keepTags) => set({ keepTags })} />
                </Line>
              )}
            </>
          )}
          {target === 'mp4' && (
            <>
              <h2>{T('pictureSize')}</h2>
              <Seg label={T('pictureSize')} value={String(choice.lines)} options={[...['540', '720', '1080'].map((id) => ({ id, label: `${id}p` })), { id: '0', label: T('original') }]} onChange={(id) => set({ lines: Number(id) })} />
              <h2>{T('quality')}</h2>
              <Seg
                label={T('quality')}
                value={choice.videoQuality}
                options={[
                  { id: 'small', label: T('small') },
                  { id: 'balanced', label: T('q.balanced') },
                  { id: 'high', label: T('high') },
                ]}
                onChange={(videoQuality) => set({ videoQuality })}
              />
              <Line label={T('keepSound')}>
                <SetSwitch label={T('keepSound')} value={choice.sound} onChange={(on) => set({ sound: on })} />
              </Line>
            </>
          )}
          {picture && family !== 'doc' && (
            <>
              <h2>{T('longSide')}</h2>
              <Seg label={T('longSide')} value={String(choice.side)} options={[...['1280', '1920', '2560'].map((id) => ({ id, label: id })), { id: '0', label: 'Max' }]} onChange={(id) => set({ side: Number(id) })} />
              <h2>{T('quality')}</h2>
              {target === 'png' ? noQuality : <SetRange label={T('quality')} min={30} max={95} unit="" value={choice.imageQuality} onChange={(imageQuality) => set({ imageQuality })} />}
            </>
          )}
          {picture && family === 'doc' && (
            <>
              <h2>{T('sharpness')}</h2>
              <Seg label={T('sharpness')} value={String(choice.dpi)} options={['96', '150', '300'].map((id) => ({ id, label: id }))} onChange={(id) => set({ dpi: Number(id) })} />
              <p className="desk-muted desk-gap">{T('onePerPage')}</p>
            </>
          )}
          {target === 'pdf' && (
            <>
              <h2>{T('pageSize')}</h2>
              <Seg
                label={T('pageSize')}
                value={choice.pageSize}
                options={[
                  { id: 'original', label: T('original') },
                  { id: 'a4', label: 'A4' },
                  { id: 'letter', label: 'Letter' },
                ]}
                onChange={(pageSize) => set({ pageSize })}
              />
            </>
          )}
          {family === 'doc' && !picture && target !== 'pdf' && <p className="desk-muted desk-gap">{T('wordsOnly')}</p>}
          <h2>{T('saving')}</h2>
          <button
            type="button"
            className="desk-field desk-where"
            title={folder ?? undefined}
            onClick={async () => {
              const res = await desktop?.chooseOutputDirectory?.();
              if (res?.dirPath) setFolder(res.dirPath);
            }}
          >
            <Folder size={16} strokeWidth={1.7} />
            <span>{folder ? fileName(folder) || folder : T('sameFolder')}</span>
          </button>
          {folder && (
            <button type="button" className="desk-link desk-gap" onClick={() => setFolder(null)}>
              {T('sameFolder')}
            </button>
          )}
          <p className="desk-muted desk-gap">{T('keepsFiles')}</p>
          {info && (
            <div className="desk-folds desk-gap">
              <SetFold title="FFmpeg" note={C('usesBundled')}>
                <div data-testid="convert-ffmpeg">
                  {info.changedPath ? (
                    <p className="desk-muted" data-testid="ffmpeg-changed">
                      {C('customChanged', { path: info.changedPath })}
                    </p>
                  ) : info.source === 'custom' && info.path ? (
                    <p className="desk-muted">{C('usesCustom', { path: info.path })}</p>
                  ) : info.custom ? (
                    <p className="desk-muted">{C('customMissing', { path: info.custom })}</p>
                  ) : info.source === 'system' && info.path ? (
                    <p className="desk-muted">{C('usesSystem', { path: info.path })}</p>
                  ) : null}
                  {wrongFfmpeg && <p className="desk-muted">{C('notFfmpeg')}</p>}
                  <div className="desk-actions">
                    {info.notice && (
                      <>
                        <button type="button" className="ku-btn desk-small" onClick={() => api?.openFfmpegNotice('license')} data-testid="ffmpeg-license">
                          {C('license')}
                        </button>
                        <button type="button" className="ku-btn desk-small" onClick={() => api?.openFfmpegNotice('source')} data-testid="ffmpeg-source">
                          {C('source')}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="ku-btn desk-small"
                      data-testid="ffmpeg-choose"
                      onClick={async () => {
                        const res = await api?.chooseFfmpeg();
                        if (!res) return;
                        setInfo(res.info);
                        setWrongFfmpeg(!res.ok && res.error === 'not-ffmpeg');
                      }}
                    >
                      {C('choose')}
                    </button>
                    {(info.custom || info.changedPath) && (
                      <button type="button" className="ku-btn desk-small" data-testid="ffmpeg-reset" onClick={async () => setInfo((await api!.resetFfmpeg()).info)}>
                        {C('reset')}
                      </button>
                    )}
                  </div>
                </div>
              </SetFold>
            </div>
          )}
        </fieldset>
      }
      foot={
        <>
          <div className="desk-sum">
            <span>{T(family === 'video' && picture ? 'ex.frame' : EXAMPLE[family])}</span>
            <b>{T('about', { size: formatBytes(exampleBytes(family, target, choice)) })}</b>
          </div>
          {busy ? (
            <button type="button" className="ku-btn" onClick={stop}>
              <Loader2 size={16} className="animate-spin" />
              {T('stop')}
            </button>
          ) : (
            <button type="button" className="ku-btn ku-btn--accent" disabled={ready.length === 0} onClick={run} data-testid="convert-run">
              <Repeat size={16} />
              {ready.length ? C('start', { count: ready.length }) : T('convert')}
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
          add([...e.dataTransfer.files].flatMap((f) => (desktop?.pathOfFile?.(f) ? [{ path: desktop.pathOfFile(f), size: f.size }] : [])));
        }}
      >
        <div className="desk-card">
          {FAMILY_IDS.map((id) => {
            const Icon = ICON[id];
            return (
              <div key={id} className="desk-fam" aria-current={id === family ? 'true' : undefined}>
                <button type="button" className="desk-fam__name" onClick={() => setFamily(id)}>
                  <Icon size={16} strokeWidth={1.7} />
                  <b>{T(NAME[id])}</b>
                </button>
                <div className="desk-fam__in">
                  {FAMILIES[id].shown.map((ext) => (
                    <span key={ext} className={isAlready(ext, to[id]) ? 'is-same' : undefined}>
                      {ext}
                    </span>
                  ))}
                </div>
                <ArrowRight size={16} className="rtl-flip" />
                <div className="desk-fam__out" role="radiogroup" aria-label={T('famTo', { family: T(NAME[id]), n: '' })}>
                  {FAMILIES[id].to.map((ext) => (
                    <button
                      key={ext}
                      type="button"
                      role="radio"
                      aria-checked={to[id] === ext}
                      disabled={busy || !canMake(id, ext)}
                      data-ku-tip={T(`to.${ext}` as DeskKey)}
                      onClick={() => {
                        setFamily(id);
                        setTo((prev) => ({ ...prev, [id]: ext }));
                        setItems((prev) => prev.map((x) => (x.family === id ? { ...x, state: undefined, note: undefined } : x)));
                      }}
                    >
                      {ext}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {info?.ffmpeg === false && <p className="desk-muted">{C('noFfmpeg')}</p>}
        {items.length > 0 && (
          <div className="desk-card">
            {items.map((x) => {
              const Icon = ICON[x.family];
              const same = isAlready(x.ext, to[x.family]);
              return (
                <div key={x.path} className="desk-row" data-convert-file={x.name} title={x.path}>
                  <span className="desk-ico">
                    <Icon size={17} strokeWidth={1.7} />
                  </span>
                  <div className="desk-row__t">
                    <b>{x.name}</b>
                    <small>{x.state === 'error' ? x.note : same ? T('already', { n: x.ext.toUpperCase() }) : x.size ? formatBytes(x.size) : ''}</small>
                  </div>
                  <span className="desk-n">
                    {x.state === 'run' || x.state === 'wait' ? `${Math.round((x.progress ?? 0) * 100)} %` : x.state === 'done' ? x.note : `${x.ext.toUpperCase()} → ${to[x.family].toUpperCase()}`}
                  </span>
                  {x.state === 'done' && <Check size={16} className="desk-ok" />}
                  <button type="button" className="ku-btn desk-quiet is-icon" aria-label={T('remove')} data-ku-tip={T('remove')} disabled={busy} onClick={() => setItems((prev) => prev.filter((y) => y.path !== x.path))}>
                    <X size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <button type="button" className={`desk-drop${items.length ? '' : ' is-mid'}`} disabled={busy} onClick={pick}>
          {items.length ? <Plus size={17} /> : <FolderOpen size={17} />}
          {T('addFiles')}
        </button>
      </div>
    </DeskPage>
  );
}
