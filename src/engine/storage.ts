import { DEFAULT_SETTINGS, type Baseline, type Settings } from './types';

const P = 'jejeg.';
export function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(P + key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
export function save(key: string, value: unknown) {
  try { localStorage.setItem(P + key, JSON.stringify(value)); } catch { /* storage full or blocked: keep running */ }
}
export function wipeAll() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(P)) localStorage.removeItem(k); } catch { /* ignore */ }
}
export function keys(prefix: string): string[] {
  try { return Object.keys(localStorage).filter((k) => k.startsWith(P + prefix)).map((k) => k.slice(P.length)); } catch { return []; }
}
export function remove(key: string) { try { localStorage.removeItem(P + key); } catch { /* ignore */ } }

export const loadSettings = (): Settings => {
  const s = { ...DEFAULT_SETTINGS, ...load<Partial<Settings>>('settings', {}) };
  if (typeof (s.sound as unknown) === 'boolean') s.sound = (s.sound as unknown) ? 'voice' : 'off'; // settings from before v0.2
  return s;
};
export const saveSettings = (s: Settings) => save('settings', s);
export const loadBaseline = () => load<Baseline | null>('baseline', null);
export const saveBaseline = (b: Baseline | null) => (b ? save('baseline', b) : remove('baseline'));
