import { navigate, type Route } from '../../router';
import { useEngine } from '../useEngine';

const MODE_LABEL = { B: 'Normal', 'B+audio': 'Mode audio 🔊', 'A+audio': 'Mode audio 🔊', paused: 'Berhenti' } as const;

export function Header({ route, onSettings }: { route: string; onSettings: () => void }) {
  const s = useEngine();
  const link = (to: Route, text: string) => (
    <a href={to} onClick={(e) => { e.preventDefault(); navigate(to); }} aria-current={route === to ? 'page' : undefined}
      className={`py-1 ${route === to ? 'border-b-2 border-ink font-semibold' : 'text-ink-2 hover:text-ink'}`}>{text}</a>
  );
  return (
    <header className="flex flex-wrap items-center gap-x-8 gap-y-2 px-4 py-4 sm:px-10">
      <a href="/app" onClick={(e) => { e.preventDefault(); navigate('/app'); }} className="word text-3xl">Jejeg</a>
      <nav className="flex gap-6 text-[15px]" aria-label="Utama">
        {link('/app', 'Pantau')}
        {link('/stats', 'Ringkasan')}
        <button onClick={onSettings} className="py-1 text-ink-2 hover:text-ink">Setelan</button>
      </nav>
      {s.monitoring && (
        <span className="ml-auto text-sm text-ink-2" title="Mode deteksi">
          {s.userPaused ? 'Jeda' : MODE_LABEL[s.mode]}
        </span>
      )}
    </header>
  );
}
