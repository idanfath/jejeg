/**
 * Debug: ?allowMobile=true skips the phone and browser blocks, to try Jejeg on a real device (propped up, screen on).
 * Remembered for the tab, so a reload keeps it; ?allowMobile=false turns it off.
 */
function allowMobile() {
  const q = new URLSearchParams(location.search).get('allowMobile');
  try {
    if (q !== null) sessionStorage.setItem('jejeg.allowMobile', q);
    return sessionStorage.getItem('jejeg.allowMobile') === 'true';
  } catch { return q === 'true'; }
}

/** Jejeg needs desktop Chromium: MediaStreamTrackProcessor (frames into the worker) and a webcam API. */
export function supportCheck(): { ok: true } | { ok: false; reason: 'browser' | 'mobile' | 'camera' } {
  if (allowMobile()) return !navigator.mediaDevices?.getUserMedia ? { ok: false, reason: 'camera' } : { ok: true };
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|Mobi/i.test(ua)) return { ok: false, reason: 'mobile' };
  const brands: { brand: string }[] = (navigator as any).userAgentData?.brands ?? [];
  const chromium = brands.some((b) => /Chrom|Edge/.test(b.brand)) || (/Chrome\//.test(ua) && !/Firefox|OPR/.test(ua));
  if (!chromium || !('MediaStreamTrackProcessor' in globalThis)) return { ok: false, reason: 'browser' };
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: 'camera' };
  return { ok: true };
}
