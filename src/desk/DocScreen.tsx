import { useState, type ReactNode } from 'react';
import {
  ChevronLeft, ChevronRight, Copy, Download, FileInput, FilePlus2, FileText, ImagePlus, Layers, LayoutGrid, ListTree, PanelLeft, PanelRight, PenLine, Printer, Redo2, RotateCw,
  Save, ShieldCheck, Smartphone, StickyNote, Trash2, Type, Undo2, Upload, Users, X, type LucideIcon,
} from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { useI18n } from '../i18n/I18nContext';
import { tx } from '../i18n/phrases';
import { themeShortLabel, viewerString } from '../i18n/viewerStrings';
import { SetFold, SetSwitch } from '../components/KaoluUi';
import { PAGE_VISUAL_THEMES, type ExportSettings, type PageAnnotation, type ReadingComfortMode, type SignatureItem } from '../types/pdf';
import { COMPRESSION_PRESETS } from '../utils/exportPresets';
import { deskText, type DeskKey } from './deskStrings';
import { Facts, Line, Seg } from './parts';

export type DocMode = 'read' | 'annotate' | 'sign' | 'edit';
export type DocList = 'pages' | 'bookmarks' | 'notes';

const Quiet = ({ icon: Icon, tip, onClick, disabled, on, danger }: { icon: LucideIcon; tip: string; onClick: () => void; disabled?: boolean; on?: boolean; danger?: boolean }) => (
  <button type="button" className="ku-btn desk-quiet is-icon" aria-label={tip} data-ku-tip={tip} aria-pressed={on} data-danger={danger || undefined} disabled={disabled} onClick={onClick}>
    <Icon size={16} strokeWidth={1.7} />
  </button>
);

interface HeaderProps {
  language: AppLanguageCode;
  name: string;
  /** Full place of the file, shown on hover. */
  place?: string;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  exporting: boolean;
  /** The Export panel is the one shown. */
  exportShown: boolean;
  listShown: boolean;
  panelShown: boolean;
  /** Page shown, or the two of a spread. */
  where: string;
  pages: number;
  atStart: boolean;
  atEnd: boolean;
  onTurn: (by: 1 | -1) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onPrint: () => void;
  onExport: () => void;
  onList: () => void;
  onPanel: () => void;
}

/** Name of the document and what concerns it as a whole. */
export function DocHeader(p: HeaderProps) {
  const { t } = useI18n();
  const T = (key: DeskKey) => deskText(p.language, key);
  return (
    <header className="desk-doc-hd">
      <h1 title={p.place || p.name}>{p.name}</h1>
      {p.dirty && <span className="desk-doc-hd__dot" aria-label={T('notSaved')} data-ku-tip={T('notSaved')} />}
      {p.pages > 1 && (
        <span className="desk-doc-hd__p">
          <button type="button" className="ku-btn desk-quiet is-icon" aria-label={tx`Page précédente`} data-ku-tip={tx`Page précédente`} disabled={p.atStart} onClick={() => p.onTurn(-1)}>
            <ChevronLeft size={15} className="rtl-flip" />
          </button>
          <span>
            {p.where} / {p.pages}
          </span>
          <button type="button" className="ku-btn desk-quiet is-icon" aria-label={tx`Page suivante`} data-ku-tip={tx`Page suivante`} disabled={p.atEnd} onClick={() => p.onTurn(1)}>
            <ChevronRight size={15} className="rtl-flip" />
          </button>
        </span>
      )}
      <span className="desk-doc-hd__gap" />
      <Quiet icon={PanelLeft} tip={T('pagesColumn')} on={p.listShown} onClick={p.onList} />
      <Quiet icon={PanelRight} tip={T('optionsPanel')} on={p.panelShown} onClick={p.onPanel} />
      <Quiet icon={Undo2} tip={t('view.undo')} disabled={!p.canUndo} onClick={p.onUndo} />
      <Quiet icon={Redo2} tip={t('view.redo')} disabled={!p.canRedo} onClick={p.onRedo} />
      <Quiet icon={Save} tip={t('tb.save')} disabled={p.exporting} onClick={p.onSave} />
      <Quiet icon={Printer} tip={t('tb.print')} onClick={p.onPrint} />
      <button type="button" className="ku-btn ku-btn--accent desk-small" aria-pressed={p.exportShown} data-testid="doc-export" onClick={p.onExport}>
        <Download size={15} />
        {t('inspector.tab.export')}
      </button>
    </header>
  );
}

