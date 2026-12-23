import { describe, expect, it } from 'vitest';
import { EXIT, TILE, chamberCentre, rockish, tileCentre } from '../src/cave';
import { PLAIN_ROCK, SCREE_REACH, buildTerrain, floorHeight, pitsOf, rockHeight } from '../src/terrain';
import { caveOf } from './helpers';

/** The South Gallery, which has a chamber to break into and a way out to open. */
const cave = caveOf('south-gallery');
const SPEC = cave.spec;
const HOLE = cave.holes[0];
const { cols: COLS, rows: ROWS, originX: ORIGIN_X, originY: ORIGIN_Y } = cave.grid;
const hidden = SPEC.secrets.map(() => false);
const terrain = buildTerrain(cave, hidden);

/** How far a point is from the nearest tile that is rock to look at. */
function toRock(x: number, y: number, revealed: boolean[]): number {
  const tx = Math.floor((x - ORIGIN_X) / TILE),
    ty = Math.floor((y - ORIGIN_Y) / TILE);
  let best = Infinity;
  for (let oy = -2; oy <= 2; oy++) {
    for (let ox = -2; ox <= 2; ox++) {
      const nx = tx + ox,
        ny = ty + oy;
      if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && !rockish(cave.cells[ny * COLS + nx], revealed)) continue;
      const x0 = ORIGIN_X + nx * TILE,
        y0 = ORIGIN_Y + ny * TILE;
      best = Math.min(best, Math.hypot(Math.max(0, x0 - x, x - x0 - TILE), Math.max(0, y0 - y, y - y0 - TILE)));
    }
  }
  return best;
}

