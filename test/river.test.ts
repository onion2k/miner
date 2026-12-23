/**
 * What a river looks like, held to what it does: the bed that is drawn is the strip that carries, all the way along, its
 * pattern runs down its own line, its foam lies on its banks, it goes over the edge of what it runs to, and the floor
 * beside it shows that it is there (`docs/plans/rivers.md`, criterion 3 and part 4).
 */
import { describe, expect, it } from 'vitest';
import type { CurrentSpec, HoleSpec } from '../src/cave';
import { FLOW_LOOK, courseOf, currentBelts, offCourse, onCourse } from '../src/currents';
import { groundPaint } from '../src/ground';
import { riverOf, springStones, type Ribbon } from '../src/river';
import { groundLook } from '../src/biomes';
import { buildTerrain, pitsOf } from '../src/terrain';
import { IDS, caveOf, specOf } from './helpers';

const PIT: HoleSpec = { x: 42, y: 0, radius: 5, depth: 10 };
const laid = (flow: CurrentSpec['flow']): CurrentSpec => ({
  id: 'laid',
  flow,
  course: [
    [0, 0, 6],
    [10, 5, 6.5],
    [20, 1, 7],
    [28, -4, 8],
    [35.07, -0.99, 9],
  ],
  speed: 9,
});
const brook = laid('water');

/** The places of a ribbon, a corner at a time. */
const corners = ({ mesh, course }: Ribbon) =>
  Array.from({ length: mesh.positions.length / 3 }, (_, v) => ({
    x: mesh.positions[v * 3],
    y: mesh.positions[v * 3 + 1],
    z: mesh.positions[v * 3 + 2],
    along: course.place[v * 2],
    across: course.place[v * 2 + 1],
    heading: [...course.heading.subarray(v * 3, v * 3 + 3)],
    normal: [...mesh.normals.subarray(v * 3, v * 3 + 3)],
  }));

