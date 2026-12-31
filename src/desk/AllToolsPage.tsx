import { useState } from 'react';
import { LayoutGrid, List, Pin, Search } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { DESK_FAMILIES, DESK_TOOLS, keep, readKept, type DeskEntry } from './deskModel';
import { deskText } from './deskStrings';
import { DeskPage, Seg } from './parts';

interface Props {
  language: AppLanguageCode;
  /** The tools this computer can run, by id. */
  entries: Map<string, DeskEntry>;
  pins: string[];
  onPin: (id: string) => void;
}

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

export function AllToolsPage({ language, entries, pins, onPin }: Props) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'grid' | 'list'>(() => (readKept<string>('view', 'grid') === 'list' ? 'list' : 'grid'));
  const q = plain(query.trim());
  const families = DESK_FAMILIES.map((family) => ({
    family,
    tools: DESK_TOOLS.filter((d) => d.family === family)
      .map((d) => entries.get(d.id))
      .filter((e): e is DeskEntry => Boolean(e) && plain(`${e!.name} ${e!.note}`).includes(q)),
  })).filter((f) => f.tools.length > 0);

  return (
    <DeskPage
      testId="desk-all"
      title={deskText(language, 'allTools')}
      end={
        <>
          <label className="desk-search">
            <Search size={14} />
            <input data-kept value={query} onChange={(e) => setQuery(e.target.value)} placeholder={deskText(language, 'searchTools')} aria-label={deskText(language, 'searchTools')} />
          </label>
          <div className="desk-all__view">
            <Seg
              label={deskText(language, 'allTools')}
              value={view}
              options={[
                { id: 'grid', label: deskText(language, 'grid'), icon: <LayoutGrid size={14} /> },
                { id: 'list', label: deskText(language, 'list'), icon: <List size={14} /> },
              ]}
              onChange={(v) => {
                setView(v);
                keep('view', v);
              }}
            />
          </div>
        </>
      }
    >
      {families.length === 0 && <p className="desk-muted">{deskText(language, 'noTool', { q: query.trim() })}</p>}
      {families.map(({ family, tools }) => (
        <section key={family}>
          <h2 className="desk-h">{deskText(language, family)}</h2>
          <div className={view === 'grid' ? 'desk-tools' : 'desk-tools is-list'}>
            {tools.map(({ id, icon: Icon, name, note, run }) => {
              const pinned = pins.includes(id);
              const label = deskText(language, pinned ? 'unpin' : 'pin');
              return (
                <div key={id} className="desk-tc">
                  <button type="button" className="desk-tc__go" data-tool={id} onClick={run}>
                    <span className="desk-ico">
                      <Icon size={18} strokeWidth={1.7} />
                    </span>
                    <span>
                      <b>{name}</b>
                      <small>{note}</small>
                    </span>
                  </button>
                  <button type="button" className="desk-pin" aria-pressed={pinned} aria-label={`${label}: ${name}`} data-ku-tip={label} onClick={() => onPin(id)}>
                    <Pin size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </DeskPage>
  );
}
