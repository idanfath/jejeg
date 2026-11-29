import { useEffect, useRef } from 'react';

/**
 * Round bullseye spirit level. The bubble is the head, relative to the calibrated zero.
 * Target units: 1.0 = on the threshold ring. +y = head lower (slump), +x = head leaned/moved right (mirrored view).
 * Motion is a damped spring so the bubble moves like it sits in a viscous fluid.
 */
export interface LevelTarget { x: number; y: number; on: boolean; out: boolean }

const C = 200;            // centre
const FLUID_R = 178;
const BUBBLE_R = 30;
const ZERO_R = 37;        // the bubble sits inside this ring at zero
const K = 92;             // px per deviation unit
const RING_R = ZERO_R + K;
const MAX = 1.55;         // clamp so the bubble stays inside the vial

export function Level({ target, blinks, size = 420, label, active = true }: {
  target: () => LevelTarget;
  blinks?: () => number[];
  size?: number;
  label: string;
  /** false = paused/idle: the vial goes grey */
  active?: boolean;
}) {
  const bubble = useRef<SVGCircleElement>(null);
  const ticks = useRef<SVGGElement>(null);
  const ring = useRef<SVGCircleElement>(null);

  useEffect(() => {
    let raf = 0, last = performance.now();
    const p = { x: 0, y: 0, vx: 0, vy: 0, o: 0 };
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = target();
      const tx = Math.max(-MAX, Math.min(MAX, t.x)), ty = Math.max(-MAX, Math.min(MAX, t.y));
      if (reduce) { p.x = tx; p.y = ty; }
      else {
        // stiffness 26, damping 9: slightly under-damped, slow to start, settles without much overshoot
        p.vx += (26 * (tx - p.x) - 9 * p.vx) * dt; p.vy += (26 * (ty - p.y) - 9 * p.vy) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      p.o += ((t.on ? 1 : 0) - p.o) * Math.min(1, dt * 8);
      const b = bubble.current;
      if (b) {
        b.setAttribute('cx', String(C + p.x * K));
        b.setAttribute('cy', String(C + p.y * K));
        b.style.opacity = String(p.o);
        b.style.stroke = t.out ? 'var(--red)' : 'var(--ink-fixed)';
      }
      ring.current?.style.setProperty('stroke', t.out ? 'var(--red)' : 'var(--ink-fixed)');
      const g = ticks.current;
      if (g && blinks) {
        const nowMs = Date.now();
        const recent = blinks().filter((x) => nowMs - x < 60_000);
        let html = '';
        for (const x of recent) {
          const age = (nowMs - x) / 60_000;          // 0 = just now (right end) .. 1 = a minute ago (left end)
          const px = 380 - age * 360;
          html += `<line x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="404" y2="420" stroke="var(--ink)" stroke-width="2" opacity="${(1 - age * 0.7).toFixed(2)}"/>`;
        }
        if (g.innerHTML !== html) g.innerHTML = html;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [target, blinks]);

  const minor = Array.from({ length: 61 }, (_, i) => 20 + i * 6);
  return (
    <svg viewBox={`0 0 400 ${blinks ? 440 : 400}`} width={size} height={size * (blinks ? 1.1 : 1)} role="img" aria-label={label}
      style={{ ['--ink-fixed' as string]: '#1C1B19', maxWidth: '100%', height: 'auto' }}>
      <circle cx={C} cy={C} r={FLUID_R + 12} fill="var(--bg-2)" stroke="var(--ink)" strokeWidth="2" />
      <circle cx={C} cy={C} r={FLUID_R} fill={active ? 'var(--fluid)' : 'var(--vial-off)'} stroke="var(--ink)" strokeWidth="2.5" style={{ transition: 'fill 400ms' }} />
      {/* crosshair graduations */}
      {[0, 90, 180, 270].map((a) => (
        <g key={a} transform={`rotate(${a} ${C} ${C})`} stroke="#1C1B19" strokeWidth="2">
          <line x1={C} y1={C - FLUID_R} x2={C} y2={C - FLUID_R + 22} />
          <line x1={C} y1={C - RING_R - 10} x2={C} y2={C - RING_R + 10} />
          <line x1={C} y1={C - ZERO_R - 8} x2={C} y2={C - ZERO_R - 16} />
        </g>
      ))}
      {Array.from({ length: 36 }, (_, i) => i * 10).filter((a) => a % 90).map((a) => (
        <line key={a} transform={`rotate(${a} ${C} ${C})`} x1={C} y1={C - FLUID_R} x2={C} y2={C - FLUID_R + (a % 30 ? 8 : 14)} stroke="#1C1B19" strokeWidth="1.5" />
      ))}
      <circle ref={ring} cx={C} cy={C} r={RING_R} fill="none" stroke="#1C1B19" strokeWidth="2" strokeDasharray="2 6" />
      <circle cx={C} cy={C} r={ZERO_R} fill="none" stroke="#1C1B19" strokeWidth="2.5" />
      <circle ref={bubble} cx={C} cy={C} r={BUBBLE_R} fill="var(--bubble)" stroke="#1C1B19" strokeWidth="2.5" style={{ opacity: 0 }} />
      {blinks && (
        <g aria-hidden="true">
          <line x1="20" x2="380" y1="404" y2="404" stroke="var(--ink)" strokeWidth="1.5" />
          {minor.map((x, i) => (
            <line key={x} x1={x} x2={x} y1="404" y2={i % 10 === 0 ? 414 : 409} stroke="var(--ink)" strokeWidth="1" opacity="0.5" />
          ))}
          <g ref={ticks} />
        </g>
      )}
    </svg>
  );
}
