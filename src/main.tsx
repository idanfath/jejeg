import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { engine } from './engine/engine';
import { loadSettings } from './engine/platform/storage';
import { applyTheme } from './theme';
import { sync } from './sync/controller';

applyTheme(loadSettings().theme); // before the first paint, so a forced theme doesn't flash

const render = () => createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

// Optional sync (no-op without Supabase env). Coming back from Google or a magic link, let supabase-js read the
// tokens from the URL before the router can replace it; otherwise don't hold up the first paint.
if (/[#&](access_token|error_description)=|[?&]code=/.test(location.href)) sync.init().finally(render);
else { render(); void sync.init(); }

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});

// Debug handle: inspect engine.modeLog / engine.detector.restarts from DevTools.
(window as unknown as { jejeg: typeof engine }).jejeg = engine;
