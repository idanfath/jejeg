import { useEffect, useRef } from 'react';
import { sync } from '../../sync/controller';
import { useSync } from '../useSync';

/** First sign-in on a device that already has history: upload it to the account or keep it here. Asked once per device and account. */
export function MergeDialog() {
  const a = useSync();
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => { if (a.askMerge) sheet.current?.focus(); }, [a.askMerge]);
  if (!a.askMerge) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="merge-title">
      <div className="absolute inset-0 bg-[#1C1B1966]" />
      <div ref={sheet} tabIndex={-1}
        className="relative w-full max-w-md border-t-2 border-ink bg-bg px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 outline-none sm:border-2">
        <h2 id="merge-title" className="text-xl font-semibold">Gabungkan riwayat di perangkat ini ke akunmu?</h2>
        <p className="mt-3 text-[15px] leading-relaxed">
          Total harian 30 hari terakhir di browser ini dikirim ke akunmu, jadi ikut terhitung di perangkat lain.
          Kalau tidak, hanya catatan mulai sekarang yang dikirim.
        </p>
        <p className="mt-2 text-sm text-ink-2">Tanpa video, tanpa pita per menit. Riwayat di browser ini tetap ada apa pun pilihanmu.</p>
        <div className="mt-5 flex gap-3">
          <button className="btn btn-solid" onClick={() => sync.answerMerge(true)}>Ya, gabungkan</button>
          <button className="btn" onClick={() => sync.answerMerge(false)}>Tidak</button>
        </div>
      </div>
    </div>
  );
}
