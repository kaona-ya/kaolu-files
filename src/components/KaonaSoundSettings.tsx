import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import { getKaonaSons, type KaonaSoundGroupId } from '../utils/kaonaKit';

const GROUPS: KaonaSoundGroupId[] = ['hover', 'click', 'toggles', 'notify', 'feedback', 'windows'];

/**
 * "Interface sounds" on a computer: the Kaona Kit's own block (KaonaSons.reglages). The main switch,
 * the volume and the collection, one switch per sound type, then each sound (mute, change, import).
 * The kit owns the DOM inside this <div>; it is rebuilt only when the language changes.
 */
export function KaonaSoundSettings() {
  const { t, language } = useI18n();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const labels = JSON.stringify({
    title: t('settings.soundsTitle'),
    desc: t('settings.soundsDesc'),
    types: t('settings.soundsTypes'),
    groups: Object.fromEntries(GROUPS.map((id) => [id, t(`settings.soundsGroup.${id}` as TranslationKey)])),
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const block = getKaonaSons()?.reglages?.(host, {
      labels: JSON.parse(labels),
      groupes: GROUPS,
      langue: language,
    });
    return () => block?.destroy();
  }, [labels, language]);

  return <div ref={hostRef} className="k-sounds k-glass-card p-3.5" data-testid="sound-types" />;
}
