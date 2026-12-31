import { useEffect, useRef, useState } from 'react';
import { FileText, FolderOpen, Settings, X } from 'lucide-react';
import { APP_WORD, APP_NAME, BRAND_NAME } from '../config/brand';
import type { AppLanguageCode } from '../i18n/translations';
import { shortcutParts } from '../utils/shortcutLabel';
import type { DeskEntry } from './deskModel';
import { deskText } from './deskStrings';

export interface DeskNavGroup {
  label: string;
  items: Array<DeskEntry & { pinned?: boolean; count?: number }>;
}

interface Props {
  language: AppLanguageCode;
  /** Id of the page shown: an entry, "settings", or the id of an open document. */
  active: string;
  groups: DeskNavGroup[];
  documents: Array<{ id: string; name: string; dirty?: boolean }>;
  onDocument: (id: string) => void;
  onCloseDocument: (id: string) => void;
  onOpen: () => void;
  onSettings: () => void;
  onQuit?: () => void;
  onUnpin: (id: string) => void;
  onEditShortcuts: () => void;
  onLayout: (layout: { width: number; rail: boolean }) => void;
  rail: boolean;
  updateReady: boolean;
}

const HelpIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="8.8" />
    <path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4M12 16.6h.01" />
  </svg>
);
const QuitIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3.5v8M6.7 6.8a7.5 7.5 0 1 0 10.6 0" />
  </svg>
);

export const DESK_SIDE = { usual: 256, min: 200, max: 340 };


const mod = shortcutParts('Ctrl')[0];

/** Steps of the tutorial: the entry they point at, and what they say. */
const STEPS = [
  { id: 'files', text: 'tutFiles' },
  { id: 'compress', text: 'tutCompress' },
  { id: 'send', text: 'tutSend' },
] as const;

