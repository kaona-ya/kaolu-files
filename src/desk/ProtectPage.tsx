import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, FileText, Image as ImageIcon, Loader2, Plus, ShieldCheck, X } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import type { LoadedSourceDoc, PageAnnotation, PageDescriptor } from '../types/pdf';
import { SetFold, SetRange, SetSwitch } from '../components/KaoluUi';
import { ANTI_USURPATION_COLORS, ANTI_USURPATION_PRESETS, buildAntiUsurpationDossierPdf, type AntiUsurpationConfig, type AntiUsurpationPresetId, type DossierInputPiece } from '../utils/antiUsurpationEngine';
import { shortFileName } from '../utils/documentFileName';
import { withExportPassword } from '../utils/exportPassword';
import { refusalText } from '../utils/failureText';
import { withoutHiddenData } from '../utils/mergeFiles';
import { formatBytes } from '../utils/pdfEngine';
import { loadWritablePdf } from '../utils/pdfProtection';
import { redactionSafeWorkspace } from '../utils/redactionSafeWorkspace';
import { PDFDocument } from 'pdf-lib';
import { deskText } from './deskStrings';
import type { FilesRequest } from './filesRequest';
import { saveFiles, type OutputFile, type SaveOne } from './output';
import { guardPage } from './pageHost';
import { DeskPage, Line, Seg } from './parts';
import { drawFirstPage } from './pdfPreview';

interface Props {
  language: AppLanguageCode;
  asked?: FilesRequest | null;
  /** The document open in the window, with its annotations. */
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  annotations: PageAnnotation[];
  docTitle: string;
  applicantName?: string;
  onHideParts: () => void;
  onOpenPdf: (bytes: Uint8Array, title: string) => Promise<void> | void;
  onSaveBytes: SaveOne;
  showToast: (message: string) => void;
}

const OPEN = 'open';
const isPdf = (name: string, type = '') => type === 'application/pdf' || /\.pdf$/i.test(name);
const TAKES = /\.(pdf|png|jpe?g|webp)$/i;
const MAIN: AntiUsurpationPresetId[] = ['rental', 'bank-loan', 'employment'];
const LIMITS = [0, 1, 2, 5, 10];

/** The file with its first page only: what the preview marks. */
async function firstPage(piece: DossierInputPiece): Promise<DossierInputPiece> {
  if (!isPdf(piece.fileName, piece.mimeOrExt)) return piece;
  const source = await loadWritablePdf(piece.bytes);
  const one = await PDFDocument.create();
  one.addPage((await one.copyPages(source, [0]))[0]);
  return { ...piece, bytes: await one.save() };
}

