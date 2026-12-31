import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { I18nProvider } from './i18n/I18nContext';
import './fonts.css';
import './index.css';
import './theme-g.css';
import './aura-g.css';
import './aura-g.js';
import './core/auraButtons';
import './shell.css';
import '../vendor/kaolu-ui/1.0.1/kaolu-ui.css';
import '../vendor/kaolu-ui/1.0.1/kaolu-ui.js';
import './desk/desk.css';
import './utils/kaonaKit';
import { installSmartScrollbars } from './core/smartScrollbars';
import { installUiPolish } from './core/uiPolish';
import { setAndroidBars } from './utils/androidBars';
import { readWindowStyle } from './desk/windowStyle';

installSmartScrollbars(document);
installUiPolish(document);
setAndroidBars();
window.KaoluUI.setWindowStyle(readWindowStyle());
window.KaoluUI.tips();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </React.StrictMode>
);