describe('the bed of a river', () => {
  const { bed } = riverOf(brook, [PIT]);
  const { length } = courseOf(brook);

  it('is drawn where the river carries: its banks within half a unit of the strip’s, all the way along', () => {
    const all = corners(bed).filter((c) => c.along > 0.5 && c.along < length - 0.5);
    for (let along = 1; along < length - 1; along += 1) {
      const here = all.filter((c) => Math.abs(c.along - along) < 0.6);
      const { width } = offCourse(brook, ...onCourse(brook, along));
      for (const side of [-1, 1]) {
        const bank = Math.max(...here.map((c) => offCourse(brook, c.x, c.y).across * side));
        expect(Math.abs(bank - width / 2), `the bank at ${along}, side ${side}`).toBeLessThan(0.5);
      }
    }
    const belts = currentBelts(brook);
    for (const c of all) {
      const near = belts.some(
        (b) =>
          Math.abs((c.x - b.cx) * b.dx + (c.y - b.cy) * b.dy) <= b.half + 0.5 &&
          Math.abs(-(c.x - b.cx) * b.dy + (c.y - b.cy) * b.dx) <= b.width / 2 + 0.55,
      );
      expect(near, `drawn at ${c.x.toFixed(1)},${c.y.toFixed(1)}, where nothing carries`).toBe(true);
    }
  });

  it('has banks that wander, and not two ruled lines', () => {
    const off: number[] = [];
    for (let along = 2; along < length - 2; along += 1) {
      const here = corners(bed).filter((c) => Math.abs(c.along - along) < 0.6);
      const { width } = offCourse(brook, ...onCourse(brook, along));
      off.push(Math.max(...here.map((c) => offCourse(brook, c.x, c.y).across)) - width / 2);
    }
    expect(Math.max(...off) - Math.min(...off)).toBeGreaterThan(0.25);
  });

  it('runs its pattern down its own line: how far along, how far across and the way it goes, at every corner', () => {
    for (const c of corners(bed)) {
      expect(Math.hypot(...c.heading), 'a unit').toBeCloseTo(1, 4);
      expect(
        Math.abs(c.heading.reduce((n, v, k) => n + v * c.normal[k], 0)),
        'along the water, not into it',
      ).toBeLessThan(0.3);
      if (c.along > length - 0.5 || c.along < 0.5) continue;
      const off = offCourse(brook, c.x, c.y);
      expect(Math.abs(off.along - c.along), `along at ${c.x},${c.y}`).toBeLessThan(0.7);
      expect(Math.abs(off.across - c.across), `across at ${c.x},${c.y}`).toBeLessThan(0.3);
      const { samples } = courseOf(brook);
      const s = samples.reduce((a, b) => (Math.abs(a.along - c.along) < Math.abs(b.along - c.along) ? a : b));
      expect(c.heading[0] * s.ux + c.heading[1] * s.uy).toBeGreaterThan(0.95);
    }
  });

  it('faces up, lies level with the floor in its middle and goes under it at its banks', () => {
    for (const c of corners(bed)) {
      if (c.along > length) continue;
      expect(c.normal[2]).toBeGreaterThan(0.7);
      expect(c.z).toBeLessThan(0.15);
      const { width } = offCourse(brook, c.x, c.y);
      if (Math.abs(c.across) < width / 2 - 1.5) expect(c.z).toBeGreaterThan(0);
    }
    const { positions, normals, indices } = bed.mesh;
    // wound to face the way its normals say, or it is seen from below and not from above
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [...positions.subarray(indices[t + k] * 3, indices[t + k] * 3 + 3)]);
      const u = b.map((v, k) => v - a[k]),
        w = c.map((v, k) => v - a[k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const own = [...normals.subarray(indices[t] * 3, indices[t] * 3 + 3)];
      expect(n.reduce((s, v, k) => s + v * own[k], 0)).toBeGreaterThan(-1e-6);
    }
  });

  it('goes over the edge of the hole it runs to and down inside it, never through the floor round it', () => {
    const past = corners(bed)
      .map((c, v) => ({ ...c, v }))
      .filter((c) => c.along > length + 0.1);
    expect(Math.min(...past.map((c) => c.z)), 'well down it').toBeLessThan(-3);
    for (const { v, ...c } of past) {
      const out = Math.hypot(c.x - PIT.x, c.y - PIT.y);
      // the very edges of it go into the wall of the shaft, which stands as much as 0.65 out from the pit's own radius, so
      // that where it stops is where the two meet, and no corner of it is left hanging over the pit
      const column = v % 11;
      if (column === 0 || column === 10) {
        if (c.z < -0.1) expect(out, 'its edge in the wall').toBeGreaterThan(PIT.radius + 0.66);
        continue;
      }
      if (column === 1 || column === 9) continue;
      if (c.z < -0.3) expect(out, `inside the shaft at ${c.z.toFixed(1)}`).toBeLessThan(PIT.radius + 0.05);
      else expect(out).toBeGreaterThan(PIT.radius - 0.8);
      if (c.z < -1.5) expect(c.heading[2], 'and falling').toBeLessThan(-0.8);
    }
  });

  it('is the same river every time', () => {
    const again = riverOf({ ...brook }, [PIT]);
    expect([...again.bed.mesh.positions]).toEqual([...bed.mesh.positions]);
  });
});

describe('the head of a river', () => {
  it.each(IDS)('is under the rock in %s, and no end of it shows', (id) => {
    const cave = caveOf(id);
    const { samples: s } = buildTerrain(
      cave,
      cave.spec.secrets.map(() => false),
    );
    /** How high the ground that is drawn stands at a place: its nearest sample. */
    const ground = (x: number, y: number) => {
      let z = 0,
        least = Infinity;
      for (let k = 0; k < s.x.length; k++) {
        const d = (s.x[k] - x) ** 2 + (s.y[k] - y) ** 2;
        if (d < least) [z, least] = [s.z[k], d];
      }
      return z;
    };
    for (const spec of cave.currents) {
      const { bed, foam } = riverOf(spec, pitsOf(cave));
      for (const ribbon of foam ? [bed, foam] : [bed]) {
        const all = corners(ribbon),
          head = Math.min(...all.map((c) => c.along));
        for (const c of all.filter((c) => c.along < head + 0.1))
          expect(ground(c.x, c.y) - c.z, `the head at ${c.x.toFixed(1)},${c.y.toFixed(1)}`).toBeGreaterThan(0.5);
      }
    }
  });
});

