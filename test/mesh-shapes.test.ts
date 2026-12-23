/**
 * What made things are made with. A shape that is wound inside out, or has a hole in it, is a shape with the dark showing
 * through, and which way it is wrong is not to be told from the numbers of the thing it is part of: so each is held here
 * to being closed, to facing out, and to taking up what it is said to.
 */
import { describe, expect, it } from 'vitest';
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { creased, ears, finished, put, separate, shop, skin, type V2, type V3 } from '../src/shapes';

const corner = (m: Mesh, i: number): V3 => [...m.positions.subarray(i * 3, i * 3 + 3)] as V3;
/** What it holds, by its faces: less than nothing if they face in, and wrong if any is missing. */
function volume(m: Mesh): number {
  let v = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(m, m.indices[t + k]));
    v +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6;
  }
  return v;
}
/** How many of its edges do not have one face on each side, going opposite ways. */
function open(m: Mesh): number {
  const edges = new Map<string, number>();
  const at = (i: number) =>
    corner(m, i)
      .map((x) => Math.round(x * 1e4) || 0)
      .join();
  for (let t = 0; t < m.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [at(m.indices[t + k]), at(m.indices[t + ((k + 1) % 3)])];
      if (a === b) continue;
      edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
      edges.set(`${b}|${a}`, (edges.get(`${b}|${a}`) ?? 0) - 1);
    }
  return [...edges.values()].filter((n) => n !== 0).length;
}
/** How far any of its faces is turned from the way its corners are lit, as the least cosine. */
function agrees(m: Mesh): number {
  let least = 1;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [i, j, k] = m.indices.subarray(t, t + 3),
      [a, b, c] = [i, j, k].map((v) => corner(m, v));
    const u = b.map((x, q) => x - a[q]),
      v = c.map((x, q) => x - a[q]);
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      l = Math.hypot(...f);
    if (l < 1e-7) continue;
    for (const q of [i, j, k]) least = Math.min(least, f.reduce((s, x, d) => s + x * m.normals[q * 3 + d], 0) / l);
  }
  return least;
}

const NOTCHED: V2[] = [
  [0, 0],
  [4, 0],
  [4, 3],
  [2.5, 3],
  [2.5, 1],
  [1.5, 1],
  [1.5, 3],
  [0, 3],
];

for (const small of [false, true]) {
  const s = shop(small);
  describe(small ? 'cut for something small' : 'cut for something big', () => {
    const shapes: [string, Mesh, number][] = [
      ['a box', s.box(2, 3, 1, 0.05), 6],
      ['a round box', s.box(2, 3, 1, 0.2), 6],
      ['a square box', s.box(2, 3, 1, 0), 6],
      ['a plate', s.plate(NOTCHED, 0.5, 0.07), 5],
      ['a wheel', s.wheel([[1, -0.5], [1, 0.5], [0, 0.5]].concat([]) as V2[], 0, 0, 0, 24), NaN], // prettier-ignore
      ['a rod', s.rod(0.5, [1, 2, 3], [4, -1, 5], 24, 0.03), Math.PI * 0.25 * Math.hypot(3, 3, 2)],
    ];
    for (const [name, mesh, whole] of shapes) {
      it(`${name} faces out${Number.isNaN(whole) ? '' : ', is closed, and is as big as it is said to be'}`, () => {
        expect(agrees(mesh), 'lit from the side it faces').toBeGreaterThan(0.5);
        if (Number.isNaN(whole)) return;
        expect(open(mesh), 'edges with nothing on one side').toBe(0);
        expect(volume(mesh)).toBeLessThanOrEqual(whole * 1.0001);
        expect(volume(mesh)).toBeGreaterThan(whole * (small ? 0.8 : 0.9));
      });
    }
  });
}

