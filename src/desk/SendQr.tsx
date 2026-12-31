import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import type { AppLanguageCode } from '../i18n/translations';
import { deskText, type DeskKey } from './deskStrings';
import type { LinkStatus, WaitingFile } from './sharing';

interface Props {
  language: AppLanguageCode;
  files: WaitingFile[];
  link: LinkStatus;
  showToast: (message: string) => void;
}

/** A code to scan: the other device downloads the files from this computer, on the same network. */
export function SendQr({ language, files, link, showToast }: Props) {
  const T = (key: DeskKey, vars?: Record<string, string | number>) => deskText(language, key, vars);
  const api = window.kaonaDesktop!.sharing!;
  const [image, setImage] = useState('');
  const [making, setMaking] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const key = files.map((f) => f.id).join();
  const made = useRef(link.active ? key : '');
  const turn = useRef(0);

  const make = useCallback(async () => {
    const mine = (turn.current += 1);
    setMaking(true);
    setError('');
    const res = await api.startLink();
    if (mine !== turn.current) return; // a newer list has its own code
    setMaking(false);
    if (!res.ok && res.error !== 'stopped') setError(res.error ?? 'failed');
  }, [api]);

  // The code shows as soon as there is something to share, and follows the list.
  useEffect(() => {
    if (!key || made.current === key) return;
    made.current = key;
    void make();
  }, [key, make]);

  useEffect(() => {
    if (!link.url) return setImage('');
    let on = true;
    void QRCode.toDataURL(link.url, { width: 440, margin: 2, color: { dark: '#101117', light: '#ffffff' } }).then((url) => on && setImage(url));
    return () => {
      on = false;
    };
  }, [link.url]);
  useEffect(() => {
    if (!link.active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [link.active]);

  if (!link.active || !image) {
    const line = making
      ? T('preparing')
      : files.length === 0
        ? T('qrAdd')
        : error === 'no-lan'
          ? T('noWifi')
          : error === 'type_refused'
            ? T('kindRefused', { name: files.length === 1 ? files[0].name : 'zip' })
            : error
              ? T('notSent')
              : T('qrStopped');
    return (
      <div className="desk-qrshare" aria-live="polite">
        <span className="desk-qrshare__none">{making ? <Loader2 size={28} className="animate-spin" /> : <QrCode size={40} strokeWidth={1.2} />}</span>
        <p className="desk-muted">{line}</p>
        {!making && files.length > 0 && (
          <button type="button" className="ku-btn" onClick={() => void make()}>
            {T('qrAgain')}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="desk-qrshare">
      <img src={image} alt={T('sendQr')} width={220} height={220} />
      <div>
        <b>{T('qrScan')}</b>
        <p className="desk-muted">{T('qrNote')}</p>
        <p className="desk-qrshare__end">{T('qrEnds')}</p>
        <p className="desk-qrshare__end" aria-live="polite">
          {T('qrLeft', { m: Math.max(0, Math.ceil(((link.expiresAt ?? now) - now) / 60_000)), n: link.downloads ?? 0 })}
        </p>
      </div>
      <div className="desk-qrshare__do">
        <button type="button" className="ku-btn" onClick={() => void api.copyLink().then((r) => r.ok && showToast(T('linkCopied')))}>
          {T('copyLink')}
        </button>
        <button type="button" className="ku-btn" onClick={() => void api.stopLink()}>
          {T('stopShare')}
        </button>
      </div>
    </div>
  );
}
