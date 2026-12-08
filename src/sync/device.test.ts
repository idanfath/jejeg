import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDeviceId } from './device';
import type { KV } from './types';

function makeKV(initial: Record<string, unknown> = {}): KV & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>(Object.entries(initial));
  return {
    map,
    load<T>(key: string, fallback: T): T {
      return map.has(key) ? (map.get(key) as T) : fallback;
    },
    save(key: string, value: unknown) {
      map.set(key, value);
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('getDeviceId', () => {
  it('creates an id of length 8..64 once and reuses it on subsequent calls', () => {
    const kv = makeKV();
    const first = getDeviceId(kv);
    const second = getDeviceId(kv);

    expect(first).toBe(second);
    expect(typeof first).toBe('string');
    expect(first.length).toBeGreaterThanOrEqual(8);
    expect(first.length).toBeLessThanOrEqual(64);
    expect(kv.map.get('device')).toBe(first);
  });

  it('reuses a valid stored device id without overwriting it', () => {
    const kv = makeKV({ device: 'existing-device-id' });
    const saveSpy = vi.spyOn(kv, 'save');

    expect(getDeviceId(kv)).toBe('existing-device-id');
    expect(saveSpy).not.toHaveBeenCalled();
  });

  it('replaces invalid stored values (non-string, too short, too long)', () => {
    for (const bad of [null, 12345678, { id: 'abc' }, '', 'short77', 'x'.repeat(65)]) {
      const kv = makeKV({ device: bad });
      const id = getDeviceId(kv);

      expect(id).not.toBe(bad);
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThanOrEqual(8);
      expect(id.length).toBeLessThanOrEqual(64);
      expect(kv.map.get('device')).toBe(id);
    }
  });

  it('falls back to 32 hex chars from getRandomValues when randomUUID is unavailable', () => {
    const orig = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      const kv = makeKV();
      const id = getDeviceId(kv);
      expect(id).toMatch(/^[0-9a-f]{32}$/);
      expect(kv.map.get('device')).toBe(id);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: orig, configurable: true });
    }
  });
});
