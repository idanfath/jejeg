/** Jejeg needs desktop Chromium: MediaStreamTrackProcessor (frames into the worker) and a webcam API. */
export function supportCheck(): { ok: true } | { ok: false; reason: 'browser' | 'mobile' | 'camera' } {
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|Mobi/i.test(ua)) return { ok: false, reason: 'mobile' };
  const brands: { brand: string }[] = (navigator as any).userAgentData?.brands ?? [];
  const chromium = brands.some((b) => /Chrom|Edge/.test(b.brand)) || (/Chrome\//.test(ua) && !/Firefox|OPR/.test(ua));
  if (!chromium || !('MediaStreamTrackProcessor' in globalThis)) return { ok: false, reason: 'browser' };
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: 'camera' };
  return { ok: true };
}
