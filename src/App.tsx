import { useEffect, useState } from 'react';
import { navigate, useRoute } from './router';
import { Header } from './ui/components/Header';
import { Monitor } from './ui/pages/Monitor';
import { SettingsDrawer } from './ui/pages/Settings';
import { MotionDialog } from './ui/components/MotionDialog';
import { MergeDialog } from './ui/components/MergeDialog';
import { Privacy } from './ui/pages/Privacy';
import { Setup } from './ui/pages/Setup';
import { Stats } from './ui/pages/Stats';
import { Welcome } from './ui/pages/Welcome';
import { supportCheck } from './support';
import { useEngine } from './ui/useEngine';
import { applyTheme } from './theme';

const support = supportCheck();

export function App() {
  const route = useRoute();
  const s = useEngine();
  const [settings, setSettings] = useState(false);
  useEffect(() => applyTheme(s.settings.theme), [s.settings.theme]);

  // Returning users (zero already set) skip the welcome page.
  useEffect(() => { if (route === '/' && s.baseline && support.ok) navigate('/app', true); }, [route, s.baseline]);

  if (route !== '/privacy' && !support.ok) return <Unsupported reason={support.reason} />;
  const page = route === '/privacy' ? <Privacy /> : route === '/setup' ? <Setup /> : route === '/app' ? <Monitor /> : route === '/stats' ? <Stats /> : <Welcome />;
  return (
    <>
      {route !== '/' && <Header route={route} onSettings={() => setSettings(true)} />}
      {page}
      <MotionDialog />
      <MergeDialog />
      <SettingsDrawer open={settings} onClose={() => setSettings(false)} />
    </>
  );
}

function Unsupported({ reason }: { reason: 'browser' | 'camera' | 'insecure' }) {
  return (
    <main className="max-w-3xl px-4 py-20 sm:px-10">
      <h1 className="word text-[clamp(4rem,12vw,8rem)]">Belum bisa di sini.</h1>
      <p className="mt-8 max-w-lg text-lg leading-relaxed">
        {reason === 'insecure'
          ? 'Kamera hanya bisa dipakai lewat https atau localhost. Alamat ini pakai http biasa.'
          : reason === 'camera'
            ? 'Browser ini tidak memberi akses kamera. Buka di Chrome, Edge, atau Safari versi terbaru.'
            : 'Jejeg perlu fitur pemrosesan video yang belum ada di browser ini. Buka di Chrome, Edge, atau Safari versi terbaru.'}
      </p>
    </main>
  );
}
