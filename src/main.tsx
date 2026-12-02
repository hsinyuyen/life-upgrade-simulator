import { Capacitor } from '@capacitor/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { renderFatalError, startApp } from './bootstrap';
import { cloud } from './db/firebaseConfig';
import { requestPersistentStorage } from './db/persistence';
import './index.css';

const container = document.getElementById('root');

try {
  startApp({
    container,
    root: document.documentElement,
    isNative: Capacitor.isNativePlatform(),
    serviceWorker: navigator.serviceWorker,
    caches: window.caches,
    requestPersistence: () => requestPersistentStorage(),
    startSync: () => cloud.start(),
    render: target => createRoot(target).render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  });
} catch (error) {
  console.error('app failed to start', error);
  renderFatalError(container ?? document.body, error);
}
