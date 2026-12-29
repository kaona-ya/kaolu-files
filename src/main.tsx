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
import './utils/kaonaKit';
import { installSmartScrollbars } from './core/smartScrollbars';
import { installUiPolish } from './core/uiPolish';
import { setAndroidBars } from './utils/androidBars';

installSmartScrollbars(document);
installUiPolish(document);
setAndroidBars();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </React.StrictMode>
);
