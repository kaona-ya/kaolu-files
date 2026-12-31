import { useEffect, useRef, useState } from 'react';
import { Cloud, FolderOpen, FolderPlus, Loader2, Send } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { SetSwitch } from '../components/KaoluUi';
import { formatBytes } from '../utils/libraryModel';
import { CleaningError, readyFiles } from '../utils/shareReady';
import { deskText, type DeskKey } from './deskStrings';
import { guardPage } from './pageHost';
import { Seg } from './parts';
import type { CloudFolder, WaitingFile } from './sharing';

interface Props {
  language: AppLanguageCode;
  files: WaitingFile[];
  showToast: (message: string) => void;
}

/** Usual limits of a message, in MB. */
const FITS = ['0', '10', '20', '50'] as const;
type Fit = (typeof FITS)[number];

/** To someone who is not here: a cloud folder of this computer, or files made ready for a message. */
export function SendFar({ language, files, showToast }: Props) {
  const T = (key: DeskKey, vars?: Record<string, string | number>) => deskText(language, key, vars);
  const api = window.kaonaDesktop!.sharing!;
  const [clouds, setClouds] = useState<CloudFolder[]>([]);
  const [copying, setCopying] = useState(-1);
  const [copied, setCopied] = useState(-1);
  const [fit, setFit] = useState<Fit>('0');
  const [zip, setZip] = useState(false);
  const [clean, setClean] = useState(false);
  const [lock, setLock] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const pdfs = files.some((f) => /\.pdf$/i.test(f.name));
  const key = files.map((f) => f.id).join();

  useEffect(() => void api.clouds().then(setClouds), [api]);
  useEffect(() => setCopied(-1), [key]);
  const atRisk = useRef(false);
  atRisk.current = busy;
  useEffect(() => {
    const off = guardPage({ atRisk: () => atRisk.current, ask: () => undefined });
    return () => {
      off();
      stop.current?.abort();
    };
  }, []);

  const copy = async (id: number) => {
    if (files.length === 0) return showToast(T('addFirst'));
    setCopying(id);
    const res = await api.copyToCloud(id);
    setCopying(-1);
    if (res.ok) setCopied(id);
    else showToast(T('notSent'));
  };

  const share = async () => {
    if (files.length === 0) return showToast(T('addFirst'));
    const max = Number(fit);
    stop.current = new AbortController();
    setBusy(true);
    try {
      const made = await readyFiles(files, { fitMb: max, zip, clean, password: lock && pdfs ? password : '' }, stop.current.signal);
      if (max && made.bytes > max * 1024 * 1024) showToast(T('fitMissed', { size: formatBytes(made.bytes) }));
      const sent = await api.shareReady({ files: made.files, zip });
      if (!sent.ok) showToast(T('notSent'));
      else if (sent.way === 'shelf' && !(max && made.bytes > max * 1024 * 1024)) showToast(T('onShelf'));
    } catch (err) {
      if (!stop.current?.signal.aborted) showToast(err instanceof CleaningError ? T('cleanFailed', { name: err.fileName }) : T('notSent'));
    } finally {
      setBusy(false);
    }
  };

  const note = fit === '0' ? T('fitAsIs') : total <= Number(fit) * 1024 * 1024 ? T('fitFits', { size: formatBytes(total) }) : T('fitSmaller', { size: formatBytes(total) });

  return (
    <div className="desk-stack">
      <p className="desk-muted">{T('farNote')}</p>
      <section>
        <h2 className="desk-h">{T('clouds')}</h2>
        <div className="desk-card">
          {clouds.map((c) => (
            <div key={c.id} className="desk-row">
              <span className="desk-ico is-first">
                <Cloud size={17} strokeWidth={1.7} />
              </span>
              <span className="desk-row__t is-long">
                <b>{c.name}</b>
                <small>{copied === c.id ? T('cloudDone') : c.free === null ? '' : T('cloudFree', { size: formatBytes(c.free) })}</small>
              </span>
              {copied === c.id ? (
                <button type="button" className="ku-btn ku-btn--accent" onClick={() => void api.showInCloud(c.id)}>
                  <FolderOpen size={16} />
                  {T('showFiles')}
                </button>
              ) : (
                <button type="button" className="ku-btn" disabled={copying >= 0} onClick={() => void copy(c.id)}>
                  {copying === c.id && <Loader2 size={15} className="animate-spin" />}
                  {T('putCopy')}
                </button>
              )}
            </div>
          ))}
          <div className="desk-row">
            <span className="desk-ico">
              <FolderPlus size={17} strokeWidth={1.7} />
            </span>
            <span className="desk-row__t is-long">
              <b>{T('otherCloud')}</b>
              <small>{T('otherCloudNote')}</small>
            </span>
            <button type="button" className="ku-btn" onClick={() => void api.addCloud().then(setClouds)}>
              {T('set.choose')}
            </button>
          </div>
        </div>
      </section>
      <section>
        <h2 className="desk-h">{T('byMail')}</h2>
        <div className="desk-card">
          <div className="desk-row is-wrap">
            <span className="desk-row__t is-long">
              <b>{T('fitUnder')}</b>
              <small>{note}</small>
            </span>
            <Seg label={T('fitUnder')} value={fit} options={FITS.map((id) => ({ id, label: id === '0' ? T('fitOff') : formatBytes(Number(id) * 1024 * 1024).replace(/[.,]0+(?=\D)/, '') }))} onChange={setFit} />
          </div>
          <div className="desk-row">
            <span className="desk-row__t is-long">{T('oneZip')}</span>
            <SetSwitch label={T('oneZip')} value={zip} onChange={setZip} />
          </div>
          <div className="desk-row">
            <span className="desk-row__t is-long">
              {T('cleanAll')}
              <small>{T('cleanAllNote')}</small>
            </span>
            <SetSwitch label={T('cleanAll')} value={clean} onChange={setClean} />
          </div>
          {pdfs && (
            <div className="desk-row is-wrap">
              <span className="desk-row__t is-long">{T('lockPdfs')}</span>
              {lock && <input className="desk-field desk-field--short" type="password" autoComplete="new-password" value={password} placeholder={T('password')} aria-label={T('password')} onChange={(e) => setPassword(e.target.value)} />}
              <SetSwitch label={T('lockPdfs')} value={lock} onChange={setLock} />
            </div>
          )}
          <div className="desk-row is-end">
            <button type="button" className="ku-btn ku-btn--accent" disabled={busy || files.length === 0 || (lock && pdfs && !password.trim())} onClick={() => void share()}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              {T(busy ? 'preparing' : 'share')}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
