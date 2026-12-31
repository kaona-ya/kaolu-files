import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, File as FileIcon, Folder, FolderOpen, List, Loader2, PieChart, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { diskString, type DiskStringKey } from '../i18n/diskStrings';
import type { DiskUsageItem, DiskUsageLevel } from '../types/pdf';
import { formatBytes } from '../utils/libraryModel';
import { squarify } from '../utils/treemap';
import { cleanupString } from '../i18n/cleanupStrings';
import { deskText } from './deskStrings';
import { FolderPick, useStartFolder, type CleanProps } from './folderPick';
import { DeskPage, Seg } from './parts';

type Largest = Array<{ id: number; size: number; path: string; mtimeMs: number; protected?: boolean }>;

const baseName = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
const folderOf = (p: string) => p.replace(/[\\/][^\\/]*$/, '');

interface Props extends CleanProps {
  /** Opens the page that frees space. */
  onFree: () => void;
}

/** What fills a drive or a folder. */
export function DiskPage(props: Props) {
  const [dir, setDir] = useStartFolder(props.asked);
  return dir && <DiskMap key={dir} {...props} dirPath={dir} setDir={setDir} />;
}

function DiskMap({ language, dirPath, setDir, onDone, onFree, showToast }: Props & { dirPath: string; setDir: (dir: string) => void }) {
  const { localeBcp47 } = useI18n();
  const K = useCallback((key: DiskStringKey, vars?: Record<string, string | number>) => diskString(language, key, vars), [language]);
  const api = window.kaonaDesktop?.library;
  const [progress, setProgress] = useState<{ files: number; bytes: number } | null>(null);
  const [scanning, setScanning] = useState(true);
  const [level, setLevel] = useState<DiskUsageLevel | null>(null);
  const [root, setRoot] = useState<DiskUsageLevel | null>(null);
  const [largest, setLargest] = useState<Largest>([]);
  const scanId = useRef(0);
  const [meta, setMeta] = useState<{ errors: number; seconds: number }>({ errors: 0, seconds: 0 });
  const [view, setView] = useState<'map' | 'list'>('map');
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [trashed, setTrashed] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const [mapSize, setMapSize] = useState({ w: 0, h: 0 });

  const scan = useCallback(async () => {
    if (!api) return;
    setScanning(true);
    setLevel(null);
    setTrashed(new Set());
    setMarked(new Set());
    const off = api.onUsageProgress(setProgress);
    try {
      const res = await api.usageScan(dirPath);
      if (res.ok && res.level) {
        setLevel(res.level);
        setRoot(res.level);
        setLargest(res.largest || []);
        scanId.current = res.scanId || 0;
        setMeta({ errors: res.errors || 0, seconds: res.seconds || 0 });
      }
    } finally {
      off();
      setScanning(false);
      setProgress(null);
    }
  }, [api, dirPath]);

  useEffect(() => {
    scan();
    return () => {
      api?.usageCancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = mapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setMapSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setMapSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [level, view]);

  const open = async (item: DiskUsageItem) => {
    if (!api || !item.dir || item.id < 0) return;
    const next = await api.usageLevel(item.id);
    if (next) setLevel(next);
  };
  const goTo = async (id: number) => {
    if (!api) return;
    const next = await api.usageLevel(id);
    if (next) setLevel(next);
  };

  const rects = useMemo(() => {
    if (!level || !mapSize.w || !mapSize.h) return [];
    const kids = level.children.filter((c) => c.size > 0);
    return squarify(kids.map((c) => c.size), 0, 0, mapSize.w, mapSize.h).map((r) => ({ ...r, item: kids[r.index] }));
  }, [level, mapSize]);

  const trash = async () => {
    if (!api || !marked.size) return;
    setBusy(true);
    try {
      // Identifiers of this scan, not paths: the main process knows where each one is.
      const ids = largest.filter((f) => marked.has(f.path)).map((f) => f.id);
      const res = await api.usageTrash(scanId.current, ids);
      if (res.canceled) return;
      const ok = res.results.filter((r) => r.ok).map((r) => r.path);
      const failed = res.results.length - ok.length;
      setTrashed((t) => new Set([...t, ...ok]));
      setMarked(new Set());
      showToast?.(failed ? `${K('trashed', { count: ok.length })} · ${K('failed', { count: failed })}` : K('trashed', { count: ok.length }));
      if (ok.length) onDone?.();
    } finally {
      setBusy(false);
    }
  };

  if (!api) return null;
  const nf = (n: number) => n.toLocaleString(localeBcp47);
  const label = (c: DiskUsageItem) => (c.small ? K('smallFiles', { count: nf(c.files) }) : c.name);

  /** Colours turn with the blocks, so that two neighbours differ. */
  const hue = (i: number) => (i % 6) + 1;

  return (
    <DeskPage
      testId="desk-disk"
      title={K('button')}
      note={deskText(language, 'nDisk')}
      fill
      end={
        <>
          {level && !scanning && (
            <button type="button" className="ku-btn desk-quiet is-icon" aria-label={K('rescan')} data-ku-tip={K('rescan')} onClick={scan} disabled={busy}>
              <RefreshCw size={15} />
            </button>
          )}
          <FolderPick language={language} value={dirPath} onChange={setDir} />
        </>
      }
      aside={
        <>
          <h2>{K('largest')}</h2>
          <div className="desk-big" data-testid="usage-largest">
            {largest.map((f) => {
              const gone = trashed.has(f.path);
              return (
                <label key={f.path} data-off={gone || undefined} title={f.path}>
                  <input
                    type="checkbox"
                    disabled={gone || busy || f.protected}
                    checked={marked.has(f.path) && !f.protected}
                    onChange={() =>
                      setMarked((m) => {
                        const n = new Set(m);
                        if (n.has(f.path)) n.delete(f.path);
                        else n.add(f.path);
                        return n;
                      })
                    }
                  />
                  <span className="desk-row__t">
                    <b>{baseName(f.path)}</b>
                    <small>{f.protected ? K('protected') : baseName(folderOf(f.path))}</small>
                  </span>
                  <span className="desk-num">{formatBytes(f.size)}</span>
                  <button
                    type="button"
                    className="ku-btn desk-quiet is-icon"
                    onClick={(e) => {
                      e.preventDefault();
                      api.reveal(f.path);
                    }}
                    data-ku-tip={K('reveal')}
                    aria-label={K('reveal')}
                  >
                    <FolderOpen size={14} />
                  </button>
                </label>
              );
            })}
          </div>
          {trashed.size > 0 && <p className="desk-muted desk-gap">{K('stale')}</p>}
        </>
      }
      foot={
        marked.size > 0 ? (
          <button type="button" className="ku-btn ku-btn--accent" onClick={trash} disabled={busy}>
            <Trash2 size={16} />
            {K('trash', { count: marked.size })}
          </button>
        ) : (
          <button type="button" className="ku-btn" onClick={onFree}>
            <Sparkles size={16} />
            {cleanupString(language, 'button')}
          </button>
        )
      }
    >
      {scanning ? (
        <p className="desk-wait">
          <Loader2 size={16} className="animate-spin" />
          {K('scanning', { files: nf(progress?.files || 0), size: formatBytes(progress?.bytes || 0) })}
          <button type="button" className="ku-btn desk-small" onClick={() => api.usageCancel()}>
            {K('stop')}
          </button>
        </p>
      ) : level ? (
        <div className="desk-disk">
          <div className="desk-disk__hd">
            <nav aria-label={K('folders')}>
              {level.crumbs.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && <ChevronRight size={13} className="rtl-flip" />}
                  <button type="button" aria-current={i === level.crumbs.length - 1 || undefined} onClick={() => goTo(c.id)} title={c.name}>
                    {baseName(c.name)}
                  </button>
                </span>
              ))}
            </nav>
            <span
              className="desk-num"
              title={root ? K('summary', { size: formatBytes(root.node.size), files: nf(root.node.files), dirs: nf(root.node.dirs), seconds: meta.seconds.toFixed(1) }) : undefined}
            >
              {formatBytes(level.node.size)}
            </span>
            <Seg
              label={K('title')}
              value={view}
              options={[
                { id: 'map', label: K('button'), icon: <PieChart size={15} /> },
                { id: 'list', label: deskText(language, 'list'), icon: <List size={15} /> },
              ]}
              onChange={setView}
            />
          </div>
          {meta.errors > 0 && <p className="desk-muted desk-disk__n">{K('unreadable', { count: nf(meta.errors) })}</p>}
          {view === 'map' ? (
            <div ref={mapRef} className="desk-map" data-testid="usage-map">
              {rects.map((r, i) => {
                const c = r.item;
                return (
                  <button
                    key={`${c.id}-${c.name}`}
                    type="button"
                    onClick={() => open(c)}
                    title={`${label(c)} · ${formatBytes(c.size)}`}
                    data-hue={c.small ? 0 : hue(i)}
                    disabled={!c.dir}
                    style={{ left: r.x, top: r.y, width: Math.max(0, r.w - 4), height: Math.max(0, r.h - 4) }}
                  >
                    {r.w > 70 && r.h > 40 && (
                      <>
                        <b>{label(c)}</b>
                        <small>{formatBytes(c.size)}</small>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="desk-disk__list" data-testid="usage-list">
              <div className="desk-card">
                {level.children.map((c) => {
                  const share = level.node.size ? c.size / level.node.size : 0;
                  return (
                    <button key={`${c.id}-${c.name}`} type="button" className="desk-row is-slim" disabled={!c.dir} onClick={() => open(c)} data-usage-item={c.small ? '(small)' : c.name}>
                      {c.dir ? <Folder size={16} strokeWidth={1.7} /> : <FileIcon size={16} strokeWidth={1.7} />}
                      <span className="desk-row__t">
                        <b>{label(c)}</b>
                      </span>
                      <span className="desk-share">
                        <i style={{ width: `${Math.max(1, share * 100)}%` }} />
                      </span>
                      <span className="desk-num">{formatBytes(c.size)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </DeskPage>
  );
}
