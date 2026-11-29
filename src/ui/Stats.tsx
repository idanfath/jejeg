import type { JSX } from 'react';
import { lastDays, type DayStats } from '../engine/stats';
import { fmtDur, useEngine } from './useEngine';

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

/** Summary as a measuring tape: one graduation per minute, slouching printed in tape red. */
export function Stats() {
  const s = useEngine();
  const today = s.today;
  const week = lastDays(7).map((d) => (d.date === today.date ? today : d));
  const total = today.upSec + today.outSec;
  const blinkAvg = today.blinkValidSec > 120 ? (today.blinks / today.blinkValidSec) * 60 : null;

  return (
    <main className="max-w-6xl px-4 pb-16 pt-2 sm:px-10">
      <h1 className="word text-7xl">Hari ini</h1>
      {total < 60 ? (
        <p className="mt-6 text-lg">Belum ada catatan hari ini. Mulai memantau, nanti pitanya terisi per menit.</p>
      ) : (
        <>
          <dl className="mt-8 grid max-w-3xl grid-cols-2 gap-6 sm:grid-cols-4">
            <Num label="Tegak" value={`${Math.round((today.upSec / total) * 100)}%`} note={fmtDur(today.upSec)} />
            <Num label="Bungkuk atau miring" value={fmtDur(today.outSec)} red={today.outSec > 0} />
            <Num label="Kedip rata-rata" value={blinkAvg === null ? '—' : `${Math.round(blinkAvg)}/m`} />
            <Num label="Pengingat 20-20-20" value={String(today.breaks)} />
          </dl>
          <Tape day={today} />
        </>
      )}

      <h2 className="mt-16 text-xl font-semibold">Tujuh hari</h2>
      <ul className="mt-4 max-w-3xl">
        {week.map((d) => {
          const t = d.upSec + d.outSec;
          const pct = t > 60 ? Math.round((d.upSec / t) * 100) : null;
          const dt = new Date(d.date + 'T00:00');
          return (
            <li key={d.date} className="grid grid-cols-[4.5rem_1fr_4rem] items-center gap-4 border-b border-rule py-2">
              <span className="text-[15px]">{DAY_NAMES[dt.getDay()]} {dt.getDate()}</span>
              <span className="relative h-3 bg-bg-2" aria-hidden="true">
                {pct !== null && <>
                  <span className="absolute inset-y-0 left-0 bg-tape" style={{ width: `${pct}%` }} />
                  <span className="absolute inset-y-0 bg-red" style={{ left: `${pct}%`, right: 0 }} />
                </>}
              </span>
              <span className="narrow text-right text-lg font-bold">{pct === null ? '—' : `${pct}%`}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-10 max-w-lg text-sm text-ink-2">Semua catatan ini hanya ada di browser ini. Hapus kapan saja dari Setelan.</p>
    </main>
  );
}

function Num({ label, value, note, red }: { label: string; value: string; note?: string; red?: boolean }) {
  return (
    <div className="border-t-2 border-ink pt-3">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className={`narrow mt-1 text-4xl font-bold ${red ? 'text-red' : ''}`}>{value}</dd>
      {note && <dd className="text-sm text-ink-2">{note}</dd>}
    </div>
  );
}

function Tape({ day }: { day: DayStats }) {
  let first = day.tl.search(/[^.]/), last = day.tl.length - 1;
  while (last > 0 && day.tl[last] === '.') last--;
  first = Math.floor(first / 60) * 60;
  last = Math.min(1439, Math.ceil((last + 1) / 60) * 60 - 1);
  const mins = last - first + 1;
  const W = Math.max(720, mins * 3), H = 96;
  const x = (m: number) => ((m - first) / mins) * W;
  const marks: JSX.Element[] = [];
  for (let m = first; m <= last + 1; m += 5) {
    const hour = m % 60 === 0, half = m % 30 === 0;
    marks.push(<line key={m} x1={x(m)} x2={x(m)} y1={0} y2={hour ? 30 : half ? 20 : 11} stroke="#1C1B19" strokeWidth={hour ? 2 : 1} />);
    if (hour && m <= last) marks.push(<text key={'t' + m} x={x(m) + 4} y={44} fontSize="17" fontWeight="700" fill="#1C1B19" style={{ fontStretch: '75%' }}>{String(m / 60).padStart(2, '0')}</text>);
  }
  const runs: JSX.Element[] = [];
  for (let m = first; m <= last; m++) {
    const c = day.tl[m];
    if (c === 's') runs.push(<rect key={m} x={x(m)} y={56} width={W / mins + 0.4} height={28} fill="#D7261E" />);
    else if (c === 'u') runs.push(<rect key={m} x={x(m)} y={74} width={W / mins + 0.4} height={10} fill="#1C1B19" opacity="0.8" />);
    else if (c === 'a') runs.push(<rect key={m} x={x(m)} y={80} width={W / mins + 0.4} height={4} fill="#1C1B19" opacity="0.35" />);
  }
  return (
    <figure className="mt-12">
      <div className="overflow-x-auto">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Pita hari ini: merah = bungkuk atau miring, hitam = tegak, tipis = tidak di depan layar" className="block bg-tape">
          {marks}{runs}
        </svg>
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-2">
        <span><Swatch c="#D7261E" h={12} />bungkuk atau miring</span>
        <span><Swatch c="#1C1B19" h={6} />tegak</span>
        <span><Swatch c="#1C1B1966" h={3} />tidak di depan layar</span>
      </figcaption>
    </figure>
  );
}
const Swatch = ({ c, h }: { c: string; h: number }) => <span className="mr-2 inline-block w-4 align-middle" style={{ height: h, background: c, outline: '1px solid #F2B705' }} />;
