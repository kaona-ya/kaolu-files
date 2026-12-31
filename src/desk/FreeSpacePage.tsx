import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { cleanupCategoryLabel, cleanupString, type CleanupStringKey } from '../i18n/cleanupStrings';
import type { CleanupCategory } from '../types/pdf';
import { formatBytes } from '../utils/libraryModel';
import { deskText } from './deskStrings';
import type { CleanProps } from './folderPick';
import { DeskPage, Facts } from './parts';

const GROUPS: Array<{ id: CleanupCategory['group']; label: CleanupStringKey }> = [
  { id: 'system', label: 'groupSystem' },
  { id: 'browsers', label: 'groupBrowsers' },
  { id: 'developer', label: 'groupDeveloper' },
];

/** "Free up space": temp files and caches of fixed places, moved to the Recycle Bin. */
export function FreeSpacePage({ language, showToast }: Pick<CleanProps, 'language' | 'showToast'>) {
  const { localeBcp47 } = useI18n();
  const C = useCallback((k: CleanupStringKey, v?: Record<string, string | number>) => cleanupString(language, k, v), [language]);
  const api = window.kaonaDesktop?.library;
  const [cats, setCats] = useState<CleanupCategory[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const scan = useCallback(async () => {
    if (!api) return;
    setCats(null);
    const res = await api.cleanupScan().catch(() => null);
    const list = res?.categories || [];
    setCats(list);
    setChosen(new Set(list.filter((c) => c.defaultOn && !c.busy && c.items > 0).map((c) => c.id)));
  }, [api]);

  useEffect(() => {
    scan();
  }, [scan]);

  const total = useMemo(() => (cats || []).filter((c) => chosen.has(c.id)).reduce((n, c) => n + c.size, 0), [cats, chosen]);

  const run = async () => {
    if (!api || !chosen.size) return;
    setProgress({ done: 0, total: 0 });
    const off = api.onCleanupProgress(setProgress);
    try {
      const res = await api.cleanupRun([...chosen]);
      if (res.canceled) return;
      const moved = res.results.reduce((n, r) => n + r.moved, 0);
      const failed = res.results.reduce((n, r) => n + r.failed, 0);
      showToast?.(failed ? `${C('done', { count: moved })} · ${C('failed', { count: failed })}` : C('done', { count: moved }));
      await scan();
    } finally {
      off();
      setProgress(null);
    }
  };

  if (!api) return null;
  const nf = (n: number) => n.toLocaleString(localeBcp47);

  return (
    <DeskPage
      testId="desk-free"
      title={C('button')}
      note={deskText(language, 'nFree')}
      end={
        cats &&
        !progress && (
          <button type="button" className="ku-btn desk-small" onClick={scan}>
            <RefreshCw size={15} />
            {C('rescan')}
          </button>
        )
      }
      aside={<p className="desk-muted">{C('note')}</p>}
      foot={
        <>
          <Facts rows={[[deskText(language, 'selected'), formatBytes(total)]]} />
          <button type="button" className="ku-btn ku-btn--accent" onClick={run} disabled={!cats || !chosen.size || Boolean(progress)} data-testid="cleanup-run">
            {progress ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
            {progress ? C('running', { done: nf(progress.done), total: nf(progress.total) }) : C('start', { size: formatBytes(total) })}
          </button>
        </>
      }
    >
      {!cats ? (
        <p className="desk-wait">
          <Loader2 size={16} className="animate-spin" />
          {C('scanning')}
        </p>
      ) : (
        <div data-testid="cleanup-list">
          {!cats.some((c) => c.items > 0 || c.tooBig > 0 || c.busy) && <p className="desk-wait">{C('nothing')}</p>}
          {GROUPS.map((g) => {
            const items = cats.filter((c) => c.group === g.id && (c.items > 0 || c.tooBig > 0 || c.busy));
            if (!items.length) return null;
            return (
              <section key={g.id}>
                <h2 className="desk-h">{C(g.label)}</h2>
                <div className="desk-card">
                  {items.map((c) => {
                    const off = c.busy || c.items === 0 || Boolean(progress);
                    return (
                      <label key={c.id} className="desk-row" data-off={off || undefined} data-cleanup-item={c.id}>
                        <input
                          type="checkbox"
                          disabled={off}
                          checked={chosen.has(c.id)}
                          onChange={() =>
                            setChosen((s) => {
                              const n = new Set(s);
                              if (n.has(c.id)) n.delete(c.id);
                              else n.add(c.id);
                              return n;
                            })
                          }
                        />
                        <span className="desk-row__t">
                          <b>{cleanupCategoryLabel(language, c.id)}</b>
                          <small>
                            {c.busy ? C('busy') : C('files', { count: nf(c.files) })}
                            {c.tooBig ? ` · ${C('tooBig', { count: nf(c.tooBig) })}` : ''}
                          </small>
                        </span>
                        <span className="desk-num">{formatBytes(c.size)}</span>
                      </label>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </DeskPage>
  );
}
