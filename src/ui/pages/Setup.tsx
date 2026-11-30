import { useEffect, useState } from 'react';
import { ModelLoading } from '../components/ModelLoading';
import { unlockAudio } from '../../engine/platform/audio';
import { engine } from '../../engine/engine';
import { askNotify, notify, notifyPermission, type NotifyPermission } from '../../engine/platform/notify';
import { navigate } from '../../router';
import { Preview } from '../components/Preview';
import { useEngine } from '../useEngine';

const STEPS = ['Kamera', 'Notifikasi', 'Kalibrasi'];

export function Setup() {
  const s = useEngine();
  useEffect(() => () => engine.releaseIfIdle(), []);
  const [step, setStep] = useState(() => (new URLSearchParams(location.search).get('step') === 'zero' && s.baseline ? 2 : 0));
  return (
    <main className="max-w-5xl px-4 pb-16 pt-4 sm:px-10">
      <ol className="mb-12 flex flex-wrap gap-x-10 gap-y-2 text-[15px]" aria-label="Langkah">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? 'step' : undefined}
            className={`flex items-baseline gap-2 border-t-2 pt-2 ${i === step ? 'border-ink font-semibold' : i < step ? 'border-ink text-ink-2' : 'border-rule text-ink-2'}`}>
            <span className="narrow tabular-nums">{i + 1}</span>{name}
          </li>
        ))}
      </ol>
      {step === 0 && <CameraStep next={() => setStep(1)} />}
      {step === 1 && <NotifyStep next={() => setStep(2)} />}
      {step === 2 && <ZeroStep />}
    </main>
  );
}

function CameraStep({ next }: { next: () => void }) {
  const s = useEngine();
  const ready = s.camera === 'on' && s.model === 'ready';
  return (
    <section className="grid items-start gap-10 md:grid-cols-[1fr_auto]">
      <div className="max-w-md">
        <h1 className="word word-fluid text-7xl">Kamera</h1>
        <p className="mt-6 text-lg leading-relaxed">Jejeg perlu webcam untuk melihat posisi kepalamu.</p>
        <p className="mt-3 text-ink-2 text-sm">Kamera tidak harus tepat di depan. Di samping juga bisa, selama wajah terlihat.</p>
        <p className="mt-3 text-ink-2 text-sm">Jika wajah tidak terlihat jelas, deteksi kedipan mungkin tidak akurat.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          {s.camera !== 'on' && <button className="btn btn-solid" onClick={() => { unlockAudio(); engine.startCamera(); }} disabled={s.camera === 'starting'}>{s.camera === 'starting' ? 'Menunggu izin…' : 'Izinkan kamera'}</button>}
          {s.camera === 'on' && <button className="btn btn-solid" onClick={next} disabled={!ready || !s.face}>Lanjut</button>}
        </div>
        <p className="mt-4 min-h-6 text-[15px]" role="status">
          {s.camera === 'denied' && 'Izin kamera ditolak. Buka ikon kamera di address bar, izinkan, lalu muat ulang halaman.'}
          {s.camera === 'error' && `Kamera tidak bisa dibuka: ${s.cameraError ?? ''}`}
          {s.camera === 'on' && s.model === 'loading' && <ModelLoading s={s} />}
          {s.model === 'error' && `Model gagal dimuat: ${s.cameraError ?? ''}`}
          {ready && (s.face ? 'Wajah terlihat.' : 'Belum ada wajah. Geser kamera atau duduk di depannya.')}
        </p>

      </div>
      {s.camera === 'on' && <Preview width={360} />}
    </section>
  );
}

function NotifyStep({ next }: { next: () => void }) {
  const [perm, setPerm] = useState<NotifyPermission>(notifyPermission());
  const [sent, setSent] = useState(false);
  return (
    <section className="max-w-lg">
      <h1 className="word word-fluid text-7xl">Notifikasi</h1>
      <p className="mt-6 text-lg leading-relaxed">Pengingat dikirim sebagai notifikasi, jadi tetap sampai saat kamu sedang di aplikasi lain.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        {perm === 'default' && <button className="btn btn-solid" onClick={async () => setPerm(await askNotify())}>Izinkan notifikasi</button>}
        {perm === 'granted' && <button className="btn" onClick={async () => setSent(await notify('Tes dari Jejeg', 'Pengingat akan muncul seperti ini.', 'jejeg-test'))}>Kirim tes</button>}
        <button className={`btn ${perm === 'default' ? '' : 'btn-solid'}`} onClick={next}>{perm === 'granted' ? 'Lanjut' : 'Lewati'}</button>
      </div>
      <p className="mt-4 min-h-6 text-[15px]" role="status">
        {perm === 'denied' && 'Notifikasi diblokir. Jejeg tetap jalan; ikon dan judul tab tetap menunjukkan postur.'}
        {perm === 'unsupported' && 'Browser ini tidak mendukung notifikasi.'}
        {sent && 'Terkirim. Kalau tidak muncul, cek mode Jangan Ganggu di sistem operasimu.'}
      </p>
    </section>
  );
}

