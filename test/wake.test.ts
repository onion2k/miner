/** What a machine leaves in the air behind it: smoke from its stack and dust from under its tracks. */
import { describe, expect, it } from 'vitest';
import type { Emit } from 'artshape-render/game/particles';
import { groundLook } from '../src/biomes';
import { dustOf } from '../src/effects';
import { ANCHORS } from '../src/machine';
import { Wake, type Driven } from '../src/wake';
import { specOf } from './helpers';

const ground = dustOf(groundLook(specOf('hollow')));
const still: Driven = { x: 10, y: -4, yaw: 0, speed: 0, work: 0 };
/** What a wake gives in `seconds` of frames of `dt`. */
const run = (m: Driven, seconds: number, dt = 1 / 60, wake = new Wake({ stack: ANCHORS.stack, tracks: true })) => {
  const out: Emit[] = [];
  for (let k = 0; k < Math.round(seconds / dt); k++) out.push(...wake.step(dt, m, ground));
  return out;
};
/** The one is raised at the floor, and the other from over the engine. */
const dust = (e: Emit[]) => e.filter((b) => b.position[2] < 1);
const smoke = (e: Emit[]) => e.filter((b) => b.position[2] >= 1);

describe('a machine’s wake', () => {
  it('is dust only while it moves, and more the faster', () => {
    expect(dust(run(still, 2))).toEqual([]);
    const slow = dust(run({ ...still, speed: 6 }, 2)).length,
      fast = dust(run({ ...still, speed: 18 }, 2)).length;
    expect(slow).toBeGreaterThan(0);
    expect(fast).toBeGreaterThan(slow * 1.5);
    // backing raises as much as going on does
    expect(dust(run({ ...still, speed: -6 }, 2)).length).toBe(slow);
  });

  it('is raised where the tracks leave the ground: at its tail going on, and at its nose backing', () => {
    for (const yaw of [0, 1.1, -2.5])
      for (const speed of [15, -9]) {
        const raised = dust(run({ ...still, yaw, speed }, 1));
        const ahead = raised.map((b) => (b.position[0] - 10) * Math.cos(yaw) + (b.position[1] + 4) * Math.sin(yaw));
        const side = raised.map((b) => -(b.position[0] - 10) * Math.sin(yaw) + (b.position[1] + 4) * Math.cos(yaw));
        for (const a of ahead) expect(Math.sign(a)).toBe(-Math.sign(speed));
        // off the one track and the other
        expect(Math.min(...side)).toBeLessThan(-1);
        expect(Math.max(...side)).toBeGreaterThan(1);
        for (const b of raised) expect(b.position[2]).toBeLessThan(1);
      }
  });

  it('smokes from the top of its stack, thicker the harder it works', () => {
    const idle = smoke(run(still, 3)),
      hard = smoke(run({ ...still, work: 1 }, 3));
    expect(idle.length).toBeGreaterThan(0);
    expect(hard.length).toBeGreaterThan(idle.length);
    expect(hard[0].alpha).toBeGreaterThan(idle[0].alpha);
    const [ax, ay, az] = ANCHORS.stack;
    for (const b of idle) expect(b.position).toEqual([10 + ax, -4 + ay, az]);
  });

  it('has none from a machine with no stack, and no dust from one on legs', () => {
    expect(smoke(run({ ...still, speed: 10, work: 1 }, 2, 1 / 60, new Wake({ stack: null, tracks: true })))).toEqual(
      [],
    );
    expect(
      dust(run({ ...still, speed: 10, work: 1 }, 2, 1 / 60, new Wake({ stack: ANCHORS.stack, tracks: false }))),
    ).toEqual([]);
  });

  it('is as thick at any frame rate, and does not save up what a long frame missed', () => {
    const m = { ...still, speed: 14, work: 0.5 };
    const at60 = run(m, 4).length,
      at20 = run(m, 4, 1 / 20).length;
    expect(Math.abs(at60 - at20)).toBeLessThanOrEqual(4);
    // the page was hidden for a minute
    expect(new Wake({ stack: ANCHORS.stack, tracks: true }).step(60, m, ground).length).toBeLessThanOrEqual(4);
  });

  it('is smaller off a smaller machine', () => {
    const big = dust(run({ ...still, speed: 12 }, 1))[0],
      small = dust(run({ ...still, speed: 12, scale: 0.66 }, 1))[0];
    expect(small.size).toBeLessThan(big.size);
  });

  it('is lit by the cave, and never many at once', () => {
    const all = run({ ...still, speed: 22, work: 1 }, 5);
    for (const b of all) {
      expect(b.lit).toBe(true);
      expect(b.shape).toBe('puff');
    }
    // what is living at any moment, of the longest there could be
    const living = all.reduce((n, b) => n + b.count * b.life * (1 + (b.lifeSpread ?? 0)), 0) / 5;
    expect(living).toBeLessThan(120);
  });
});