describe('an outline cut into triangles', () => {
  it('covers it once, notch and all', () => {
    const area = (p: V2, q: V2, r: V2) => ((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2;
    const teeth: V2[] = Array.from({ length: 44 }, (_, i) => {
      const a = (i / 44) * Math.PI * 2,
        r = i % 4 < 2 ? 0.75 : 0.6;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    for (const outline of [NOTCHED, teeth]) {
      const whole = outline.reduce((sum, p, i) => {
        const q = outline[(i + 1) % outline.length];
        return sum + (p[0] * q[1] - q[0] * p[1]) / 2;
      }, 0);
      const cut = ears(outline);
      expect(cut).toHaveLength((outline.length - 2) * 3);
      let sum = 0;
      for (let k = 0; k < cut.length; k += 3) {
        const a = area(outline[cut[k]], outline[cut[k + 1]], outline[cut[k + 2]]);
        expect(a, 'none of it turned over').toBeGreaterThanOrEqual(-1e-9);
        sum += a;
      }
      expect(sum).toBeCloseTo(whole, 6);
    }
  });
});

describe('a skin over ribs', () => {
  it('is closed at both ends and faces out', () => {
    const rib = (x: number): V3[] => [
      [x, 0, 0],
      [x, 1, 0],
      [x, 1, 2],
      [x, 0, 2],
    ];
    const made = skin([rib(0), rib(1), rib(3)], 0.7);
    expect(open(made)).toBe(0);
    expect(volume(made)).toBeCloseTo(6, 5);
    expect(agrees(made)).toBeGreaterThan(0.99);
  });
});

describe('a crease', () => {
  it('is hard where the turn is sharp and smooth where it is slight', () => {
    const roof = (rise: number) => creased([0, 0, 0, 0, 1, 0, 1, 0, rise, 1, 1, rise, 2, 0, 0, 2, 1, 0], [0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5], 0.8); // prettier-ignore
    expect(roof(0.1).positions.length / 3, 'the ridge shared').toBe(6);
    expect(roof(2).positions.length / 3, 'the ridge split').toBe(8);
  });
});

describe('a finish', () => {
  it('wears a box and a plate along their edges and nowhere on their faces, however big a face is', () => {
    const s = shop(false);
    const outline: V2[] = [
      [0, 0],
      [4, 0],
      [4, 2],
      [0, 3],
    ];
    for (const [name, mesh] of [
      ['a box', finished(s.box(4, 3, 2, 0.1))],
      ['a plate', finished(s.plate(outline, 1, 0.1))],
    ] as const) {
      /** How worn a triangle is at each of its corners, for those lying flat along one of the three ways and those not. */
      const flat: number[] = [],
        slant: number[] = [];
      for (let k = 0; k < mesh.indices.length; k += 3) {
        const [a, b, c] = [0, 1, 2].map((q) => mesh.indices[k + q]);
        const p = (i: number, w: number) => mesh.positions[i * 3 + w];
        const level = [0, 1, 2].some((w) => Math.abs(p(a, w) - p(b, w)) + Math.abs(p(a, w) - p(c, w)) < 1e-6);
        for (const i of [a, b, c]) (level ? flat : slant).push(mesh.surface![i * SURFACE_VERTEX + 4]);
      }
      expect(flat.length, `${name}: faces`).toBeGreaterThan(20);
      expect(Math.max(...flat), `${name}: its faces`).toBe(0);
      expect(Math.max(...slant), `${name}: its edges`).toBeGreaterThan(0.4);
    }
  });

  it('goes with a piece wherever it is put, and wears its edges and not its faces', () => {
    const s = shop();
    const made = finished(s.box(2, 2, 2, 0.1), { tint: [0.5, 1, 1.5], metal: 1, rough: 0.7, glow: 0.2, open: (_, __, z) => (z > 0 ? 1 : 0.5) }); // prettier-ignore
    const moved = put(made, [5, 0, 0], [0.3, 0.2, 0.1]);
    expect(moved.surface).toEqual(made.surface);
    const at = (k: number) =>
      Array.from({ length: made.positions.length / 3 }, (_, v) => made.surface![v * SURFACE_VERTEX + k]);
    expect(at(1)).toEqual(at(1).map(() => 1));
    expect(new Set(at(3))).toEqual(new Set([1, 0.5]));
    expect(Math.max(...at(4)), 'no more than all of it').toBeLessThanOrEqual(1);
    // a plate's bevels are where it is worn, and the middle of a broad face is not
    const plate = finished(s.plate(NOTCHED, 0.5, 0.07));
    const worn = Array.from({ length: plate.positions.length / 3 }, (_, v) => plate.surface![v * SURFACE_VERTEX + 4]);
    expect(Math.max(...worn)).toBeGreaterThan(0.4);
    expect(Math.min(...finished(s.plate(NOTCHED, 0.5, 0.07), { edge: 0 }).surface!.filter((_, i) => i % SURFACE_VERTEX === 4))).toBe(0); // prettier-ignore
  });
});

describe('a mesh with its corners parted', () => {
  it('is the same mesh, each triangle with three corners of its own and all that went with them', () => {
    const m = finished(shop().plate(NOTCHED, 0.5, 0.07)),
      own = separate(m);
    expect(m.positions.length, 'it did share some').toBeLessThan(m.indices.length * 3);
    expect([...own.indices]).toEqual([...m.indices].map((_, c) => c));
    for (const [from, to, stride] of [
      [m.positions, own.positions, 3],
      [m.normals, own.normals, 3],
      [m.uvs, own.uvs, 2],
      [m.surface!, own.surface!, SURFACE_VERTEX],
    ] as const) {
      expect(to.length).toBe(m.indices.length * stride);
      m.indices.forEach((v, c) => {
        for (let k = 0; k < stride; k++)
          if (to[c * stride + k] !== from[v * stride + k]) expect.fail(`corner ${c} has lost something`);
      });
    }
    expect(volume(own)).toBeCloseTo(volume(m), 6);
    expect(separate({ ...m, surface: undefined }).surface, 'and none is made up').toBeUndefined();
  });
});