/** Sidebar of the window: Open, the documents, the pages, then Settings, ? and Quit on one line. */
export function DeskSidebar(props: Props) {
  const { language, rail, groups } = props;
  const T = (key: Parameters<typeof deskText>[1]) => deskText(language, key);
  const side = useRef<HTMLElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const help = useRef<HTMLButtonElement>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [step, setStep] = useState(-1);
  const latest = useRef(props);
  latest.current = props;
  const footPart = useRef<ReturnType<typeof window.KaoluUI.foot> | null>(null);
  const guidePart = useRef<ReturnType<typeof window.KaoluUI.guide> | null>(null);
  const quitTexts = { name: T('quit'), ask: T('quitAsk') };

  const entries = groups.flatMap((g) => g.items);
  const goStep = (n: number) => {
    const at = STEPS[n];
    if (!at) {
      setStep(-1);
      return;
    }
    latest.current.groups.flatMap((g) => g.items).find((x) => x.id === at.id)?.run();
    setStep(n);
  };

  const openGuide = () => {
    if (guidePart.current || !help.current) return;
    const p = latest.current;
    const W = (key: Parameters<typeof deskText>[1]) => deskText(p.language, key);
    setGuideOpen(true);
    guidePart.current = window.KaoluUI.guide(help.current, {
      title: W('shortcuts'),
      rows: [
        { label: W('tOpen'), keys: [mod, 'O'] },
        { label: W('searchTools'), keys: [mod, 'K'] },
        { label: W('t.print'), keys: [mod, 'P'] },
        { label: W('settings'), keys: [mod, ','] },
        { label: W('foldSide'), keys: [mod, 'B'] },
        { label: W('showShortcuts'), keys: ['?'] },
      ],
      none: W('noShortcut'),
      tutorial: { label: W('tutorial'), onClick: () => goStep(0) },
      edit: { label: W('edit'), onClick: () => latest.current.onEditShortcuts() },
      onClose: () => {
        guidePart.current = null;
        setGuideOpen(false);
      },
    });
  };

  useEffect(() => {
    if (!side.current || !edge.current || !nav.current || !foot.current) return;
    const kit = window.KaoluUI;
    const bar = kit.sidebar(side.current, {
      edge: edge.current,
      width: DESK_SIDE.usual,
      min: DESK_SIDE.min,
      max: DESK_SIDE.max,
      apply: false,
      keys: { width: 'kaona:shell:sideW', rail: 'kaona:shell:rail' },
      onChange: ({ width, rail: folded }) => latest.current.onLayout({ width, rail: folded }),
    });
    const slide = kit.slide(nav.current);
    const line = kit.foot(foot.current, { ...quitTexts, onQuit: () => latest.current.onQuit?.() });
    footPart.current = line;
    const offKey = kit.guideKey(openGuide);
    return () => {
      offKey();
      guidePart.current?.destroy();
      footPart.current = null;
      line.destroy();
      slide.destroy();
      bar.destroy();
    };
    // Created once; later props are read through `latest`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Unfolded: once the bar has its width again, the kit measures the word of the last line anew.
  useEffect(() => {
    if (rail) return;
    const timer = window.setTimeout(() => {
      const word = foot.current?.querySelector('.ku-foot__settings .ku-label')?.firstChild;
      if (word) word.nodeValue = word.nodeValue;
    }, 450);
    return () => window.clearTimeout(timer);
  }, [rail]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => footPart.current?.texts(quitTexts), [quitTexts.name, quitTexts.ask]);

  const tip = (text: string) => (rail ? text : undefined);
  return (
    <>
      <aside ref={side} className={`ku-side desk-side${rail ? ' is-rail' : ''}`} aria-label={APP_NAME}>
        <div ref={edge} className="ku-edge" aria-label={T('foldSide')} />
        <div className="brand desk-side__brand">
          <img src="./app-icon.png" alt="" className="brand__logo pointer-events-none" />
          <span className="ku-label">
            {BRAND_NAME} <span className="brand__light">{APP_WORD}</span>
          </span>
        </div>

        <button type="button" className="ku-btn ku-btn--accent ku-side__cta" onClick={props.onOpen} data-k-cmd="file-open" aria-label={T('tOpen')} data-ku-tip={tip(T('tOpen'))}>
          <FolderOpen size={16} strokeWidth={1.8} />
          <span className="ku-label">{T('tOpen')}</span>
          <span className="desk-keys">
            {shortcutParts('Ctrl+O').map((k) => (
              <kbd key={k} className="ku-kbd">
                {k}
              </kbd>
            ))}
          </span>
        </button>

        <nav ref={nav} className="ku-side__nav desk-side__nav">
          {props.documents.length > 0 && (
            <>
              <div className="desk-side__g">{T('openNow')}</div>
              {props.documents.map((d) => (
                <div key={d.id} className="desk-doc">
                  <button
                    type="button"
                    className="ku-row"
                    aria-current={props.active === d.id ? 'page' : undefined}
                    aria-label={tip(d.name)}
                    data-ku-tip={tip(d.name)}
                    onClick={() => props.onDocument(d.id)}
                    onAuxClick={(e) => e.button === 1 && props.onCloseDocument(d.id)}
                  >
                    <FileText size={16} strokeWidth={1.7} />
                    <span className="ku-label desk-cut">{d.name}</span>
                    {d.dirty && <i className="desk-dot" aria-hidden="true" />}
                  </button>
                  {!rail && (
                    <button type="button" className="desk-doc__x" aria-label={`${T('closeDoc')}: ${d.name}`} data-ku-tip={T('closeDoc')} onClick={() => props.onCloseDocument(d.id)}>
                      <X size={13} />
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
          {groups.map((g) => (
            <div key={g.label} role="group" aria-label={g.label} className="contents">
              <div className="desk-side__g">{g.label}</div>
              {g.items.map(({ id, icon: Icon, name, run, pinned, count }) => (
                <button
                  key={id}
                  type="button"
                  className="ku-row"
                  data-nav={id}
                  aria-current={props.active === id ? 'page' : undefined}
                  aria-label={tip(name)}
                  data-ku-tip={tip(name)}
                  onClick={run}
                  onContextMenu={
                    pinned
                      ? (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          props.onUnpin(id);
                        }
                      : undefined
                  }
                >
                  <Icon size={16} strokeWidth={1.7} />
                  <span className="ku-label">{name}</span>
                  {!!count && <small>{count}</small>}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div ref={foot} className="ku-foot">
          <button
            type="button"
            className="ku-btn ku-foot__settings"
            data-nav="settings"
            data-k-cmd="app-settings"
            aria-current={props.active === 'settings' ? 'page' : undefined}
            aria-label={tip(T('settings'))}
            data-ku-tip={tip(T('settings'))}
            onClick={props.onSettings}
          >
            <Settings size={16} strokeWidth={1.7} />
            <span className="ku-label">{T('settings')}</span>
            {props.updateReady && <i className="desk-dot" aria-hidden="true" />}
          </button>
          <button
            ref={help}
            type="button"
            className="ku-btn ku-foot__help"
            aria-label={T('guide')}
            aria-haspopup="dialog"
            aria-expanded={guideOpen}
            data-ku-tip={T('guide')}
            data-ku-tip-side={rail ? undefined : 'top'}
            onClick={() => (guidePart.current ? guidePart.current.close() : openGuide())}
          >
            <HelpIcon />
          </button>
          <button type="button" className="ku-btn ku-foot__quit" hidden={!props.onQuit} data-ku-tip-side={rail ? undefined : 'top'}>
            <QuitIcon />
            <span className="ku-label" />
          </button>
        </div>
      </aside>
      {step >= 0 && (
        <TutorialStep
          key={step}
          anchor={() => nav.current?.querySelector<HTMLElement>(`[data-nav="${STEPS[step].id}"]`) ?? null}
          title={entries.find((x) => x.id === STEPS[step].id)?.name ?? ''}
          text={T(STEPS[step].text)}
          count={`${step + 1} / ${STEPS.length}`}
          button={T(step < STEPS.length - 1 ? 'next' : 'done')}
          onNext={() => goStep(step + 1)}
          onClose={() => setStep(-1)}
        />
      )}
    </>
  );
}

function TutorialStep(p: { anchor: () => HTMLElement | null; title: string; text: string; count: string; button: string; onNext: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const close = useRef(p.onClose);
  close.current = p.onClose;
  useEffect(() => {
    const el = p.anchor();
    if (!el) {
      close.current();
      return;
    }
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    const width = box.current?.offsetWidth ?? 280;
    setAt({ x: rtl ? r.left - 14 - width : r.right + 14, y: Math.min(r.top, window.innerHeight - 160) });
    box.current?.querySelector('button')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // The step is a new element each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={box} role="dialog" aria-label={p.title} className="desk-float desk-tuto" style={at ? { left: at.x, top: at.y } : { visibility: 'hidden' }}>
      <h2>{p.title}</h2>
      <p>{p.text}</p>
      <div>
        <span>{p.count}</span>
        <button type="button" className="ku-btn" onClick={p.onNext}>
          {p.button}
        </button>
      </div>
    </div>
  );
}
