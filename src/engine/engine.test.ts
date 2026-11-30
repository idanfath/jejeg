import { describe, expect, it } from 'vitest';
import { FallbackMachine } from './logic/fallback';
import { BlinkCounter, BlinkRate } from './logic/blink';
import { PostureTracker, deviation, makeBaseline } from './logic/posture';
import { ReminderScheduler } from './logic/reminders';
import { DEFAULT_SETTINGS, type Features } from './types';

const F = (o: Partial<Features> = {}): Features => ({ cx: 320, cy: 200, iod: 60, noseDrop: 0.6, roll: 0, yaw: 5, blink: 0.1, box: [0.3, 0.2, 0.3, 0.4], ...o });

describe('FallbackMachine', () => {
  const run = (m: FallbackMachine, from: number, to: number, k: Partial<Parameters<FallbackMachine['step']>[0]>) => {
    const out = [];
    for (let t = from; t <= to; t += 1000) { const tr = m.step({ t, hidden: true, workerFps: 10, mainHz: 5, ...k }); if (tr) out.push({ t, ...tr }); }
    return out;
  };
  it('stays in B while the worker keeps up', () => {
    const m = new FallbackMachine();
    expect(run(m, 1000, 60000, { workerFps: 9.8 })).toEqual([]);
  });
  it('escalates B -> B+audio -> A+audio -> paused, and recovers on visible', () => {
    const m = new FallbackMachine();
    const a = run(m, 1000, 7000, { workerFps: 1 });
    expect(a.map((x) => x.to)).toEqual(['B+audio']);
    expect(a[0].t).toBe(6000); // 5 s of low fps
    const b = run(m, 8000, 17000, { workerFps: 1 });
    expect(b.map((x) => [x.t, x.to])).toEqual([[16000, 'A+audio']]);
    const c = run(m, 18000, 30000, { workerFps: 0, mainHz: 1 });
    expect(c.map((x) => x.to)).toEqual(['paused']);
    expect(m.step({ t: 31000, hidden: false, workerFps: 0, mainHz: 0 })?.to).toBe('B');
  });
  it('a brief fps dip does not trigger audio', () => {
    const m = new FallbackMachine();
    expect(run(m, 1000, 4000, { workerFps: 2 })).toEqual([]);
    expect(run(m, 5000, 20000, { workerFps: 10 })).toEqual([]);
  });
  it('B+audio that recovers stays there', () => {
    const m = new FallbackMachine();
    run(m, 1000, 6000, { workerFps: 1 });
    expect(run(m, 7000, 40000, { workerFps: 10 })).toEqual([]);
    expect(m.mode).toBe('B+audio');
  });
  it('freeze pauses A+audio immediately', () => {
    const m = new FallbackMachine();
    run(m, 1000, 16000, { workerFps: 0 });
    expect(m.mode).toBe('A+audio');
    expect(m.step({ t: 17000, hidden: true, workerFps: 0, mainHz: 5, frozen: true })?.to).toBe('paused');
  });
});

describe('blink', () => {
  it('counts falling edges only', () => {
    const c = new BlinkCounter(0.5);
    const n = [0.1, 0.6, 0.7, 0.2, 0.1, 0.55, 0.3, 0.6].reduce((s, x) => s + c.update(x), 0);
    expect(n).toBe(2);
  });
  it('rate is null until enough readable time, then per minute', () => {
    const r = new BlinkRate(60, 20);
    for (let t = 0; t < 10000; t += 1000) r.add(t, 1000, 1);
    expect(r.rate(10000)).toBeNull();
    for (let t = 10000; t < 30000; t += 1000) r.add(t, 1000, t % 4000 === 0 ? 1 : 0);
    expect(r.rate(30000)).toBeCloseTo((10 + 5) / 30 * 60, 0);
  });
  it('unreadable time does not count as zero blinks', () => {
    const r = new BlinkRate(60, 20);
    for (let t = 0; t < 30000; t += 1000) r.add(t, 1000, t % 5000 === 0 ? 1 : 0);
    for (let t = 30000; t < 59000; t += 1000) r.add(t, 0, 0); // head turned away
    expect(r.rate(59000)).toBeCloseTo(12, 0);
  });
});

