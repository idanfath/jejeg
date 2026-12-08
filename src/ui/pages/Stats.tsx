import type { JSX } from 'react';
import { lastDays, loadRemote, type DayStats } from '../../engine/logic/stats';
import { sumDays } from '../../sync/rows';
import { fmtDur } from '../format';
import { useEngine } from '../useEngine';
import { useSync } from '../useSync';

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

/** Summary as a measuring tape: one graduation per minute, slouching printed in tape red. */
export function Stats() {
  const s = useEngine();
  useSync(); // re-render when a pull brings in other devices' totals
  const remote = loadRemote(s.today.date);
  const today = sumDays(s.today, remote); // the tape (per-minute timeline) stays this device's only
  const others = !!remote && Object.keys(remote).length > 0;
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
          {others && <p className="mt-2 text-sm text-ink-2">Angka di atas termasuk perangkat lain di akunmu. Pita hanya dari perangkat ini.</p>}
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

/**
 * Today as a measuring tape. The scale fits the monitored span (rounded to quarter hours, at least an hour),
 * and below it runs one even track: ink = upright, red = slouching or leaning, faint = away from the screen.
 */
function Tape({ day }: { day: DayStats }) {
  const tl = day.tl;
  let first = tl.search(/[^.]/), last = tl.length - 1;
  while (last > 0 && tl[last] === '.') last--;
  first = Math.floor(first / 15) * 15;
  last = Math.ceil((last + 1) / 15) * 15;
  if (last - first < 30) last = Math.min(1440, first + 30);
  const span = last - first;
  const W = 1000, H = 104, TRACK_Y = 62, TRACK_H = 22;
  const x = (m: number) => ((m - first) / span) * W;
  const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}.${String(m % 60).padStart(2, '0')}`;

  const minorStep = span <= 120 ? 1 : span <= 360 ? 5 : 15;
  const labelStep = span <= 180 ? 15 : span <= 480 ? 60 : 120;
  const marks: JSX.Element[] = [];
  for (let m = first; m <= last; m += minorStep) {
    const big = m % labelStep === 0, mid = m % 15 === 0 || m % 5 === 0 && minorStep === 1;
    const h = big ? 22 : m % 15 === 0 ? 15 : mid ? 10 : 6;
    marks.push(<line key={m} x1={x(m)} x2={x(m)} y1={0} y2={h} stroke="#1C1B19" strokeWidth={big ? 2 : 1} />);
    if (big && m < last) marks.push(<text key={'t' + m} x={x(m) + 4} y={40} fontSize="15" fontWeight="700" fill="#1C1B19" style={{ fontStretch: '75%' }}>{hhmm(m)}</text>);
  }

  // merge equal minutes into runs: no seams between bars
  const runs: JSX.Element[] = [];
  for (let m = first; m < last;) {
    const c = tl[m] ?? '.';
    let e = m + 1;
    while (e < last && tl[e] === c) e++;
    if (c !== '.') {
      const fill = c === 's' ? '#D7261E' : '#1C1B19';
      runs.push(<rect key={m} x={x(m)} y={TRACK_Y} width={x(e) - x(m)} height={TRACK_H} fill={fill} opacity={c === 'a' ? 0.18 : 1} />);
    }
    m = e;
  }

  return (
    <figure className="mt-12 max-w-3xl">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" className="block bg-tape"
        aria-label={`Pita hari ini, ${hhmm(first)} sampai ${hhmm(last)}: hitam tegak, merah bungkuk atau miring, samar tidak di depan layar`}>
        {marks}
        <line x1={0} x2={W} y1={TRACK_Y + TRACK_H + 0.5} y2={TRACK_Y + TRACK_H + 0.5} stroke="#1C1B19" strokeOpacity="0.25" />
        {runs}
      </svg>
      <figcaption className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-2">
        <span><Swatch c="#1C1B19" />Tegak</span>
        <span><Swatch c="#D7261E" />Bungkuk atau miring</span>
        <span><Swatch c="#1C1B19" o={0.18} />Tidak di depan layar</span>
      </figcaption>
    </figure>
  );
}
// legend chips are drawn on tape yellow, exactly like the track, so they read the same in dark mode
const Swatch = ({ c, o = 1 }: { c: string; o?: number }) => (
  <span className="mr-2 inline-block bg-tape p-[2px] align-[-2px]"><span className="block h-2 w-3" style={{ background: c, opacity: o }} /></span>
);
