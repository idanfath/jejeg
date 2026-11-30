import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { engine } from './engine/engine';
import { loadSettings } from './engine/platform/storage';
import { applyTheme } from './theme';

applyTheme(loadSettings().theme); // before the first paint, so a forced theme doesn't flash

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});

// Debug handle: inspect engine.modeLog / engine.detector.restarts from DevTools.
(window as unknown as { jejeg: typeof engine }).jejeg = engine;
