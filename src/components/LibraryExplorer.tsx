import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Download,
  Ellipsis,
  File as FileIcon,
  FileText,
  Files,
  Film,
  Fingerprint,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  List as ListIcon,
  Loader2,
  MapPinOff,
  Minimize2,
  Monitor,
  Music,
  PanelRight,
  PenLine,
  PieChart,
  RefreshCw,
  Repeat,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Star,
  Tags,
  X,
} from 'lucide-react';
import { ArchiveModal } from './ArchiveModal';
import { familyOf } from '../desk/convertPlan';
import { DeskMenu, type DeskMenuItem } from '../desk/DeskMenu';
import type { DeskIcon } from '../desk/deskModel';
import { deskText, type DeskKey } from '../desk/deskStrings';
import { Facts, Seg } from '../desk/parts';
import { bookString } from '../i18n/bookStrings';
import { hashString } from './HashCheckModal';
import { photoMetaString } from '../i18n/photoMetaStrings';
import { renameString } from '../i18n/renameStrings';
import { searchString, type SearchStringKey } from '../i18n/searchStrings';
import { tagString } from '../i18n/tagStrings';
import { zipString } from '../i18n/zipStrings';
import { TAGGABLE_EXT } from '../utils/audioTagModel';
import { useI18n } from '../i18n/I18nContext';
import { dragFilesOut } from '../desk/sharing';
import { libraryString, type LibraryStringKey } from '../i18n/libraryStrings';
import type { LibraryEntry, LibraryIndexStatus, LibraryRoot } from '../types/pdf';
import {
  LIBRARY_OPENABLE_EXT,
  LIBRARY_THUMB_EXT,
  buildBreadcrumb,
  filterEntries,
  findRootFor,
  formatBytes,
  nextSelection,
  parentPath,
  sortEntries,
  type LibrarySortKey,
} from '../utils/libraryModel';

interface LibraryExplorerProps {
  /** Opens a supported file in Kaolu Files (absolute path). */
  onOpenPath: (filePath: string) => Promise<boolean> | boolean;
  /** Opens a document read from inside an archive. */
  onOpenPayload?: (payload: unknown) => void;
  showToast?: (message: string) => void;
  /** Takes the chosen files to a tool of the window. */
  onTool: (tool: ExplorerTool, entries: LibraryEntry[], existingByDir?: Map<string, string[]>) => void;
  /** Maps a folder or looks for duplicates in it. */
  onFolderTool: (tool: 'disk' | 'dup', folder: string) => void;
  /** Changes when a tool wrote files: the folder is read again. */
  reloadNonce?: number;
}

export type ExplorerTool = 'merge' | 'compress' | 'convert' | 'protect' | 'send' | 'rename' | 'photo' | 'tags' | 'books' | 'zip' | 'fingerprint';

/** What each tool takes from Files; the others take every file. */
const PAGE_EXT = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp', 'bmp']);
const HEAVY_EXT = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp', 'heic', 'mp4', 'mov', 'm4v', 'webm', 'mp3', 'm4a', 'wav', 'aac', 'ogg', 'flac']);

type SearchPlace = 'here' | 'deep' | 'all';

type Roots = {
  home: LibraryRoot;
  standard: LibraryRoot[];
  drives: LibraryRoot[];
  added: LibraryRoot[];
  cleanup?: boolean;
};

const STORAGE_KEY = 'kaona:library:explorer';
const PHOTO_META_EXT = new Set(['jpg', 'jpeg', 'jpe', 'png', 'webp', 'heic', 'heif']);

function loadPrefs(): { lastDir?: string; view?: 'list' | 'grid'; preview?: boolean } {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function savePrefs(prefs: Record<string, unknown>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadPrefs(), ...prefs }));
  } catch {
    // Private mode or blocked storage: preferences are a convenience only.
  }
}

const STANDARD_ICON: Record<string, DeskIcon> = {
  desktop: Monitor,
  documents: FileText,
  downloads: Download,
  pictures: ImageIcon,
  music: Music,
  videos: Film,
};

/** Folder part of a path (shown under search results). */
function folderOf(p: string): string {
  return p.replace(/[\\/][^\\/]*$/, '');
}

function iconFor(entry: LibraryEntry) {
  if (entry.isDirectory) return Folder;
  if (/^(png|jpe?g|webp|bmp|gif|heic|tiff?|avif|svg)$/.test(entry.ext)) return ImageIcon;
  if (/^(mp3|flac|wav|m4a|aac|ogg|opus|aiff?)$/.test(entry.ext)) return Music;
  if (/^(mp4|mov|mkv|avi|webm)$/.test(entry.ext)) return Film;
  if (/^(pdf|epub|md|markdown|txt|docx?|odt|rtf|pptx|key|xlsx|csv)$/.test(entry.ext)) return FileText;
  return FileIcon;
}

