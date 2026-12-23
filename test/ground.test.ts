/**
 * How the ground is coloured: by where it is and never by which triangle it is part of, so that no line shows but one
 * that is there; every cave from its own shades; and light enough, or dark enough, for what lies on it to be seen.
 */
import { describe, expect, it } from 'vitest';
import type { GroupSurface } from 'artshape-render/game/surface';
import { SURFACE_VERTEX } from 'artshape-render/mesh/types';
import { RUN } from '../src/caves';
import { biomeStyle, groundLook } from '../src/biomes';
import { FOOT_BAND, FOOT_TONE, GROUND, groundPaint, painted, pressed } from '../src/ground';
import { SKINS } from '../src/materials';
import { mouthOf } from '../src/mouth';
import { COIN_COLOUR } from '../src/palette';
import { join } from '../src/shapes';
import { makeReliefs } from '../src/surfaces';
import { buildTerrain, pitsOf } from '../src/terrain';
import { caveOf } from './helpers';

const IDS = RUN.map((c) => c.id);
const BUILT = new Map(
  IDS.map((id) => {
    const cave = caveOf(id);
    const terrain = buildTerrain(
      cave,
      cave.spec.secrets.map(() => false),
      biomeStyle(cave.spec),
    );
    const paint = groundPaint(groundLook(cave.spec), pitsOf(cave));
    return [id, { cave, terrain, paint, meshes: painted(terrain, paint) }] as const;
  }),
);
const luma = (c: readonly number[]) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

