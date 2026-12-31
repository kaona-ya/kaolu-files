import { useEffect, useState } from 'react';
import { Inbox, MousePointerClick } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { SetFold, SetRow, SetSwitch, SetTitle } from '../components/KaoluUi';
import { deskText, type DeskKey } from './deskStrings';
import { setShelfOnDrag, shelfOnDrag, type FileMenuState, type MenuAction } from './sharing';

const NAMES: Record<Exclude<MenuAction, 'shelf'>, DeskKey> = { compress: 'compress', merge: 'merge', convert: 'convert', protect: 'protect', send: 'send' };

/** Settings of the right-click menu of the computer and of the Drop Shelf. */
export function SharingSettings({ language }: { language: AppLanguageCode }) {
  const T = (key: DeskKey) => deskText(language, key);
  const api = window.kaonaDesktop?.fileMenu;
  const [menu, setMenu] = useState<FileMenuState | null>(null);
  const [onDrag, setOnDrag] = useState(shelfOnDrag);
  useEffect(() => void api?.get().then(setMenu), [api]);
  if (!window.kaonaDesktop?.sharing) return null;
  const mac = /mac/i.test(navigator.platform);
  return (
    <>
      {menu?.supported && (
        <>
          <SetTitle icon={MousePointerClick}>{T('set.menu')}</SetTitle>
          <div className="ku-card">
            <SetFold id="file-menu" title={T('set.menuShow')} note={T(mac ? 'set.menuMac' : 'set.menuWin')}>
              {menu.all.map((id) => {
                const name = id === 'shelf' ? 'Drop Shelf' : T(NAMES[id]);
                const on = menu.actions.includes(id);
                return (
                  <SetRow key={id} title={name}>
                    <SetSwitch label={name} value={on} onChange={(next) => void api!.set(next ? [...menu.actions, id] : menu.actions.filter((x) => x !== id)).then(setMenu)} />
                  </SetRow>
                );
              })}
            </SetFold>
          </div>
        </>
      )}
      <SetTitle icon={Inbox}>Drop Shelf</SetTitle>
      <div className="ku-card">
        <SetRow id="shelf-drag" title={T('set.shelfDrag')} note={T('set.shelfDragNote')}>
          <SetSwitch
            label={T('set.shelfDrag')}
            value={onDrag}
            onChange={(next) => {
              setShelfOnDrag(next);
              setOnDrag(next);
            }}
          />
        </SetRow>
      </div>
    </>
  );
}
