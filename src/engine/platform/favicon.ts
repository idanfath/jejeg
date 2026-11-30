// The tab icon is a tiny level: posture is visible in the tab strip even when the tab is in the background.
import type { PostureState } from '../types';

let link: HTMLLinkElement | null = null;
let last = '';

export function drawFavicon(state: PostureState | 'off' | 'paused', x = 0, y = 0) {
  const key = `${state}:${Math.round(x * 4)}:${Math.round(y * 4)}`;
  if (key === last) return;
  last = key;
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2);
  g.fillStyle = state === 'off' || state === 'paused' ? (dark ? '#5a6068' : '#b9bdc0') : '#CFE33B';
  g.fill();
  g.lineWidth = 4; g.strokeStyle = dark ? '#D9DCDE' : '#1C1B19'; g.stroke();
  g.beginPath(); g.arc(32, 32, 12, 0, Math.PI * 2); g.lineWidth = 3; g.stroke();
  if (state !== 'off' && state !== 'paused' && state !== 'absent') {
    const r = 24, bx = 32 + Math.max(-r, Math.min(r, x * 12)), by = 32 - Math.max(-r, Math.min(r, y * 12));
    g.beginPath(); g.arc(bx, by, 10, 0, Math.PI * 2);
    g.fillStyle = '#F6F8E4'; g.fill();
    g.lineWidth = 3; g.strokeStyle = state === 'upright' ? '#1C1B19' : '#D7261E'; g.stroke();
  }
  link ??= document.querySelector<HTMLLinkElement>('link[rel="icon"]') ?? Object.assign(document.head.appendChild(document.createElement('link')), { rel: 'icon' });
  link.type = 'image/png';
  link.href = c.toDataURL('image/png');
}
