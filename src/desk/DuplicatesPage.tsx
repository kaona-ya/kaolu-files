import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Copy, FolderOpen, Loader2, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { dupString, type DupStringKey } from '../i18n/dupStrings';
import { formatBytes } from '../utils/libraryModel';
import { freedBytes, selectionFor, toggleFile, trashPlan, type DupGroup, type KeepRule } from '../utils/duplicatesModel';
import { deskText } from './deskStrings';
import { FolderPick, useStartFolder, type CleanProps } from './folderPick';
import { DeskPage, Facts } from './parts';

const baseName = (p: string) => p.split(/[\\/]/).pop() || p;
const folderOf = (p: string) => p.replace(/[\\/][^\\/]*$/, '');

/** Files with the same content in one folder and those under it. */
export function DuplicatesPage(props: CleanProps) {
  const [dir, setDir] = useStartFolder(props.asked);
  return dir && <Duplicates key={dir} {...props} dirPath={dir} setDir={setDir} />;
}

function Duplicates({ language, dirPath, setDir, onDone, showToast }: CleanProps & { dirPath: string; setDir: (dir: string) => void }) {
  const { localeBcp47 } = useI18n();
  const D = useCallback(
    (key: DupStringKey, vars?: Record<string, string | number>) => dupString(language, key, vars),
    [language]
  );
  const api = window.kaonaDesktop?.library;
  const [progress, setProgress] = useState<{ phase: 'list' | 'hash'; files: number; hashed?: number; toHash?: number } | null>(null);
  const [scanning, setScanning] = useState(true);
  const [groups, setGroups] = useState<DupGroup[] | null>(null);
  const [scanned, setScanned] = useState(0);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [rule, setRule] = useState<KeepRule | null>(null);
  const [refused, setRefused] = useState(false);

  const scan = useCallback(async () => {
    if (!api) return;
    setScanning(true);
    setGroups(null);
    setErrors({});
    const off = api.onDuplicatesProgress(setProgress);
    try {
      const res = await api.duplicates(dirPath);
      if (res.ok && res.groups) {
        setGroups(res.groups);
        setScanned(res.scanned || 0);
        // Nothing is ticked in advance: the user picks a rule ("keep the oldest"…) or ticks files.
        setSelection(new Set());
        setRule(null);
      } else if (res.error !== 'stopped') {
        setRefused(res.error === 'protected');
        setGroups([]);
      }
    } finally {
      off();
      setScanning(false);
      setProgress(null);
    }
  }, [api, dirPath]);

  useEffect(() => {
    scan();
    return () => {
      api?.cancelDuplicates();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dateFmt = useMemo(() => new Intl.DateTimeFormat(localeBcp47, { dateStyle: 'short', timeStyle: 'short' }), [localeBcp47]);
  const wasted = useMemo(() => (groups || []).reduce((n, g) => n + g.wasted, 0), [groups]);
  const freed = useMemo(() => freedBytes(groups || [], selection), [groups, selection]);

  const apply = async () => {
    if (!api || !groups) return;
    const plan = trashPlan(groups, selection);
    if (!plan.length) return;
    setBusy(true);
    try {
      const res = await api.trashDuplicates(plan);
      if (res.canceled) return;
      const failed: Record<string, string> = {};
      for (const r of res.results) if (!r.ok) failed[r.path] = r.error || 'failed';
      const okCount = res.results.length - Object.keys(failed).length;
      const moved = new Set(res.results.filter((r) => r.ok).map((r) => r.path));
      // Moved files leave their group; a group with one file left is done.
      setGroups((gs) =>
        (gs || [])
          .map((g) => ({ ...g, files: g.files.filter((f) => !moved.has(f.path)) }))
          .filter((g) => g.files.length > 1)
          .map((g) => ({ ...g, wasted: g.size * (g.files.length - 1) }))
      );
      setSelection((s) => new Set([...s].filter((p) => !moved.has(p) && failed[p] === undefined)));
      setErrors(failed);
      const n = Object.keys(failed).length;
      showToast?.(n ? `${D('done', { count: okCount })} · ${D('failed', { count: n })}` : D('done', { count: okCount }));
      if (okCount) onDone?.();
    } finally {
      setBusy(false);
    }
  };

  if (!api) return null;
  const markedCount = selection.size;

  const choose = (next: KeepRule | null) => {
    setRule(next);
    setSelection(next && groups ? selectionFor(groups, next) : new Set());
  };
  const found = Boolean(groups?.length);

  return (
    <DeskPage
      testId="desk-dup"
      title={D('button')}
      note={deskText(language, 'nDup')}
      end={<FolderPick language={language} value={dirPath} onChange={setDir} />}
      aside={
        <>
          <h2>{deskText(language, 'whichKeep')}</h2>
          <div className="desk-chips is-stack" role="radiogroup" aria-label={deskText(language, 'whichKeep')} data-testid="dup-toolbar">
            {(['oldest', 'newest', 'shortest'] as KeepRule[]).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={rule === r} onClick={() => choose(r)} disabled={busy || !found}>
                {D(r === 'oldest' ? 'keepOldest' : r === 'newest' ? 'keepNewest' : 'keepShortest')}
              </button>
            ))}
          </div>
          {markedCount > 0 && (
            <button type="button" className="desk-link desk-gap" onClick={() => choose(null)} disabled={busy}>
              {D('clear')}
            </button>
          )}
          <p className="desk-muted desk-gap">{found && markedCount === 0 ? D('choose') : D('safety')}</p>
        </>
      }
      foot={
        <>
          <Facts
            rows={[
              ...(found ? ([[deskText(language, 'copiesFound'), formatBytes(wasted)]] as Array<[string, string]>) : []),
              [deskText(language, 'willFree'), formatBytes(freed)],
            ]}
          />
          <button type="button" className="ku-btn ku-btn--accent" onClick={apply} disabled={busy || scanning || markedCount === 0}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
            {D('apply', { count: markedCount })}
          </button>
        </>
      }
    >
      <div className="desk-stack">
        {scanning && (
          <p className="desk-wait">
            <Loader2 size={16} className="animate-spin" />
            {progress?.phase === 'hash'
              ? D('hashing', { done: (progress.hashed || 0).toLocaleString(localeBcp47), total: (progress.toHash || 0).toLocaleString(localeBcp47) })
              : D('listing', { count: (progress?.files || 0).toLocaleString(localeBcp47) })}
            <button type="button" className="ku-btn desk-small" onClick={() => api.cancelDuplicates()}>
              {D('stop')}
            </button>
          </p>
        )}
        {!scanning && groups && !found && (
          <p className="desk-wait" data-testid="dup-empty">
            {D(refused ? 'protected' : 'none')}
          </p>
        )}
        {!scanning && found && <p className="desk-muted">{D('summary', { groups: groups!.length, wasted: formatBytes(wasted), scanned: scanned.toLocaleString(localeBcp47) })}</p>}
        {!scanning &&
          groups?.map((g) => (
            <div key={g.hash} className="desk-card" data-dup-group={g.hash.slice(0, 12)}>
              <div className="desk-row">
                <span className="desk-ico">
                  <Copy size={16} strokeWidth={1.6} />
                </span>
                <span className="desk-row__t">
                  <b>{baseName(g.files[0].path)}</b>
                  <small>{D('copies', { count: g.files.length, size: formatBytes(g.size) })}</small>
                </span>
              </div>
              {g.files.map((f) => {
                const marked = selection.has(f.path);
                const err = errors[f.path];
                const name = baseName(f.path);
                return (
                  <label key={f.path} className="desk-row is-slim desk-dup" title={f.path}>
                    <input type="checkbox" checked={marked} onChange={() => setSelection((s) => toggleFile(s, g, f.path))} disabled={busy} />
                    <span className="desk-row__t">
                      <b>{baseName(folderOf(f.path)) || folderOf(f.path)}</b>
                      {name !== baseName(g.files[0].path) && <small>{name}</small>}
                      {err && (
                        <small className="desk-bad">
                          <AlertCircle size={12} />
                          {err === 'changed' ? D('changed') : err === 'protected' ? D('protected') : err}
                        </small>
                      )}
                    </span>
                    <span className="desk-dup__d">{dateFmt.format(f.mtimeMs)}</span>
                    <span className="desk-dup__s" data-kept={!marked || undefined}>
                      {marked ? D('toRecycle') : D('kept')}
                    </span>
                    <button
                      type="button"
                      className="ku-btn desk-quiet is-icon"
                      onClick={(e) => {
                        e.preventDefault();
                        api.reveal(f.path);
                      }}
                      data-ku-tip={D('reveal')}
                      aria-label={D('reveal')}
                    >
                      <FolderOpen size={15} />
                    </button>
                  </label>
                );
              })}
            </div>
          ))}
      </div>
    </DeskPage>
  );
}
