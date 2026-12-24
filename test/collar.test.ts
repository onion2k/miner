/**
 * The collar round a hole, which is what says that a hole is where to push things and a drain is not: that every hole has
 * one and no drain has, that it stops where the physics drops a coin, that it is flush with the floor, that its arrows
 * point in, and that a river running to the hole has nothing of it poking up through the water
 * (`docs/plans/hole-collar.md`, criteria 1 to 5).
 */
import { describe, expect, it } from 'vitest';
import type { GameGroup } from 'artshape-render/game/renderer';
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { nearHole, type HoleSpec } from '../src/cave';
import { COLLAR_WIDTH, collarOf, gateOf, type Gate } from '../src/collar';
import { COLLAR_STEEL } from '../src/materials';
import { riverOf } from '../src/river';
import { StaticScene, type StaticState } from '../src/scene-static';
import { floorHeight, pitsOf } from '../src/terrain';
import { IDS, caveOf } from './helpers';
import { closed, tris } from './solid';

const RADIUS = 5.5;
const whole = collarOf(RADIUS);
/** How high a track's mark and the level of a river lie, which the steel has to be under (`tracks.ts`, `river.ts`). */
const MARKED = 0.04;

interface Corner {
  x: number;
  y: number;
  z: number;
  /** How far from the hole's middle, and on what bearing. */
  out: number;
  bearing: number;
  glow: number;
  tint: number[];
}
const corners = (m: Mesh, at = { x: 0, y: 0 }): Corner[] =>
  Array.from({ length: m.positions.length / 3 }, (_, v) => {
    const [x, y, z] = m.positions.subarray(v * 3, v * 3 + 3),
      s = m.surface!.subarray(v * SURFACE_VERTEX, (v + 1) * SURFACE_VERTEX);
    return {
      x,
      y,
      z,
      out: Math.hypot(x - at.x, y - at.y),
      bearing: Math.atan2(y - at.y, x - at.x),
      glow: s[7],
      tint: [...s.subarray(0, 3)],
    };
  });
/** The arrows glow a little and the lamps a lot, and the steel not at all. */
const isArrow = (c: Corner) => c.glow > 0 && c.glow < 0.5;
const isLamp = (c: Corner) => c.glow >= 0.5;
const turned = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** The arrows of a collar, each as its corners: a tip, and every corner that is nearer its bearing than another tip's. */
function arrowsOf(m: Mesh, at = { x: 0, y: 0 }): { tip: Corner; all: Corner[] }[] {
  const lit = corners(m, at).filter(isArrow),
    least = Math.min(...lit.map((c) => c.out));
  const out: { tip: Corner; all: Corner[] }[] = [];
  for (const c of lit)
    if (c.out < least + 0.01 && !out.some(({ tip }) => Math.abs(turned(c.bearing, tip.bearing)) < 0.01))
      out.push({ tip: c, all: [] });
  for (const c of lit)
    out
      .reduce((a, b) =>
        Math.abs(turned(c.bearing, b.tip.bearing)) < Math.abs(turned(c.bearing, a.tip.bearing)) ? b : a,
      )
      .all.push(c);
  return out;
}

/** Whether a point is under a face, seen from above. */
function under(f: number[][], x: number, y: number): boolean {
  const side = [0, 1, 2].map((k) => {
    const [a, b] = [f[k], f[(k + 1) % 3]];
    return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  });
  return side.every((s) => s >= 0) || side.every((s) => s <= 0);
}

const still = (cave: ReturnType<typeof caveOf>): StaticState => ({
  open: false,
  secrets: cave.spec.secrets.map(() => false),
  walls: cave.spec.walls.map(() => false),
  wallDamage: cave.spec.walls.map(() => 0),
  lampsBroken: [],
  belts: [],
});
/** The collars of a cave as they are drawn: every group made of their steel. */
const drawn = new Map<string, GameGroup[]>();
const drawnIn = (id: string) => {
  if (!drawn.has(id)) drawn.set(id, new StaticScene(caveOf(id)).groups(still(caveOf(id))));
  return drawn.get(id)!;
};
const collars = (id: string) => drawnIn(id).filter((g) => g.surface === COLLAR_STEEL);

