/**
 * Keeps the screen on while monitoring. A phone that locks itself suspends the page and the camera with it.
 * The browser drops the lock whenever the page is hidden, so `keepAwake(true)` is re-called on every tick
 * and re-requests it once the page is visible again.
 */
let want = false;
let lock: WakeLockSentinel | null = null;
let pending = false;
let onChange: (held: boolean) => void = () => {};

export const wakeLockSupported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;
export function onWakeLock(fn: (held: boolean) => void) { onChange = fn; }

export function keepAwake(on: boolean) {
  want = on;
  if (!wakeLockSupported()) return;
  if (!on) { lock?.release().catch(() => {}); lock = null; onChange(false); return; }
  if (lock || pending || document.visibilityState !== 'visible') return;
  pending = true;
  navigator.wakeLock.request('screen').then((l) => {
    pending = false;
    if (!want) { l.release().catch(() => {}); return; }
    lock = l; onChange(true);
    l.addEventListener('release', () => { if (lock === l) { lock = null; onChange(false); } });
  }, () => { pending = false; onChange(false); });
}
