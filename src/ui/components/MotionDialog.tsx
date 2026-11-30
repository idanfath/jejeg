import { useCallback, useEffect, useRef } from 'react';
import { engine } from '../../engine/engine';
import { navigate } from '../../router';
import { useEngine } from '../useEngine';
import { Level } from './Level';

/**
 * Shown while monitoring is paused because the phone/tablet moved. The level here is the device itself:
 * the bubble follows its tilt against the calibrated one, so the way back is to bring the bubble home.
 */
export function MotionDialog() {
  const s = useEngine();
  const m = s.motion;
  const target = useCallback(() => engine.motionBubble(), []);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => { if (m) sheet.current?.focus(); }, [!!m]);
  if (!m) return null;

  const intro = !s.settings.motionIntroSeen;
  const hasTilt = !!s.baseline?.grav && s.motionPerm === 'granted';
  const word = m.phase === 'moving' ? 'Goyang.' : m.phase === 'ok' ? 'Pas.' : m.rotated ? 'Diputar.' : 'Bergeser.';
  const text =
    m.phase === 'moving' ? 'HP bergerak, jadi Jejeg berhenti dulu supaya posturmu tidak salah terbaca. Taruh lagi di tempatnya dan biarkan diam.'
    : m.phase === 'ok' ? 'HP sudah kembali ke posisi kalibrasi.'
    : m.rotated ? 'Layar sekarang menghadap ke arah lain dari saat kalibrasi. Putar kembali, atau kalibrasi ulang kalau memang mau pakai posisi ini.'
    : hasTilt ? 'HP diam, tapi tidak di posisi kalibrasi. Bawa gelembung kembali ke lingkaran, atau kalibrasi ulang di posisi baru.'
    : 'Posisi HP berubah dari saat kalibrasi. Kembalikan, atau kalibrasi ulang di posisi baru.';

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="motion-word">
      <div className="absolute inset-0 bg-[#1C1B1966]" />
      <div ref={sheet} tabIndex={-1}
        className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto border-t-2 border-ink bg-bg px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 outline-none sm:border-2">
        {/* measuring-tape edge: this is about where the device sits */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-2 bg-tape"
          style={{ backgroundImage: 'repeating-linear-gradient(90deg, #1C1B19 0 2px, transparent 2px 12px)', backgroundSize: '100% 50%', backgroundRepeat: 'no-repeat' }} />

        {intro && (
          <div className="relative mt-4 border-2 border-ink bg-bg-2 p-4 pt-5">
            <span className="absolute -top-3 left-3 -rotate-2 bg-tape px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-[#1C1B19]">Baru</span>
            <p className="text-[15px] leading-relaxed">
              Patokan postur hanya berlaku untuk posisi kamera saat kalibrasi. Jadi kalau HP bergerak, Jejeg berhenti sendiri,
              lalu lanjut lagi begitu HP kembali ke tempatnya.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn btn-solid" onClick={() => engine.motionIntro(true)}>Oke</button>
              <button className="btn" onClick={() => engine.motionIntro(false)}>Matikan fitur ini</button>
            </div>
            <p className="mt-2 text-sm text-ink-2">Bisa diubah kapan saja di Setelan.</p>
          </div>
        )}

        <div className="mt-5 flex items-end justify-between gap-4">
          <h2 id="motion-word" className={`word text-6xl ${m.phase === 'ok' ? 'word-fluid' : ''}`} aria-live="polite">{word}</h2>
          <span className="pb-1 text-sm text-ink-2">Jeda</span>
        </div>
        <p className="mt-3 text-[15px] leading-relaxed">{text}</p>

        {hasTilt && (
          <div className="mt-4 flex flex-col items-center">
            <Level target={target} size={220} active={m.phase !== 'moving'} label="Waterpass kemiringan HP dibanding saat kalibrasi" />
            <p className="mt-1 text-center text-sm text-ink-2">
              {m.phase === 'moving' ? 'Menunggu HP diam…' : m.phase === 'ok' ? 'Gelembung di tengah.' : 'Gelembung di dalam lingkaran = posisi kalibrasi.'}
            </p>
          </div>
        )}

        {m.phase === 'shifted' && (
          <div className="mt-5 flex flex-wrap gap-3">
            <button className="btn btn-solid" onClick={() => { engine.motionResume(); navigate('/setup?step=zero'); }}>Kalibrasi ulang</button>
            <button className="btn" onClick={() => engine.motionResume(true)}>{m.rotated ? 'Tidak, lanjutkan' : 'Lanjut saja'}</button>
          </div>
        )}
        {m.phase === 'moving' && <p className="mt-4 text-sm text-ink-2">Pemantauan lanjut sendiri kalau HP kembali ke posisi semula.</p>}
      </div>
    </div>
  );
}
