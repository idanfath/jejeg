import { useSyncExternalStore } from 'react';

export type Route = '/' | '/setup' | '/app' | '/stats' | '/privacy';
const subscribe = (fn: () => void) => { addEventListener('popstate', fn); return () => removeEventListener('popstate', fn); };
const get = () => location.pathname;

export function useRoute(): string { return useSyncExternalStore(subscribe, get); }
export function navigate(to: Route | `${Route}?${string}`, replace = false) {
  if (location.pathname + location.search === to) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', to);
  dispatchEvent(new PopStateEvent('popstate'));
}
