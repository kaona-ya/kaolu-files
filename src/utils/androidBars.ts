import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

/** Android: light icons on the system bars, over the dark window background set in styles.xml, whatever the phone's theme. */
export function setAndroidBars(): void {
  if (Capacitor.getPlatform() !== 'android') return;
  void SystemBars.setStyle({ style: SystemBarsStyle.Dark }).catch(() => undefined);
}