describe('the spring', () => {
  it.each(IDS)('has stones about it in %s, in the rock and never on the floor', (id) => {
    const cave = caveOf(id);
    const { samples: s } = buildTerrain(
      cave,
      cave.spec.secrets.map(() => false),
    );
    for (const spec of cave.currents) {
      const stones = springStones(spec, s),
        [head] = courseOf(spec).samples;
      expect(stones.length).toBeGreaterThan(5);
      expect(springStones(spec, s)).toEqual(stones);
      for (const st of stones) {
        expect(Math.hypot(st.x - head.x, st.y - head.y), 'by the head').toBeLessThan(head.width + 4);
        const k = s.x.reduce((b, x, i) => {
          const d = (x - st.x) ** 2 + (s.y[i] - st.y) ** 2;
          return d < (s.x[b] - st.x) ** 2 + (s.y[b] - st.y) ** 2 ? i : b;
        }, 0);
        expect(s.depth[k], 'where nothing drives').toBeGreaterThan(0);
      }
    }
  });

  it('is dark in the rock it comes from, and the rock away from it is as it was', () => {
    const look = groundLook(specOf('hollow'));
    const wet = groundPaint(look, [], [brook]),
      dry = groundPaint(look, []);
    const light = (t: readonly number[]) => t[0] + t[1] + t[2];
    expect(light(wet.rock(-1, 0, 1, 0.4, 2))).toBeLessThan(light(dry.rock(-1, 0, 1, 0.4, 2)) * 0.75);
    expect(wet.rock(-12, 0, 1, 0.4, 2)).toEqual(dry.rock(-12, 0, 1, 0.4, 2));
  });

  it('falls to the bottom of the pit, and is not cut off part way', () => {
    const { bed } = riverOf(brook, [PIT]);
    expect(Math.min(...corners(bed).map((c) => c.z))).toBeLessThanOrEqual(-PIT.depth);
  });
});

describe('its banks', () => {
  it('are foam along both sides of water, on the bank, and lava and ice have none', () => {
    const { foam } = riverOf(brook, [PIT]);
    const { length } = courseOf(brook);
    expect(foam).not.toBeNull();
    const sides = [0, 0];
    for (const c of corners(foam!)) {
      if (c.along > length || c.along < 0) continue;
      const off = offCourse(brook, c.x, c.y);
      expect(Math.abs(Math.abs(off.across) - off.width / 2), 'on the bank').toBeLessThan(
        FLOW_LOOK.water.foamWidth + 0.6,
      );
      sides[off.across > 0 ? 1 : 0]++;
    }
    expect(sides[0]).toBeGreaterThan(50);
    expect(sides[1]).toBeGreaterThan(50);
    expect(riverOf(laid('lava'), [PIT]).foam).toBeNull();
    expect(riverOf(laid('ice'), [PIT]).foam).toBeNull();
  });

  it.each([
    ['water', 'hollow', -1],
    ['lava', 'east-gallery', -1],
    ['ice', 'north-vault', 1],
  ] as const)('leave the floor beside %s marked by it, and the floor away from it as it was', (flow, id, way) => {
    const look = groundLook(specOf(id));
    const river = laid(flow);
    const wet = groundPaint(look, [], [river]),
      dry = groundPaint(look, []);
    const light = (t: readonly number[]) => t[0] + t[1] + t[2];
    let marked = 0,
      n = 0;
    for (let along = 2; along < courseOf(river).length - 2; along += 0.5)
      for (const side of [-1, 1]) {
        const { width } = offCourse(river, ...onCourse(river, along));
        const [x, y] = onCourse(river, along, side * (width / 2 + 0.3));
        marked += (light(wet.floor(x, y, 9)) / light(dry.floor(x, y, 9)) - 1) * way;
        n++;
        const [fx, fy] = onCourse(river, along, side * (width / 2 + 5));
        if (offCourse(river, fx, fy).away > width / 2 + 4) expect(wet.floor(fx, fy, 9)).toEqual(dry.floor(fx, fy, 9));
      }
    expect(marked / n, 'by a quarter or more, on the whole').toBeGreaterThan(0.25);
  });
});