function ZeroStep() {
  const s = useEngine();
  const [phase, setPhase] = useState<'idle' | 'count' | 'run' | 'done' | 'fail'>('idle');
  const [count, setCount] = useState(3);
  const [p, setP] = useState(0);
  const [warn, setWarn] = useState<string[]>([]);
  useEffect(() => { if (s.camera === 'off') engine.startCamera(); }, [s.camera]);
  const run = async () => {
    unlockAudio();
    setWarn([]); setP(0); setPhase('count');
    for (let i = 3; i > 0; i--) { setCount(i); await new Promise((r) => setTimeout(r, 1000)); }
    setPhase('run');
    const r = await engine.calibrate(5000, setP);
    if ('error' in r) { setPhase('fail'); return; }
    setWarn(r.warnings); setPhase('done');
  };
  const ticks = 50;
  return (
    <section className="grid items-start gap-10 md:grid-cols-[1fr_auto]">
      <div className="max-w-md">
        <h1 className="word word-fluid text-7xl">Kalibrasi</h1>
        <p className="mt-6 text-lg leading-relaxed">Duduk tegak, lihat layar, dan berkedip seperti biasa. Jejeg merekam posisi ini selama lima detik. <b>Posisi kamu akan digunakan sebagai patokan</b>.</p>
        <p className="mt-3 text-ink-2 text-sm">Jangan bergerak selama perekaman.</p>
        <p className="mt-3 text-ink-2 text-sm">Jika nanti posisi kamera atau kursi dipindah, jalankan kalibrasi ulang.</p>
        <p className="word mt-6 h-16 text-6xl" aria-live="assertive">{phase === 'count' ? count : phase === 'run' ? 'Tahan' : ''}</p>
        <div className="flex h-8 items-end gap-[3px]" aria-hidden="true">
          {Array.from({ length: ticks }, (_, i) => (
            <span key={i} className="w-[3px]" style={{ height: i % 10 === 0 ? 30 : i % 5 === 0 ? 22 : 14, background: i / ticks < p ? 'var(--ink)' : 'var(--rule)' }} />
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          {phase !== 'done' && <button className="btn btn-solid" onClick={run} disabled={phase === 'run' || phase === 'count' || s.model !== 'ready' || !s.face}>{phase === 'fail' ? 'Coba lagi' : 'Mulai kalibrasi'}</button>}
          {phase === 'done' && <>
            <button className="btn btn-go" onClick={async () => { await engine.startMonitoring(); navigate('/app'); }}>Mulai memantau</button>
            <button className="btn" onClick={run}>Ulangi</button>
          </>}
        </div>
        <div className="mt-4 min-h-6 space-y-2 text-[15px]" role="status">
          {s.model !== 'ready' && <p>Menunggu kamera dan model…</p>}
          {s.model === 'ready' && !s.face && phase === 'idle' && <p>Wajah belum terlihat.</p>}
          {phase === 'fail' && <p>Wajahmu kurang sering terlihat selama lima detik itu. Coba lagi dengan wajah menghadap layar.</p>}
          {phase === 'done' && <p>Kalibrasi tersimpan.</p>}
          {warn.includes('noshoulders') && <p>Bahumu tidak terlihat jelas, jadi Jejeg hanya membaca wajah. Badan yang condong ke samping tidak akan terdeteksi. Mundurkan kamera atau arahkan sedikit ke bawah sampai bahu masuk frame, lalu kalibrasi ulang.</p>}
          {warn.includes('side') && <p>Kamera terlalu di samping, kedip mungkin tidak terbaca. Postur tetap terpantau.</p>}
          {warn.includes('low') && <p>Wajahmu ada di bagian bawah frame. Arahkan kamera sedikit ke atas, supaya saat menunduk kepalamu tidak langsung keluar frame.</p>}
          {warn.includes('moving') && <p>Kamu bergerak cukup banyak saat kalibrasi. Hasilnya tetap dipakai, tapi lebih akurat kalau diulang sambil diam.</p>}
          {warn.includes('eyes') && <p>Mata terbaca agak tertutup (pantulan kacamata atau cahaya). Hitungan kedip bisa meleset.</p>}
        </div>
      </div>
      {s.camera === 'on' && <Preview width={300} />}
    </section>
  );
}