interface ListHeadProps {
  language: AppLanguageCode;
  value: DocList;
  counts: Record<DocList, number>;
  onChange: (id: DocList) => void;
  onGrid: () => void;
  onBlank: () => void;
  onMerge: () => void;
  onCopyAll: () => void;
}

/** Top of the narrow column: pages, outline or notes, then what acts on all the pages. */
export function DocListHead({ language, value, counts, onChange, onGrid, onBlank, onMerge, onCopyAll }: ListHeadProps) {
  const { t } = useI18n();
  const T = (key: DeskKey) => deskText(language, key);
  return (
    <>
      <Seg
        label={T('pages')}
        value={value}
        options={[
          { id: 'pages', label: viewerString(language, 'pagesTab', { count: counts.pages }), icon: <Copy size={15} /> },
          { id: 'bookmarks', label: t('side.outline', { count: counts.bookmarks }), icon: <ListTree size={15} /> },
          { id: 'notes', label: viewerString(language, 'notesTab', { count: counts.notes }), icon: <StickyNote size={15} /> },
        ]}
        onChange={onChange}
      />
      {value === 'pages' && (
        <div className="desk-pl__acts">
          <Quiet icon={LayoutGrid} tip={T('arrange')} onClick={onGrid} />
          <Quiet icon={FilePlus2} tip={T('addBlank')} onClick={onBlank} />
          <Quiet icon={FileInput} tip={T('addFromFile')} onClick={onMerge} />
          <Quiet icon={Layers} tip={T('copyAll')} onClick={onCopyAll} />
        </div>
      )}
    </>
  );
}

interface PanelProps {
  language: AppLanguageCode;
  mode: DocMode;
  exporting: boolean;
  page: number;
  pages: number;
  size: string;
  signed: boolean;
  /** Reading */
  layout: 'scroll' | 'one' | 'two';
  onLayout: (id: 'scroll' | 'one' | 'two') => void;
  coverAlone: boolean;
  onCoverAlone: (on: boolean) => void;
  /** Two pages side by side that scroll, or turned one pair at a time. */
  spreadScroll: boolean;
  onSpreadScroll: (on: boolean) => void;
  theme: ReadingComfortMode;
  onTheme: (id: ReadingComfortMode) => void;
  /** Annotating */
  marker: string;
  onMarker: (color: string) => void;
  pen: { color: string; width: number };
  onPen: (pen: { color: string; width: number }) => void;
  /** Signing */
  signatures: SignatureItem[];
  onPlaceSignature: (sig: SignatureItem) => void;
  onNewSignature: (how: 'drawn' | 'lettered' | 'uploaded') => void;
  onFromPhone?: () => void;
  /** Contact details and phrases to place or to fill a form with. */
  details: ReactNode;
  onSigners: () => void;
  onCertificate: () => void;
  onInitials: () => void;
  /** Editing */
  blackWhite: boolean;
  onBlackWhite: (on: boolean) => void;
  onRotate: () => void;
  onDuplicatePage: () => void;
  onDeletePage: () => void;
  onBlank: () => void;
  onMerge: () => void;
  onImage: () => void;
  /** What is placed on this page */
  items: PageAnnotation[];
  itemName: (type: PageAnnotation['type']) => string;
  selected: PageAnnotation | null;
  onSelect: (id: string | null) => void;
  onCopyItem: (id: string) => void;
  onEveryPage: (id: string) => void;
  onKeep: (item: PageAnnotation) => void;
  onDeleteItem: (id: string) => void;
  onClearTemporary: () => void;
  /** Export */
  settings: ExportSettings;
  onSettings: (next: ExportSettings, save?: boolean) => void;
  canLock: boolean;
  onOffice: () => void;
  /** Page numbers, permissions, a size not to go over. */
  onMoreExport: () => void;
  onCloseExport: () => void;
  /** Resolves to false when nothing was written. */
  exportNow: (button: HTMLButtonElement) => void;
  onMoreTools: () => void;
}

const MARKERS = ['#facc15', '#4ade80', '#f87171', '#60a5fa', '#c084fc'];
const PENS = ['#1d4ed8', '#111827', '#dc2626', '#15803d', '#7e22ce'];

