import React, { useEffect, useRef, useState } from 'react';
import { Compass, Home, LayoutGrid, Minimize2, Settings } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { mobileString, type MobileStringKey } from '../../i18n/mobileStrings';
import { nativeTabBar, watchCoverage } from '../../utils/nativeTabBar';
import { playKaonaSound } from '../../utils/kaonaKit';

export type MobileHomeTab = 'home' | 'tools' | 'explore' | 'compress';
type TabId = MobileHomeTab | 'settings';

/** One button of the selection toolbar that replaces the tabs while library entries are selected. */
export interface MobileBarAction {
  id: string;
  label: string;
  Icon: typeof Home;
  /** SF Symbol name for the native bar. */
  symbol: string;
  disabled?: boolean;
  destructive?: boolean;
}

interface MobileTabBarProps {
  active: MobileHomeTab;
  onSelect: (tab: MobileHomeTab) => void;
  /** Settings open as a sheet over the current tab; the item shows as active while it is open. */
  settingsOpen: boolean;
  onOpenSettings: () => void;
  /** When set, the bar shows these actions instead of the tabs (same glass, same place). */
  actions?: MobileBarAction[] | null;
  onAction?: (id: string) => void;
}

const ITEMS: Array<{ id: TabId; label: MobileStringKey; Icon: typeof Home; symbol: string }> = [
  { id: 'home', label: 'tabHome', Icon: Home, symbol: 'house' },
  { id: 'tools', label: 'tabTools', Icon: LayoutGrid, symbol: 'square.grid.2x2' },
  { id: 'explore', label: 'tabExplore', Icon: Compass, symbol: 'safari' },
  { id: 'compress', label: 'tabCompress', Icon: Minimize2, symbol: 'arrow.down.right.and.arrow.up.left' },
  { id: 'settings', label: 'tabSettings', Icon: Settings, symbol: 'gearshape' },
];

/** The accent of the current theme as #rrggbb, for the native bar. */
function accentHex(): string {
  const rgb = getComputedStyle(document.documentElement).getPropertyValue('--k-accent-rgb');
  const parts = rgb.split(',').map((v) => Math.round(Number(v.trim())));
  if (parts.length !== 3 || parts.some((v) => !Number.isFinite(v))) return '';
  return `#${parts.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Floating pill tab bar of the phone home, five entries. On iOS 26 and later UIKit draws it (the same
 * Liquid Glass capsule as the tab bar of Kaolu Voice); this element then stays in place, invisible, and
 * only tells whether something covers the bar. Elsewhere it is the CSS glass pill. It lives below the
 * modals (z-120) and the Sources explorer (z-1000), which cover it.
 */
export const MobileTabBar: React.FC<MobileTabBarProps> = ({
  active,
  onSelect,
  settingsOpen,
  onOpenSettings,
  actions = null,
  onAction,
}) => {
  const { language } = useI18n();
  const navRef = useRef<HTMLElement | null>(null);
  const [native, setNative] = useState(false);
  const current: TabId = settingsOpen ? 'settings' : active;
  const actionMode = Boolean(actions && actions.length > 0);

  // Latest handlers for the native listener, which is registered once
  const handlers = useRef({ onSelect, onOpenSettings, onAction, actionMode });
  handlers.current = { onSelect, onOpenSettings, onAction, actionMode };

  useEffect(() => {
    let alive = true;
    void nativeTabBar.isAvailable().then((ok) => {
      if (alive) setNative(ok);
    });
    const off = nativeTabBar.onSelect((id) => {
      playKaonaSound('click');
      if (handlers.current.actionMode) {
        handlers.current.onAction?.(id);
        return;
      }
      if (id === 'settings') handlers.current.onOpenSettings();
      else handlers.current.onSelect(id as MobileHomeTab);
    });
    return () => {
      alive = false;
      off();
      void nativeTabBar.update({ visible: false });
    };
  }, []);

  // Entries and accent (language, theme and the selection toolbar can change while the bar is shown)
  const actionsKey = actions
    ? actions.map((a) => `${a.id}:${a.label}:${a.disabled ? 1 : 0}:${a.destructive ? 1 : 0}`).join('|')
    : '';
  useEffect(() => {
    if (!native) return;
    if (actions && actions.length > 0) {
      void nativeTabBar.configure(
        actions.map(({ id, label, symbol, disabled, destructive }) => ({ id, title: label, symbol, disabled, destructive })),
        accentHex(),
        true
      );
    } else {
      void nativeTabBar
        .configure(
          ITEMS.map(({ id, label, symbol }) => ({ id, title: mobileString(language, label), symbol })),
          accentHex()
        )
        .then(() => nativeTabBar.update({ selected: current }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- actionsKey stands for actions
  }, [native, language, actionsKey]);

  useEffect(() => {
    if (native && !actionMode) void nativeTabBar.update({ selected: current });
  }, [native, current, actionMode]);

  // Shown only while nothing of the page covers it (a modal, a sheet, the Sources explorer)
  useEffect(() => {
    const nav = navRef.current;
    if (!native || !nav) return;
    return watchCoverage(nav, (uncovered) => void nativeTabBar.update({ visible: uncovered }));
  }, [native]);

  return (
    <nav
      ref={navRef}
      aria-label={mobileString(language, 'navLabel')}
      aria-hidden={native || undefined}
      className={`k-tabpill md:hidden${native ? ' k-tabpill--native' : ''}${actionMode ? ' k-tabpill--actions' : ''}`}
      style={{ bottom: 'calc(max(10px, var(--k-safe-bottom, 0px)) + 2px)' }}
    >
      {actionMode && actions
        ? actions.map(({ id, label, Icon, disabled, destructive }) => (
            <button
              key={id}
              type="button"
              data-kaona-son="click"
              tabIndex={native ? -1 : undefined}
              disabled={disabled}
              onClick={() => onAction?.(id)}
              className={`k-tabpill__item${destructive ? ' is-destructive' : ''}`}
            >
              <span className="k-tabpill__icon">
                <Icon className="h-[20px] w-[20px]" strokeWidth={1.9} />
              </span>
              <span className="k-tabpill__label">{label}</span>
            </button>
          ))
        : ITEMS.map(({ id, label, Icon }) => {
        const isActive = current === id;
        return (
          <button
            key={id}
            type="button"
            data-kaona-son="click"
            tabIndex={native ? -1 : undefined}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => (id === 'settings' ? onOpenSettings() : onSelect(id))}
            className={`k-tabpill__item${isActive ? ' is-active' : ''}`}
          >
            <span className="k-tabpill__icon">
              <Icon className="h-[20px] w-[20px]" strokeWidth={isActive ? 2.3 : 1.9} />
            </span>
            <span className="k-tabpill__label">{mobileString(language, label)}</span>
          </button>
        );
      })}
    </nav>
  );
};

/** Height the content must keep free under it (pill + its gap above the home indicator). */
export const MOBILE_TAB_BAR_CLEARANCE = 'calc(max(10px, var(--k-safe-bottom, 0px)) + 88px)';
