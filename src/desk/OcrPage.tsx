import { useEffect, useRef, useState } from 'react';
import { Check, FileText, Image as ImageIcon, Loader2, Plus, ScanText, X } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { KaonaSelect } from '../components/KaonaSelect';
import { SetFold, SetSwitch } from '../components/KaoluUi';
import type { LoadedSourceDoc, PageAnnotation, PageDescriptor } from '../types/pdf';
import { documentFileBase, shortFileName } from '../utils/documentFileName';
import { pagesOfRange } from '../utils/mergePlan';
import { convertImageFileToPdfBytes, formatBytes, inspectPdfBytes } from '../utils/pdfEngine';
import { isProtectedPdfError } from '../utils/pdfProtection';
import { workspaceHasRedactions } from '../utils/redactionGeometry';
import { detectWorkspaceScannedStatus, makeWorkspaceSearchableWithOcr, OCR_LANGUAGE_OPTIONS } from '../utils/searchableOcrEngine';
import { deskText, type DeskKey } from './deskStrings';
import type { FilesRequest } from './filesRequest';
import { saveFiles, type OutputFile } from './output';
import { guardPage } from './pageHost';
import { DeskPage, Line, Seg } from './parts';

type Result = 'pdf' | 'txt' | 'md';
type Scope = 'scans' | 'all' | 'current' | 'some';

interface Item {
  id: string;
  name: string;
  /** Null for the document open in the window. */
  file: File | null;
  image: boolean;
  /** 0 until the file is read. */
  pages: number;
  /** Pages without words to select, from 0. */
  scans: number[];
  error?: string;
  state?: 'run' | 'done';
}

interface Props {
  language: AppLanguageCode;
  asked?: FilesRequest | null;
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  /** Hidden areas are painted before the words are read. */
  annotations: PageAnnotation[];
  activePageIndex: number;
  scans: number[];
  docTitle: string;
  /** The words are now under the pages of the open document. */
  onApply: (docs: LoadedSourceDoc[], words: number, pages: number) => void;
  onSaveBytes: (bytes: Uint8Array, name: string, mimeType: string, ext: string) => Promise<boolean>;
  showToast: (message: string) => void;
}