const Swatches = ({ label, value, colors, onChange }: { label: string; value: string; colors: string[]; onChange: (c: string) => void }) => (
  <div className="desk-sw" role="radiogroup" aria-label={label}>
    {colors.map((c) => (
      <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={c} style={{ '--s': c } as React.CSSProperties} onClick={() => onChange(c)} />
    ))}
    <label data-on={!colors.includes(value) || undefined} style={{ '--s': value } as React.CSSProperties}>
      <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  </div>
);

const Tile = ({ icon: Icon, label, onClick, disabled }: { icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean }) => (
  <button type="button" className="ku-btn desk-tl" disabled={disabled} onClick={onClick}>
    <Icon size={16} strokeWidth={1.7} />
    <span>{label}</span>
  </button>
);

/** Panel on the right: only what the chosen mode needs, or the export. */
export function DocPanel(p: PanelProps) {
  const { t } = useI18n();
  const T = (key: DeskKey, vars?: Record<string, string | number>) => deskText(p.language, key, vars);
  const V = (key: Parameters<typeof viewerString>[1]) => viewerString(p.language, key);

  const read = (
    <>
      <h2>{T('reading')}</h2>
      <Seg
        label={T('reading')}
        value={p.layout}
        options={[
          { id: 'scroll', label: V('continuous') },
          { id: 'one', label: V('onePage') },
          { id: 'two', label: V('twoPages') },
        ]}
        onChange={p.onLayout}
      />
      {p.layout === 'two' && p.pages > 2 && (
        <>
          <Line label={T('coverAlone')}>
            <SetSwitch label={T('coverAlone')} value={p.coverAlone} onChange={p.onCoverAlone} />
          </Line>
          <Line label={V('continuous')}>
            <SetSwitch label={V('continuous')} value={p.spreadScroll} onChange={p.onSpreadScroll} />
          </Line>
        </>
      )}
      <h2>{T('paper')}</h2>
      <div className="desk-chips" role="radiogroup" aria-label={T('paper')}>
        {PAGE_VISUAL_THEMES.map((th) => (
          <button key={th.id} type="button" role="radio" aria-checked={p.theme === th.id} title={th.label} onClick={() => p.onTheme(th.id)}>
            <i className="desk-paper" style={{ background: th.swatchBg }} />
            {themeShortLabel(p.language, th.id, th.shortLabel)}
          </button>
        ))}
      </div>
      <h2>{T('document')}</h2>
      <Facts
        rows={[
          [T('pages'), p.pages],
          ...(p.size ? ([[T('size'), p.size]] as Array<[string, ReactNode]>) : []),
          [T('signed'), p.signed ? T('yes') : T('notYet')],
        ]}
      />
    </>
  );

  const items = p.items.length > 0 && (
    <>
      <h2 className="desk-h2-end">
        {t('inspector.layersTitle', { page: p.page })}
        {p.items.some((a) => a.isTemporary) && (
          <button type="button" className="desk-link" onClick={p.onClearTemporary}>
            {t('inspector.clearTemp', { count: p.items.filter((a) => a.isTemporary).length })}
          </button>
        )}
      </h2>
      <div className="desk-card desk-its">
        {p.items.map((a) => (
          <div key={a.id} className="desk-row is-slim" data-on={a.id === p.selected?.id || undefined}>
            <button type="button" className="desk-its__n" onClick={() => p.onSelect(a.id)}>
              <b>{p.itemName(a.type)}</b>
              {a.text && <small>{a.text.slice(0, 40)}</small>}
            </button>
            <Quiet icon={Trash2} tip={t('inspector.delete')} onClick={() => p.onDeleteItem(a.id)} />
          </div>
        ))}
      </div>
    </>
  );

  const chosen = p.selected && (
    <>
      <h2 className="desk-h2-end">
        {p.itemName(p.selected.type)}
        <Quiet icon={X} tip={t('win.close')} onClick={() => p.onSelect(null)} />
      </h2>
      <div className="desk-tls is-3">
        <Tile icon={Copy} label={t('inspector.duplicate')} onClick={() => p.onCopyItem(p.selected!.id)} />
        <Tile icon={Layers} label={T('everyPage')} onClick={() => p.onEveryPage(p.selected!.id)} />
        <Tile icon={Trash2} label={t('inspector.delete')} onClick={() => p.onDeleteItem(p.selected!.id)} />
      </div>
      <Line label={T('printed')} note={T('printedNote')}>
        <SetSwitch label={T('printed')} value={!p.selected.isTemporary} onChange={() => p.onKeep(p.selected!)} />
      </Line>
    </>
  );

  const annotate = (
    <>
      <h2>{t('tool.highlight')}</h2>
      <Swatches label={t('tool.highlight')} value={p.marker} colors={MARKERS} onChange={p.onMarker} />
      <h2>{t('tool.pen')}</h2>
      <Swatches label={t('tool.pen')} value={p.pen.color} colors={PENS} onChange={(color) => p.onPen({ ...p.pen, color })} />
      <h2>{T('thickness')}</h2>
      <Seg
        label={T('thickness')}
        value={p.pen.width <= 2 ? '2' : p.pen.width <= 4 ? '3' : '7'}
        options={[
          { id: '2', label: T('thin') },
          { id: '3', label: T('medium') },
          { id: '7', label: T('thick') },
        ]}
        onChange={(w) => p.onPen({ ...p.pen, width: Number(w) })}
      />
    </>
  );

  const sign = (
    <>
      <h2>{T('mySign')}</h2>
      {p.signatures.length === 0 ? (
        <p className="desk-muted">{T('noSign')}</p>
      ) : (
        <div className="desk-sigs">
          {p.signatures.map((s) => (
            <button
              key={s.id}
              type="button"
              draggable
              aria-label={s.name}
              data-ku-tip={s.name}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-kaona-signature', s.id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => p.onPlaceSignature(s)}
            >
              <img src={s.dataUrl} alt="" draggable={false} />
            </button>
          ))}
        </div>
      )}
      <h2>{p.signatures.length ? T('another') : T('create')}</h2>
      <div className="desk-tls">
        <Tile icon={PenLine} label={T('draw')} onClick={() => p.onNewSignature('drawn')} />
        <Tile icon={Type} label={T('type')} onClick={() => p.onNewSignature('lettered')} />
        <Tile icon={Upload} label={t('tool.image')} onClick={() => p.onNewSignature('uploaded')} />
        {p.onFromPhone && <Tile icon={Smartphone} label={T('fromPhone')} onClick={p.onFromPhone} />}
      </div>
      <div className="desk-folds desk-gap">
        <SetFold title={T('myDetails')}>{p.details}</SetFold>
        <SetFold title={T('signersCert')}>
          <div className="desk-goto">
            <button type="button" className="ku-row" onClick={p.onSigners}><Users size={16} /><span>{T('manySigners')}</span></button>
            <button type="button" className="ku-row" onClick={p.onInitials}><PenLine size={16} /><span>{T('initialPages')}</span></button>
            <button type="button" className="ku-row" onClick={p.onCertificate}><ShieldCheck size={16} /><span>{T('withCert')}</span></button>
          </div>
        </SetFold>
      </div>
    </>
  );

  const edit = (
    <>
      <h2>{T('pageN', { n: p.page })}</h2>
      <div className="desk-tls is-3">
        <Tile icon={RotateCw} label={T('rotate')} onClick={p.onRotate} />
        <Tile icon={Copy} label={t('inspector.duplicate')} onClick={p.onDuplicatePage} />
        <Tile icon={Trash2} label={t('inspector.delete')} disabled={p.pages <= 1} onClick={p.onDeletePage} />
      </div>
      <h2>{T('add')}</h2>
      <div className="desk-tls is-3">
        <Tile icon={FilePlus2} label={T('blankPage')} onClick={p.onBlank} />
        <Tile icon={FileInput} label={T('fromFile')} onClick={p.onMerge} />
        <Tile icon={ImagePlus} label={t('tool.image')} onClick={p.onImage} />
      </div>
      <h2>{t('tool.text')}</h2>
      <p className="desk-muted">{T('textHint')}</p>
      <h2>{T('scanned')}</h2>
      <Line label={t('export.color.bw')}>
        <SetSwitch label={t('export.color.bw')} value={p.blackWhite} onChange={p.onBlackWhite} />
      </Line>
    </>
  );

  if (p.exporting) return <ExportPanel {...p} />;
  return (
    <aside className="ku-aside desk-page__aside" data-testid={`doc-panel-${p.mode}`}>
      <div className="desk-page__in">
        {chosen}
        {p.mode === 'read' ? read : p.mode === 'annotate' ? annotate : p.mode === 'sign' ? sign : edit}
        {p.mode !== 'read' && items}
      </div>
      <div className="desk-page__ft">
        <button type="button" className="ku-btn desk-quiet desk-more" onClick={p.onMoreTools}>
          <LayoutGrid size={16} strokeWidth={1.7} />
          <span>{T('moreDocTools')}</span>
        </button>
      </div>
    </aside>
  );
}