describe('the paint on the ground', () => {
  it.each(IDS)('of %s goes by the place, one colour however many triangles meet there and however they lie', (id) => {
    const { terrain, meshes } = BUILT.get(id)!;
    const at = new Map<number, number[]>();
    let met = 0;
    terrain.groups.forEach(({ of }, g) => {
      const s = meshes[g].surface!;
      expect(s.length).toBe(of.length * SURFACE_VERTEX);
      for (let v = 0; v < of.length; v++) {
        const mine = [...s.subarray(v * SURFACE_VERTEX, v * SURFACE_VERTEX + 3)];
        for (const c of mine) if (!(c >= 0 && c <= 2)) expect.fail(`${id}: a colour of ${c} at a corner`);
        const there = at.get(of[v]);
        if (!there) at.set(of[v], mine);
        else {
          // split at a ledge, the two sides are lit by how each lies, and are still one colour: or a lone level triangle
          // in the face of a cliff is the colour of the tops, with a hard edge all round it
          met++;
          if (mine.some((c, i) => c !== there[i]))
            expect.fail(`${id}: two colours at one place, ${there.join()} and ${mine.join()}`);
        }
      }
    });
    expect(met, 'corners that share a place').toBeGreaterThan(100);
  });

  it('is darker along the foot of the rock than out on the open floor', () => {
    for (const id of IDS) {
      const { terrain, paint } = BUILT.get(id)!;
      const s = terrain.samples;
      const foot: number[] = [],
        open: number[] = [];
      for (let k = 0; k < s.depth.length; k += 3) {
        if (s.depth[k] !== 0) continue;
        if (s.edge[k] < 0.5) foot.push(luma(paint.floor(s.x[k], s.y[k], s.edge[k])));
        else if (s.edge[k] > FOOT_BAND + 1.5) open.push(luma(paint.floor(s.x[k], s.y[k], s.edge[k])));
      }
      const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      expect(mean(foot), id).toBeLessThan(mean(open) * 0.9);
    }
  });

  it('runs from one colour to the next, and never jumps, however close two places are', () => {
    const NEAR = 0.05;
    for (const id of IDS) {
      const { terrain, paint } = BUILT.get(id)!;
      const { x, y, depth, edge } = terrain.samples;
      let most = 0;
      for (let k = 0; k < depth.length; k += 2) {
        if (depth[k] !== 0) continue;
        const a = luma(paint.floor(x[k], y[k], edge[k])),
          b = luma(paint.floor(x[k] + NEAR, y[k] + NEAR, edge[k] + NEAR));
        most = Math.max(most, Math.abs(a - b) / Math.max(a, b));
      }
      // a twentieth of a stride may change it a little and no more; two shades side by side differ by a fifth at least
      expect(most, id).toBeLessThan(0.18);
    }
  });

  it('leaves a coin lighter than the floor it lies on, in every cave', () => {
    for (const id of IDS) {
      const { terrain, paint } = BUILT.get(id)!;
      const s = terrain.samples;
      let lightest = 0;
      for (let k = 0; k < s.depth.length; k += 5)
        if (s.depth[k] === 0) lightest = Math.max(lightest, luma(paint.floor(s.x[k], s.y[k], s.edge[k])));
      expect(lightest, id).toBeLessThan(luma(COIN_COLOUR) * 0.6);
      expect(lightest, `${id}: and is not black`).toBeGreaterThan(0.03);
    }
  });

  it('is pressed darker by a track, in its own colour, in every cave', () => {
    const marks = IDS.map((id) => pressed(groundLook(caveOf(id).spec)));
    marks.forEach((mark, i) => {
      const { terrain, paint } = BUILT.get(IDS[i])!;
      const { x, y, depth, edge } = terrain.samples;
      let sum = 0,
        n = 0;
      for (let k = 0; k < depth.length; k += 7)
        if (depth[k] === 0) {
          sum += luma(paint.floor(x[k], y[k], edge[k]));
          n++;
        }
      expect(luma(mark.albedo), IDS[i]).toBeLessThan((sum / n) * 0.75);
      expect(luma(mark.albedo), IDS[i]).toBeGreaterThan(0.01);
      expect(mark.surface).toBe(SKINS[groundLook(caveOf(IDS[i]).spec).skin.floor]);
    });
    expect(new Set(marks.map((m) => m.albedo.join())).size, 'no two caves alike').toBe(IDS.length);
  });

  it('has a shade for each part of the ground, and a relief there is, in every cave', () => {
    const reliefs = makeReliefs().length;
    for (const id of IDS) {
      const look = groundLook(caveOf(id).spec);
      expect(look.floor, id).toHaveLength(FOOT_TONE + 1);
      expect(look.rock, id).toHaveLength(3);
      for (const skin of [look.skin.floor, look.skin.rock]) {
        const s: GroupSurface = SKINS[skin];
        expect(s.relief, `${id}: ${skin}`).toBeGreaterThanOrEqual(1);
        expect(s.relief, `${id}: ${skin}`).toBeLessThanOrEqual(reliefs);
        expect(s.space, `${id}: ${skin}, one field over everything that meets`).not.toBe('local');
      }
    }
    expect(GROUND.albedo).toEqual([0.5, 0.5, 0.5]);
  });
});

