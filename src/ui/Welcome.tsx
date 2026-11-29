import { useCallback, useEffect, useRef } from 'react';
import { navigate } from '../router';
import { Level, type LevelTarget } from './Level';

/** Before any camera permission: the level follows the mouse, so the idea is clear in one glance. */
export function Welcome() {
  const t = useRef<LevelTarget>({ x: 0, y: 0, on: true, out: false });
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const x = (e.clientX / innerWidth - 0.5) * 3.2, y = (e.clientY / innerHeight - 0.5) * 3.2;
      t.current = { x, y, on: true, out: Math.hypot(x, y) > 1 };
    };
    addEventListener('pointermove', move);
    return () => removeEventListener('pointermove', move);
  }, []);
  const target = useCallback(() => t.current, []);
  const out = () => t.current.out;

  return (
    <main className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-6 sm:px-10 md:grid-cols-[1.1fr_1fr] md:pt-16">
      <div>
        <p className="mb-6 text-sm text-ink-2">jejeg (Jawa): tegak lurus, pas di waterpass.</p>
        <h1 className="word pb-[0.12em] text-[clamp(4.5rem,13vw,10rem)]">Duduk<br />jejeg.</h1>
        <p className="mt-8 max-w-md text-lg leading-relaxed">
          Jejeg memakai webcam untuk melihat posisi kepala dan seberapa sering kamu berkedip. Kalau punggung mulai turun,
          gelembungnya bergeser dan kamu dapat pengingat.
        </p>
        <ul className="mt-6 max-w-md space-y-1 text-[15px] text-ink-2">
          <li>Semua dihitung di browser ini. Tidak ada video atau data yang diunggah.</li>
          <li>Tetap jalan saat tab disembunyikan.</li>
          <li>Tanpa akun.</li>
        </ul>
        <div className="mt-10 flex flex-wrap items-center gap-4">
          <button className="btn btn-solid text-lg" onClick={() => navigate('/setup')}>Nyalakan kamera</button>
          <span className="text-sm text-ink-2">Gerakkan mouse. Begitu rasanya.</span>
        </div>
      </div>
      <div className="justify-self-center md:-mt-16 md:translate-x-6">
        <Level target={target} size={440} label="Waterpass contoh yang mengikuti gerakan mouse" />
        <DemoCaption out={out} />
      </div>
    </main>
  );
}

function DemoCaption({ out }: { out: () => boolean }) {
  const el = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const iv = setInterval(() => { if (el.current) el.current.textContent = out() ? 'Gelembung keluar lingkaran: saatnya tegak lagi.' : 'Gelembung di tengah: kepala di posisi tegakmu.'; }, 150);
    return () => clearInterval(iv);
  }, [out]);
  return <p ref={el} className="mt-4 text-center text-sm text-ink-2" aria-live="off">Gelembung di tengah: kepala di posisi tegakmu.</p>;
}
