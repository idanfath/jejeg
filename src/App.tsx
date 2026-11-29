import { lazy, Suspense, useEffect, useState } from 'react';
import { navigate, useRoute } from './router';
import { Header } from './ui/Header';
import { Monitor } from './ui/Monitor';
import { SettingsDrawer } from './ui/Settings';
import { Setup } from './ui/Setup';
import { Stats } from './ui/Stats';
import { Welcome } from './ui/Welcome';
import { supportCheck, useEngine } from './ui/useEngine';
import { applyTheme } from './theme';

const support = supportCheck();
const Debug = lazy(() => import('./ui/Debug').then((m) => ({ default: m.Debug })));

export function App() {
  const route = useRoute();
  const s = useEngine();
  const [settings, setSettings] = useState(false);
  useEffect(() => applyTheme(s.settings.theme), [s.settings.theme]);

  // Returning users (zero already set) skip the welcome page.
  useEffect(() => { if (route === '/' && s.baseline && support.ok) navigate('/app', true); }, [route, s.baseline]);

  if (!support.ok) return <Unsupported reason={support.reason} />;
  if (route === '/debug') return <Suspense fallback={null}><Debug /></Suspense>;
  const page = route === '/setup' ? <Setup /> : route === '/app' ? <Monitor /> : route === '/stats' ? <Stats /> : <Welcome />;
  return (
    <>
      {route !== '/' && <Header route={route} onSettings={() => setSettings(true)} />}
      {page}
      <SettingsDrawer open={settings} onClose={() => setSettings(false)} />
    </>
  );
}

function Unsupported({ reason }: { reason: 'browser' | 'mobile' | 'camera' }) {
  return (
    <main className="max-w-3xl px-4 py-20 sm:px-10">
      <h1 className="word text-[clamp(4rem,12vw,8rem)]">Belum bisa di sini.</h1>
      <p className="mt-8 max-w-lg text-lg leading-relaxed">
        {reason === 'mobile'
          ? 'Jejeg dibuat untuk komputer: laptop atau PC dengan webcam. Buka alamat ini di Chrome atau Edge di desktop.'
          : reason === 'camera'
            ? 'Browser ini tidak memberi akses kamera. Buka di Chrome atau Edge versi terbaru.'
            : 'Jejeg perlu fitur pemrosesan video yang saat ini hanya ada di Chrome dan Edge desktop. Buka alamat ini di salah satunya.'}
      </p>
    </main>
  );
}
