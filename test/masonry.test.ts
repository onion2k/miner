/** Bricks as they are drawn: each in the room the box it was had, broken at its edges, and a grade told from another by more than its colour. */
import { describe, expect, it } from 'vitest';
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { brick, ingot, rubble } from '../src/masonry';
import { BRICK_KIND, KIND_RADIUS } from '../src/physics';
import { BRICK_SIZE } from '../src/walls';
import { closed, loose, reach, tris } from './solid';

const GRADES = [1, 2, 3] as const;
const [L, D, H] = BRICK_SIZE;
/** As long as a whole one is laid, with its joint left off. */
const LAID = L - 0.08;

/** The metal corners of a mesh, and the rest. */
const metal = (m: Mesh, is = true) =>
  Array.from({ length: m.positions.length / 3 }, (_, i) => i)
    .filter((i) => m.surface![i * SURFACE_VERTEX + 5] > 0.4 === is)
    .map((i) => [...m.positions.subarray(i * 3, i * 3 + 3)]);

describe('a brick', () => {
  it('stands in the room its box did, and fills it, in a wall and off one', () => {
    for (const grade of GRADES)
      for (const [name, m, size, low] of [
        ['laid', brick(grade), [LAID, D, H], -H / 2],
        ['fallen', rubble(grade), [L, D * 0.55, H], -KIND_RADIUS[BRICK_KIND]],
      ] as const) {
        const { least, most } = reach(m);
        size.forEach((s, k) => {
          const [from, to] = k === 2 ? [low, low + s] : [-s / 2, s / 2];
          for (const [end, gap] of [
            ['near', least[k] - from],
            ['far', to - most[k]],
          ] as const) {
            expect(gap, `grade ${grade} ${name}, axis ${k}, ${end}`).toBeGreaterThan(-1e-4);
            expect(gap, `grade ${grade} ${name}, axis ${k}, ${end}`).toBeLessThan(0.05);
          }
        });
      }
  });

  it('is closed and faces out, with nothing hanging in the air, and costs what a hundred and fifty of them may', () => {
    for (const grade of GRADES)
      for (const [name, m] of Object.entries({ laid: brick(grade), fallen: rubble(grade) })) {
        const { open, insideOut } = closed(m);
        expect(open, `grade ${grade} ${name}`).toBe(0);
        expect(insideOut, `grade ${grade} ${name}`).toBe(0);
        expect(loose([m], 0.02), `grade ${grade} ${name}`).toEqual([]);
        expect(tris(m), `grade ${grade} ${name}`).toBeLessThanOrEqual(320);
      }
  });

  it('has none of its box’s eight corners left, and one or more broken well back where no iron holds them', () => {
    for (const grade of GRADES) {
      const p = brick(grade).positions;
      const gaps = [-1, 1].flatMap((x) =>
        [-1, 1].flatMap((y) =>
          [-1, 1].map((z) => {
            let near = Infinity;
            for (let i = 0; i < p.length; i += 3)
              near = Math.min(near, Math.hypot(p[i] - (x * LAID) / 2, p[i + 1] - (y * D) / 2, p[i + 2] - (z * H) / 2));
            return near;
          }),
        ),
      );
      expect(Math.min(...gaps), `grade ${grade}`).toBeGreaterThan(0.02);
      if (grade < 3) expect(Math.max(...gaps), `grade ${grade}`).toBeGreaterThan(0.1);
    }
  });

  it('is bound in iron if it is the hardest, over its top and down both faces, and no other is', () => {
    expect(metal(brick(1))).toEqual([]);
    expect(metal(brick(2))).toEqual([]);
    for (const m of [brick(3), rubble(3)]) {
      const iron = metal(m),
        stone = metal(m, false);
      const { least, most } = reach(m);
      const far = (list: number[][], k: number, side: number) => Math.max(...list.map((p) => p[k] * side));
      for (const [k, side, end] of [
        [2, 1, most[2]],
        [1, 1, most[1]],
        [1, -1, -least[1]],
      ] as const) {
        expect(far(iron, k, side), 'proud of the stone').toBeGreaterThan(far(stone, k, side) + 0.015);
        expect(far(iron, k, side)).toBeCloseTo(end, 3);
      }
    }
  });

  it('is a gold ingot where one is laid in the wall, in the same room', () => {
    const m = ingot(),
      { least, most } = reach(m);
    [LAID, D, H].forEach((s, k) => {
      expect(least[k]).toBeCloseTo(-s / 2, 2);
      expect(most[k]).toBeCloseTo(s / 2, 2);
    });
    expect(closed(m).open).toBe(0);
  });
});