export const LibraryExplorer: React.FC<LibraryExplorerProps> = ({ onOpenPath, onOpenPayload, onTool, onFolderTool, reloadNonce, showToast }) => {
  const { language, localeBcp47 } = useI18n();
  const L = useCallback(
    (key: LibraryStringKey, vars?: Record<string, string | number>) => libraryString(language, key, vars),
    [language]
  );
  const api = window.kaonaDesktop?.library;

  const [roots, setRoots] = useState<Roots | null>(null);
  const [dirPath, setDirPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ stack: string[]; index: number }>({ stack: [], index: -1 });
  const [filter, setFilter] = useState('');
  const [searchResults, setSearchResults] = useState<{ entries: LibraryEntry[]; truncated: boolean } | null>(null);
  const [searching, setSearching] = useState(false);
  // "Search everywhere": the name index of the Library (electron/name-index.cjs).
  const [everywhere, setEverywhere] = useState(false);
  const [indexStatus, setIndexStatus] = useState<LibraryIndexStatus | null>(null);
  const [indexTotal, setIndexTotal] = useState(0);
  const [deep, setDeep] = useState(false);
  const [showScope, setShowScope] = useState(false);
  const [scope, setScope] = useState<{ always: string[]; drives: Array<{ path: string; name: string; enabled: boolean }>; skipped: string[] } | null>(null);
  const indexSeq = useRef(0);
  const [sortKey, setSortKey] = useState<LibrarySortKey>('name');
  const [sortDesc, setSortDesc] = useState(false);
  const [view, setView] = useState<'list' | 'grid'>(() => loadPrefs().view || 'list');
  const [showPreview, setShowPreview] = useState<boolean>(() => loadPrefs().preview !== false);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const loadSeq = useRef(0);

  const allRoots = useMemo<LibraryRoot[]>(() => {
    if (!roots) return [];
    const base = [roots.home, ...roots.drives, ...roots.added];
    // A known folder outside every other root (Music redirected to a network drive) is a root of its own.
    const detached = roots.standard
      .filter((s) => !findRootFor(s.path, base))
      .map((s) => ({ ...s, kind: 'folder' as const, name: libraryString(language, (s.key || 'documents') as LibraryStringKey) }));
    return [...base, ...detached];
  }, [roots, language]);
  const currentRoot = useMemo(
    () => (dirPath ? findRootFor(dirPath, allRoots) : null),
    [dirPath, allRoots]
  );

  const rootLabel = useCallback(
    (root: LibraryRoot | null) => {
      if (!root) return '';
      if (root.kind === 'home') return L('home');
      return root.name || root.path;
    },
    [L]
  );

  const loadDir = useCallback(
    async (target: string, pushHistory = true) => {
      if (!api) return;
      const seq = ++loadSeq.current;
      setLoading(true);
      setError(null);
      const res = await api.list(target);
      if (seq !== loadSeq.current) return;
      setLoading(false);
      if (!res.ok || !res.dirPath) {
        setError(res.error === 'no-access' ? L('noAccess') : res.error === 'not-allowed' ? L('notAllowed') : L('noAccess'));
        return;
      }
      setDirPath(res.dirPath);
      setEntries(res.entries || []);
      setTruncated(Boolean(res.truncated));
      setSelection(new Set());
      setAnchor(null);
      setFilter('');
      setSearchResults(null);
      setEverywhere(false);
      setDeep(false);
      savePrefs({ lastDir: res.dirPath });
      if (pushHistory) {
        setHistory((h) => {
          const stack = [...h.stack.slice(0, h.index + 1), res.dirPath!];
          return { stack, index: stack.length - 1 };
        });
      }
      listRef.current?.focus();
    },
    [api, L]
  );

  const refreshRoots = useCallback(async () => {
    if (!api) return null;
    const r = await api.roots();
    setRoots(r);
    return r;
  }, [api]);

  useEffect(() => {
    (async () => {
      const r = await refreshRoots();
      if (!r) return;
      const last = loadPrefs().lastDir;
      const start = last || r.standard.find((s) => s.key === 'documents')?.path || r.home.path;
      await loadDir(start);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A saved folder that no longer opens: go home once.
  useEffect(() => {
    if (error && dirPath === null && roots) loadDir(roots.home.path);
  }, [error, dirPath, roots, loadDir]);

  // Search in subfolders (debounced) when asked.
  const runSearch = useCallback(async () => {
    if (!api || !dirPath || !filter.trim()) return;
    setSearching(true);
    const res = await api.search(dirPath, filter);
    if (res.error === 'superseded') return;
    setSearching(false);
    setSearchResults(res.ok ? { entries: res.entries || [], truncated: Boolean(res.truncated) } : { entries: [], truncated: false });
  }, [api, dirPath, filter]);
  const runSearchRef = useRef(runSearch);
  runSearchRef.current = runSearch;

  useEffect(() => {
    if (everywhere) return;
    setSearchResults(null);
    setSearching(false);
    if (!deep || !filter.trim()) return;
    const t = setTimeout(() => runSearchRef.current(), 260);
    return () => clearTimeout(t);
  }, [filter, everywhere, deep]);

  const S = useCallback(
    (key: SearchStringKey, vars?: Record<string, string | number>) => searchString(language, key, vars),
    [language]
  );

  const runIndexSearch = useCallback(async () => {
    if (!api) return;
    const seq = ++indexSeq.current;
    if (!filter.trim()) {
      setSearchResults({ entries: [], truncated: false });
      setIndexTotal(0);
      return;
    }
    setSearching(true);
    const res = await api.indexSearch(filter, 500);
    if (seq !== indexSeq.current) return;
    setSearching(false);
    setSearchResults({ entries: res.entries || [], truncated: Boolean(res.truncated) });
    setIndexTotal(res.total || 0);
  }, [api, filter]);

  // Live results while typing (the index answers in tens of milliseconds).
  useEffect(() => {
    if (!everywhere) return;
    const t = setTimeout(runIndexSearch, 150);
    return () => clearTimeout(t);
  }, [everywhere, runIndexSearch]);

  // Index status while in "everywhere" mode; a finished build refreshes the results.
  const runIndexSearchRef = useRef(runIndexSearch);
  runIndexSearchRef.current = runIndexSearch;
  useEffect(() => {
    if (!everywhere || !api?.indexStatus) return;
    let wasBuilding = false;
    api.indexStatus().then((st) => {
      setIndexStatus(st);
      wasBuilding = st.building;
    });
    const off = api.onIndexProgress((st) => {
      setIndexStatus(st);
      if (wasBuilding && !st.building) runIndexSearchRef.current();
      wasBuilding = st.building;
    });
    return off;
  }, [everywhere, api]);

  const where: SearchPlace = everywhere ? 'all' : deep ? 'deep' : 'here';
  const searchIn = (place: SearchPlace) => {
    setSelection(new Set());
    setShowScope(false);
    setDeep(place === 'deep');
    setEverywhere(place === 'all');
    if (place !== 'all') setSearchResults(null);
  };

  const openScope = async () => {
    if (!api) return;
    setShowScope((v) => !v);
    setScope(await api.indexScope());
  };

  const toggleDrive = async (drivePath: string, on: boolean) => {
    if (!api || !scope) return;
    const drives = scope.drives.map((d) => (d.path === drivePath ? { ...d, enabled: on } : d));
    setScope({ ...scope, drives });
    await api.setIndexScope(drives.filter((d) => d.enabled).map((d) => d.path));
    setIndexStatus(await api.indexStatus());
  };

  const relTime = useMemo(() => {
    const rtf = new Intl.RelativeTimeFormat(localeBcp47, { numeric: 'auto' });
    return (ms: number) => {
      const min = Math.round((ms - Date.now()) / 60000);
      if (Math.abs(min) < 60) return rtf.format(min, 'minute');
      const h = Math.round(min / 60);
      if (Math.abs(h) < 48) return rtf.format(h, 'hour');
      return rtf.format(Math.round(h / 24), 'day');
    };
  }, [localeBcp47]);

  const visible = useMemo(() => {
    const base = searchResults ? searchResults.entries : filterEntries(entries, filter);
    return sortEntries(base, sortKey, sortDesc);
  }, [entries, filter, searchResults, sortKey, sortDesc]);
  const orderedPaths = useMemo(() => visible.map((e) => e.path), [visible]);
  const selectedEntries = useMemo(() => visible.filter((e) => selection.has(e.path)), [visible, selection]);
  const focused = selectedEntries.length === 1 ? selectedEntries[0] : null;
  const [menu, setMenu] = useState<{ kind: 'folder' | 'more' | 'files'; x: number; y: number } | null>(null);
  const [archive, setArchive] = useState<string | null>(null);
  const existingByDir = useMemo(
    () => (dirPath && !searchResults ? new Map([[dirPath, entries.map((e) => e.name)]]) : undefined),
    [dirPath, entries, searchResults]
  );

  // Thumbnails: grid view for visible files, and the previewed file.
  useEffect(() => {
    if (!api) return;
    const wanted = (view === 'grid' ? visible.slice(0, 120) : [])
      .concat(focused ? [focused] : [])
      .filter((e) => !e.isDirectory && LIBRARY_THUMB_EXT.has(e.ext) && !(e.path in thumbs));
    if (wanted.length === 0) return;
    let cancelled = false;
    (async () => {
      for (const e of wanted) {
        if (cancelled) return;
        const url = await api.thumbnail(e.path, 256);
        if (cancelled) return;
        setThumbs((t) => ({ ...t, [e.path]: url }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, view, visible, focused, thumbs]);

  const reloadAfterChange = useCallback(() => {
    setSelection(new Set());
    if (everywhere) {
      // Renamed or new files: refresh the index in the background, show what is still there.
      api?.indexRebuild();
      runIndexSearch();
    } else if (searchResults) runSearch();
    else if (dirPath) loadDir(dirPath, false);
  }, [everywhere, api, runIndexSearch, searchResults, runSearch, dirPath, loadDir]);

  const reloadRef = useRef(reloadAfterChange);
  reloadRef.current = reloadAfterChange;
  useEffect(() => {
    if (reloadNonce) reloadRef.current();
  }, [reloadNonce]);

  const openEntry = useCallback(
    async (entry: LibraryEntry) => {
      if (entry.isDirectory) {
        await loadDir(entry.path);
        return;
      }
      if (entry.ext === 'zip' && api?.zipList) {
        setArchive(entry.path);
        return;
      }
      if (['7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz'].includes(entry.ext)) {
        showToast?.(zipString(language, 'otherArchive', { ext: entry.ext }));
        return;
      }
      if (LIBRARY_OPENABLE_EXT.has(entry.ext)) {
        const ok = await onOpenPath(entry.path);
        if (!ok) showToast?.(L('openFailed'));
        return;
      }
      await api?.reveal(entry.path);
      showToast?.(L('notSupported'));
    },
    [api, loadDir, onOpenPath, showToast, L, language]
  );

  const goBack = () => {
    if (history.index <= 0) return;
    const index = history.index - 1;
    setHistory((h) => ({ ...h, index }));
    loadDir(history.stack[index], false);
  };
  const goForward = () => {
    if (history.index >= history.stack.length - 1) return;
    const index = history.index + 1;
    setHistory((h) => ({ ...h, index }));
    loadDir(history.stack[index], false);
  };
  const up = dirPath ? parentPath(dirPath, currentRoot) : null;

  const onRowClick = (e: React.MouseEvent, entry: LibraryEntry) => {
    const res = nextSelection(orderedPaths, selection, anchor, entry.path, {
      toggle: e.ctrlKey || e.metaKey,
      range: e.shiftKey,
    });
    setSelection(res.selection);
    setAnchor(res.anchor);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    const idx = anchor ? orderedPaths.indexOf(anchor) : -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (orderedPaths.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const next = Math.max(0, Math.min(orderedPaths.length - 1, idx < 0 ? 0 : idx + step));
      const target = orderedPaths[next];
      if (e.shiftKey) {
        const res = nextSelection(orderedPaths, selection, anchor, target, { toggle: false, range: true });
        setSelection(res.selection);
      } else {
        setSelection(new Set([target]));
        setAnchor(target);
      }
      listRef.current?.querySelector(`[data-idx="${next}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ContextMenu' && selectedEntries.length > 0) {
      e.preventDefault();
      const at = listRef.current?.querySelector('[aria-selected="true"]')?.getBoundingClientRect();
      if (at) setMenu({ kind: 'files', x: at.left + 40, y: at.bottom });
    } else if (e.key === 'Enter' && focused) {
      e.preventDefault();
      openEntry(focused);
    } else if (e.key === 'Backspace' && up) {
      e.preventDefault();
      loadDir(up);
    } else if (e.key === ' ') {
      e.preventDefault();
      setShowPreview((v) => {
        savePrefs({ preview: !v });
        return !v;
      });
    } else if (e.key === 'a' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      setSelection(new Set(orderedPaths));
    } else if (e.key === 'F5') {
      e.preventDefault();
      if (dirPath) loadDir(dirPath, false);
    } else if (e.key === 'Escape') {
      setSelection(new Set());
    }
  };

  const addFolder = async () => {
    if (!api) return;
    const res = await api.addFolder();
    if (res.canceled || !res.folder) return;
    await refreshRoots();
    loadDir(res.folder.path);
  };
  const keepFolder = async (folder: string) => {
    const res = await api?.addFolder(folder);
    if (res?.folder) await refreshRoots();
  };

  const removeFolder = async (root: LibraryRoot) => {
    if (!api) return;
    await api.removeFolder(root.path);
    const r = await refreshRoots();
    if (r && dirPath && findRootFor(dirPath, [r.home, ...r.drives, ...r.added]) === null) {
      loadDir(r.home.path);
    }
  };

  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(localeBcp47, { dateStyle: 'short', timeStyle: 'short' }),
    [localeBcp47]
  );

  if (!api) return null;

  const T = (key: DeskKey, vars?: Record<string, string>) => deskText(language, key, vars);
  const crumbs = dirPath ? buildBreadcrumb(dirPath, currentRoot, rootLabel(currentRoot)) : [];
  const folderName = crumbs[crumbs.length - 1]?.label ?? '';
  const isActive = (p: string) => Boolean(dirPath && dirPath.toLowerCase() === p.toLowerCase());

  // ── What the chosen files can become ──
  const files = selectedEntries.filter((e) => !e.isDirectory);
  const only = (set: Set<string> | ReadonlySet<string>) => files.filter((e) => set.has(e.ext));
  const run = (tool: ExplorerTool, entries: LibraryEntry[]) => () => onTool(tool, entries, tool === 'rename' ? existingByDir : undefined);
  const act = (id: ExplorerTool, label: string, icon: DeskIcon, entries: LibraryEntry[], least = 1): DeskMenuItem[] =>
    entries.length >= least ? [{ id, label, icon, run: run(id, entries) }] : [];
  const mainActions = [
    ...act('merge', T('merge'), Files, only(PAGE_EXT), 2),
    ...act('compress', T('compress'), Minimize2, only(HEAVY_EXT)),
    ...act('convert', T('convert'), Repeat, files.filter((e) => familyOf(e.ext))),
    ...act('protect', T('protect'), ShieldCheck, only(PAGE_EXT)),
    ...(window.kaonaDesktop?.lan ? act('send', T('send'), Send, files) : []),
  ];
  const moreActions = [
    ...act('rename', renameString(language, 'button'), PenLine, selectedEntries),
    ...(window.kaonaDesktop?.photos ? act('photo', photoMetaString(language, 'button'), MapPinOff, only(PHOTO_META_EXT)) : []),
    ...(window.kaonaDesktop?.tags ? act('tags', tagString(language, 'button'), Tags, only(TAGGABLE_EXT)) : []),
    ...(window.kaonaDesktop?.books ? act('books', bookString(language, 'button'), BookOpen, files.filter((e) => e.ext === 'epub')) : []),
    ...act('zip', T('t.zip'), Archive, selectedEntries),
    ...(files.length === 1 && selectedEntries.length === 1 ? act('fingerprint', hashString(language, 'button'), Fingerprint, files) : []),
  ];
  const fileMenu: DeskMenuItem[] = [
    ...(focused
      ? [
          { id: 'open', label: L('open'), icon: FolderOpen, run: () => void openEntry(focused) },
          { id: 'reveal', label: L('reveal'), icon: Folder, run: () => void api.reveal(focused.path) },
        ]
      : []),
    ...mainActions,
    ...moreActions,
  ];
  const folderMenu: DeskMenuItem[] = [
    ...crumbs.slice(0, -1).map((c) => ({ id: c.path, label: c.label, icon: Folder, run: () => void loadDir(c.path) })),
    { id: 'refresh', label: L('refresh'), icon: RefreshCw, run: () => void (dirPath && loadDir(dirPath, false)) },
    ...(dirPath ? [{ id: 'map', label: T('mapHere'), icon: PieChart, run: () => onFolderTool('disk', dirPath) }] : []),
    ...(dirPath ? [{ id: 'dup', label: T('dupHere'), icon: Copy, run: () => onFolderTool('dup', dirPath) }] : []),
    ...(dirPath && visible.some((e) => !e.isDirectory)
      ? [{ id: 'rename', label: renameString(language, 'button'), icon: PenLine, run: () => onTool('rename', visible.filter((e) => !e.isDirectory), existingByDir) }]
      : []),
    ...(dirPath && !allRoots.some((r) => r.path.toLowerCase() === dirPath.toLowerCase()) ? [{ id: 'keep', label: T('keepHere'), icon: Star, run: () => void keepFolder(dirPath) }] : []),
  ];

  const under = (e: React.MouseEvent, kind: 'folder' | 'more') => {
    const box = e.currentTarget.getBoundingClientRect();
    setMenu({ kind, x: document.documentElement.dir === 'rtl' ? box.right : box.left, y: box.bottom + 6 });
  };
  const place = (path: string, Icon: DeskIcon, label: string, tip?: string) => (
    <button type="button" className="ku-row" aria-current={isActive(path) ? 'true' : undefined} onClick={() => loadDir(path)} title={tip}>
      <Icon size={16} strokeWidth={1.7} />
      <span>{label}</span>
    </button>
  );
  const sortHeader = (key: LibrarySortKey, label: string) => (
    <button
      type="button"
      className="desk-fx__sort"
      onClick={() => {
        if (sortKey === key) setSortDesc((d) => !d);
        else {
          setSortKey(key);
          setSortDesc(false);
        }
      }}
    >
      {label}
      {sortKey === key ? (sortDesc ? ' ↓' : ' ↑') : ''}
    </button>
  );
  const toggleOne = (path: string) => {
    const next = new Set(selection);
    if (!next.delete(path)) next.add(path);
    setSelection(next);
    setAnchor(path);
  };
  const togglePreview = () =>
    setShowPreview((v) => {
      savePrefs({ preview: !v });
      return !v;
    });
  const rowProps = (entry: LibraryEntry, i: number) => ({
    'data-idx': i,
    role: 'option',
    'aria-selected': selection.has(entry.path),
    onClick: (e: React.MouseEvent) => onRowClick(e, entry),
    onDoubleClick: () => void openEntry(entry),
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.preventDefault();
      void dragFilesOut(selection.has(entry.path) ? visible.filter((x) => selection.has(x.path)).map((x) => x.path) : [entry.path]);
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      if (!selection.has(entry.path)) {
        setSelection(new Set([entry.path]));
        setAnchor(entry.path);
      }
      setMenu({ kind: 'files', x: e.clientX, y: e.clientY });
    },
  });
  const tick = (entry: LibraryEntry) => (
    <button
      type="button"
      tabIndex={-1}
      className="desk-tick"
      aria-label={entry.name}
      aria-pressed={selection.has(entry.path)}
      onClick={(e) => {
        e.stopPropagation();
        toggleOne(entry.path);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Check size={12} strokeWidth={3} />
    </button>
  );
  const asking = where === 'all' || Boolean(filter.trim());
  const total = files.reduce((sum, e) => sum + (e.size || 0), 0);

  return (
    <div className={`desk-page desk-fx${showPreview ? ' has-aside' : ''}`} data-testid="library-explorer">
      <main className="ku-main desk-page__main">
        <header className="desk-page__hd desk-fx__hd">
          <button type="button" className="ku-btn desk-quiet is-icon" onClick={goBack} disabled={history.index <= 0} data-ku-tip={L('back')} aria-label={L('back')}>
            <ArrowLeft size={16} className="rtl-flip" />
          </button>
          <button type="button" className="ku-btn desk-quiet is-icon" onClick={goForward} disabled={history.index >= history.stack.length - 1} data-ku-tip={L('forward')} aria-label={L('forward')}>
            <ArrowRight size={16} className="rtl-flip" />
          </button>
          <button type="button" className="ku-btn desk-quiet is-icon" onClick={() => up && loadDir(up)} disabled={!up} data-ku-tip={L('up')} aria-label={L('up')}>
            <ArrowUp size={16} />
          </button>
          <h1>
            <button type="button" className="ku-btn desk-quiet desk-fx__name" aria-haspopup="menu" aria-expanded={menu?.kind === 'folder'} title={dirPath ?? undefined} onClick={(e) => under(e, 'folder')}>
              <span>{folderName}</span>
              {loading ? <Loader2 size={15} className="animate-spin" /> : <ChevronDown size={15} />}
            </button>
          </h1>
          <label className="desk-search desk-fx__search">
            <Search size={15} strokeWidth={1.8} />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setFilter('');
              }}
              placeholder={T('search')}
              aria-label={T('search')}
              data-testid="library-filter"
            />
            {searching && <Loader2 size={14} className="animate-spin" />}
            {filter && (
              <button type="button" onClick={() => setFilter('')} aria-label={T('remove')}>
                <X size={14} />
              </button>
            )}
          </label>
          <div className="desk-fx__view">
            <Seg
              label={L('listView')}
              value={view}
              options={[
                { id: 'list', label: L('listView'), icon: <ListIcon size={15} /> },
                { id: 'grid', label: L('gridView'), icon: <LayoutGrid size={15} /> },
              ]}
              onChange={(id) => {
                setView(id);
                savePrefs({ view: id });
              }}
            />
          </div>
          <button type="button" className="ku-btn desk-quiet is-icon" aria-pressed={showPreview} onClick={togglePreview} data-ku-tip={T('details')} aria-label={T('details')}>
            <PanelRight size={16} className="rtl-flip" />
          </button>
        </header>

        {asking && (
          <div className="desk-fx__where" data-testid="index-status">
            <Seg<SearchPlace>
              label={T('search')}
              value={where}
              options={[
                { id: 'here', label: T('inHere') },
                { id: 'deep', label: T('inDeep') },
                ...(typeof api.indexSearch === 'function' ? [{ id: 'all' as const, label: T('inAll') }] : []),
              ]}
              onChange={searchIn}
            />
            {where === 'all' ? (
              <>
                <span className="desk-fx__say">
                  {indexStatus?.building
                    ? indexStatus.count === 0
                      ? S('firstBuild')
                      : S('building', { count: indexStatus.progress.toLocaleString(localeBcp47) })
                    : filter.trim() && searchResults
                      ? `${S('results', { count: indexTotal.toLocaleString(localeBcp47) })}${
                          indexTotal > searchResults.entries.length ? ` (${S('best', { shown: searchResults.entries.length, total: indexTotal.toLocaleString(localeBcp47) })})` : ''
                        }`
                      : indexStatus
                        ? `${S('indexed', { count: indexStatus.count.toLocaleString(localeBcp47) })}${indexStatus.builtAt ? `, ${S('updated', { ago: relTime(indexStatus.builtAt) })}` : ''}`
                        : ''}
                </span>
                <button type="button" className="ku-btn desk-quiet is-icon" onClick={async () => setIndexStatus(await api.indexRebuild())} disabled={indexStatus?.building} data-ku-tip={S('rebuild')} aria-label={S('rebuild')}>
                  <RefreshCw size={15} />
                </button>
                <button type="button" className="ku-btn desk-quiet is-icon" onClick={openScope} aria-expanded={showScope} data-ku-tip={S('scope')} aria-label={S('scope')}>
                  <Settings2 size={15} />
                </button>
              </>
            ) : (
              searchResults && <span className="desk-fx__say">{L('results', { count: searchResults.entries.length })}</span>
            )}
            {showScope && scope && (
              <div className="desk-card desk-fx__scope">
                <b>{S('always')}</b>
                <ul>
                  {scope.always.map((p) => (
                    <li key={p} title={p}>
                      {p}
                    </li>
                  ))}
                </ul>
                <b>{S('drives')}</b>
                <div className="desk-fx__drives">
                  {scope.drives.map((d) => (
                    <label key={d.path}>
                      <input type="checkbox" checked={d.enabled} onChange={(e) => toggleDrive(d.path, e.target.checked)} />
                      {d.name}
                    </label>
                  ))}
                </div>
                <p>{S('skipped', { list: scope.skipped.join(', ') })}</p>
                <p>{S('localOnly')}</p>
                <p>{S('tips')}</p>
              </div>
            )}
          </div>
        )}

        <div className="desk-fx__body">
          <nav className="desk-fx__places" aria-label={L('places')}>
            {roots && (
              <>
                <h2>{L('places')}</h2>
                {place(roots.home.path, Home, L('home'))}
                {roots.standard.map((s) => (
                  <React.Fragment key={s.id}>{place(s.path, STANDARD_ICON[s.key || ''] || Folder, L((s.key || 'documents') as LibraryStringKey))}</React.Fragment>
                ))}
                <h2>{L('drives')}</h2>
                {roots.drives.map((d) => (
                  <React.Fragment key={d.id}>{place(d.path, HardDrive, d.name ?? d.path, d.path)}</React.Fragment>
                ))}
                <h2>{L('folders')}</h2>
                {roots.added.map((f) => (
                  <div key={f.id} className="desk-doc">
                    {place(f.path, FolderOpen, f.name ?? f.path, f.path)}
                    <button type="button" className="desk-doc__x" onClick={() => removeFolder(f)} data-ku-tip={L('removeFolder')} aria-label={L('removeFolder')}>
                      <X size={14} />
                    </button>
                  </div>
                ))}
                <button type="button" className="ku-row" onClick={addFolder}>
                  <FolderPlus size={16} strokeWidth={1.7} />
                  <span>{L('addFolder')}</span>
                </button>
              </>
            )}
          </nav>

          <div className="desk-fx__main">
            {view === 'list' && (
              <div className="desk-fx__row desk-fx__cols">
                <span />
                {sortHeader('name', L('colName'))}
                {sortHeader('size', L('colSize'))}
                {sortHeader('modified', L('colModified'))}
                {sortHeader('type', L('colType'))}
              </div>
            )}
            <div
              ref={listRef}
              tabIndex={0}
              onKeyDown={onKeyDown}
              onClick={(e) => e.target === e.currentTarget && setSelection(new Set())}
              className="desk-fx__list"
              role="listbox"
              aria-multiselectable="true"
              aria-label={folderName}
            >
              {error && <p className="desk-fx__none">{error}</p>}
              {!error &&
                view === 'list' &&
                visible.map((entry, i) => {
                  const Icon = iconFor(entry);
                  return (
                    <div key={entry.path} {...rowProps(entry, i)} className="desk-fx__row" title={searchResults ? entry.path : undefined}>
                      {tick(entry)}
                      <span className="desk-fx__file">
                        <Icon size={17} strokeWidth={1.6} />
                        <span>
                          {entry.name}
                          {searchResults && <small>{folderOf(entry.path)}</small>}
                        </span>
                      </span>
                      <span className="n">{entry.isDirectory ? '' : formatBytes(entry.size)}</span>
                      <span className="n">{entry.modified ? dateFmt.format(entry.modified) : ''}</span>
                      <span className="n">{entry.isDirectory ? L('folder') : entry.ext.toUpperCase()}</span>
                    </div>
                  );
                })}
              {!error && view === 'grid' && (
                <div className="desk-fx__grid">
                  {visible.map((entry, i) => {
                    const thumb = thumbs[entry.path];
                    return (
                      <div key={entry.path} {...rowProps(entry, i)} className="desk-fx__tile" title={entry.name}>
                        {tick(entry)}
                        <div>
                          {thumb ? <img src={thumb} alt="" draggable={false} /> : React.createElement(iconFor(entry), { size: 34, strokeWidth: 1.3 })}
                        </div>
                        <span>{entry.name}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              {!error && !loading && visible.length === 0 && (
                <p className="desk-fx__none">{everywhere ? (filter.trim() && !searching ? S('noResult') : S('tips')) : filter ? L('noMatch') : L('empty')}</p>
              )}
              {(truncated || searchResults?.truncated) && (
                <p className="desk-fx__none">{L('truncated', { count: searchResults ? searchResults.entries.length : entries.length })}</p>
              )}
            </div>
            {selection.size > 0 && (
              <div className="desk-bar" data-testid="library-actions">
                <button type="button" className="ku-btn desk-quiet" onClick={() => setSelection(new Set())} data-ku-tip={T('clearSel')} data-ku-tip-side="top">
                  {L('selected', { count: selection.size })}
                </button>
                {mainActions.map(({ id, label, icon: Icon, run: go }) => (
                  <button key={id} type="button" className="ku-btn desk-quiet" data-act={id} onClick={go}>
                    <Icon size={15} strokeWidth={1.7} />
                    <span>{label}</span>
                  </button>
                ))}
                {moreActions.length > 0 && (
                  <button type="button" className="ku-btn desk-quiet is-icon" aria-haspopup="menu" aria-expanded={menu?.kind === 'more'} aria-label={T('more')} data-ku-tip={T('more')} data-ku-tip-side="top" onClick={(e) => under(e, 'more')}>
                    <Ellipsis size={16} />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {showPreview && (
        <aside className="ku-aside desk-page__aside desk-fx__details">
          <div className="desk-page__in">
            {focused ? (
              <>
                <div className="desk-fx__thumb">
                  {thumbs[focused.path] ? <img src={thumbs[focused.path]!} alt="" draggable={false} /> : React.createElement(iconFor(focused), { size: 44, strokeWidth: 1.2 })}
                </div>
                <h2>{focused.name}</h2>
                <Facts
                  rows={[
                    ...(focused.isDirectory ? [] : ([[L('colSize'), formatBytes(focused.size)]] as Array<[string, string]>)),
                    ...(focused.modified ? ([[L('colModified'), dateFmt.format(focused.modified)]] as Array<[string, string]>) : []),
                    [L('colType'), focused.isDirectory ? L('folder') : focused.ext.toUpperCase() || '—'],
                  ]}
                />
                <p className="desk-fx__path">{focused.path}</p>
              </>
            ) : (
              <>
                <h2>{selection.size > 0 ? L('selected', { count: selection.size }) : folderName}</h2>
                <p className="desk-muted">{selection.size > 0 ? T('inTotal', { size: formatBytes(total) }) : `${L('items', { count: visible.length })}. ${T('pickHint')}`}</p>
              </>
            )}
          </div>
          {focused && (
            <div className="desk-page__ft desk-stack is-tight">
              <button type="button" className="ku-btn" onClick={() => api.reveal(focused.path)}>
                {L('reveal')}
              </button>
              <button type="button" className="ku-btn ku-btn--accent" onClick={() => openEntry(focused)}>
                {L('open')}
              </button>
            </div>
          )}
        </aside>
      )}

      {menu && <DeskMenu x={menu.x} y={menu.y} items={menu.kind === 'folder' ? folderMenu : menu.kind === 'more' ? moreActions : fileMenu} onClose={() => setMenu(null)} />}
      {archive && (
        <ArchiveModal mode="view" archivePath={archive} onClose={() => setArchive(null)} onDone={reloadAfterChange} onOpenPayload={onOpenPayload} showToast={showToast} />
      )}
    </div>
  );
};
