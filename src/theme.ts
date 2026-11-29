import type { Settings } from './engine/types';

/** 'auto' leaves the choice to prefers-color-scheme (see styles.css); light/dark force it. */
export function applyTheme(t: Settings['theme']) {
  const el = document.documentElement;
  if (t === 'auto') delete el.dataset.theme; else el.dataset.theme = t;
}