describe('posture', () => {
  const base = makeBaseline(Array.from({ length: 30 }, (_, i) => F({ blink: i === 5 ? 0.8 : 0.1 })))!.baseline;
  it('baseline uses medians and calibrates the blink threshold', () => {
    expect(base.cy).toBe(200);
    expect(base.blinkOpen).toBeCloseTo(0.1);
    expect(base.blinkThr).toBeCloseTo(0.4);
  });
  it('warns when the camera is far to the side', () => {
    expect(makeBaseline(Array.from({ length: 20 }, () => F({ yaw: 45 })))!.warnings).toContain('side');
  });
  it('yaw alone is not slouching', () => {
    const d = deviation(F({ yaw: 40 }), base);
    expect(Math.abs(d.slump)).toBeLessThan(0.01);
    expect(Math.abs(d.lean)).toBeLessThan(0.01);
  });
  it('head lower + closer = slump; roll = lean', () => {
    expect(deviation(F({ cy: 200 + 0.35 * 60, iod: 66, noseDrop: 0.65 }), base).slump).toBeGreaterThan(1);
    expect(Math.abs(deviation(F({ roll: 15 }), base).lean)).toBeGreaterThan(1);
  });
  it('lean = head tilt in the mirrored view; sideways shift is ignored', () => {
    expect(deviation(F({ roll: 15 }), base).lean).toBeLessThan(-1);   // raw-right eye lower = tilt to mirror-left
    expect(deviation(F({ roll: -15 }), base).lean).toBeGreaterThan(1);
    const shifted = deviation(F({ cx: 320 + 3 * 60 }), base);
    expect(shifted.lean).toBeCloseTo(0, 5);
    expect(shifted.slump).toBeCloseTo(0, 5);
  });
  it('hysteresis: enters above 1, leaves below 0.75', () => {
    const p = new PostureTracker();
    let t = 0;
    const feed = (slump: number, secs: number) => { for (let i = 0; i < secs * 10; i++) p.update((t += 100), { slump, lean: 0 }); return p.state; };
    expect(feed(0.2, 2)).toBe('upright');
    expect(feed(1.3, 5)).toBe('slouch');
    expect(feed(0.85, 5)).toBe('slouch');
    expect(feed(0.5, 5)).toBe('upright');
    expect(feed(NaN, 0)).toBe('upright');
    expect(p.update(t + 100, null)).toBe('absent');
  });
  it('face lost after dropping = slouch (off frame), not away; expires after 2 min', () => {
    const p = new PostureTracker();
    let t = 0;
    for (let i = 0; i < 20; i++) p.update((t += 100), { slump: 0.2, lean: 0 });
    expect(p.update((t += 100), null, true)).toBe('slouch');
    expect(p.offFrame).toBe(true);
    expect(p.smooth!.slump).toBeGreaterThanOrEqual(1.5);
    expect(p.update((t += 60_000), null, true)).toBe('slouch');
    expect(p.update((t += 61_000), null, true)).toBe('absent');
    expect(p.update((t += 100), { slump: 0, lean: 0 })).toBe('upright');
    expect(p.offFrame).toBe(false);
  });
  it('face lost without dropping = away', () => {
    const p = new PostureTracker();
    p.update(100, { slump: 0, lean: 0 });
    expect(p.update(200, null, false)).toBe('absent');
  });
  it('calibration warns when the face sits low in the frame or moves', () => {
    expect(makeBaseline(Array.from({ length: 20 }, () => F({ box: [0.3, 0.55, 0.3, 0.4] })))!.warnings).toContain('low');
    expect(makeBaseline(Array.from({ length: 20 }, (_, i) => F({ cy: 200 + (i % 2) * 40 })))!.warnings).toContain('moving');
    expect(makeBaseline(Array.from({ length: 20 }, () => F({ sh: { tilt: 0, neck: 0.8, cva: 70, vis: 1 } })))!.warnings).toEqual([]);
  });
});