function ExportPanel(p: PanelProps) {
  const { t } = useI18n();
  const T = (key: DeskKey) => deskText(p.language, key);
  const s = p.settings;
  const [locked, setLocked] = useState(Boolean(s.passwordProtected));
  const set = (next: Partial<ExportSettings>, save = true) => p.onSettings({ ...s, ...next }, save);
  const isPdf = s.format === 'pdf';
  const presets = COMPRESSION_PRESETS.map((x) => ({ ...x, label: t(`export.preset.${x.id}`) }));
  const row = (label: string, value: boolean, onChange: (on: boolean) => void) => (
    <Line label={label}>
      <SetSwitch label={label} value={value} onChange={onChange} />
    </Line>
  );
  return (
    <aside className="ku-aside desk-page__aside" data-testid="doc-panel-export">
      <div className="desk-page__in">
        <h2 className="desk-h2-end">
          {t('inspector.tab.export')}
          <Quiet icon={X} tip={t('win.close')} onClick={p.onCloseExport} />
        </h2>
        <h2>{T('format')}</h2>
        <div className="desk-chips" role="radiogroup" aria-label={T('format')}>
          {(['pdf', 'png', 'jpeg', 'webp'] as const).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={s.format === f} onClick={() => set({ format: f })}>
              {f === 'webp' ? 'WebP' : f.toUpperCase()}
            </button>
          ))}
          <button type="button" role="radio" aria-checked={false} onClick={p.onOffice}>
            <FileText size={14} /> Word…
          </button>
        </div>
        <h2>{T('quality')}</h2>
        <div className="desk-chips" role="radiogroup" aria-label={T('quality')}>
          {presets.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={s.compressionPreset === x.id} onClick={() => set({ compressionPreset: x.id, dpiScale: x.dpi, imageQuality: x.quality })}>
              {x.label}
            </button>
          ))}
        </div>
        <h2>{t('export.colorFilter')}</h2>
        <div className="desk-chips" role="radiogroup" aria-label={t('export.colorFilter')}>
          {(
            [
              ['normal', t('export.color.normal')],
              ['grayscale', t('export.color.grayscale')],
              ['eco-ink', t('export.color.eco')],
              ['scanner-bw', t('export.color.bw')],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={(s.colorFilter || 'normal') === id} onClick={() => set({ colorFilter: id })}>
              {label}
            </button>
          ))}
        </div>
        <h2>{T('options')}</h2>
        {isPdf ? (
          <>
            {row(T('lockSign'), Boolean(s.flattenSignatures), (on) => set({ flattenSignatures: on }))}
            {row(T('dropHidden'), Boolean(s.sanitizeAntiTracking), (on) => set({ sanitizeAntiTracking: on }))}
            {p.canLock &&
              row(T('askPassword'), locked, (on) => {
                setLocked(on);
                set({ passwordProtected: on, userPassword: on ? s.userPassword : '' }, false);
              })}
            {p.canLock && locked && (
              <input className="desk-field" type="password" autoComplete="new-password" value={s.userPassword || ''} placeholder={T('password')} aria-label={T('password')} onChange={(e) => set({ userPassword: e.target.value }, false)} />
            )}
          </>
        ) : (
          row(T('longImage'), Boolean(s.exportLongImage), (on) => set({ exportLongImage: on }))
        )}
        <button type="button" className="desk-link desk-gap" onClick={p.onMoreExport}>
          {T('moreExport')}
        </button>
      </div>
      <div className="desk-page__ft">
        <button
          type="button"
          className="ku-btn ku-btn--accent"
          data-testid="doc-export-run"
          disabled={p.pages === 0 || (isPdf && locked && !s.userPassword)}
          onClick={(e) => p.exportNow(e.currentTarget)}
        >
          <Download size={16} />
          {`${t('inspector.tab.export')} (${s.format.toUpperCase()})`}
        </button>
      </div>
    </aside>
  );
}
