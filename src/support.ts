/**
 * Jejeg needs a webcam API and MediaStreamTrackProcessor to stream frames into the detection worker.
 * Chromium has it on the main thread; Safari (and every iOS browser, all WebKit) only inside workers, where
 * the detector creates it from the transferred track. Firefox has neither.
 */
export function supportCheck(): { ok: true } | { ok: false; reason: 'browser' | 'camera' | 'insecure' } {
  // Browsers only expose the camera on https or localhost; a LAN address like http://192.168.x.x has none.
  if (!window.isSecureContext) return { ok: false, reason: 'insecure' };
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: 'camera' };
  const ua = navigator.userAgent;
  const webkit = /AppleWebKit/.test(ua) && !/Chrome\/|Chromium\//.test(ua);
  if (!('MediaStreamTrackProcessor' in globalThis) && !webkit) return { ok: false, reason: 'browser' };
  return { ok: true };
}