describe('features', () => {
  it('turning the head does not change the face scale (no yaw leak into slump)', async () => {
    const { extractFeatures } = await import('./detect/features');
    // synthetic landmarks: 478 points; eyes 60px apart, nose below. Yaw 40deg shrinks the projected eye distance.
    const mk = (yawDeg: number) => {
      const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
      const half = (30 * Math.cos((yawDeg * Math.PI) / 180)) / 640;
      lm[33] = lm[133] = { x: 0.5 - half, y: 0.4 };
      lm[362] = lm[263] = { x: 0.5 + half, y: 0.4 };
      lm[1] = { x: 0.5, y: 0.4 + 36 / 480 };
      const r = (yawDeg * Math.PI) / 180;
      const m = new Array(16).fill(0); m[8] = Math.sin(r); m[10] = Math.cos(r);
      return extractFeatures({ faceLandmarks: [lm], facialTransformationMatrixes: [{ data: m }] }, 640, 480)!;
    };
    const straight = mk(0), turned = mk(40);
    expect(turned.yaw).toBeCloseTo(40, 0);
    expect(turned.iod / straight.iod).toBeCloseTo(1, 2);
  });
  it('roll comes from the head pose, not the 2D eye line (turned + pitched head does not read as lean)', async () => {
    const { extractFeatures } = await import('./detect/features');
    const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    lm[33] = lm[133] = { x: 0.45, y: 0.38 }; lm[362] = lm[263] = { x: 0.55, y: 0.42 }; // eye line tilted ~11deg in 2D
    lm[1] = { x: 0.5, y: 0.48 };
    const m = new Array(16).fill(0); m[0] = 1; m[5] = 1; m[10] = 1; // pose: no tilt
    expect(Math.abs(extractFeatures({ faceLandmarks: [lm], facialTransformationMatrixes: [{ data: m }] }, 640, 480)!.roll)).toBeLessThan(0.5);
    const t = (10 * Math.PI) / 180; m[0] = Math.cos(t); m[1] = -Math.sin(t);  // pose: tilted 10deg
    expect(extractFeatures({ faceLandmarks: [lm], facialTransformationMatrixes: [{ data: m }] }, 640, 480)!.roll).toBeCloseTo(10, 0);
  });
});

describe('reminders', () => {
  const s = { ...DEFAULT_SETTINGS, slouchDelaySec: 30 };
  it('slouch fires after the delay, once per episode, then every 5 min', () => {
    const r = new ReminderScheduler();
    const fired: number[] = [];
    for (let t = 1000; t <= 400_000; t += 1000) if (r.step(t, 'slouch', 15, s).includes('slouch')) fired.push(t);
    expect(fired).toEqual([31000, 331000]);
  });
  it('low blink needs a sustained minute and has a cooldown', () => {
    const r = new ReminderScheduler();
    const fired: number[] = [];
    for (let t = 1000; t <= 700_000; t += 1000) if (r.step(t, 'upright', 4, s).includes('blink')) fired.push(t);
    expect(fired).toEqual([61000, 661000]);
  });
  it('blink reminder can be switched off', () => {
    const r = new ReminderScheduler(), off = { ...s, blinkReminder: false };
    for (let t = 1000; t <= 200_000; t += 1000) expect(r.step(t, 'upright', 2, off)).not.toContain('blink');
  });
  it('null blink rate never fires', () => {
    const r = new ReminderScheduler();
    for (let t = 1000; t <= 200_000; t += 1000) expect(r.step(t, 'upright', null, s)).not.toContain('blink');
  });
  it('20-20-20 every 20 min of screen time; a 5 min absence resets it', () => {
    const r = new ReminderScheduler();
    let n = 0;
    for (let t = 1000; t <= 1_201_000; t += 1000) n += +r.step(t, 'upright', 15, s).includes('twenty');
    expect(n).toBe(1);
    for (let t = 1_202_000; t <= 1_800_000; t += 1000) r.step(t, 'upright', 15, s);
    for (let t = 1_801_000; t <= 2_200_000; t += 1000) r.step(t, 'absent', null, s);
    expect(r.nextBreakIn()).toBe(1_200_000);
  });
});

