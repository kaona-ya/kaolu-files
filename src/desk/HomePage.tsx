import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, FileText, Image as ImageIcon, Plus, SlidersHorizontal, Star, X } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { DEFAULT_TILES, keep, moved, readKept, readTiles, type DeskEntry } from './deskModel';
import { deskText } from './deskStrings';
import { DeskMenu, type DeskMenuItem } from './DeskMenu';
import { DeskPage } from './parts';

export interface HomeRecent {
  id: string;
  name: string;
  ext: string;
  when: number;
  cover?: string;
  favorite?: boolean;
  open: () => void;
  remove?: () => void;
  toggleFavorite?: () => void;
}

interface Props {
  language: AppLanguageCode;
  locale: string;
  title: string;
  /** Everything a tile can open. */
  entries: Map<string, DeskEntry>;
  recents: HomeRecent[];
  onClearRecents: () => void;
  onSeeAll: () => void;
  session?: { title: string; onResume: () => void; onDismiss: () => void } | null;
}

export function HomePage({ language, locale, title, entries, recents, onClearRecents, onSeeAll, session }: Props) {
  const T = (key: Parameters<typeof deskText>[1]) => deskText(language, key);
  const [tiles, setTiles] = useState(readTiles);
  const [editing, setEditing] = useState(false);
  const [showRecent, setShowRecent] = useState(() => readKept<boolean>('recent', true) !== false);
  const [menu, setMenu] = useState<{ x: number; y: number; items: DeskMenuItem[] } | null>(null);
  const dragged = useRef(-1);
  const [over, setOver] = useState(-1);

  const save = (next: string[]) => {
    setTiles(next);
    keep('tiles', next);
  };
  const shown = tiles.filter((id) => entries.has(id));
  const recentSwitch = (on: boolean) => {
    setShowRecent(on);
    keep('recent', on);
  };

  const addMenu = (x: number, y: number) =>
    setMenu({
      x,
      y,
      items: [...entries.values()]
        .filter((e) => !tiles.includes(e.id))
        .map((e) => ({ id: e.id, label: e.name, icon: e.icon, run: () => save([...tiles, e.id]) })),
    });
  const pageMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const { clientX: x, clientY: y } = e;
    setMenu({
      x,
      y,
      items: [
        { id: 'add', label: T('addTile'), icon: Plus, run: () => addMenu(x, y), keep: true },
        { id: 'edit', label: T(editing ? 'done' : 'customize'), icon: SlidersHorizontal, run: () => setEditing(!editing) },
        { id: 'recent', label: T(showRecent ? 'hideRecent' : 'showRecent'), icon: FileText, run: () => recentSwitch(!showRecent) },
      ],
    });
  };
  const tileMenu = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    const at = tiles.indexOf(id);
    const item = entries.get(id)!;
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { id: 'open', label: item.name, icon: item.icon, run: item.run },
        { id: 'left', label: T('moveLeft'), icon: ArrowLeft, run: () => save(moved(tiles, at, at - 1)), off: at === 0 },
        { id: 'right', label: T('moveRight'), icon: ArrowRight, run: () => save(moved(tiles, at, at + 1)), off: at === tiles.length - 1 },
        { id: 'remove', label: T('remove'), icon: X, run: () => save(tiles.filter((x) => x !== id)) },
      ],
    });
  };

  const day = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' });
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
  const when = (ms: number) => {
    const start = (t: number) => new Date(t).setHours(0, 0, 0, 0);
    const days = Math.round((start(Date.now()) - start(ms)) / 86_400_000);
    if (days > 1) return date.format(ms);
    const word = day.format(-days, 'day');
    const cap = word.charAt(0).toLocaleUpperCase(locale) + word.slice(1);
    return days === 0 ? `${cap}, ${time.format(ms)}` : cap;
  };

  // Several tiles can be missing on this computer (no scanner, no folder access): the rest closes up.
  useEffect(() => {
    if (editing) return;
    dragged.current = -1;
    setOver(-1);
  }, [editing]);

  return (
    <DeskPage
      testId="desk-home"
      title={title}
      note={T('homeSub')}
      end={
        <button type="button" className="ku-btn desk-quiet" onClick={() => setEditing(!editing)}>
          {editing ? <Check size={15} /> : <SlidersHorizontal size={15} />}
          {T(editing ? 'done' : 'customize')}
        </button>
      }
    >
      <div className="desk-home" onContextMenu={pageMenu}>
        {session && (
          <div className="desk-card desk-session">
            <div>
              <b>{T('resume')}</b>
              <small>{session.title}</small>
            </div>
            <button type="button" className="ku-btn desk-quiet" onClick={session.onDismiss}>
              {T('dismiss')}
            </button>
            <button type="button" className="ku-btn ku-btn--accent" onClick={session.onResume}>
              {T('resumeBtn')}
            </button>
          </div>
        )}
        <div className="desk-tiles">
          {shown.map((id, i) => {
            const { icon: Icon, name, note, run } = entries.get(id)!;
            const at = tiles.indexOf(id);
            return (
              <div
                key={id}
                className={`desk-tw${over === at ? ' is-over' : ''}`}
                draggable
                onDragStart={(e) => {
                  dragged.current = at;
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('application/x-kaona-tile', id);
                }}
                onDragOver={(e) => {
                  if (dragged.current < 0) return;
                  e.preventDefault();
                  setOver(at);
                }}
                onDragLeave={() => setOver(-1)}
                onDrop={(e) => {
                  if (dragged.current < 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  save(moved(tiles, dragged.current, at));
                  dragged.current = -1;
                  setOver(-1);
                }}
                onDragEnd={() => {
                  dragged.current = -1;
                  setOver(-1);
                }}
                onContextMenu={(e) => tileMenu(e, id)}
              >
                <button type="button" className="desk-tile" onClick={run} data-tile={id}>
                  <span className={`desk-ico${i === 0 ? ' is-first' : ''}`}>
                    <Icon size={18} strokeWidth={1.7} />
                  </span>
                  <b>{name}</b>
                  <small>{note}</small>
                </button>
                {editing && (
                  <button type="button" className="desk-tw__x" aria-label={`${T('remove')}: ${name}`} data-ku-tip={T('remove')} onClick={() => save(tiles.filter((x) => x !== id))}>
                    <X size={13} />
                  </button>
                )}
              </div>
            );
          })}
          {(editing || shown.length === 0) && (
            <div className="desk-tw">
              <button
                type="button"
                className="desk-tile is-add"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  addMenu(r.left, r.bottom + 6);
                }}
              >
                <span className="desk-ico">
                  <Plus size={18} strokeWidth={1.7} />
                </span>
                <b>{T('addTile')}</b>
                <small>{T('addTileNote')}</small>
              </button>
            </div>
          )}
        </div>
        {editing && (
          <p className="desk-muted desk-home__hint">
            {T('homeHint')}{' '}
            <button type="button" className="desk-link" onClick={() => save([...DEFAULT_TILES])}>
              {T('homeReset')}
            </button>
          </p>
        )}
        {showRecent && (
          <section>
            <div className="desk-home__rh">
              <h2 className="desk-h">{T('recent')}</h2>
              {recents.length > 0 && (
                <button type="button" className="desk-link" onClick={onSeeAll}>
                  {T('seeAll')}
                </button>
              )}
            </div>
            {recents.length === 0 ? (
              <p className="desk-muted">{T('recentNone')}</p>
            ) : (
              <div className="desk-recent">
                {recents.slice(0, 10).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={r.open}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setMenu({
                        x: e.clientX,
                        y: e.clientY,
                        items: [
                          { id: 'open', label: T('tOpen'), icon: FileText, run: r.open },
                          ...(r.toggleFavorite ? [{ id: 'fav', label: T('favorite'), icon: Star, run: r.toggleFavorite, on: r.favorite }] : []),
                          ...(r.remove ? [{ id: 'remove', label: T('remove'), icon: X, run: r.remove }] : []),
                          { id: 'clear', label: T('clearRecent'), icon: X, run: onClearRecents },
                        ],
                      });
                    }}
                  >
                    <span className="desk-thumb">
                      {r.cover ? <img src={r.cover} alt="" draggable={false} /> : /^(png|jpe?g|webp|heic|gif|avif|bmp|tiff?)$/i.test(r.ext) ? <ImageIcon size={26} strokeWidth={1.4} /> : <FileText size={26} strokeWidth={1.4} />}
                    </span>
                    <b>{r.name}</b>
                    <small>{when(r.when)}</small>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
      {menu && <DeskMenu {...menu} onClose={() => setMenu(null)} />}
    </DeskPage>
  );
}
