import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { engine } from './engine/engine';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});

// Debug handle: inspect engine.modeLog / engine.restarts from DevTools.
(window as unknown as { jejeg: typeof engine }).jejeg = engine;
