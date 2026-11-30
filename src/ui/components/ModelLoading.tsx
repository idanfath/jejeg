import { useEffect, useState } from 'react';
import { FIRST_LOAD_BYTES } from '../../engine/detect/assets';
import type { Snapshot } from '../../engine/engine';

const SHOW_AFTER_MS = 5000;
const mb = (b: number) => (b / 1e6).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * "Memuat model wajah…". After 5 s still loading (a first visit, the model isn't cached yet) it shows how much
 * is downloaded, the speed, and roughly how long is left. Cached loads finish before then and never show it.
 */
export function ModelLoading({ s }: { s: Snapshot }) {
  const d = s.download;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!d) { setLate(false); return; }
    const t = setTimeout(() => setLate(true), Math.max(0, d.since + SHOW_AFTER_MS - Date.now()));
    return () => clearTimeout(t);
  }, [d?.since]);
  if (!d || !late) return <>Memuat model wajah…</>;

  // content-length can be missing or compressed; never let the bar run past 100%
  const total = Math.max(d.total, FIRST_LOAD_BYTES, d.loaded);
  const p = Math.min(1, d.loaded / total);
  if (p > 0.995 || (d.loaded > 0 && d.bps < 1)) return <>Menyiapkan model wajah…</>;
  const left = d.bps > 1000 ? Math.ceil((total - d.loaded) / d.bps) : null;
  return (
    <span className="block max-w-sm">
      <span className="block">Mengunduh model wajah, hanya pertama kali.</span>
      <span className="mt-2 block h-1.5 w-full bg-bg-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} aria-label="Unduhan model">
        <span className="block h-full bg-ink transition-[width] duration-300" style={{ width: `${p * 100}%` }} />
      </span>
      <span className="mt-1.5 flex justify-between text-sm text-ink-2 tabular-nums">
        <span>{mb(d.loaded)} / {mb(total)} MB</span>
        <span>{d.bps > 0 ? `${mb(d.bps)} MB/dtk` : ''}{left !== null ? ` · ${left < 60 ? `${left} detik` : `${Math.ceil(left / 60)} menit`} lagi` : ''}</span>
      </span>
    </span>
  );
}
