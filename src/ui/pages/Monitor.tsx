import { useCallback, useEffect, useState } from 'react';
import { askNotify, notifyPermission } from '../../engine/platform/notify';
import { unlockAudio } from '../../engine/platform/audio';
import { engine, WORDS, type Snapshot } from '../../engine/engine';
import { isMobile } from '../../engine/platform/device';
import { wakeLockSupported } from '../../engine/platform/wakelock';
import { navigate } from '../../router';
import { Level } from '../components/Level';
import { ModelLoading } from '../components/ModelLoading';
import { Preview } from '../components/Preview';
import { fmtClock } from '../format';
import { useEngine } from '../useEngine';

export function Monitor() {
  const s = useEngine();
  const [preview, setPreview] = useState(false);
  useEffect(() => { if (!s.baseline) navigate('/setup', true); }, [s.baseline]);

  const target = useCallback(() => {
    const d = engine.live.dev, st = engine.getSnapshot();
    const on = !!d && st.monitoring && !st.userPaused && !st.motion && st.state !== 'absent';
    return { x: d?.lean ?? 0, y: d?.slump ?? 0, on, out: on && (st.state === 'slouch' || st.state === 'lean') };
  }, []);
  const blinks = useCallback(() => engine.live.blinkTimes, []);

  if (!s.baseline) return null;
  const live = s.monitoring && !s.userPaused && !s.motion && s.mode !== 'paused';
  const out = live && (s.state === 'slouch' || s.state === 'lean');
  const word = !s.monitoring ? 'Siap' : s.userPaused || s.motion || s.mode === 'paused' ? 'Jeda' : WORDS[s.state];
  const total = s.today.upSec + s.today.outSec;
  const upPct = total > 60 ? Math.round((s.today.upSec / total) * 100) : null;

  return (
    <main className="max-w-6xl px-4 pb-16 sm:px-10">
      <div className="grid items-center gap-8 md:grid-cols-[1fr_auto]">
        <section>
          <h1 className={`word mt-4 pb-[0.12em] text-[clamp(5rem,15vw,12rem)] ${out ? 'text-red' : ''}`} aria-live="polite">{word}</h1>
          <p className="mt-2 min-h-7 max-w-md text-lg">{s.monitoring && s.model === 'loading' ? <ModelLoading s={s} /> : detail(s, live)}</p>

          <dl className="mt-10 grid max-w-lg grid-cols-3 gap-6 border-t-2 border-ink pt-4">
            <Metric label="Kedip per menit" value={live && s.blinkRate !== null ? String(Math.round(s.blinkRate)) : '—'}
              note={live && s.settings.blinkReminder && s.blinkRate !== null && s.blinkRate < s.settings.lowBlinkPerMin ? 'jarang' : undefined} />
            <Metric label="Tegak hari ini" value={upPct === null ? '—' : `${upPct}%`} />
            <Metric label={s.settings.twenty ? 'Istirahat mata' : '20-20-20'} value={s.settings.twenty ? fmtClock(s.nextBreakMs) : 'mati'} note={s.settings.twenty ? 'lagi' : undefined} />
          </dl>

          <div className="mt-10 flex flex-wrap gap-3">
            {!s.monitoring ? (
              <button className="btn btn-go text-lg" onClick={() => { unlockAudio(); engine.startMonitoring(); }} disabled={s.camera === 'starting'}>Mulai memantau</button>
            ) : (
              <button className={`btn ${s.userPaused ? 'btn-go' : 'btn-solid'}`} onClick={() => { unlockAudio(); engine.setPaused(!s.userPaused); }}>{s.userPaused ? 'Lanjut' : 'Jeda'}</button>
            )}
            {s.camera === 'on' && <button className="btn" aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? 'Sembunyikan kamera' : 'Lihat kamera'}</button>}
            <button className="btn" onClick={() => navigate('/setup?step=zero')}>Kalibrasi ulang</button>
          </div>
          {s.monitoring && s.settings.notify && <NotifyWarning />}
          {live && s.state === 'slouch' && !s.offFrame && s.outSince && Date.now() - s.outSince > 3 * 60_000 && (
            <p className="mt-4 max-w-md text-[15px]">Bungkuk terus lebih dari 3 menit. Kalau kamera atau kursimu bergeser, <button className="link" onClick={() => navigate('/setup?step=zero')}>kalibrasi ulang</button>.</p>
          )}
          {s.camera === 'denied' && <p className="mt-4">{isMobile ? 'Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser.' : 'Izin kamera ditolak. Izinkan lewat ikon kamera di address bar.'}</p>}
          {s.monitoring && !isMobile && <p className="mt-8 max-w-md text-[15px] text-ink-2">Kamu bebas untuk mengganti tab atau minimize window ini.</p>}
          {s.monitoring && isMobile && (
            <p className="mt-8 max-w-md text-[15px] text-ink-2">
              Biarkan halaman ini terbuka. Kalau kamu pindah aplikasi atau layar terkunci, pemantauan berhenti sampai kamu kembali.
              {live && !s.awake && (wakeLockSupported() ? ' Layar belum bisa dijaga tetap menyala, mungkin karena mode hemat daya.' : ' Browser ini tidak bisa menjaga layar tetap menyala.')}
              {live && !s.awake && ' Atur kunci otomatis ke “Jangan” selama memantau.'}
            </p>
          )}
          {s.mode !== 'B' && s.monitoring && !s.userPaused && (
            <p className="mt-3 max-w-md text-[15px] text-ink-2">
              {s.mode === 'paused' ? 'Browser menahan tab ini, jadi pemantauan berhenti. Kembali ke tab ini untuk melanjutkan.'
                : 'Browser memperlambat tab ini, jadi Jejeg memutar nada yang tidak terdengar supaya tetap jalan.'}
            </p>
          )}
        </section>
        <section className="justify-self-center md:translate-x-4">
          <Level target={target} blinks={blinks} size={440} active={live} label={`Waterpass postur: ${word}`} />
          {preview && s.camera === 'on' && <div className="mt-6 flex justify-center"><Preview width={260} /></div>}
        </section>
      </div>
    </main>
  );
}

