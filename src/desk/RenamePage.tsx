import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { AlertCircle, ArrowDown, ArrowRight, ArrowUp, File as FileIcon, Folder, FolderOpen, Loader2, PenLine, Plus, Trash2, Undo2, X } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { SetFold, SetSwitch } from '../components/KaoluUi';
import { deskText, type DeskKey } from './deskStrings';
import { guardPage } from './pageHost';
import { DeskPage, Line, Seg } from './parts';
import { RENAME_PROBLEM_KEY, renameString, type RenameStringKey } from '../i18n/renameStrings';
import type { AudioTagField, LibraryEntry } from '../types/pdf';
import { TAGGABLE_EXT } from '../utils/audioTagModel';
import {
  TEMPLATE_TOKENS,
  applyRules,
  newRule,
  rulesNeedTags,
  type ExtensionMode,
  type RenameRule,
  type RenameRuleKind,
  type RenameSource,
} from '../utils/renameModel';

interface Props {
  language: AppLanguageCode;
  /** Items to rename, in the order of Files (numbering follows it). */
  asked: LibraryEntry[];
  /** Names already in the shown folder(s), to flag collisions before asking Electron. */
  existingByDir?: Map<string, string[]>;
  /** Files changed on the disk. */
  onChanged: () => void;
  showToast?: (message: string) => void;
}

/** The four choices always shown; they are ordinary rules with a fixed name. */
const FIND = 'find';
const FRONT = 'front';
const LETTERS = 'letters';
const NUMBERS = 'numbers';
const SIMPLE = [FIND, FRONT, LETTERS, NUMBERS];

const PREFS_KEY = 'kaona:rename:rules';

const addSpace = (text: string) => (/[\p{L}\p{N}]$/u.test(text) ? `${text} ` : text);

function loadPrefs(): { rules: RenameRule[]; ext: ExtensionMode } {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    if (Array.isArray(raw.rules)) return { rules: raw.rules, ext: raw.ext || 'keep' };
  } catch {
    // Blocked or corrupt storage: start empty.
  }
  return { rules: [], ext: 'keep' };
}

function savePrefs(rules: RenameRule[], ext: ExtensionMode) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ rules, ext }));
  } catch {
    // Preferences are a convenience only.
  }
}

const RULE_KINDS: Array<{ kind: RenameRuleKind; label: RenameStringKey }> = [
  { kind: 'template', label: 'rTemplate' },
  { kind: 'replace', label: 'rReplace' },
  { kind: 'insert', label: 'rInsert' },
  { kind: 'remove', label: 'rRemove' },
  { kind: 'case', label: 'rCase' },
  { kind: 'number', label: 'rNumber' },
  { kind: 'clean', label: 'rClean' },
];

const inputCls =
  'w-full h-8 rounded-lg bg-black/30 border border-white/10 px-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[var(--k-accent)]/50';
const selectCls = `${inputCls} pr-6`;

