import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Folder, FolderPlus, HardDrive, House } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { libraryString, type LibraryStringKey } from '../i18n/libraryStrings';
import type { LibraryRoot } from '../types/pdf';
import { DeskMenu, type DeskMenuItem } from './DeskMenu';
import { deskText } from './deskStrings';

interface FolderPickProps {
  language: AppLanguageCode;
  value: string;
  onChange: (dir: string) => void;
}

/** The drive or the folder a page looks into. */
export function FolderPick({ language, value, onChange }: FolderPickProps) {
  const api = window.kaonaDesktop?.library;
  const [roots, setRoots] = useState<Awaited<ReturnType<NonNullable<typeof api>['roots']>> | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    api?.roots().then(setRoots);
  }, [api]);
  const items = useMemo<DeskMenuItem[]>(() => {
    if (!roots) return [];
    const item = (r: LibraryRoot, label: string, icon: DeskMenuItem['icon']): DeskMenuItem => ({ id: r.id, label, icon, on: r.path === value, run: () => onChange(r.path) });
    return [
      item(roots.home, libraryString(language, 'home'), House),
      ...roots.standard.map((r) => item(r, libraryString(language, (r.key || 'documents') as LibraryStringKey), Folder)),
      ...roots.drives.map((r) => item(r, r.name || r.path, HardDrive)),
      ...roots.added.map((r) => item(r, r.name || r.path, Folder)),
      {
        id: 'other',
        label: deskText(language, 'otherFolder'),
        icon: FolderPlus,
        run: () => {
          void api?.addFolder().then((res) => {
            if (!res.canceled && res.folder) onChange(res.folder.path);
          });
        },
      },
    ];
  }, [api, roots, language, onChange, value]);
  const name = items.find((i) => i.on)?.label ?? (value.split(/[\\/]/).filter(Boolean).pop() || value);
  return (
    <>
      <button
        type="button"
        className="ku-btn desk-small desk-pick"
        aria-haspopup="menu"
        aria-expanded={Boolean(menu)}
        aria-label={`${deskText(language, 'whereLook')}: ${name}`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMenu({ x: document.documentElement.dir === 'rtl' ? r.right : r.left, y: r.bottom + 6 });
        }}
      >
        <Folder size={15} strokeWidth={1.7} />
        <span className="desk-cut">{name}</span>
        <ChevronDown size={14} />
      </button>
      {menu && <DeskMenu {...menu} items={items} onClose={() => setMenu(null)} />}
    </>
  );
}

/** The folder a clean-up page starts with: the one asked for, else the personal folder. */
export function useStartFolder(asked: string | null): [string | null, (dir: string) => void] {
  const [dir, setDir] = useState<string | null>(asked);
  useEffect(() => {
    if (asked) setDir(asked);
    else window.kaonaDesktop?.library?.roots().then((r) => setDir((d) => d ?? r.home.path));
  }, [asked]);
  return [dir, setDir];
}

export interface CleanProps {
  language: AppLanguageCode;
  /** Folder asked for from the Files page. */
  asked: string | null;
  /** Files changed on the disk: the Files page reads its folder again. */
  onDone?: () => void;
  showToast?: (message: string) => void;
}
