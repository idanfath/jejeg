import { useEffect, useState } from 'react';
import { ModelLoading } from '../components/ModelLoading';
import { unlockAudio } from '../../engine/platform/audio';
import { engine } from '../../engine/engine';
import { askNotify, notify, notifyPermission, type NotifyPermission } from '../../engine/platform/notify';
import { isMobile, notifyNeedsInstall } from '../../engine/platform/device';
import { navigate } from '../../router';
import { Preview } from '../components/Preview';
import { useEngine } from '../useEngine';

const STEPS = ['Kamera', 'Notifikasi', 'Kalibrasi'];

export function Setup() {
  const s = useEngine();
  useEffect(() => { engine.holdMotion(true); return () => { engine.holdMotion(false); engine.releaseIfIdle(); }; }, []);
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
        <p className="mt-6 text-lg leading-relaxed">Jejeg perlu kamera untuk melihat posisi kepalamu.</p>
        {isMobile && <p className="mt-3 text-sm">Sandarkan HP atau tablet di stand, jangan dipegang. Tiap kali kamera bergeser, patokan posturmu ikut bergeser.</p>}
        <p className="mt-3 text-ink-2 text-sm">Kamera tidak harus tepat di depan. Di samping juga bisa, selama wajah terlihat.</p>
        <p className="mt-3 text-ink-2 text-sm">Jika wajah tidak terlihat jelas, deteksi kedipan mungkin tidak akurat.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          {s.camera !== 'on' && <button className="btn btn-solid" onClick={() => { unlockAudio(); engine.startCamera(); }} disabled={s.camera === 'starting'}>{s.camera === 'starting' ? 'Menunggu izin…' : 'Izinkan kamera'}</button>}
          {s.camera === 'on' && <button className="btn btn-solid" onClick={next} disabled={!ready || !s.face}>Lanjut</button>}
        </div>
        <p className="mt-4 min-h-6 text-[15px]" role="status">
          {s.camera === 'denied' && (isMobile ? 'Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu muat ulang halaman.' : 'Izin kamera ditolak. Buka ikon kamera di address bar, izinkan, lalu muat ulang halaman.')}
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
      {notifyNeedsInstall ? <InstallHint /> : null}
      <div className="mt-8 flex flex-wrap gap-3">
        {perm === 'default' && !notifyNeedsInstall && <button className="btn btn-solid" onClick={async () => setPerm(await askNotify())}>Izinkan notifikasi</button>}
        {perm === 'granted' && <button className="btn" onClick={async () => setSent(await notify('Tes dari Jejeg', 'Pengingat akan muncul seperti ini.', 'jejeg-test'))}>Kirim tes</button>}
        <button className={`btn ${perm === 'default' && !notifyNeedsInstall ? '' : 'btn-solid'}`} onClick={next}>{perm === 'granted' ? 'Lanjut' : 'Lewati'}</button>
      </div>
      <p className="mt-4 min-h-6 text-[15px]" role="status">
        {perm === 'denied' && (isMobile ? 'Notifikasi diblokir. Jejeg tetap jalan; suara dan layar tetap menunjukkan postur.' : 'Notifikasi diblokir. Jejeg tetap jalan; ikon dan judul tab tetap menunjukkan postur.')}
        {perm === 'unsupported' && !notifyNeedsInstall && 'Browser ini tidak mendukung notifikasi.'}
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
    engine.armMotion(); // inside the click: iOS asks for the motion sensor here, so its reading is saved with the calibration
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

/** iOS only shows web notifications for a site added to the home screen. */
export function InstallHint({ className = 'mt-6' }: { className?: string }) {
  return (
    <div className={`${className} border-2 border-ink p-4 text-[15px] leading-relaxed`}>
      <p className="font-semibold">Di iPhone dan iPad, notifikasi hanya jalan kalau Jejeg dipasang di Layar Utama.</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-ink-2">
        <li>Tekan tombol <b className="text-ink">Bagikan</b> di browser.</li>
        <li>Pilih <b className="text-ink">Tambah ke Layar Utama</b>.</li>
        <li>Buka Jejeg dari ikon barunya, lalu nyalakan notifikasi di Setelan.</li>
      </ol>
      <p className="mt-2 text-ink-2">Tanpa itu, Jejeg tetap jalan dengan suara.</p>
    </div>
  );
}
