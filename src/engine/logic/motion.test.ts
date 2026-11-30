import { describe, expect, it } from 'vitest';
import { MotionGuard, SETTLE_MS, angleDeg, bubble, type Vec } from './motion';

const UP: Vec = [0, 9.81, 0];
const tilt = (deg: number): Vec => { const r = (deg * Math.PI) / 180; return [-9.81 * Math.sin(r), 9.81 * Math.cos(r), 0]; };
const still = (t: number, g: Vec = UP) => ({ t, g, lin: [0, 0, 0] as Vec, rot: [0, 0, 0] as Vec });
const shake = (t: number) => ({ t, g: UP, lin: [3, 0, 0] as Vec, rot: [0, 0, 0] as Vec });

describe('MotionGuard', () => {
  it('reports a shake once, then settled after the device is still', () => {
    const m = new MotionGuard('mid');
    expect(m.step(still(0))).toBe(null);
    expect(m.step(shake(100))).toBe('moved');
    expect(m.step(shake(150))).toBe(null);
    expect(m.step(still(200))).toBe(null);
    expect(m.step(still(200 + SETTLE_MS - 1))).toBe(null);
    expect(m.step(still(200 + SETTLE_MS))).toBe('settled');
    expect(m.step(still(200 + SETTLE_MS + 500))).toBe(null);
  });

  it('a fast turn counts as movement even with no linear acceleration', () => {
    const m = new MotionGuard('mid');
    expect(m.step({ t: 0, g: UP, lin: [0, 0, 0], rot: [0, 80, 0] })).toBe('moved');
  });

  it('loose ignores a bump that strict catches', () => {
    const bump = { t: 0, g: UP, lin: [1.5, 0, 0] as Vec, rot: null };
    expect(new MotionGuard('loose').step(bump)).toBe(null);
    expect(new MotionGuard('strict').step(bump)).toBe('moved');
  });

  it('matches the reference only within the tolerance', () => {
    const m = new MotionGuard('mid'); // 8°
    for (let i = 0; i < 40; i++) m.step(still(i * 20, tilt(5)));
    expect(m.matches(UP)).toBe(true);
    for (let i = 0; i < 40; i++) m.step(still(1000 + i * 20, tilt(12)));
    expect(m.matches(UP)).toBe(false);
  });

  it('a portrait-to-landscape turn is ~90°', () => {
    expect(angleDeg(UP, [9.81, 0, 0])).toBeCloseTo(90, 5);
  });
});

describe('bubble', () => {
  it('sits at the centre on the reference and on the ring at the tolerance', () => {
    expect(bubble(UP, UP, 8)).toEqual({ x: 0, y: -0 });
    const b = bubble(UP, tilt(8), 8);
    expect(Math.hypot(b.x, b.y)).toBeCloseTo(1, 1);
  });
});
