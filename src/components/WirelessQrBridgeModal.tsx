import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Camera, Loader2, PenTool, QrCode, Smartphone, X } from 'lucide-react';
import type { QrBridgeEventPayload, QrBridgeServerInfo } from '../types/pdf';
import { useI18n } from '../i18n/I18nContext';
import { KaonaSelect } from './KaonaSelect';
import { DialogOverlay } from './DialogOverlay';
import { deskText, type DeskKey } from '../desk/deskStrings';
import { tx } from '../i18n/phrases';

interface WirelessQrBridgeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onReceiveSignature: (dataUrl: string, inkColor: string, saveToVault: boolean) => void;
  /** False when the photo could not be opened. */
  onReceiveScanPhoto: (dataUrl: string, scanTarget: 'scan-modal' | 'append-page') => Promise<boolean>;
  onRemoteNavigate: (direction: 'prev' | 'next') => void;
  onReceiveQuickNote: (noteText: string) => void;
}

export const WirelessQrBridgeModal: React.FC<WirelessQrBridgeModalProps> = ({
  isOpen,
  onClose,
  onReceiveSignature,
  onReceiveScanPhoto,
  onRemoteNavigate,
  onReceiveQuickNote,
}) => {
  const { language } = useI18n();
  const T = (key: DeskKey) => deskText(language, key);

  const [serverInfo, setServerInfo] = useState<QrBridgeServerInfo | null>(null);
  const [selectedUrl, setSelectedUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [phoneConnected, setPhoneConnected] = useState(false);
  /** Last thing the phone did, or a word about the link. */
  const [news, setNews] = useState<DeskKey | null>(null);
  const [ended, setEnded] = useState(false);
  // A signature received from the network waits here until the user places it. The phone
  // can only ask for the vault; the box stays unchecked until the user ticks it on the PC.
  const [pendingSig, setPendingSig] = useState<{
    dataUrl: string;
    inkColor: string;
    saveToVault: boolean;
    askedToSave: boolean;
  } | null>(null);

  const startSession = async () => {
    setIsLoading(true);
    setPhoneConnected(false);
    setPendingSig(null);
    setEnded(false);
    setNews(null);
    try {
      if (window.kaonaDesktop?.startQrBridge) {
        const info = await window.kaonaDesktop.startQrBridge();
        setServerInfo(info);
        if (info.ok && info.primaryUrl) {
          setSelectedUrl(info.primaryUrl);
        }
      } else {
        setServerInfo({ ok: false });
      }
    } catch (err) {
      setServerInfo({ ok: false, error: err instanceof Error ? err.message : undefined });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    startSession();
    return () => {
      window.kaonaDesktop?.stopQrBridge?.().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!selectedUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(selectedUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#09090b', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [selectedUrl]);

  useEffect(() => {
    if (!isOpen || !window.kaonaDesktop?.onQrBridgeEvent) return;
    const unsub = window.kaonaDesktop.onQrBridgeEvent((ev: QrBridgeEventPayload) => {
      if (ev.kind === 'session-ended') {
        // The PC ended the session by itself (timeout, idle, abuse)
        setPhoneConnected(false);
        setEnded(true);
        setSelectedUrl('');
        return;
      }
      setPhoneConnected(true);
      if (ev.kind === 'signature' && ev.dataUrl) {
        const received = { dataUrl: ev.dataUrl, inkColor: ev.inkColor || '#09090b', saveToVault: false, askedToSave: Boolean(ev.saveToVault) };
        // The first one stays on screen: a later message must not swap the image under the cursor.
        setPendingSig((current) => current ?? received);
      } else if (ev.kind === 'scan-photo' && ev.dataUrl) {
        void onReceiveScanPhoto(ev.dataUrl, ev.scanTarget || 'scan-modal').then((opened) => opened && setNews('phPhoto'));
      } else if (ev.kind === 'remote-nav' && ev.direction) {
        onRemoteNavigate(ev.direction);
        setNews('phTurned');
      } else if (ev.kind === 'quick-note' && ev.noteText) {
        onReceiveQuickNote(ev.noteText);
        setNews('phNoted');
      }
    });
    return unsub;
  }, [
    isOpen,
    onReceiveScanPhoto,
    onRemoteNavigate,
    onReceiveQuickNote,
  ]);

  if (!isOpen) return null;

  const placePendingSignature = () => {
    if (!pendingSig) return;
    onReceiveSignature(pendingSig.dataUrl, pendingSig.inkColor, pendingSig.saveToVault);
    setPendingSig(null);
  };

  const handleClose = () => {
    setPendingSig(null);
    window.kaonaDesktop?.stopQrBridge?.().catch(() => {});
    onClose();
  };

  const wait = isLoading || (serverInfo?.ok && !ended && !qrDataUrl);
  return (
    <DialogOverlay onDismiss={handleClose} unsaved={Boolean(pendingSig)}
      className="fixed inset-0 z-[125] flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-fade-in"
      onClick={handleClose}
    >
      <div className="k-glass-modal w-full max-w-2xl max-h-[90dvh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="h-4 w-4 text-[var(--k-accent)]" />
            {T('sendPhone')}
          </h2>
          <button data-dialog-close type="button" aria-label={tx`Fermer`} onClick={handleClose} className="k-btn k-btn--icon-ghost h-8 w-8 rounded-lg flex items-center justify-center">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="desk-qrshare desk-phone">
          {pendingSig ? (
            <>
              <img src={pendingSig.dataUrl} alt="" className="desk-phone__sig" />
              <b>{T('phSigned')}</b>
              {pendingSig.askedToSave && (
                <label className="desk-phone__keep">
                  <input type="checkbox" checked={pendingSig.saveToVault} onChange={(e) => setPendingSig({ ...pendingSig, saveToVault: e.target.checked })} />
                  {T('phKeep')}
                </label>
              )}
              <div className="desk-qrshare__do">
                <button type="button" onClick={() => setPendingSig(null)} className="ku-btn k-btn">
                  {T('phRefuse')}
                </button>
                <button type="button" onClick={placePendingSignature} className="ku-btn k-btn is-accent">
                  {T('phPlace')}
                </button>
              </div>
            </>
          ) : wait || !qrDataUrl ? (
            <>
              <span className="desk-qrshare__none">{wait ? <Loader2 size={28} className="animate-spin" /> : <QrCode size={40} strokeWidth={1.2} />}</span>
              <p className="desk-muted" aria-live="polite">
                {wait ? T('preparing') : ended ? T('qrStopped') : (serverInfo?.error ?? T('noWifi'))}
              </p>
              {!wait && (
                <button type="button" onClick={startSession} className="ku-btn k-btn">
                  {T('qrAgain')}
                </button>
              )}
            </>
          ) : (
            <>
              <img src={qrDataUrl} alt={T('sendQr')} width={220} height={220} />
              <div>
                <b>{T(phoneConnected ? 'phHere' : 'phScan')}</b>
                <p className="desk-muted">{T('phNote')}</p>
                {news && (
                  <p className="desk-qrshare__end" aria-live="polite">
                    {T(news)}
                  </p>
                )}
              </div>
              <ul className="desk-phone__can">
                <li>
                  <PenTool size={16} />
                  <span>{T('phSign')}</span>
                </li>
                <li>
                  <Camera size={16} />
                  <span>{T('phSnap')}</span>
                </li>
                <li>
                  <Smartphone size={16} />
                  <span>{T('phTurn')}</span>
                </li>
              </ul>
              {(serverInfo?.interfaces?.length ?? 0) > 1 && (
                <label className="desk-phone__net">
                  <span className="desk-muted">{T('phNetwork')}</span>
                  <KaonaSelect value={selectedUrl} onChange={(e) => setSelectedUrl(e.target.value)} className="k-input rounded-lg px-2.5 py-1.5 text-xs">
                    {serverInfo!.interfaces!.map((iface) => (
                      <option key={iface.url} value={iface.url}>
                        {iface.name} ({iface.ip})
                      </option>
                    ))}
                  </KaonaSelect>
                </label>
              )}
              <div className="desk-qrshare__do">
                <button
                  type="button"
                  className="ku-btn k-btn"
                  onClick={() =>
                    navigator.clipboard.writeText(selectedUrl).then(
                      () => setNews('linkCopied'),
                      () => undefined
                    )
                  }
                >
                  {T('copyLink')}
                </button>
                <button type="button" className="ku-btn k-btn" onClick={startSession}>
                  {T('qrAgain')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </DialogOverlay>
  );
};