describe('the terrain', () => {
  it('is the same every time it is built', () => {
    const again = buildTerrain(cave, hidden);
    expect(again.groups.map((g) => g.mesh.positions.length)).toEqual(
      terrain.groups.map((g) => g.mesh.positions.length),
    );
    expect(again.stones).toEqual(terrain.stones);
  });

  it('draws no rock over floor the dozer can drive on', () => {
    for (const g of terrain.groups) {
      const p = g.mesh.positions;
      for (let v = 0; v < p.length; v += 3) {
        // anything standing more than a little proud of the floor is over rock, or a whisker from it
        if (p[v + 2] > 1 && toRock(p[v], p[v + 1], hidden) > 0.25)
          expect.fail(
            `surface ${p[v + 2].toFixed(2)} high over the floor at ${p[v].toFixed(1)},${p[v + 1].toFixed(1)}`,
          );
      }
    }
  });

  it('keeps the floor under what rests on it', () => {
    for (let x = -60; x <= 60; x += 1.7)
      for (let y = -40; y <= 40; y += 1.3) expect(floorHeight(cave.holes, x, y)).toBeLessThanOrEqual(0);
    // level where it meets the collar round the hole
    expect(floorHeight(cave.holes, HOLE.x + HOLE.radius + 0.4, HOLE.y)).toBeCloseTo(0, 6);
  });

  it('is two skins, the floor’s and the rock’s, every triangle whole and facing up', () => {
    expect(terrain.groups.map((g) => g.rock)).toEqual([false, true]);
    for (const { mesh, of, rock } of terrain.groups) {
      const { positions: p, normals: n, indices } = mesh;
      expect(indices.length % 3).toBe(0);
      expect(n.length).toBe(p.length);
      expect(of.length).toBe(p.length / 3);
      const used = new Uint8Array(of.length);
      for (let t = 0; t < indices.length; t += 3) {
        const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
        for (const v of [a, b, c]) used[v / 3] = 1;
        const up = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
        if (up <= 0) expect.fail(`a triangle of ${rock ? 'rock' : 'floor'} at ${p[a]},${p[a + 1]} faces down`);
      }
      expect(
        used.every((u) => u === 1),
        'and no corner that nothing uses',
      ).toBe(true);
      for (let v = 0; v < n.length; v += 3)
        if (Math.abs(Math.hypot(n[v], n[v + 1], n[v + 2]) - 1) > 1e-3 || n[v + 2] < 0)
          expect.fail(`the normal at ${p[v]},${p[v + 1]} is not one`);
    }
  });

  it('shares its corners, so the light runs over it and stops only at a ledge', () => {
    for (const { mesh, of, rock } of terrain.groups) {
      const triangles = mesh.indices.length / 3;
      // broken up, it had three corners a triangle; a skin has about half a one, and more only where it is cut by ledges
      expect(of.length / triangles, rock ? 'rock' : 'floor').toBeLessThan(rock ? 1.3 : 0.7);
      for (let v = 0; v < of.length; v++) {
        const k = of[v];
        if (mesh.positions[v * 3 + 2] !== terrain.samples.z[k]) expect.fail('a corner is not at its sample point');
      }
    }
  });

  it('leaves out the ground round each hole and drain, and says where it stops, all the way round', () => {
    for (const id of ['south-gallery', 'west-gallery', 'deep']) {
      const c = caveOf(id),
        built = buildTerrain(
          c,
          c.spec.secrets.map(() => false),
        );
      const floor = built.groups[0].mesh.positions,
        at = new Set<string>();
      for (let v = 0; v < floor.length; v += 3) at.add([floor[v], floor[v + 1], floor[v + 2]].join());
      const pits = pitsOf(c);
      expect(built.rims).toHaveLength(pits.length);
      pits.forEach((pit, k) => {
        const rim = built.rims[k];
        let turned = 0;
        rim.forEach(([x, y, z], i) => {
          expect(at.has([x, y, z].join()), `${id} hole ${k}: rim point ${i} is a corner of the floor`).toBe(true);
          expect(Math.hypot(x - pit.x, y - pit.y), `${id} hole ${k}: rim point ${i}`).toBeGreaterThan(pit.radius + 1);
          const [u, v] = rim[(i + 1) % rim.length];
          const step = Math.atan2(
            (x - pit.x) * (v - pit.y) - (y - pit.y) * (u - pit.x),
            (x - pit.x) * (u - pit.x) + (y - pit.y) * (v - pit.y),
          );
          expect(step, `${id} hole ${k}: anticlockwise from ${i}`).toBeGreaterThan(0);
          turned += step;
        });
        expect(turned, `${id} hole ${k}: once round`).toBeCloseTo(Math.PI * 2, 6);
        // nothing is drawn inside it, and nothing but floor was left out
        for (const g of built.groups)
          for (let v = 0; v < g.mesh.positions.length; v += 3)
            if (Math.hypot(g.mesh.positions[v] - pit.x, g.mesh.positions[v + 1] - pit.y) < pit.radius + 1)
              expect.fail(`${id}: ground drawn over hole ${k}`);
        const s = built.samples;
        for (let q = 0; q < s.depth.length; q++)
          if (s.depth[q] > 0 && Math.max(Math.abs(s.x[q] - pit.x), Math.abs(s.y[q] - pit.y)) < pit.radius + 2)
            expect.fail(`${id}: rock left out round hole ${k}`);
      });
    }
  });

  it('keeps boulders from bulging far over the floor', () => {
    for (const s of terrain.stones) {
      if (s.size[0] < 0.7) continue; // grit
      expect(toRock(s.x, s.y, hidden), `boulder at ${s.x.toFixed(1)},${s.y.toFixed(1)}`).toBeLessThan(1.2);
    }
  });

  it('takes the rock away from a chamber once it is broken into', () => {
    const k = 0;
    const [cx, cy] = chamberCentre(cave, k);
    const highest = (t: typeof terrain) => {
      let top = -Infinity;
      for (const g of t.groups) {
        const p = g.mesh.positions;
        for (let v = 0; v < p.length; v += 3)
          if (Math.hypot(p[v] - cx, p[v + 1] - cy) < 3.2) top = Math.max(top, p[v + 2]);
      }
      return top;
    };
    expect(highest(terrain)).toBeGreaterThan(2);
    expect(
      highest(
        buildTerrain(
          cave,
          SPEC.secrets.map((_, j) => j === k),
        ),
      ),
    ).toBeLessThan(0.5);
  });

  it('takes the rock away from the way out once it is open, and keeps it while it is shut', () => {
    const exits = [...cave.cells.keys()].filter((t) => cave.cells[t] === EXIT);
    const tall = (t: typeof terrain, tile: number) => {
      const [x, y] = tileCentre(cave.grid, tile % COLS, (tile / COLS) | 0);
      let top = -Infinity;
      for (const g of t.groups) {
        const p = g.mesh.positions;
        for (let v = 0; v < p.length; v += 3)
          if (Math.hypot(p[v] - x, p[v + 1] - y) < 3.2) top = Math.max(top, p[v + 2]);
      }
      return top;
    };
    // a tile in the middle of the way out, well clear of the floor it meets
    const inside = exits[exits.length >> 1];
    expect(tall(terrain, inside), 'shut').toBeGreaterThan(2);
    expect(tall(buildTerrain(cave, hidden, undefined, true), inside), 'open').toBeLessThan(0.5);
  });

  it('meets the floor at a slope and not a step, and climbs from there', () => {
    // the first sample row into the rock, the half tile, and the tile: rising, and gently at first
    const rows = [TILE / 4, TILE / 2, TILE];
    const heights = rows.map(() => [] as number[]);
    for (let x = -80; x <= 80; x += 2.3)
      for (let y = -50; y <= 50; y += 1.9) rows.forEach((d, k) => heights[k].push(rockHeight(x, y, d, PLAIN_ROCK)));
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const [first, half, tile] = heights.map(mean);
    // under 35 degrees over the first sample row, everywhere on average and nowhere a cliff
    expect(first / (TILE / 4)).toBeLessThan(Math.tan((35 * Math.PI) / 180));
    expect(Math.max(...heights[0])).toBeLessThan(1.1);
    expect(half).toBeGreaterThan(first);
    expect(tile).toBeGreaterThan(half * 1.3);
    // and still rock by the tile: tall enough to read as a wall
    expect(tile).toBeGreaterThan(1.5);
  });

  it('sheds a skirt of scree along the foot, thick against the wall and thinning out, none of it tall', () => {
    const grit = terrain.stones.filter((s) => s.size[0] < 0.7);
    const edge = (s: (typeof grit)[number]) => toRock(s.x, s.y, hidden);
    const within = (lo: number, hi: number) => grit.filter((s) => edge(s) >= lo && edge(s) < hi);
    const floorSamples = (lo: number, hi: number) => {
      let n = 0;
      const sm = terrain.samples;
      for (let k = 0; k < sm.depth.length; k++) {
        if (sm.depth[k] !== 0) continue;
        const e = toRock(sm.x[k], sm.y[k], hidden);
        if (e >= lo && e < hi) n++;
      }
      return n;
    };
    const density = (lo: number, hi: number) => within(lo, hi).length / floorSamples(lo, hi);
    // most of the floor right at the wall has something on it; well out, little does
    expect(density(0, 1)).toBeGreaterThan(0.5);
    expect(density(0, 1)).toBeGreaterThan(density(SCREE_REACH, SCREE_REACH + 3) * 3);
    // the chunks against the wall are bigger than the grit further out
    const meanSize = (xs: typeof grit) => xs.reduce((n, s) => n + s.size[0], 0) / xs.length;
    expect(meanSize(within(0, 1))).toBeGreaterThan(meanSize(within(2, SCREE_REACH)) * 1.3);
    // nothing on the floor proper so tall a coin could hide behind it; the boulders at the very foot are the rock's
    for (const s of grit)
      if (edge(s) > 0.05)
        expect(s.size[2], `scree at ${s.x.toFixed(1)},${s.y.toFixed(1)} too tall`).toBeLessThanOrEqual(0.6);
  });

  it('builds in well under a frame of thought', () => {
    const t0 = performance.now();
    buildTerrain(cave, hidden);
    expect(performance.now() - t0).toBeLessThan(400);
  });
});