describe('the collar round a hole', () => {
  it('goes all the way round it, an arrow every twelfth of the way and a lamp between each and the next', () => {
    expect(arrowsOf(whole)).toHaveLength(12);
    const lamps = new Set(
      corners(whole)
        .filter(isLamp)
        .map((c) => Math.round(((c.bearing + Math.PI * 2) / (Math.PI * 2)) * 12 - 0.5) % 12),
    );
    expect(lamps.size).toBe(12);
  });

  it('stops where a coin falls: nothing of it is inside the hole the physics has, at a corner or between two', () => {
    const { positions: p, indices } = whole;
    let least = Infinity;
    for (let t = 0; t < indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [indices[t + k] * 3, indices[t + ((k + 1) % 3)] * 3];
        least = Math.min(least, Math.hypot((p[a] + p[b]) / 2, (p[a + 1] + p[b + 1]) / 2), Math.hypot(p[a], p[a + 1]));
      }
    expect(least).toBeGreaterThanOrEqual(RADIUS);
    expect(least, 'and it comes right up to it').toBeLessThan(RADIUS + 0.05);
    expect(Math.max(...corners(whole).map((c) => c.out))).toBeLessThanOrEqual(RADIUS + COLLAR_WIDTH + 1e-6);
  });

  it('is flush: its steel over the floor and under the track marks, its lamps too low to be seen to stop a coin', () => {
    const all = corners(whole);
    const faces = all.filter(isArrow);
    for (const { z } of faces) {
      expect(z).toBeGreaterThan(0.01);
      expect(z).toBeLessThan(MARKED);
    }
    expect(Math.max(...all.map((c) => c.z))).toBeLessThanOrEqual(0.3);
  });

  it('points every arrow at the middle: its tip nearest the hole and on its own middle line, its arms behind', () => {
    for (const { tip, all } of arrowsOf(whole)) {
      const across = all.map((c) => turned(c.bearing, tip.bearing)),
        [left, right] = [Math.max(...across), -Math.min(...across)];
      expect(left, 'as far to one side as the other').toBeCloseTo(right, 4);
      const arms = all.filter((_, i) => Math.abs(across[i]) > left * 0.99);
      expect(Math.min(...arms.map((c) => c.out)) - tip.out, 'its arms are further out than its tip').toBeGreaterThan(
        0.6,
      );
    }
  });

  it('is green where it gives light, as a belt is where it delivers', () => {
    const lit = corners(whole).filter((c) => c.glow > 0);
    for (const {
      tint: [r, g, b],
    } of lit)
      expect(g).toBeGreaterThan(Math.max(r, b) * 1.4);
  });

  it('is closed and faces out, and costs little', () => {
    for (const m of [whole, collarOf(RADIUS, [{ from: [0.4, 0.55], to: [2.1, 1.9] }])]) {
      const { open, insideOut, volume } = closed(m);
      expect(open).toBe(0);
      expect(insideOut).toBe(0);
      expect(volume).toBeGreaterThan(0);
    }
    expect(tris(whole)).toBeLessThanOrEqual(6000);
  });

  it('leaves the way open where something runs in, and closes up to it on either side', () => {
    const whole = Math.PI * 2;
    for (const { from, to } of [
      { from: [0.4, 0.4], to: [2.1, 2.1] },
      { from: [2.6, 2.75], to: [4.4, 4.2] },
      { from: [-0.5, -0.35], to: [0.5, 0.6] },
    ] satisfies Gate[]) {
      const past = corners(collarOf(RADIUS, [{ from, to }])).map(({ bearing, out }) => {
        const share = Math.max(0, Math.min(1, (out - RADIUS) / COLLAR_WIDTH));
        const [a, b] = [from, to].map((side) => side[0] + (side[1] - side[0]) * share);
        return { from: (((bearing - a) % whole) + whole) % whole, wide: b - a };
      });
      const over = past.map((c) => c.from - c.wide);
      const inside = past.filter((c) => c.from > 0.01 && c.from < c.wide - 0.01);
      expect(inside, 'steel in the gate').toEqual([]);
      expect(Math.min(...over.filter((d) => d > -0.01)), 'up to one side').toBeLessThan(0.02);
      expect(whole - Math.max(...past.map((c) => c.from)), 'and the other').toBeLessThan(0.02);
    }
  });
});