export function ProtectPage({ language, asked, sourceDocs, pages, annotations, docTitle, applicantName = '', onHideParts, onOpenPdf, onSaveBytes, showToast }: Props) {
  const T = (key: Parameters<typeof deskText>[1], vars?: Record<string, string | number>) => deskText(language, key, vars);
  const hasDoc = pages.length > 0 && sourceDocs.length > 0;
  const [pieces, setPieces] = useState<DossierInputPiece[]>([]);
  const [shown, setShown] = useState(hasDoc ? OPEN : '');
  const [config, setConfig] = useState<AntiUsurpationConfig>(() => ({
    presetId: 'rental',
    recipient: '',
    purpose: ANTI_USURPATION_PRESETS[0].defaultPurpose,
    dateStr: new Date().toLocaleDateString(language === 'ar' ? 'fr-FR' : language),
    applicantName,
    colorId: 'security-red',
    density: 'dense',
    opacity: 0.24,
    angleDeg: -30,
    includeGuillocheWaves: true,
    includeBottomLegalBanner: true,
    generateCoverSummaryPage: false,
    dossierTitle: '',
    targetMaxSizeMb: null,
  }));
  const [together, setTogether] = useState(true);
  const [hidden, setHidden] = useState(true);
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState('');
  const [openIt, setOpenIt] = useState(false);
  const [busy, setBusy] = useState('');
  const [drawing, setDrawing] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const firsts = useRef(new Map<string, Promise<DossierInputPiece>>());
  const set = (patch: Partial<AntiUsurpationConfig>) => setConfig((c) => ({ ...c, ...patch }));

  const add = async (list: Iterable<File>) => {
    const files = [...list].filter((f) => TAKES.test(f.name));
    if (files.length === 0) return;
    const fresh = await Promise.all(
      files.map(async (f): Promise<DossierInputPiece> => ({
        id: crypto.randomUUID(),
        fileName: f.name,
        pieceLabel: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || f.name,
        bytes: new Uint8Array(await f.arrayBuffer()),
        mimeOrExt: f.type || f.name.split('.').pop() || 'pdf',
      }))
    );
    setPieces((prev) => [...prev, ...fresh]);
    setShown(fresh[0].id);
  };
  const seen = useRef(0);
  useEffect(() => {
    if (!asked || asked.nonce === seen.current) return;
    seen.current = asked.nonce;
    void add(asked.files);
  }, [asked]);

  const atRisk = useRef(false);
  atRisk.current = Boolean(busy);
  useEffect(() => guardPage({ atRisk: () => atRisk.current, ask: () => undefined }), []);

  const current = pieces.find((p) => p.id === shown);
  const useDoc = shown === OPEN && hasDoc;
  // The real page with the real marks, drawn again a moment after the last change.
  useEffect(() => {
    if (!useDoc && !current) return;
    let stopped = false;
    const timer = window.setTimeout(async () => {
      setDrawing(true);
      try {
        const plain = { ...config, generateCoverSummaryPage: false, targetMaxSizeMb: null };
        let marked;
        if (useDoc) {
          const view = await redactionSafeWorkspace({ sourceDocs, pages: pages.slice(0, 1), annotations });
          marked = await buildAntiUsurpationDossierPdf({ config: plain, mode: 'active-workspace', sourceDocs: view.sourceDocs, pages: view.pages.slice(0, 1), uploadedPieces: [] });
        } else {
          const kept = firsts.current;
          if (!kept.has(current!.id)) kept.set(current!.id, firstPage(current!));
          marked = await buildAntiUsurpationDossierPdf({ config: plain, mode: 'multi-pieces', sourceDocs: [], pages: [], uploadedPieces: [await kept.get(current!.id)!] });
        }
        const box = stage.current;
        if (stopped || !box || !canvas.current) return;
        await drawFirstPage(marked.pdfBytes, canvas.current, { width: Math.min(640, box.clientWidth - 48), height: box.clientHeight - 32 }, () => stopped);
      } catch (err) {
        if (!stopped) showToast(refusalText(err, language) ?? T('badFile', { name: current?.fileName ?? docTitle }));
      } finally {
        if (!stopped) setDrawing(false);
      }
    }, 260);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, current, useDoc, config.presetId, config.recipient, config.purpose, config.dateStr, config.colorId, config.density, config.opacity, config.includeGuillocheWaves, config.includeBottomLegalBanner]);

  const several = !useDoc && pieces.length > 1;
  const ready = (useDoc || pieces.length > 0) && (!locked || Boolean(password.trim())) && !busy;
  const save = async () => {
    if (!ready) return;
    setBusy(T('working'));
    try {
      const jobs: Array<{ name: string; pieces: DossierInputPiece[] }> = useDoc
        ? [{ name: docTitle, pieces: [] }]
        : several && !together
          ? pieces.map((p) => ({ name: p.pieceLabel, pieces: [p] }))
          : [{ name: config.dossierTitle || pieces[0].pieceLabel, pieces }];
      const files: OutputFile[] = [];
      let plain: Uint8Array | null = null;
      let missed = false;
      for (const job of jobs) {
        const view = useDoc ? await redactionSafeWorkspace({ sourceDocs, pages, annotations }) : { sourceDocs: [], pages: [] };
        const made = await buildAntiUsurpationDossierPdf({
          config: { ...config, dossierTitle: job.name, generateCoverSummaryPage: several && together && config.generateCoverSummaryPage },
          mode: useDoc ? 'active-workspace' : 'multi-pieces',
          sourceDocs: view.sourceDocs,
          pages: view.pages,
          uploadedPieces: job.pieces,
        });
        missed ||= made.targetReached === false;
        const bytes = hidden ? await withoutHiddenData(made.pdfBytes) : made.pdfBytes;
        plain ??= bytes;
        files.push({
          name: shortFileName(`${job.name.replace(/\.[^.]{2,5}$/, '')} ${T('protectedName')}.pdf`),
          bytes: await withExportPassword(bytes, { passwordProtected: locked, userPassword: password, allowPrinting: true, allowCopying: false, allowModifying: false }),
          mimeType: 'application/pdf',
        });
      }
      const written = await saveFiles(files, onSaveBytes);
      if (written) {
        if (missed) showToast(T('cannotFit', { size: formatBytes(Math.max(...files.map((f) => f.bytes.byteLength))) }));
        else if (written > 1) showToast(T('savedN', { n: written }));
        atRisk.current = false;
        if (openIt && plain) await onOpenPdf(plain, files[0].name.replace(/\.pdf$/i, ''));
      }
    } catch (err) {
      showToast(refusalText(err, language) ?? T('badFile', { name: err instanceof Error ? err.message : '' }));
    } finally {
      setBusy('');
    }
  };

  const reason = MAIN.includes(config.presetId) ? config.presetId : 'other';
  const pickReason = (id: AntiUsurpationPresetId) => set({ presetId: id, purpose: ANTI_USURPATION_PRESETS.find((p) => p.id === id)!.defaultPurpose });
  const preset = ANTI_USURPATION_PRESETS.find((p) => p.id === config.presetId)!;
  const empty = !hasDoc && pieces.length === 0;
  const chips = useMemo(
    () => [...(hasDoc ? [{ id: OPEN, label: docTitle, image: false }] : []), ...pieces.map((p) => ({ id: p.id, label: p.pieceLabel, image: !isPdf(p.fileName, p.mimeOrExt) }))],
    [hasDoc, docTitle, pieces]
  );

  return (
    <DeskPage
      testId="desk-protect"
      title={T('protect')}
      note={T('protectSub')}
      fill
      aside={
        <fieldset disabled={Boolean(busy)} className="desk-plain">
          <h2>{T('across')}</h2>
          <input className="desk-field" value={config.recipient} placeholder={T('whoFor')} aria-label={T('whoFor')} onChange={(e) => set({ recipient: e.target.value })} />
          <div className="desk-gap">
            <Seg
              label={T('reason')}
              value={reason}
              options={[
                { id: 'rental', label: T('rental') },
                { id: 'bank-loan', label: T('bank') },
                { id: 'employment', label: T('job') },
                { id: 'other', label: T('other') },
              ]}
              onChange={(id) => pickReason(id === 'other' ? 'custom' : (id as AntiUsurpationPresetId))}
            />
          </div>
          {reason === 'other' && (
            <div className="desk-chips desk-gap" role="radiogroup" aria-label={T('other')}>
              {ANTI_USURPATION_PRESETS.filter((p) => !MAIN.includes(p.id)).map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={p.id === config.presetId} onClick={() => pickReason(p.id)}>
                  {p.label}
                </button>
              ))}
            </div>
          )}
          <Line label={T('lines')}>
            <Seg
              label={T('lines')}
              value={config.density}
              options={[
                { id: 'balanced', label: T('airy') },
                { id: 'dense', label: T('close') },
                { id: 'maximum', label: T('dense') },
              ]}
              onChange={(density) => set({ density })}
            />
          </Line>
          <Line label={T('ink')}>
            <span className="desk-inks" role="radiogroup" aria-label={T('ink')}>
              {ANTI_USURPATION_COLORS.map((c) => (
                <button key={c.id} type="button" role="radio" aria-checked={config.colorId === c.id} aria-label={c.label} data-ku-tip={c.label} style={{ background: c.hex }} onClick={() => set({ colorId: c.id })} />
              ))}
            </span>
          </Line>
          <SetFold title={T('set.more')} note={T('protectMore')}>
            <h3>{T('sentence')}</h3>
            <input className="desk-field" value={config.purpose} placeholder={preset.defaultPurpose} aria-label={T('sentence')} onChange={(e) => set({ purpose: e.target.value })} />
            <h3>{T('date')}</h3>
            <input className="desk-field" value={config.dateStr} aria-label={T('date')} onChange={(e) => set({ dateStr: e.target.value })} />
            <Line label={T('strength')}>
              <SetRange label={T('strength')} min={12} max={38} unit="%" value={Math.round(config.opacity * 100)} onChange={(v) => set({ opacity: v / 100 })} />
            </Line>
            <Line label={T('waves')}>
              <SetSwitch label={T('waves')} value={config.includeGuillocheWaves} onChange={(on) => set({ includeGuillocheWaves: on })} />
            </Line>
            <Line label={T('band')}>
              <SetSwitch label={T('band')} value={config.includeBottomLegalBanner} onChange={(on) => set({ includeBottomLegalBanner: on })} />
            </Line>
          </SetFold>
          {several && (
            <>
              <h2>{T('severalFiles')}</h2>
              <Line label={T('onePdf')}>
                <SetSwitch label={T('onePdf')} value={together} onChange={setTogether} />
              </Line>
              {together && (
                <>
                  <Line label={T('cover')} note={T('coverNote')}>
                    <SetSwitch label={T('cover')} value={config.generateCoverSummaryPage} onChange={(on) => set({ generateCoverSummaryPage: on })} />
                  </Line>
                  <input className="desk-field desk-gap" value={config.dossierTitle} placeholder={T('fileName')} aria-label={T('fileName')} onChange={(e) => set({ dossierTitle: e.target.value })} />
                </>
              )}
            </>
          )}
          <h2>{T('noAbove')}</h2>
          <Seg label={T('noAbove')} value={String(config.targetMaxSizeMb ?? 0)} options={LIMITS.map((n) => ({ id: String(n), label: n ? String(n) : T('off') }))} onChange={(id) => set({ targetMaxSizeMb: Number(id) || null })} />
          <h2>{T('also')}</h2>
          <Line label={T('askPassword')}>
            <SetSwitch label={T('askPassword')} value={locked} onChange={setLocked} />
          </Line>
          {locked && <input className="desk-field" type="password" autoComplete="new-password" value={password} placeholder={T('password')} aria-label={T('password')} onChange={(e) => setPassword(e.target.value)} />}
          <Line label={T('dropHidden')} note={T('set.cleanNote')}>
            <SetSwitch label={T('dropHidden')} value={hidden} onChange={setHidden} />
          </Line>
          <Line label={T('openAfter')}>
            <SetSwitch label={T('openAfter')} value={openIt} onChange={setOpenIt} />
          </Line>
          <button type="button" className="desk-line desk-go" onClick={onHideParts}>
            <span>
              {T('hideParts')}
              <small>{T('hidePartsNote')}</small>
            </span>
            <ChevronRight size={16} className="rtl-flip" />
          </button>
        </fieldset>
      }
      foot={
        <button type="button" className="ku-btn ku-btn--accent" disabled={!ready} onClick={save}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
          {busy || (several && !together ? T('saveN', { n: pieces.length }) : T('saveProtected'))}
        </button>
      }
    >
      <div
        className="desk-stage"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          e.stopPropagation();
          void add(e.dataTransfer.files);
        }}
      >
        {empty ? (
          <button type="button" className="desk-drop is-tall" onClick={() => input.current?.click()}>
            <Plus size={17} />
            {T('addFiles')}
          </button>
        ) : (
          <>
            <div className="desk-chips is-files" role="radiogroup" aria-label={T('protect')}>
              {chips.map((c) => (
                <span key={c.id}>
                  <button type="button" role="radio" aria-checked={shown === c.id} onClick={() => setShown(c.id)}>
                    {c.image ? <ImageIcon size={15} strokeWidth={1.7} /> : <FileText size={15} strokeWidth={1.7} />}
                    <span>{c.label}</span>
                  </button>
                  {c.id !== OPEN && (
                    <button
                      type="button"
                      aria-label={`${T('remove')} ${c.label}`}
                      disabled={Boolean(busy)}
                      onClick={() => {
                        firsts.current.delete(c.id);
                        const left = pieces.filter((p) => p.id !== c.id);
                        setPieces(left);
                        if (shown === c.id) setShown(left[0]?.id ?? (hasDoc ? OPEN : ''));
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </span>
              ))}
              <button type="button" aria-label={T('addFiles')} data-ku-tip={T('addFiles')} onClick={() => input.current?.click()}>
                <Plus size={15} />
              </button>
            </div>
            <div ref={stage} className={`desk-stage__page${drawing ? ' is-busy' : ''}`}>
              <canvas ref={canvas} width={1} height={1} aria-label={T('protect')} role="img" />
            </div>
          </>
        )}
        <input
          ref={input}
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void add([...e.target.files]);
            e.target.value = '';
          }}
        />
      </div>
    </DeskPage>
  );
}
