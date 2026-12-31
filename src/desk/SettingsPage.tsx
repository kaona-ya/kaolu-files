import { useEffect, useState } from 'react';
import { Bug, Download, FileText, Palette, Power, RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { AccentChoice, WindowStyle } from '../../vendor/kaolu-ui/1.0.1/kaolu-ui';
import { APP_NAME } from '../config/brand';
import { SERVICES } from '../config/services';
import { useI18n } from '../i18n/I18nContext';
import { mobileString } from '../i18n/mobileStrings';
import { shortcutString } from '../i18n/shortcutStrings';
import { SUPPORTED_LANGUAGES } from '../i18n/translations';
import { KAONA_BG_SWATCHES, KAONA_THEMES, type AppearancePreferences, type ExportSettings, type KaonaThemeId, type SurfaceBlurLevel } from '../types/pdf';
import { applyAppearanceToDocument, KAONA_THEME_PALETTES, resolveAppearanceTokens } from '../utils/appearanceEngine';
import { COMPRESSION_PRESETS } from '../utils/exportPresets';
import { releaseNoteBullets } from '../utils/releaseNotes';
import { KaonaAccountSection, useBackgroundRows } from '../components/KaonaAccountSettings';
import { KaonaSoundSettings } from '../components/KaonaSoundSettings';
import { FlagArt, KuAccents, KuWheel, KuWindowStyle, SetFold, SetRange, SetRow, SetSwitch, SetTitle } from '../components/KaoluUi';
import { ShortcutsSettingsSection } from '../components/ShortcutsSettingsSection';
import { deskText, type DeskKey } from './deskStrings';
import { DeskPage, Seg } from './parts';
import { SharingSettings } from './SharingSettings';
import { applyWindowStyle, readWindowStyle } from './windowStyle';

export interface SettingsPageProps {
  theme: KaonaThemeId;
  appearancePrefs: AppearancePreferences;
  lightBackdrop: boolean;
  exportSettings: ExportSettings;
  launchAtStartup?: boolean;
  autoUpdate: boolean;
  appVersion: string;
  update: { available?: boolean; version?: string; url?: string; notes?: string; error?: unknown } | null;
  isWindowsStore?: boolean;
  isCheckingUpdate: boolean;
  isInstallingUpdate: boolean;
  updateProgressPercent?: number | null;
  onChangeTheme: (id: KaonaThemeId) => void;
  onUpdateAppearancePrefs: (patch: Partial<AppearancePreferences>) => void;
  onResetAppearance: () => void;
  onToggleLightBackdrop: (on: boolean) => void;
  onUpdateExportSettings: (next: ExportSettings) => void;
  onToggleAutoUpdate: (on: boolean) => void;
  onToggleLaunchAtStartup?: (on: boolean) => void;
  onCheckUpdateNow: () => void;
  onInstallUpdateNow: () => void;
  onOpenBugReport: () => void;
}

type ExtensionInfo = Awaited<ReturnType<NonNullable<NonNullable<typeof window.kaonaDesktop>['getExtensionPaths']>>>;

/** Every setting on one page: startup, look, documents, general, updates, then the bug report. */
export function SettingsPage(props: SettingsPageProps) {
  const { theme, appearancePrefs: look, exportSettings, update } = props;
  const { t, language, languagePreference, setLanguagePreference, autoDetectedLanguage } = useI18n();
  const T = (key: DeskKey) => deskText(language, key);
  const desktop = window.kaonaDesktop;
  const background = useBackgroundRows();
  const tokens = resolveAppearanceTokens(theme, look);
  const [windowStyle, setWindowStyle] = useState(readWindowStyle);
  const [extension, setExtension] = useState<ExtensionInfo | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    desktop?.getExtensionPaths?.().then(setExtension).catch(() => undefined);
  }, [desktop]);
  const localExtension = Boolean(extension?.exists && extension.chromePath);

  const switchRow = (id: string, title: string, note: string | undefined, on: boolean, set: (on: boolean) => void) => (
    <SetRow key={id} id={id} title={title} note={note} keep>
      <SetSwitch label={title} value={on} onChange={set} />
    </SetRow>
  );

  const accents: AccentChoice[] = [{ id: 'default', hex: '' }, ...window.KaoluUI.ACCENTS.filter((a) => a.hex)];
  const accentNames = Object.fromEntries([...accents.map((a) => [a.id, T(`acc.${a.id}` as DeskKey)]), ['custom', T('acc.custom')]]);
  const detected = SUPPORTED_LANGUAGES.find((l) => l.code === autoDetectedLanguage)?.nativeName;

  const startup = (desktop || props.onToggleLaunchAtStartup) && (
    <>
      <SetTitle icon={Power}>{background?.bgTitle ?? t('settings.launchAtStartup')}</SetTitle>
      <div className="ku-card">
        {props.onToggleLaunchAtStartup && switchRow('launch', t('settings.launchAtStartup'), t('settings.launchAtStartupDesc'), Boolean(props.launchAtStartup), props.onToggleLaunchAtStartup)}
        {background?.rows.map((r) => switchRow(r.key, r.title, r.desc, r.on, r.set))}
      </div>
    </>
  );

  const appearance = (
    <>
      <SetTitle icon={Palette}>{T('set.look')}</SetTitle>
      <div className="ku-card">
        <SetRow id="language" title={T('set.language')}>
          <KuWheel
            label={T('set.language')}
            value={languagePreference}
            items={[{ id: 'auto', name: T('set.system'), note: detected }, ...SUPPORTED_LANGUAGES.map((l) => ({ id: l.code, name: l.nativeName }))]}
            art={<FlagArt ids={SUPPORTED_LANGUAGES.map((l) => l.code)} />}
            onChange={(id) => setLanguagePreference(id as typeof languagePreference)}
          />
        </SetRow>
        <SetRow id="theme" title={T('set.theme')}>
          <KuWheel
            label={T('set.theme')}
            value={theme}
            items={KAONA_THEMES.map((th) => ({ id: th.id, name: th.label, art: window.KaoluUI.themeChip(KAONA_THEME_PALETTES[th.id].bg, KAONA_THEME_PALETTES[th.id].accent) }))}
            onTick={(id) => applyAppearanceToDocument(id as KaonaThemeId, { ...look, customBgColor: null })}
            onChange={(id) => props.onChangeTheme(id as KaonaThemeId)}
          />
        </SetRow>
        <SetRow id="window" title={T('win')} stack>
          <KuWindowStyle
            label={T('win')}
            value={windowStyle}
            labels={{
              sheet: [T('win.sheet'), T('win.sheetNote')],
              full: [T('win.full'), T('win.fullNote')],
              concentric: [T('win.concentric'), T('win.concentricNote')],
            }}
            onChange={(id: WindowStyle) => {
              setWindowStyle(id);
              applyWindowStyle(id);
            }}
          />
        </SetRow>
        <SetRow id="accent" title={T('acc.title')}>
          <KuAccents
            label={T('acc.title')}
            value={look.customAccentColor ?? ''}
            choices={accents}
            names={accentNames}
            onInput={(hex) => applyAppearanceToDocument(theme, { ...look, customAccentColor: hex || null })}
            onChange={(hex) => props.onUpdateAppearancePrefs({ customAccentColor: hex || null })}
          />
        </SetRow>
        {switchRow('moving', T('set.moving'), undefined, look.backgroundMode === 'ambient-calm', (on) => props.onUpdateAppearancePrefs({ backgroundMode: on ? 'ambient-calm' : 'solid' }))}
        <SetFold id="look-more" title={T('set.more')} note={T('set.moreNote')}>
          <SetRow title={t('settings.bgModeLabel')}>
            <Seg
              label={t('settings.bgModeLabel')}
              value={look.backgroundMode}
              options={[
                { id: 'solid', label: t('settings.bgMode.solid') },
                { id: 'soft-static', label: t('settings.bgMode.soft') },
                { id: 'ambient-calm', label: t('settings.bgMode.calm') },
              ]}
              onChange={(id) => props.onUpdateAppearancePrefs({ backgroundMode: id })}
            />
          </SetRow>
          {look.backgroundMode !== 'solid' && (
            <SetRow title={t('settings.glowIntensity')}>
              <SetRange label={t('settings.glowIntensity')} min={5} max={100} step={5} unit="%" value={look.glowIntensity} onChange={(v) => props.onUpdateAppearancePrefs({ glowIntensity: v })} />
            </SetRow>
          )}
          <SetRow title={t('settings.surfaceBlurLabel')}>
            <Seg<SurfaceBlurLevel>
              label={t('settings.surfaceBlurLabel')}
              value={look.surfaceBlur}
              options={[
                { id: 'matte', label: t('settings.surfaceBlur.matte') },
                { id: 'subtle', label: t('settings.surfaceBlur.subtle') },
                { id: 'frosted', label: t('settings.surfaceBlur.frosted') },
              ]}
              onChange={(id) => props.onUpdateAppearancePrefs({ surfaceBlur: id })}
            />
          </SetRow>
          <SetRow title={t('settings.bgColorLabel')}>
            <KuAccents
              label={t('settings.bgColorLabel')}
              value={look.customBgColor ?? ''}
              choices={[{ id: 'default', hex: '' }, ...KAONA_BG_SWATCHES.map((s) => ({ id: s.id, hex: s.hex }))]}
              names={{ default: T('acc.default'), ...Object.fromEntries(KAONA_BG_SWATCHES.map((s) => [s.id, s.label])), custom: t('settings.customColor') }}
              onInput={(hex) => applyAppearanceToDocument(theme, { ...look, customBgColor: hex || null })}
              onChange={(hex) => props.onUpdateAppearancePrefs({ customBgColor: hex || null })}
            />
          </SetRow>
          {switchRow('paper', t('settings.lightPaperCanvas'), undefined, props.lightBackdrop, props.onToggleLightBackdrop)}
          <SetRow title={t('settings.resetAppearance')} note={tokens.bgHex.toUpperCase()}>
            <button type="button" className="ku-btn ku-btn--small" onClick={props.onResetAppearance}>
              {t('settings.resetAppearance')}
            </button>
          </SetRow>
        </SetFold>
      </div>
    </>
  );

  const presets: Array<{ id: ExportSettings['compressionPreset']; label: string }> = COMPRESSION_PRESETS.map((p, i) => ({
    id: p.id,
    label: T((['set.lossless', 'balanced', 'compact', 'set.smallest'] as const)[i]),
  }));
  const documents = (
    <>
      <SetTitle icon={FileText}>{T('set.docs')}</SetTitle>
      <div className="ku-card">
        <SetRow id="export-quality" title={T('set.exportQ')} note={T('set.exportNote')}>
          <Seg
            label={T('set.exportQ')}
            value={exportSettings.compressionPreset}
            options={presets}
            onChange={(id) => {
              const preset = COMPRESSION_PRESETS.find((p) => p.id === id)!;
              props.onUpdateExportSettings({ ...exportSettings, compressionPreset: id, dpiScale: preset.dpi, imageQuality: preset.quality });
            }}
          />
        </SetRow>
        {switchRow('export-clean', T('set.clean'), T('set.cleanNote'), Boolean(exportSettings.sanitizeAntiTracking), (on) => props.onUpdateExportSettings({ ...exportSettings, sanitizeAntiTracking: on }))}
        {desktop?.isDesktop && desktop.associateFilesWindows && (
          <SetRow id="open-with" title={T('set.openWith')}>
            <button type="button" className="ku-btn" onClick={() => desktop.associateFilesWindows?.({ openDefaultAppsSettings: true })}>
              {T('set.choose')}
            </button>
          </SetRow>
        )}
      </div>
    </>
  );

  const steps = localExtension
    ? (['settings.extStep1Chrome', 'settings.extStep2Chrome', 'settings.extStepFirefox'] as const)
    : (['settings.extStepDownload', 'settings.extStep1Chrome', 'settings.extStep2Download', 'settings.extStepFirefoxDownload'] as const);
  const general = (
    <>
      <SetTitle icon={SlidersHorizontal}>{T('set.general')}</SetTitle>
      <div className="ku-card">
        <KaonaAccountSection bare />
        <SetFold id="shortcuts" title={shortcutString(language, 'section')} note={shortcutString(language, 'sectionDesc')}>
          <ShortcutsSettingsSection bare />
        </SetFold>
        <SetFold id="sounds" title={t('settings.soundsTitle')}>
          <KaonaSoundSettings />
        </SetFold>
        {desktop?.isDesktop && (
          <SetFold id="extension" title={t('settings.extTitle')}>
            <p className="desk-muted">{t('settings.extSubtitle')}</p>
            <ol className="desk-steps">
              {steps.map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ol>
            <div className="desk-actions">
              {!localExtension && desktop.openExtensionDownload && (
                <button type="button" className="ku-btn" onClick={() => desktop.openExtensionDownload?.()}>
                  <Download size={15} />
                  {t('settings.extDownload')}
                </button>
              )}
              {localExtension && desktop.openExtensionFolder && (
                <button type="button" className="ku-btn" onClick={() => desktop.openExtensionFolder?.()}>
                  {t('settings.extOpenFolder')}
                </button>
              )}
              {localExtension && (
                <button
                  type="button"
                  className="ku-btn"
                  onClick={() => {
                    if (!extension?.chromePath) return;
                    navigator.clipboard?.writeText(extension.chromePath).catch(() => undefined);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  }}
                >
                  {copied ? t('common.copied') : t('settings.extCopyPath')}
                </button>
              )}
            </div>
            <p className="desk-muted">{t('settings.extStoreLinks')}</p>
          </SetFold>
        )}
        {SERVICES.site && (
          <SetRow id="privacy" title={mobileString(language, 'privacyPolicy')}>
            <a className="ku-btn" href={`${SERVICES.site.replace(/\/+$/, '')}/privacy/kaona-files`} target="_blank" rel="noopener noreferrer">
              {t('sidebar.open')}
            </a>
          </SetRow>
        )}
      </div>
    </>
  );

  const notes = update?.available && !props.isInstallingUpdate ? releaseNoteBullets(update.notes) : [];
  const state = props.isWindowsStore
    ? t('settings.storeManaged')
    : props.isInstallingUpdate
      ? `${props.updateProgressPercent ?? 0} %`
      : update?.available
        ? t('settings.updateAvailable', { version: update.version || '' })
        : update?.error
          ? t('settings.updateCheckFailed')
          : update
            ? t('settings.upToDate')
            : undefined;
  const updates = desktop?.isDesktop && (
    <>
      <SetTitle icon={RefreshCw}>{t('settings.updates')}</SetTitle>
      <div className="ku-card">
        <SetRow id="version" title={`${APP_NAME} ${props.appVersion}`} note={state}>
          {!props.isWindowsStore && (
            <>
              {update?.available && update.url && (
                <button type="button" className="ku-btn ku-btn--accent" disabled={props.isInstallingUpdate} onClick={props.onInstallUpdateNow}>
                  {t('settings.installUpdate', { version: update.version || '' })}
                </button>
              )}
              <button type="button" className="ku-btn" disabled={props.isCheckingUpdate || props.isInstallingUpdate} onClick={props.onCheckUpdateNow}>
                {t(props.isCheckingUpdate ? 'settings.checking' : 'settings.checkUpdates')}
              </button>
            </>
          )}
        </SetRow>
        {notes.length > 0 && (
          <SetRow title={t('settings.whatsNew')} stack>
            <ul className="desk-steps">
              {notes.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </SetRow>
        )}
        {!props.isWindowsStore && switchRow('auto-update', t('settings.autoUpdate'), undefined, props.autoUpdate, props.onToggleAutoUpdate)}
      </div>
    </>
  );

  return (
    <DeskPage testId="desk-settings" title={T('settings')}>
      <div className="ku-set desk-set">
        {startup}
        {appearance}
        {documents}
        <SharingSettings language={language} />
        {general}
        {updates}
        <div className="ku-set__last">
          <button type="button" className="ku-btn" onClick={props.onOpenBugReport}>
            <Bug size={16} strokeWidth={1.7} />
            {t('bugReport.title')}
          </button>
        </div>
      </div>
    </DeskPage>
  );
}
