/** Whether the rock is between the eye and a glow. */
import { describe, expect, it } from 'vitest';
import { seenFrom } from '../src/hidden';
import { biomeStyle, runwayFeatures } from '../src/biomes';
import { REACH, buildTerrain, rockHeight, type Samples } from '../src/terrain';
import { RUN } from '../src/caves';
import { caveOf } from './helpers';

/** Level ground 40 across, with a wall of rock `high` along the middle of it, x from -3 to 3. */
function walled(high: number): Samples {
  const gx = 41,
    gy = 41,
    n = gx * gy;
  const grid = (f: (i: number, j: number) => number) =>
    Float32Array.from({ length: n }, (_, k) => f(k % gx, Math.floor(k / gx)));
  const x = grid((i) => i - 20),
    y = grid((_, j) => j - 20);
  return {
    gx,
    gy,
    step: 1,
    x,
    y,
    z: grid((i) => (Math.abs(i - 20) <= 3 ? high : 0)),
    depth: new Float32Array(n),
    edge: new Float32Array(n),
    near: new Uint8Array(n),
  };
}

describe('what the eye sees of a point', () => {
  it('is all of it over open ground, and none of it through rock', () => {
    expect(seenFrom(walled(0), [30, 0, 30], -10, 0, 4)).toBe(1);
    expect(seenFrom(walled(12), [30, 0, 12], -10, 0, 4)).toBe(0);
    // from its own side, the wall is behind it
    expect(seenFrom(walled(12), [-30, 0, 12], -10, 0, 4)).toBe(1);
    // and from high enough, over the top
    expect(seenFrom(walled(12), [10, 0, 80], -10, 0, 4)).toBe(1);
  });

  it('comes and goes as the edge of the rock passes, and not at a blink', () => {
    const seen = Array.from({ length: 200 }, (_, k) => seenFrom(walled(12), [30, 0, 20 + k], -10, 0, 4));
    expect(seen[0]).toBe(0);
    expect(seen[199]).toBe(1);
    for (let k = 1; k < 200; k++) {
      expect(seen[k]).toBeGreaterThanOrEqual(seen[k - 1] - 1e-9);
      expect(seen[k] - seen[k - 1]).toBeLessThan(0.25);
    }
  });

  it('is not hidden by the ground it stands on, nor off the edge of what is known', () => {
    expect(seenFrom(walled(0), [0, -60, 30], 0, 0, 0.4)).toBe(1);
    expect(seenFrom(walled(12), [400, 0, 100], 100, 0, 4)).toBe(1);
  });

  it('sees every standing lamp from where the camera is kept, and not the ones the rock is in front of', () => {
    let hidden = 0,
      whole = 0,
      all = 0,
      shutOut = 0;
    for (const spec of RUN) {
      const cave = caveOf(spec.id);
      const { samples } = buildTerrain(
        cave,
        spec.secrets.map(() => false),
        biomeStyle(spec),
      );
      const seen = (x: number, y: number, z: number) => seenFrom(samples, [x, y - 45, 63], x, y, z);
      for (const l of cave.lamps) expect(seen(l.x, l.y, l.height), `${spec.id} lamp at ${l.x},${l.y}`).toBe(1);
      // a way in's near wall is in front of the lights at its foot
      const runway = runwayFeatures(cave, false).map((f) => seen(f.x, f.y, f.z));
      hidden += runway.filter((s) => s === 0).length;
      whole += runway.filter((s) => s === 1).length;
      all += runway.length;
      // and the way out, not yet open, is solid over the ones that will light it, but for any out at its mouth
      if (spec.exit) {
        shutOut++;
        const { gx, step, x, y, depth } = samples;
        const buried = runwayFeatures(cave, true)
          .slice(runway.length)
          .filter((f) => depth[Math.round((f.y - y[0]) / step) * gx + Math.round((f.x - x[0]) / step)] > 5);
        expect(buried.length, spec.id).toBeGreaterThan(4);
        for (const f of buried) expect(seen(f.x, f.y, f.z), `${spec.id}, in the rock at ${f.x},${f.y}`).toBe(0);
      }
    }
    // every cave but the last has a way out
    expect(shutOut).toBe(RUN.length - 1);
    expect(hidden).toBeGreaterThan(5);
    expect(whole).toBeGreaterThan(all / 2);
  });

  it('looks as high as the rock goes', () => {
    for (let k = 0; k < 400; k++) expect(rockHeight(k * 3.7, k * 5.1, REACH)).toBeLessThan(26);
  });
});
