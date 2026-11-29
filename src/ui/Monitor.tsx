import { useCallback, useEffect, useState } from 'react';
import { unlockAudio } from '../engine/audio';
import { engine, WORDS } from '../engine/engine';
import { navigate } from '../router';
import { Level } from './Level';
import { Preview } from './Preview';
import { fmtClock, useEngine } from './useEngine';

export function Monitor() {
  const s = useEngine();
  const [preview, setPreview] = useState(false);
  useEffect(() => { if (!s.baseline) navigate('/setup', true); }, [s.baseline]);

  const target = useCallback(() => {
    const d = engine.live.dev, st = engine.getSnapshot();
    const on = !!d && st.monitoring && !st.userPaused && st.state !== 'absent' && !st.cameraMoved;
    return { x: d?.lean ?? 0, y: d?.slump ?? 0, on, out: on && (st.state === 'slouch' || st.state === 'lean') };
  }, []);
  const blinks = useCallback(() => engine.live.blinkTimes, []);

  if (!s.baseline) return null;
  const live = s.monitoring && !s.userPaused && s.mode !== 'paused';
  const out = live && (s.state === 'slouch' || s.state === 'lean');
  const word = !s.monitoring ? 'Siap' : s.userPaused || s.mode === 'paused' ? 'Jeda' : s.cameraMoved ? 'Geser?' : WORDS[s.state];
  const total = s.today.upSec + s.today.outSec;
  const upPct = total > 60 ? Math.round((s.today.upSec / total) * 100) : null;

  return (
    <main className="max-w-6xl px-4 pb-16 sm:px-10">
      {s.cameraMoved && (
        <div className="mb-8 flex flex-wrap items-center gap-4 bg-tape px-5 py-4 text-[#1C1B19]" role="alert">
          <p className="font-semibold">Kamera berpindah? Posisinya berubah tiba-tiba, jadi titik nol yang lama tidak cocok lagi.</p>
          <div className="ml-auto flex gap-3">
            <button className="btn btn-solid" style={{ borderColor: '#1C1B19', background: '#1C1B19', color: '#F2B705' }} onClick={() => navigate('/setup?step=zero')}>Set ulang nol</button>
            <button className="btn" style={{ borderColor: '#1C1B19', color: '#1C1B19' }} onClick={() => engine.dismissCameraMoved()}>Bukan, lanjut</button>
          </div>
        </div>
      )}
      <div className="grid items-center gap-8 md:grid-cols-[1fr_auto]">
        <section>
          <h1 className={`word mt-4 pb-[0.12em] text-[clamp(5rem,15vw,12rem)] ${out ? 'text-red' : ''}`} aria-live="polite">{word}</h1>
          <p className="mt-2 min-h-7 max-w-md text-lg">{detail(s, live)}</p>

          <dl className="mt-10 grid max-w-lg grid-cols-3 gap-6 border-t-2 border-ink pt-4">
            <Metric label="Kedip per menit" value={live && s.blinkRate !== null ? String(Math.round(s.blinkRate)) : '—'}
              note={live && s.blinkRate === null ? 'belum terbaca' : live && s.blinkRate !== null && s.blinkRate < s.settings.lowBlinkPerMin ? 'jarang' : undefined} />
            <Metric label="Tegak hari ini" value={upPct === null ? '—' : `${upPct}%`} />
            <Metric label={s.settings.twenty ? 'Istirahat mata' : '20-20-20'} value={s.settings.twenty ? fmtClock(s.nextBreakMs) : 'mati'} note={s.settings.twenty ? 'lagi' : undefined} />
          </dl>

          <div className="mt-10 flex flex-wrap gap-3">
            {!s.monitoring ? (
              <button className="btn btn-solid text-lg" onClick={() => { unlockAudio(); engine.startMonitoring(); }} disabled={s.camera === 'starting'}>Mulai memantau</button>
            ) : (
              <button className="btn btn-solid" onClick={() => { unlockAudio(); engine.setPaused(!s.userPaused); }}>{s.userPaused ? 'Lanjut' : 'Jeda'}</button>
            )}
            {s.camera === 'on' && <button className="btn" aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? 'Sembunyikan kamera' : 'Lihat kamera'}</button>}
            <button className="btn" onClick={() => navigate('/setup?step=zero')}>Set ulang nol</button>
          </div>
          {s.camera === 'denied' && <p className="mt-4">Izin kamera ditolak. Izinkan lewat ikon kamera di address bar.</p>}
          {s.monitoring && <p className="mt-8 max-w-md text-[15px] text-ink-2">Tab ini boleh disembunyikan. Jejeg tetap memantau, dan ikon tab ikut menunjukkan posisi gelembung.</p>}
          {s.mode !== 'B' && s.monitoring && !s.userPaused && (
            <p className="mt-3 max-w-md text-[15px] text-ink-2">
              {s.mode === 'paused' ? 'Browser menahan tab ini, jadi pemantauan berhenti. Kembali ke tab ini untuk melanjutkan.'
                : 'Browser memperlambat tab ini, jadi Jejeg memutar nada yang tidak terdengar supaya tetap jalan.'}
            </p>
          )}
        </section>
        <section className="justify-self-center md:translate-x-4">
          <Level target={target} blinks={blinks} size={440} label={`Waterpass postur: ${word}`} />
          <p className="mt-1 text-center text-sm text-ink-2">kedipan, satu menit terakhir</p>
          {preview && s.camera === 'on' && <div className="mt-6 flex justify-center"><Preview width={260} /></div>}
        </section>
      </div>
    </main>
  );
}

function detail(s: ReturnType<typeof engine.getSnapshot>, live: boolean) {
  if (!s.monitoring) return s.camera === 'starting' ? 'Menyalakan kamera…' : 'Titik nol sudah tersimpan. Tekan mulai.';
  if (s.userPaused) return 'Dijeda. Tidak ada yang dicatat.';
  if (s.mode === 'paused') return 'Pemantauan berhenti sementara.';
  if (s.cameraMoved) return 'Kamera sepertinya bergeser.';
  if (s.model !== 'ready') return 'Memuat model…';
  if (!live) return '';
  switch (s.state) {
    case 'upright': return 'Kepala di titik nol.';
    case 'slouch': return `Kepala turun dari titik nol${s.outSince ? ` selama ${fmtClock(Date.now() - s.outSince)}` : ''}.`;
    case 'lean': return 'Kepala miring ke samping.';
    case 'absent': return 'Wajah tidak terlihat. Waktu ini tidak dihitung bungkuk.';
  }
}

function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="mt-1 flex items-baseline gap-2"><span className="narrow text-4xl font-bold">{value}</span>{note && <span className="text-sm text-ink-2">{note}</span>}</dd>
    </div>
  );
}