/** Many names at once: each one is shown before anything changes, and the last batch can be undone. */
export function RenamePage({ language, asked, existingByDir, onChanged, showToast }: Props) {
  const T = (key: DeskKey) => deskText(language, key);
  const R = useCallback(
    (key: RenameStringKey, vars?: Record<string, string | number>) => renameString(language, key, vars),
    [language]
  );
  const [entries, setEntries] = useState(asked);
  const [lastCount, setLastCount] = useState(0);
  const api = window.kaonaDesktop?.library;
  const initial = useMemo(loadPrefs, []);
  const [rules, setRules] = useState<RenameRule[]>(initial.rules);
  const [ext, setExt] = useState<ExtensionMode>(initial.ext);
  const [tags, setTags] = useState<Record<string, Partial<Record<AudioTagField, string>>> | null>(null);
  const [loadingTags, setLoadingTags] = useState(false);
  const [serverProblems, setServerProblems] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => savePrefs(rules, ext), [rules, ext]);
  useEffect(() => setServerProblems({}), [rules, ext]);

  useEffect(() => void api?.renameLast?.().then((r) => setLastCount(r.count)), [api]);
  const atRisk = useRef(false);
  atRisk.current = busy;
  useEffect(() => guardPage({ atRisk: () => atRisk.current, ask: () => undefined }), []);

  // Audio tags are read only when a pattern uses them.
  const needsTags = rulesNeedTags(rules);
  useEffect(() => {
    const tagsApi = window.kaonaDesktop?.tags;
    if (!needsTags || tags || loadingTags || !tagsApi) return;
    const audio = entries.filter((e) => !e.isDirectory && TAGGABLE_EXT.has(e.ext)).map((e) => e.path);
    setLoadingTags(true);
    tagsApi
      .read(audio)
      .then((infos) => {
        const map: Record<string, Partial<Record<AudioTagField, string>>> = {};
        for (const info of infos) if (info.ok && info.fields) map[info.path] = info.fields;
        setTags(map);
      })
      .finally(() => setLoadingTags(false));
  }, [needsTags, tags, loadingTags, entries]);

  const sources = useMemo<RenameSource[]>(
    () =>
      entries.map((e) => ({
        path: e.path,
        name: e.name,
        isDirectory: e.isDirectory,
        modified: e.modified,
        tags: tags?.[e.path],
      })),
    [entries, tags]
  );
  const previews = useMemo(() => applyRules(sources, rules, ext, existingByDir), [sources, rules, ext, existingByDir]);
  const changed = previews.filter((p) => p.changed);
  const problems = previews.filter((p) => p.changed && (p.problem || serverProblems[p.path]));
  const canApply = changed.length > 0 && problems.length === 0 && !busy && !(needsTags && !tags);

  const updateRule = (id: string, patch: Partial<RenameRule>) =>
    setRules((rs) => rs.map((r) => (r.id === id ? ({ ...r, ...patch } as RenameRule) : r)));
  const moveRule = (index: number, delta: number) =>
    setRules((rs) => {
      const next = [...rs];
      const target = index + delta;
      if (target < 0 || target >= next.length) return rs;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const problemText = (code?: string) => (code ? R(RENAME_PROBLEM_KEY[code] || 'generic') : '');

  const apply = async () => {
    if (!api || !canApply) return;
    setBusy(true);
    setProgress({ done: 0, total: changed.length });
    const unsub = api.onRenameProgress((p) => setProgress(p));
    try {
      const res = await api.rename(changed.map((p) => ({ path: p.path, newName: p.newName })));
      if (res.canceled) return;
      if (res.conflicts?.length) {
        const map: Record<string, string> = {};
        for (const c of res.conflicts) map[c.path] = c.error;
        setServerProblems(map);
        return;
      }
      if (!res.ok) {
        const stuck = res.rollbackFailed?.map((r) => r.from).join(', ');
        showToast?.(stuck ? R('rollbackFailed', { list: stuck }) : R('failed'));
        if (stuck) onChanged();
        return;
      }
      const count = res.renamed?.length || 0;
      showToast?.(R('renamed', { count }));
      setLastCount(count);
      setRules((rs) => rs.filter((r) => !SIMPLE.includes(r.id)));
      const names = new Map(changed.map((p) => [p.path, p.newName]));
      setEntries((prev) =>
        prev.map((e) => {
          const name = names.get(e.path);
          return name ? { ...e, name, path: e.path.slice(0, e.path.length - e.name.length) + name } : e;
        })
      );
      setTags(null);
      onChanged();
    } finally {
      unsub();
      setProgress(null);
      setBusy(false);
    }
  };

  if (!api) return null;

  const ruleCard = (rule: RenameRule, index: number) => {
    const label = RULE_KINDS.find((k) => k.kind === rule.kind)?.label || 'rTemplate';
    return (
      <div key={rule.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 space-y-2" data-rule={rule.kind}>
        <div className="flex items-center gap-1">
          <span className="text-[11px] font-semibold text-white/80 flex-1 truncate">
            {index + 1}. {R(label)}
          </span>
          <button type="button" className="k-btn k-btn k-btn--icon--ghost p-1" onClick={() => moveRule(index, -1)} disabled={index === 0} title={R('moveUp')} aria-label={R('moveUp')}>
            <ArrowUp className="h-3 w-3" />
          </button>
          <button type="button" className="k-btn k-btn k-btn--icon--ghost p-1" onClick={() => moveRule(index, 1)} disabled={index === rules.length - 1} title={R('moveDown')} aria-label={R('moveDown')}>
            <ArrowDown className="h-3 w-3" />
          </button>
          <button type="button" className="k-btn k-btn k-btn--icon--ghost p-1" onClick={() => setRules((rs) => rs.filter((r) => r.id !== rule.id))} title={R('removeRule')} aria-label={R('removeRule')}>
            <Trash2 className="h-3 w-3" />
          </button>
        </div>

        {rule.kind === 'template' && (
          <>
            <input value={rule.template} onChange={(e) => updateRule(rule.id, { template: e.target.value })} aria-label={R('template')} className={`${inputCls} font-mono`} />
            <div className="text-[10px] text-white/40">{R('tokensHelp')}</div>
            <div className="flex flex-wrap gap-1">
              {TEMPLATE_TOKENS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => updateRule(rule.id, { template: rule.template + t })}
                  className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[10px] font-mono text-white/70"
                >
                  {t}
                </button>
              ))}
            </div>
          </>
        )}

        {rule.kind === 'replace' && (
          <>
            <input value={rule.find} onChange={(e) => updateRule(rule.id, { find: e.target.value })} placeholder={R('find')} aria-label={R('find')} className={inputCls} />
            <input value={rule.replace} onChange={(e) => updateRule(rule.id, { replace: e.target.value })} placeholder={R('replaceWith')} aria-label={R('replaceWith')} className={inputCls} />
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/65">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={rule.regex} onChange={(e) => updateRule(rule.id, { regex: e.target.checked })} />
                {R('regex')}
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={rule.matchCase} onChange={(e) => updateRule(rule.id, { matchCase: e.target.checked })} />
                {R('matchCase')}
              </label>
            </div>
          </>
        )}

        {rule.kind === 'insert' && (
          <>
            <input value={rule.text} onChange={(e) => updateRule(rule.id, { text: e.target.value })} placeholder={R('text')} aria-label={R('text')} className={inputCls} />
            <div className="flex gap-1.5">
              <select value={rule.where} onChange={(e) => updateRule(rule.id, { where: e.target.value as 'start' | 'end' | 'after' })} className={selectCls}>
                <option value="start">{R('atStart')}</option>
                <option value="end">{R('atEnd')}</option>
                <option value="after">{R('after')}</option>
              </select>
              {rule.where === 'after' && (
                <input type="number" min={0} value={rule.index} onChange={(e) => updateRule(rule.id, { index: Number(e.target.value) })} className={`${inputCls} w-[72px]`} aria-label={R('count')} />
              )}
            </div>
          </>
        )}

        {rule.kind === 'remove' && (
          <div className="flex gap-1.5">
            <select value={rule.from} onChange={(e) => updateRule(rule.id, { from: e.target.value as 'start' | 'end' })} className={selectCls}>
              <option value="start">{R('fromStart')}</option>
              <option value="end">{R('fromEnd')}</option>
            </select>
            <input type="number" min={0} value={rule.count} onChange={(e) => updateRule(rule.id, { count: Number(e.target.value) })} className={`${inputCls} w-[72px]`} aria-label={R('count')} title={R('count')} />
          </div>
        )}

        {rule.kind === 'case' && (
          <select value={rule.mode} onChange={(e) => updateRule(rule.id, { mode: e.target.value as 'lower' | 'upper' | 'title' | 'sentence' })} className={selectCls}>
            <option value="title">{R('titleC')}</option>
            <option value="sentence">{R('sentence')}</option>
            <option value="lower">{R('lower')}</option>
            <option value="upper">{R('upper')}</option>
          </select>
        )}

        {rule.kind === 'number' && (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              {(['start', 'step', 'digits'] as const).map((k) => {
                const field = k === 'digits' ? 'pad' : k;
                return (
                  <label key={k} className="block">
                    <span className="text-[10px] text-white/45">{R(k)}</span>
                    <input
                      type="number"
                      min={k === 'digits' ? 0 : undefined}
                      max={k === 'digits' ? 10 : undefined}
                      value={rule[field]}
                      onChange={(e) => updateRule(rule.id, { [field]: Number(e.target.value) } as Partial<RenameRule>)}
                      className={inputCls}
                    />
                  </label>
                );
              })}
            </div>
            <div className="flex gap-1.5">
              <select value={rule.where} onChange={(e) => updateRule(rule.id, { where: e.target.value as 'start' | 'end' })} className={selectCls}>
                <option value="start">{R('atStart')}</option>
                <option value="end">{R('atEnd')}</option>
              </select>
              <input value={rule.separator} onChange={(e) => updateRule(rule.id, { separator: e.target.value })} placeholder={R('separator')} title={R('separator')} aria-label={R('separator')} className={`${inputCls} w-[80px] font-mono`} />
            </div>
            <label className="flex items-center gap-1.5 text-[11px] text-white/65">
              <input type="checkbox" checked={rule.perFolder} onChange={(e) => updateRule(rule.id, { perFolder: e.target.checked })} />
              {R('perFolder')}
            </label>
          </>
        )}

        {rule.kind === 'clean' && (
          <div className="grid grid-cols-1 gap-1 text-[11px] text-white/65">
            {(
              [
                ['trim', 'trim'],
                ['collapseSpaces', 'collapse'],
                ['underscores', 'underscores'],
                ['accents', 'accents'],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="flex items-center gap-1.5">
                <input type="checkbox" checked={rule[field]} onChange={(e) => updateRule(rule.id, { [field]: e.target.checked } as Partial<RenameRule>)} />
                {R(label)}
              </label>
            ))}
          </div>
        )}
      </div>
    );
  };

  const add = (more: LibraryEntry[]) => {
    setEntries((prev) => [...prev, ...more.filter((e) => !prev.some((x) => x.path === e.path))]);
    setTags(null);
  };
  const pick = async () => {
    const res = await api.pickFiles?.();
    if (res?.entries) add(res.entries);
  };
  const drop = (e: DragEvent) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    add(
      [...e.dataTransfer.files].flatMap((f) => {
        const path = window.kaonaDesktop?.pathOfFile?.(f);
        return path ? [{ name: f.name, path, isDirectory: false, size: f.size, modified: f.lastModified, ext: (f.name.split('.').pop() || '').toLowerCase() }] : [];
      })
    );
  };
  const undo = async () => {
    const res = await api.renameUndo();
    if (res.canceled) return;
    if (!res.ok) return showToast?.(R('failed'));
    showToast?.(R('undone'));
    setLastCount(0);
    setEntries([]);
    onChanged();
  };
  const simple = <K extends RenameRuleKind>(id: string, kind: K) => rules.find((r) => r.id === id && r.kind === kind) as Extract<RenameRule, { kind: K }> | undefined;
  /** Sets one of the four choices, in their own order and before the other rules; null removes it. */
  const setSimple = (id: string, rule: RenameRule | null) =>
    setRules((rs) => {
      const kept = new Map(rs.filter((r) => SIMPLE.includes(r.id) && r.id !== id).map((r) => [r.id, r]));
      if (rule) kept.set(id, { ...rule, id });
      return [...SIMPLE.flatMap((s) => kept.get(s) ?? []), ...rs.filter((r) => !SIMPLE.includes(r.id))];
    });
  const find = simple(FIND, 'replace');
  const front = simple(FRONT, 'insert');
  const letters = simple(LETTERS, 'case');
  const numbers = simple(NUMBERS, 'number');
  const others = rules.filter((r) => !SIMPLE.includes(r.id));
  const base = <K extends RenameRuleKind>(kind: K) => newRule(kind) as Extract<RenameRule, { kind: K }>;

  return (
    <DeskPage
      testId="desk-rename"
      title={T('rename')}
      note={T('renameSub')}
      end={
        lastCount > 0 && (
          <button type="button" className="ku-btn desk-small" onClick={undo}>
            <Undo2 size={15} />
            {R('undo', { count: lastCount })}
          </button>
        )
      }
      aside={
        <fieldset disabled={busy} className="desk-plain">
          <h2>{R('rReplace')}</h2>
          <input
            className="desk-field"
            value={find?.find ?? ''}
            placeholder={R('find')}
            aria-label={R('find')}
            onChange={(e) => setSimple(FIND, e.target.value || find?.replace ? { ...(find ?? base('replace')), find: e.target.value } : null)}
          />
          <input
            className="desk-field desk-gap"
            value={find?.replace ?? ''}
            placeholder={R('replaceWith')}
            aria-label={R('replaceWith')}
            onChange={(e) => setSimple(FIND, e.target.value || find?.find ? { ...(find ?? base('replace')), replace: e.target.value } : null)}
          />
          <h2>{T('inFront')}</h2>
          <input
            className="desk-field"
            value={front?.text ?? ''}
            placeholder={R('text')}
            aria-label={T('inFront')}
            onChange={(e) => setSimple(FRONT, e.target.value ? { ...base('insert'), where: 'start', text: e.target.value } : null)}
            onBlur={() => front && setSimple(FRONT, { ...front, text: addSpace(front.text) })}
          />
          <h2>{T('letters')}</h2>
          <Seg
            label={T('letters')}
            value={letters?.mode ?? 'keep'}
            options={[
              { id: 'keep', label: T('asIs') },
              { id: 'lower', label: 'abc' },
              { id: 'upper', label: 'ABC' },
              { id: 'title', label: 'Abc' },
            ]}
            onChange={(mode) => setSimple(LETTERS, mode === 'keep' ? null : { ...base('case'), mode: mode as 'lower' | 'upper' | 'title' })}
          />
          <Line label={T('numberThem')}>
            <SetSwitch label={T('numberThem')} value={Boolean(numbers)} onChange={(on) => setSimple(NUMBERS, on ? { ...base('number'), where: 'end', separator: ' ' } : null)} />
          </Line>
          <SetFold title={T('moreRules')} note={others.length ? R('items', { count: others.length }) : R('noRules')}>
            <div className="desk-rules">
              {others.map((r) => ruleCard(r, rules.indexOf(r)))}
              <select
                value=""
                onChange={(e) => {
                  const kind = e.target.value as RenameRuleKind;
                  if (kind) setRules((rs) => [...rs, newRule(kind)]);
                }}
                className="desk-field"
                aria-label={R('addRule')}
              >
                <option value="">{R('addRule')}</option>
                {RULE_KINDS.map((k) => (
                  <option key={k.kind} value={k.kind}>
                    {R(k.label)}
                  </option>
                ))}
              </select>
              <h3>{R('extension')}</h3>
              <Seg
                label={R('extension')}
                value={ext}
                options={[
                  { id: 'keep', label: R('extKeep') },
                  { id: 'lower', label: 'abc' },
                  { id: 'upper', label: 'ABC' },
                ]}
                onChange={setExt}
              />
              {rules.length > 0 && (
                <button type="button" className="desk-link desk-gap" onClick={() => setRules([])}>
                  {R('reset')}
                </button>
              )}
            </div>
          </SetFold>
        </fieldset>
      }
      foot={
        <>
          {(progress || loadingTags || problems.length > 0) && (
            <p className="desk-muted desk-note">{progress ? R('renaming', progress) : loadingTags ? R('readingTags') : R('problems', { count: problems.length })}</p>
          )}
          <button type="button" className="ku-btn ku-btn--accent" onClick={apply} disabled={!canApply} data-testid="rename-run">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <PenLine size={16} />}
            {changed.length ? R('apply', { count: changed.length }) : T('rename')}
          </button>
        </>
      }
    >
      <div className="desk-stack" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
        {entries.length > 0 && (
          <div className="desk-card">
            {previews.map((p, i) => {
              const problem = p.problem || serverProblems[p.path];
              const Icon = entries[i]?.isDirectory ? Folder : FileIcon;
              return (
                <div key={p.path} className="desk-row is-slim desk-ren" title={p.path}>
                  <Icon size={16} strokeWidth={1.7} />
                  <span className="desk-cut">{p.oldName}</span>
                  <ArrowRight size={16} className="rtl-flip" />
                  <span className="desk-ren__new" data-changed={p.changed || undefined} data-problem={problem || undefined}>
                    <b className="desk-cut">{p.newName}</b>
                    {problem && (
                      <small>
                        <AlertCircle size={12} />
                        {problemText(problem)}
                      </small>
                    )}
                  </span>
                  <button type="button" className="ku-btn desk-quiet is-icon" aria-label={T('remove')} data-ku-tip={T('remove')} disabled={busy} onClick={() => setEntries((prev) => prev.filter((e) => e.path !== p.path))}>
                    <X size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <button type="button" className={`desk-drop${entries.length ? '' : ' is-tall'}`} disabled={busy} onClick={pick}>
          {entries.length ? <Plus size={17} /> : <FolderOpen size={17} />}
          {T('addFiles')}
        </button>
      </div>
    </DeskPage>
  );
}