describe('the collars of the caves', () => {
  it.each(IDS)('in %s: one round every hole, and none round a drain', (id) => {
    const cave = caveOf(id),
      groups = collars(id);
    expect(groups).toHaveLength(1);
    const reach = COLLAR_WIDTH + RADIUS + 0.01;
    const count = (h: HoleSpec) => {
      const near = corners(groups[0].mesh, h).filter((c) => c.out < reach);
      return { corners: near.length, arrows: near.filter(isArrow).length };
    };
    for (const h of cave.holes) expect(count(h).arrows, `the hole at ${h.x}, ${h.y}`).toBeGreaterThan(0);
    for (const d of cave.drains) expect(count(d).corners, `the drain at ${d.x}, ${d.y}`).toBe(0);
    const held = cave.holes.reduce((n, h) => n + count(h).corners, 0);
    expect(held, 'and nothing of it anywhere else').toBe(groups[0].mesh.positions.length / 3);
  });

  it.each(IDS)('in %s: over the floor wherever it lies, and clear of the rivers that run in', (id) => {
    const cave = caveOf(id),
      pits = pitsOf(cave);
    const [{ mesh }] = collars(id);
    const over = corners(mesh)
      .filter(isArrow)
      .map((c) => c.z - floorHeight(pits, c.x, c.y));
    expect(Math.min(...over)).toBeGreaterThan(0.01);

    // a river's faces that show: those with none of them under the floor
    const water = cave.currents.flatMap((c) => {
      const { positions: p, indices } = riverOf(c, pits).bed.mesh;
      return Array.from({ length: indices.length / 3 }, (_, t) =>
        [0, 1, 2].map((k) => [...p.subarray(indices[t * 3 + k] * 3, indices[t * 3 + k] * 3 + 3)]),
      ).filter((f) =>
        f.every(
          ([x, y, z]) => nearHole(cave.holes, x, y, COLLAR_WIDTH + 1) && z > floorHeight(pits, x, y) - 0.02 && z > -0.2,
        ),
      );
    });
    const wet = (x: number, y: number) => water.some((f) => under(f, x, y));
    const { positions: p, indices } = mesh;
    const drowned = Array.from({ length: indices.length / 3 }, (_, t) =>
      [0, 1].map((r) => [0, 1, 2].reduce((sum, k) => sum + p[indices[t * 3 + k] * 3 + r], 0) / 3),
    ).filter(([x, y]) => wet(x, y));
    expect(drowned, 'steel in the river').toEqual([]);
    // and going round, near the hole and far from it, there is steel or there is a river, but for a little where the bank wanders and the steel is cut straight
    const steel = (h: HoleSpec) =>
      Array.from({ length: indices.length / 3 }, (_, t) =>
        [0, 1, 2].map((k) => [...p.subarray(indices[t * 3 + k] * 3, indices[t * 3 + k] * 3 + 3)]),
      ).filter((f) => f.every(([x, y, z]) => z > 0 && Math.hypot(x - h.x, y - h.y) < RADIUS + COLLAR_WIDTH + 0.01));
    for (const h of cave.holes) {
      const plates = steel(h);
      for (const out of [0.3, 1.2, 2.2]) {
        const STEPS = 360,
          r = RADIUS + out;
        const bare = Array.from({ length: STEPS }, (_, k) => {
          const a = (k / STEPS) * Math.PI * 2,
            [x, y] = [h.x + Math.cos(a) * r, h.y + Math.sin(a) * r];
          return !wet(x, y) && !plates.some((f) => under(f, x, y));
        });
        let run = 0,
          most = 0;
        for (const b of [...bare, ...bare]) most = Math.max(most, (run = b ? run + 1 : 0));
        expect((most / STEPS) * Math.PI * 2 * r, `bare floor ${out} out from the hole at ${h.x}, ${h.y}`).toBeLessThan(
          0.5,
        );
      }
    }
  });

  it.each(IDS)('in %s: no stone lying on it', (id) => {
    const { holes } = caveOf(id);
    const lying = drawnIn(id)
      .filter((g) => g.spans?.of === 'placements')
      .flatMap((g) =>
        Array.from({ length: g.count ?? 0 }, (_, i) => [g.matrices[i * 16 + 12], g.matrices[i * 16 + 13]]),
      );
    expect(lying.length).toBeGreaterThan(0);
    expect(lying.filter(([x, y]) => nearHole(holes, x, y, COLLAR_WIDTH))).toEqual([]);
  });

  it('is where a river runs in that there is a gate, and a river that runs elsewhere has none', () => {
    const hollow = caveOf('hollow'),
      south = caveOf('south-gallery');
    const bed = (c: typeof hollow) => riverOf(c.currents[0], pitsOf(c)).bed.mesh;
    const gate = gateOf(hollow.holes[0], bed(hollow))!;
    expect(gate.to[0] - gate.from[0]).toBeGreaterThan(0.6);
    expect(gate.to[1] - gate.from[1], 'which takes less of the way round further out').toBeLessThan(
      gate.to[0] - gate.from[0],
    );
    expect(gateOf(south.holes[0], bed(south)), 'the South Gallery’s runs to a drain').toBeNull();
  });
});
