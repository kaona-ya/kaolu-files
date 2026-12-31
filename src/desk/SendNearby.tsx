import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Laptop, MonitorSmartphone, Smartphone } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import type { LanPeerInfo } from '../types/pdf';
import { deskText, type DeskKey } from './deskStrings';
import { Seg } from './parts';
import type { WaitingFile } from './sharing';

type Who = 'off' | 'pair' | 'all';
interface Device {
  key: string;
  name: string;
  address: string;
  /** Empty while this computer does not know it yet. */
  peerId: string;
  phone: boolean;
}

interface Props {
  language: AppLanguageCode;
  files: WaitingFile[];
  onOtherWays: () => void;
  showToast: (message: string) => void;
}

const WHO_KEY = 'kaona:lan-who';
const readWho = (): Who => {
  const saved = localStorage.getItem(WHO_KEY);
  return saved === 'pair' || saved === 'all' ? saved : 'off';
};
/** Time between two looks around, and for a card to come back to its usual line. */
const LOOK_EVERY_MS = 6000;
const TOLD_MS = 4000;

/** Devices of the same network: click one to send, both people agree on their own screen. */
export function SendNearby({ language, files, onOtherWays, showToast }: Props) {
  const T = (key: DeskKey, vars?: Record<string, string | number>) => deskText(language, key, vars);
  const lan = window.kaonaDesktop!.lan!;
  const sharing = window.kaonaDesktop!.sharing!;
  const [who, setWho] = useState<Who>(readWho);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [says, setSays] = useState<Record<string, DeskKey>>({});
  const busy = useRef('');

  const look = useCallback(async () => {
    const [seen, status] = await Promise.all([lan.around(), lan.status()]);
    setOffline(seen.error === 'no-lan');
    const peers = new Map<string, LanPeerInfo>((status.peers ?? []).map((p) => [p.id, p]));
    setDevices([
      ...(seen.near ?? []).flatMap((x) => {
        const p = peers.get(x.id);
        return p ? [{ key: x.address, name: p.nickname, address: x.address, peerId: p.id, phone: p.platform === 'ios' || p.platform === 'android' }] : [];
      }),
      ...(seen.others ?? []).map((address) => ({ key: address, name: '', address, peerId: '', phone: false })),
    ]);
  }, [lan]);

  useEffect(() => {
    let on = true;
    let timer = 0;
    const again = async () => {
      await look().catch(() => undefined);
      if (on) timer = window.setTimeout(again, LOOK_EVERY_MS);
    };
    void again();
    return () => {
      on = false;
      window.clearTimeout(timer);
    };
  }, [look]);

  // Seen for as long as this page is open, then ten minutes more.
  useEffect(() => {
    localStorage.setItem(WHO_KEY, who);
    void lan.nearby(true, who).then((s) => s.error === 'no-lan' && setOffline(true));
    const timer = window.setInterval(() => void lan.nearby(true, who), 60_000);
    return () => {
      window.clearInterval(timer);
      void lan.nearby(false, who);
    };
  }, [lan, who]);

  const tell = (key: string, line: DeskKey, rest = false) => {
    setSays((s) => ({ ...s, [key]: line }));
    if (rest) return;
    window.setTimeout(
      () =>
        setSays((s) => {
          const { [key]: _, ...others } = s;
          return others;
        }),
      TOLD_MS
    );
  };

  const sendTo = async (d: Device) => {
    if (busy.current) return;
    if ((await sharing.state()).send.length === 0) return showToast(T('addFirst'));
    busy.current = d.key;
    try {
      let { peerId } = d;
      if (!peerId) {
        tell(d.key, 'sameCodes', true);
        const paired = await lan.pairWithCode(d.address);
        if (!paired.ok || !paired.peerId) return tell(d.key, paired.error === 'rejected' ? 'refused' : 'noAnswer');
        peerId = paired.peerId;
      }
      tell(d.key, 'waitYes', true);
      const sent = await lan.sendList(peerId, d.address);
      if (sent.ok && sent.accepted) {
        tell(d.key, 'sentOk');
        const peer = (await lan.status()).peers?.find((p) => p.id === peerId);
        showToast(T('sentTo', { name: peer?.nickname ?? d.name }));
      } else tell(d.key, sent.ok ? 'refused' : 'noAnswer');
    } catch {
      tell(d.key, 'noAnswer');
    } finally {
      busy.current = '';
      void look();
    }
  };

  return (
    <div className="desk-stack">
      <p className="desk-muted">{T(offline ? 'noWifi' : 'nearNote')}</p>
      {!offline && (
        <div className="desk-near" aria-live="polite">
          {devices?.map((d) => {
            const said = says[d.key];
            const Icon = said === 'sentOk' ? Check : d.phone ? Smartphone : d.peerId ? Laptop : MonitorSmartphone;
            return (
              <button
                key={d.key}
                type="button"
                className={`desk-near__d${said ? ' is-busy' : ''}`}
                title={d.name || d.address}
                onClick={() => void sendTo(d)}
                onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const dropped = Array.from(e.dataTransfer.files);
                  void sharing.drop(dropped).then(() => sendTo(d));
                }}
              >
                <span className="desk-near__i">
                  <Icon size={24} strokeWidth={1.5} />
                </span>
                <b>{d.name || T('newDevice')}</b>
                <small>{T(said ?? (d.peerId ? 'isPaired' : 'needsCode'))}</small>
              </button>
            );
          })}
          {devices?.length === 0 && <p className="desk-near__none">{T('nearEmpty')}</p>}
          {devices === null && <p className="desk-near__none">{T('looking')}</p>}
        </div>
      )}
      <p className="desk-muted">{T('nearYes')}</p>
      <section>
        <h2 className="desk-h">{T('thisPc')}</h2>
        <div className="desk-card">
          <div className="desk-row is-wrap">
            <span className="desk-row__t is-long">
              <b>{T('whoSees')}</b>
              <small>{T('whoSeesNote')}</small>
            </span>
            <Seg
              label={T('whoSees')}
              value={who}
              options={[
                { id: 'off', label: T('visOff') },
                { id: 'pair', label: T('visPair') },
                { id: 'all', label: T('visAll') },
              ]}
              onChange={setWho}
            />
          </div>
          <button type="button" className="desk-row is-button" onClick={onOtherWays}>
            <span className="desk-row__t is-long">
              <b>{T('otherWays')}</b>
              <small>{T('otherWaysNote')}</small>
            </span>
            <ChevronRight size={16} className="rtl-flip" />
          </button>
        </div>
      </section>
    </div>
  );
}
