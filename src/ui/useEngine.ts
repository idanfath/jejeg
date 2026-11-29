import { useSyncExternalStore } from 'react';
import { engine } from '../engine/engine';

export const useEngine = () => useSyncExternalStore(engine.subscribe, engine.getSnapshot);

export function supportCheck(): { ok: true } | { ok: false; reason: 'browser' | 'mobile' | 'camera' } {
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|Mobi/i.test(ua)) return { ok: false, reason: 'mobile' };
  const brands: { brand: string }[] = (navigator as any).userAgentData?.brands ?? [];
  const chromium = brands.some((b) => /Chrom|Edge/.test(b.brand)) || (/Chrome\//.test(ua) && !/Firefox|OPR/.test(ua));
  if (!chromium || !('MediaStreamTrackProcessor' in globalThis)) return { ok: false, reason: 'browser' };
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: 'camera' };
  return { ok: true };
}

export const fmtDur = (sec: number) => {
  const m = Math.floor(sec / 60), h = Math.floor(m / 60);
  return h ? `${h} j ${String(m % 60).padStart(2, '0')} m` : `${m} m`;
};
export const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
