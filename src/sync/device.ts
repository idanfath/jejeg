import type { DeviceId, GetDeviceId } from './types';

const isValidId = (v: unknown): v is DeviceId =>
  typeof v === 'string' && v.length >= 8 && v.length <= 64;

function generateId(): DeviceId {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const getDeviceId: GetDeviceId = (store) => {
  const existing = store.load<unknown>('device', null);
  if (isValidId(existing)) return existing;
  const id = generateId();
  store.save('device', id);
  return id;
};