describe('voice variants', () => {
  it('picks every variant but never the same one twice in a row', async () => {
    const { pickVariant, clipCount, coverage } = await import('./platform/voices');
    expect(clipCount('id', 'zan', 'slouch')).toBe(5);
    expect(coverage('id', 'siti')).toBe(5);
    const seen = new Set<number>();
    let prev = 0;
    for (let i = 0; i < 200; i++) {
      const v = pickVariant('id', 'zan', 'slouch');
      expect(v).not.toBe(prev);
      seen.add(v); prev = v;
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5]);
    expect(pickVariant('en', 'nobody', 'blink')).toBe(0); // not recorded -> chime
  });
});

describe('shoulders', () => {
  const sh = (o: Partial<import('./types').ShoulderM> = {}) => ({ tilt: 0, neck: 0.8, cva: 70, vis: 0.95, ...o });
  const front = makeBaseline(Array.from({ length: 20 }, () => F({ yaw: 5, sh: sh() })))!;
  const side = makeBaseline(Array.from({ length: 20 }, () => F({ yaw: 75, sh: sh() })))!;
  it('calibration records shoulders when visible, warns when not', () => {
    expect(front.baseline.sh).toEqual({ tilt: 0, neck: 0.8, cva: 70 });
    expect(front.warnings).not.toContain('noshoulders');
    const none = makeBaseline(Array.from({ length: 20 }, () => F({ sh: sh({ vis: 0.2 }) })))!;
    expect(none.baseline.sh).toBeNull();
    expect(none.warnings).toContain('noshoulders');
  });
  it('front camera: shoulder tilt = lean (mirrored), even with the head upright', () => {
    expect(deviation(F({ yaw: 5, sh: sh({ tilt: 10 }) }), front.baseline).lean).toBeLessThan(-1);
    expect(deviation(F({ yaw: 5, sh: sh({ tilt: -10 }) }), front.baseline).lean).toBeGreaterThan(1);
  });
  it('side camera: neck angle drop = slump; shoulder tilt ignored', () => {
    expect(deviation(F({ yaw: 75, sh: sh({ cva: 58 }) }), side.baseline).slump).toBeGreaterThan(1);
    expect(Math.abs(deviation(F({ yaw: 75, sh: sh({ tilt: 10 }) }), side.baseline).lean)).toBeLessThan(0.1);
  });
  it('strongest signal wins; shoulders out of view now = face only', () => {
    const faceOnly = deviation(F({ cy: 200 + 0.4 * 60 }), front.baseline).slump;
    expect(deviation(F({ cy: 200 + 0.4 * 60, yaw: 5, sh: sh() }), front.baseline).slump).toBeCloseTo(faceOnly, 5);
    expect(deviation(F({ yaw: 5, sh: sh({ tilt: 10, vis: 0.1 }) }), front.baseline).lean).toBeCloseTo(0, 5);
  });
});

describe('assets', () => {
  it('pins the CDN folder to the installed tasks-vision version', async () => {
    const { TASKS_VISION_VERSION } = await import('./detect/assets');
    // @ts-expect-error node types are not installed; this runs under vitest (node)
    const pkg = JSON.parse(await import('node:fs').then((fs) => fs.readFileSync('node_modules/@mediapipe/tasks-vision/package.json', 'utf8')));
    expect(TASKS_VISION_VERSION).toBe(pkg.version);
  });
});
