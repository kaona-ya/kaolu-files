import { useState, type ReactNode } from 'react';
import { FileText, Folder, FolderPlus, Image as ImageIcon, Inbox, Plus, X } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { formatBytes } from '../utils/libraryModel';
import { deskText, type DeskKey } from './deskStrings';
import { AsPage } from './pageHost';
import { DeskPage, Seg } from './parts';
import { SendFar } from './SendFar';
import { SendNearby } from './SendNearby';
import { SendQr } from './SendQr';
import { useSharing } from './sharing';

export type SendTab = 'near' | 'qr' | 'far' | 'phone';

interface Props {
  language: AppLanguageCode;
  tab: SendTab;
  onTab: (tab: SendTab) => void;
  /** Pairing by QR code, links to open, list of devices. */
  near?: ReactNode;
  phone?: ReactNode;
  showToast: (message: string) => void;
}

export function SendPage({ language, tab, onTab, near, phone, showToast }: Props) {
  const T = (key: DeskKey, vars?: Record<string, string | number>) => deskText(language, key, vars);
  const api = window.kaonaDesktop?.sharing;
  const { send: files, shelf, link } = useSharing();
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [ways, setWays] = useState(false);
  const tabs = [
    ...(near ? [{ id: 'near' as const, label: T('sendNear') }] : []),
    ...(api ? [{ id: 'qr' as const, label: T('sendQr') }, { id: 'far' as const, label: T('sendFar') }] : []),
    ...(phone ? [{ id: 'phone' as const, label: T('sendPhone') }] : []),
  ];
  const shown = tabs.some((x) => x.id === tab) ? tab : tabs[0]?.id;
  const hosted = shown === 'phone' ? phone : shown === 'near' && (ways || !api) ? near : null;

  const drop = {
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes('Files')) e.preventDefault();
    },
    onDrop: (e: React.DragEvent) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      e.stopPropagation();
      void api?.drop(Array.from(e.dataTransfer.files));
    },
  };

  const list = api && shown !== 'phone' && !(shown === 'near' && ways) && (
    <div className="desk-tosend" {...drop}>
      <h2 className="desk-h">{T('toSend')}</h2>
      {files.map((f) => {
        const Icon = f.folder ? Folder : /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(f.name) ? ImageIcon : FileText;
        return (
          <div key={f.id} className="desk-line">
            <span className="desk-tosend__f" title={f.name}>
              <Icon size={15} strokeWidth={1.7} />
              <span>{f.name}</span>
            </span>
            <span className="desk-tosend__n">
              {!f.folder && formatBytes(f.size)}
              <button type="button" className="ku-btn desk-quiet is-icon" aria-label={T('removeOne', { name: f.name })} onClick={() => void api.remove(f.id)}>
                <X size={14} />
              </button>
            </span>
          </div>
        );
      })}
      <button type="button" className="desk-drop desk-gap" onClick={() => void api.pick('files')}>
        <Plus size={16} />
        {T('addHere')}
      </button>
      <button type="button" className="ku-btn desk-quiet desk-tosend__more" onClick={() => void api.pick('folder')}>
        <FolderPlus size={15} />
        {T('aFolder')}
      </button>
      {shelf.count > 0 && (
        <button type="button" className="ku-btn desk-tosend__more" onClick={() => void api.useShelf()}>
          <Inbox size={15} />
          {T('fromShelf', { n: shelf.count })}
        </button>
      )}
    </div>
  );

  return (
    <DeskPage
      testId="desk-send"
      title={T('send')}
      note={T('nSend')}
      fill={Boolean(hosted)}
      back={hosted && shown === 'near' && api ? { label: T('back'), onClick: () => setWays(false) } : undefined}
      aside={list || undefined}
    >
      {tabs.length > 1 && !(shown === 'near' && ways) && (
        <div className="desk-sendtabs">
          <Seg label={T('send')} value={shown} options={tabs} onChange={onTab} />
        </div>
      )}
      {hosted ? (
        <>
          <div ref={setHost} className="desk-host" />
          {host && (
            <AsPage key={shown} place={{ host }}>
              {hosted}
            </AsPage>
          )}
        </>
      ) : shown === 'near' ? (
        <SendNearby language={language} files={files} onOtherWays={() => setWays(true)} showToast={showToast} />
      ) : shown === 'qr' ? (
        <SendQr language={language} files={files} link={link} showToast={showToast} />
      ) : shown === 'far' ? (
        <SendFar language={language} files={files} showToast={showToast} />
      ) : null}
    </DeskPage>
  );
}