function detail(s: Snapshot, live: boolean) {
  if (!s.monitoring) return s.camera === 'starting' ? 'Menyalakan kamera…' : 'Kalibrasi sudah tersimpan. Tekan mulai.';
  if (s.userPaused) return 'Kamera mati dan tidak ada yang dicatat.';
  if (s.motion) return 'HP bergerak. Tidak ada yang dicatat sampai HP kembali ke posisinya.';
  if (s.mode === 'paused') return 'Pemantauan berhenti sementara.';
  if (s.model !== 'ready') return 'Memuat model…';
  if (!live) return '';
  switch (s.state) {
    case 'upright': return 'Kepala di posisi kalibrasi.';
    case 'slouch': if (s.offFrame) return 'Kepala turun sampai keluar frame. Dihitung bungkuk.';
      return `Kepala lebih rendah dari posisi kalibrasi${s.outSince ? ` selama ${fmtClock(Date.now() - s.outSince)}` : ''}.`;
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

function NotifyWarning() {
  const [perm, setPerm] = useState(notifyPermission());
  if (perm === 'granted' || perm === 'unsupported') return null;
  return (
    <p className="mt-4 max-w-md text-[15px]">
      Notifikasi {perm === 'denied' ? 'diblokir' : 'belum diizinkan'}, jadi pengingat hanya {isMobile ? 'terdengar dan tampil di layar ini' : 'terdengar dan muncul di judul tab'}.{' '}
      {perm === 'default'
        ? <button className="link" onClick={async () => setPerm(await askNotify())}>Izinkan notifikasi</button>
        : isMobile ? 'Izinkan lewat pengaturan situs di browser.' : 'Izinkan lewat ikon gembok di address bar.'}
    </p>
  );
}