const OPEN = 'open';
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImage = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name);
const pdfOf = async (f: File) => (isPdf(f) ? new Uint8Array(await f.arrayBuffer()) : convertImageFileToPdfBytes(f));
/** Headings that say which page the words come from make no sense in plain text. */
const plain = (markdown: string) => markdown.replace(/^## Page \d+\n\n/gm, '');

/** Reads the words of scans and photos, of the open document or of several files. */
export function OcrPage({ language, asked, sourceDocs, pages, annotations, activePageIndex, scans, docTitle, onApply, onSaveBytes, showToast }: Props) {
  const T = (key: DeskKey, vars?: Record<string, string | number>) => deskText(language, key, vars);
  const [added, setAdded] = useState<Item[]>([]);
  const [withOpen, setWithOpen] = useState(!asked?.files.length);
  const [lang, setLang] = useState('fra+eng');
  const [result, setResult] = useState<Result>('pdf');
  const [scope, setScope] = useState<Scope>('scans');
  const [some, setSome] = useState('');
  const [sharper, setSharper] = useState(true);
  const [state, setState] = useState<Record<string, Item['state']>>({});
  const [percent, setPercent] = useState<number | null>(null);
  const [words, setWords] = useState<string | null>(null);
  const signal = useRef({ aborted: false });
  const input = useRef<HTMLInputElement>(null);

  const busy = percent !== null;
  const busyNow = useRef(busy);
  busyNow.current = busy;
  // While words are read, nothing else opens over it.
  useEffect(() => guardPage({ atRisk: () => busyNow.current, ask: () => undefined }), []);
  useEffect(() => () => void (signal.current.aborted = true), []);

  const items: Item[] = [
    ...(withOpen && pages.length ? [{ id: OPEN, name: docTitle, file: null, image: false, pages: pages.length, scans }] : []),
    ...added,
  ];
  const ready = items.filter((x) => !x.error && x.pages > 0);
  const chosen = pagesOfRange(some, pages.length);
  const usable = ready.length > 0 && !busy && items.every((x) => x.error || x.pages > 0) && (scope !== 'some' || Boolean(chosen));

  const add = (list: Iterable<File>) => {
    const fresh = [...list]
      .filter((f) => isPdf(f) || isImage(f))
      .map((file): Item => ({ id: crypto.randomUUID(), name: file.name, file, image: !isPdf(file), pages: isPdf(file) ? 0 : 1, scans: isPdf(file) ? [] : [0] }));
    setAdded((prev) => [...prev, ...fresh]);
    for (const it of fresh) {
      if (it.image) continue;
      void pdfOf(it.file!)
        .then((bytes) => inspectPdfBytes(bytes, it.name))
        .then(async ({ sourceDoc, pages: list }) => ({ pages: list.length, scans: (await detectWorkspaceScannedStatus([sourceDoc], list)).scannedPageIndices }))
        .catch((err: unknown) => ({ error: T(isProtectedPdfError(err) ? 'lockedFile' : 'badFile', { name: it.name }) }))
        .then((read) => setAdded((prev) => prev.map((x) => (x.id === it.id ? { ...x, ...read } : x))));
    }
  };
  const seen = useRef(0);
  useEffect(() => {
    if (!asked || asked.nonce === seen.current) return;
    seen.current = asked.nonce;
    add(asked.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  /** Pages to read: every one for a text; for a PDF, those that have no words yet. */
  const targets = (x: Item): number[] => {
    const all = Array.from({ length: x.pages }, (_, i) => i);
    if (x.id === OPEN && scope === 'current') return [Math.min(x.pages - 1, Math.max(0, activePageIndex))];
    if (x.id === OPEN && scope === 'some') return chosen ?? [];
    return scope === 'all' || result !== 'pdf' || !x.scans.length ? all : x.scans;
  };

  const run = async () => {
    if (!usable) return;
    signal.current = { aborted: false };
    const stop = signal.current;
    setWords(null);
    setState({});
    setPercent(0);
    const out: OutputFile[] = [];
    let text = '';
    let open: (() => void) | null = null;
    let at = '';
    try {
      for (const [i, x] of ready.entries()) {
        if (stop.aborted) break;
        at = x.name;
        setState((s) => ({ ...s, [x.id]: 'run' }));
        const source = x.file ? await inspectPdfBytes(await pdfOf(x.file), x.name).then((r) => ({ sourceDocs: [r.sourceDoc], pages: r.pages, annotations: [] })) : { sourceDocs, pages, annotations };
        const read = await makeWorkspaceSearchableWithOcr({
          ...source,
          targetPageIndices: targets(x),
          lang,
          enhanceContrast: sharper,
          signal: stop,
          onProgress: (p) => !stop.aborted && setPercent(Math.round(((i + p.overallPercent / 100) / ready.length) * 100)),
        });
        if (stop.aborted) break;
        // Words of a document with hidden areas stay in the document: they are neither shown nor saved.
        const secret = !x.file && workspaceHasRedactions(annotations, pages);
        const base = documentFileBase(x.name.replace(/\.[^.]+$/, ''), 'scan');
        if (result === 'pdf') {
          if (x.file) out.push({ name: shortFileName(`${base}-${T('textSuffix')}.pdf`), bytes: read.updatedSourceDocs[0].bytes, mimeType: 'application/pdf' });
          else open = () => onApply(read.updatedSourceDocs, read.recognizedWordsCount, read.processedPagesCount);
        } else if (secret) {
          showToast(T('ocrSecret'));
        } else {
          const body = result === 'md' ? `# ${x.name.replace(/\.[^.]+$/, '')}\n\n${read.extractedMarkdown}\n` : `${plain(read.extractedMarkdown)}\n`;
          text += (text ? '\n' : '') + body;
          out.push({ name: shortFileName(`${base}.${result}`), bytes: new TextEncoder().encode(body), mimeType: result === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8' });
        }
        setState((s) => ({ ...s, [x.id]: 'done' }));
      }
      if (stop.aborted) return;
      open?.();
      if (text) setWords(text);
      at = '';
      if (out.length) {
        const n = await saveFiles(out, onSaveBytes);
        if (n && n > 1) showToast(T('savedN', { n }));
      }
    } catch {
      showToast(at ? T('badFile', { name: at }) : T('notSaved'));
    } finally {
      setPercent(null);
      setState((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v === 'done')));
    }
  };

  const remove = (id: string) => (id === OPEN ? setWithOpen(false) : setAdded((prev) => prev.filter((x) => x.id !== id)));
  const drop = (e: React.DragEvent) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    if (!busy) add(e.dataTransfer.files);
  };
  const about = (x: Item) =>
    x.error ??
    [
      x.image ? T('onePhoto') : x.pages ? T('pagesN', { n: x.pages }) : '…',
      ...(x.pages && !x.image ? [x.scans.length === 0 ? T('hasText') : x.scans.length === x.pages ? T('noText') : T('someScans', { n: x.scans.length })] : []),
      ...(x.file ? [formatBytes(x.file.size)] : [T('openHere')]),
    ].join(', ');

  return (
    <DeskPage
      testId="desk-ocr"
      title={T('scanText')}
      note={T('ocrSub')}
      aside={
        <>
          <h2>{T('ocrLang')}</h2>
          <KaonaSelect aria-label={T('ocrLang')} className="k-input w-full" value={lang} disabled={busy} onChange={(e) => setLang(e.target.value)}>
            {OCR_LANGUAGE_OPTIONS.map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </KaonaSelect>
          <h2>{T('ocrResult')}</h2>
          <Seg
            label={T('ocrResult')}
            value={result}
            onChange={setResult}
            options={[
              { id: 'pdf', label: 'PDF' },
              { id: 'txt', label: T('text') },
              { id: 'md', label: 'Markdown' },
            ]}
          />
          <p className="desk-muted desk-gap">{T(result === 'pdf' ? 'ocrPdfNote' : 'ocrTextNote')}</p>
          <SetFold title={T('ocrMore')}>
            <div className="desk-chips is-stack" role="radiogroup" aria-label={T('pages')}>
              {(['scans', 'all', ...(items[0]?.id === OPEN ? (['current', 'some'] as const) : [])] as Scope[]).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={scope === s} disabled={busy} onClick={() => setScope(s)}>
                  {s === 'scans' ? T('onlyScans') : s === 'all' ? T('allPages') : s === 'current' ? T('pageN', { n: activePageIndex + 1 }) : T('somePages')}
                </button>
              ))}
            </div>
            {scope === 'some' && <input className="desk-field" value={some} placeholder="1-3, 7" aria-label={T('pagesHint')} aria-invalid={!chosen} onChange={(e) => setSome(e.target.value)} />}
            <Line label={T('sharper')} note={T('sharperNote')}>
              <SetSwitch label={T('sharper')} value={sharper} onChange={setSharper} />
            </Line>
          </SetFold>
        </>
      }
      foot={
        busy ? (
          <button type="button" className="ku-btn" onClick={() => (signal.current.aborted = true)}>
            <Loader2 size={16} className="animate-spin" />
            {`${T('stop')} · ${percent} %`}
          </button>
        ) : (
          <button type="button" className="ku-btn ku-btn--accent" disabled={!usable} onClick={run}>
            <ScanText size={16} />
            {T('readN', { n: ready.length })}
          </button>
        )
      }
    >
      <div className="desk-stack" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
        {items.length > 0 && (
          <div className="desk-card" role="list">
            {items.map((x) => (
              <div key={x.id} role="listitem" className="desk-row">
                <span className="desk-ico">{x.image ? <ImageIcon size={17} strokeWidth={1.7} /> : <FileText size={17} strokeWidth={1.7} />}</span>
                <div className="desk-row__t">
                  <b>{x.name}</b>
                  <small>{about(x)}</small>
                </div>
                {state[x.id] === 'run' && <Loader2 size={16} className="animate-spin" />}
                {state[x.id] === 'done' && <Check size={16} className="desk-ok" />}
                <button type="button" className="ku-btn desk-quiet is-icon" aria-label={T('remove')} data-ku-tip={T('remove')} disabled={busy} onClick={() => remove(x.id)}>
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
        <button type="button" className={`desk-drop${items.length ? '' : ' is-tall'}`} disabled={busy} onClick={() => input.current?.click()}>
          <Plus size={17} />
          {T('addFiles')}
        </button>
        {words && (
          <div className="desk-card desk-words">
            <textarea readOnly value={words} aria-label={T('text')} />
            <button type="button" className="ku-btn desk-small" onClick={() => void navigator.clipboard.writeText(words).then(() => showToast(T('copied')))}>
              {T('copyText')}
            </button>
          </div>
        )}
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