describe('the mouth of a hole', () => {
  it.each(IDS)('in %s joins the floor corner to corner and colour to colour, and is never over the hole', (id) => {
    const { cave, terrain, paint } = BUILT.get(id)!;
    pitsOf(cave).forEach((pit, k) => {
      const { brink, shaft } = mouthOf(pit, terrain.rims[k], paint, k >= cave.holes.length);
      const { positions: p, normals: n, indices, surface } = join(brink, shaft);
      // the floor's own stuff goes to the lip and no further, and the rock begins there: no line between them out on the floor
      for (let v = 0; v < shaft.positions.length; v += 3)
        expect(Math.hypot(shaft.positions[v] - pit.x, shaft.positions[v + 1] - pit.y)).toBeLessThan(pit.radius + 1.6);
      expect(
        Math.min(...brink.positions.filter((_, i) => i % 3 === 2)),
        'none of the floor goes down it',
      ).toBeGreaterThan(-0.2);
      const at = new Map<string, number>();
      let deepest = 0;
      for (let v = 0; v < p.length; v += 3) {
        at.set([p[v], p[v + 1], p[v + 2]].join(), v / 3);
        const out = Math.hypot(p[v] - pit.x, p[v + 1] - pit.y);
        expect(p[v + 2], 'nothing proud of the floor').toBeLessThanOrEqual(1e-6);
        // the hole the physics has is left clear all the way down: only its very bottom is inside it
        if (p[v + 2] > -pit.depth + 0.01) expect(out).toBeGreaterThanOrEqual(pit.radius - 1e-4);
        deepest = Math.min(deepest, p[v + 2]);
      }
      expect(deepest).toBeCloseTo(-pit.depth, 5);
      for (const [x, y, z, edge] of terrain.rims[k]) {
        const v = at.get([x, y, z].map(Math.fround).join());
        expect(v, `rim point ${x},${y}`).toBeDefined();
        expect(edge).toBe(terrain.samples.edge[nearest(terrain.samples, x, y)]);
        paint
          .floor(x, y, edge)
          .slice(0, 3)
          .forEach((c, q) => {
            expect(surface![v! * SURFACE_VERTEX + q] * GROUND.albedo[q]).toBeCloseTo(c, 5);
          });
      }
      // and it is the floor's own colour all the way in to the lip, lighter or darker but never another cave's sand
      for (let v = 0; v < brink.positions.length / 3; v++) {
        const [x, y] = [brink.positions[v * 3], brink.positions[v * 3 + 1]];
        const [, , , edge] = terrain.rims[k].reduce((a, b) =>
          Math.hypot(a[0] - x, a[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? a : b,
        );
        const its = GROUND.albedo.map((g, q) => g * brink.surface![v * SURFACE_VERTEX + q]),
          floor = paint.floor(x, y, edge).slice(0, 3);
        const alike = its.reduce((n, c, q) => n + c * floor[q], 0) / Math.hypot(...its) / Math.hypot(...floor);
        expect(alike, `brink at ${x},${y}`).toBeGreaterThan(0.985);
      }
      // every face of it is turned up, or in to the middle: the rock may hang over a little, but has no backs to it
      for (let t = 0; t < indices.length; t += 3) {
        const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
        const u = [0, 1, 2].map((q) => p[b + q] - p[a + q]),
          w = [0, 1, 2].map((q) => p[c + q] - p[a + q]);
        const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const inward = f[0] * (pit.x - p[a]) + f[1] * (pit.y - p[a + 1]);
        if (f[2] <= 0 && inward <= 0) expect.fail(`${id}: a face of hole ${k} is turned away`);
        if (f[0] * n[a] + f[1] * n[a + 1] + f[2] * n[a + 2] < 0) expect.fail(`${id}: hole ${k} is lit inside out`);
      }
    });
  });

  it('is dark at the bottom, and a drain’s darker round the edge than a hole’s', () => {
    const { cave, terrain, paint } = BUILT.get('south-gallery')!;
    const [hole, drain] = pitsOf(cave);
    const shade = (pit: typeof hole, k: number, isDrain: boolean) => {
      const { brink, shaft } = mouthOf(pit, terrain.rims[k], paint, isDrain);
      const { positions: p, surface: s } = join(brink, shaft);
      const lum = (keep: (out: number, z: number) => boolean) => {
        let sum = 0,
          n = 0;
        for (let v = 0; v < p.length / 3; v++)
          if (keep(Math.hypot(p[v * 3] - pit.x, p[v * 3 + 1] - pit.y) - pit.radius, p[v * 3 + 2])) {
            sum += luma([...s!.subarray(v * SURFACE_VERTEX, v * SURFACE_VERTEX + 3)]) * s![v * SURFACE_VERTEX + 3];
            n++;
          }
        return sum / n;
      };
      return { edge: lum((out, z) => out < 0.6 && z > -0.1), bottom: lum((_, z) => z < 1 - pit.depth) };
    };
    const [h, d] = [shade(hole, 0, false), shade(drain, 1, true)];
    expect(h.bottom).toBeLessThan(h.edge * 0.15);
    expect(d.edge).toBeLessThan(h.edge * 0.85);
  });
});

function nearest(s: { x: Float32Array; y: Float32Array }, x: number, y: number): number {
  for (let k = 0; k < s.x.length; k++) if (s.x[k] === x && s.y[k] === y) return k;
  return -1;
}
