import type { MotionSample, Vec } from '../logic/motion';
import { isIOS } from './device';

export type MotionPermission = 'granted' | 'denied' | 'unknown' | 'unsupported';

type IOSMotion = typeof DeviceMotionEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

export const motionSupported = () => typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
/** iOS asks; Android grants it silently on https. */
export const motionNeedsAsk = () => motionSupported() && typeof (DeviceMotionEvent as IOSMotion).requestPermission === 'function';

/** Must be called inside a click (iOS). Resolves 'granted' straight away where no prompt exists. */
export async function askMotion(): Promise<MotionPermission> {
  if (!motionSupported()) return 'unsupported';
  const req = (DeviceMotionEvent as IOSMotion).requestPermission;
  if (!req) return 'granted';
  try { return (await req.call(DeviceMotionEvent)) === 'granted' ? 'granted' : 'denied'; } catch { return 'denied'; }
}

// iOS reports gravity with the opposite sign to the spec and Android; flip it so the bubble moves the same way.
const sign = isIOS ? -1 : 1;
const vec = (a: DeviceMotionEventAcceleration | null): Vec | null =>
  a && a.x !== null && a.y !== null && a.z !== null ? [a.x * sign, a.y * sign, a.z * sign] : null;

/** Subscribes to device motion; events without a gravity reading (desktop browsers fire empty ones) are dropped. */
export function listenMotion(fn: (s: MotionSample) => void): () => void {
  const on = (e: DeviceMotionEvent) => {
    const g = vec(e.accelerationIncludingGravity);
    if (!g) return;
    const r = e.rotationRate;
    const rot: Vec | null = r && r.alpha !== null && r.beta !== null && r.gamma !== null ? [r.alpha, r.beta, r.gamma] : null;
    fn({ t: performance.now(), g, lin: vec(e.acceleration), rot });
  };
  addEventListener('devicemotion', on);
  return () => removeEventListener('devicemotion', on);
}

/** Screen orientation as laid out, independent of the motion sensor (works with no permission). */
export const screenOrient = (): 'portrait' | 'landscape' => (matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape');
