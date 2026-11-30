/** "1 j 05 m" / "12 m" */
export const fmtDur = (sec: number) => {
  const m = Math.floor(sec / 60), h = Math.floor(m / 60);
  return h ? `${h} j ${String(m % 60).padStart(2, '0')} m` : `${m} m`;
};
/** "4:07" */
export const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
