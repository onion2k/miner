import { describe, expect, it } from 'vitest';
import { checkSpans, type Span } from 'artshape-render/game/frustum';
import { MATERIAL_STRIDE, PATTERN_STRIDE, TEXTURE_STRIDE, type GameGroup } from 'artshape-render/game/renderer';
import type { Mesh } from 'artshape-render/mesh/types';
import { hide, identity, placePart } from '../src/matrix';
import { spanned } from '../src/spans';
import { withSeed } from './helpers';

const SIDE = 64;

/** A mesh of the triangles given, three corners each, not shared between them. */
function meshOf(triangles: readonly number[][][]): Mesh {
  const positions = new Float32Array(triangles.flat(2));
  return {
    positions,
    normals: new Float32Array(positions.length),
    uvs: new Float32Array((positions.length / 3) * 2),
    indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i),
  };
}

/** A small triangle standing at (x, y, z). */
const at = (x: number, y: number, z = 0) => [
  [x - 1, y - 1, z],
  [x + 1, y - 1, z],
  [x, y + 2, z + 3],
];

/** `n` triangles scattered about the origin, over several squares and both sides of nought. */
const scatter = (n: number) =>
  withSeed(5, () =>
    Array.from({ length: n }, () => at(Math.random() * 500 - 250, Math.random() * 300 - 150, Math.random() * 10 - 2)),
  );

const surface = (mesh: Mesh, matrices = identity()): GameGroup => ({ mesh, matrices, materials: new Float32Array(4) });

/** A mesh off its own origin and longer one way than another, so that a box from origins alone is wrong. */
const stone = () =>
  meshOf([
    [
      [1, 0, 0],
      [7, 0, 0],
      [1, 2, 0],
    ],
    [
      [1, 0, 0],
      [7, 2, 0],
      [3, 1, 5],
    ],
  ]);

/** `n` stones, turned, tipped and stretched, each with a material that says which it was. */
function stones(n: number, capacity = n): GameGroup {
  const matrices = new Float32Array(Math.max(1, capacity) * 16),
    materials = new Float32Array(Math.max(1, capacity) * MATERIAL_STRIDE);
  withSeed(11, () => {
    for (let i = 0; i < capacity; i++) {
      const r = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
      placePart(
        matrices,
        i,
        r(-200, 200),
        r(-200, 200),
        r(-3, 3),
        r(0, 6),
        0,
        0,
        0,
        0,
        r(-1, 1),
        r(1, 4),
        r(1, 3),
        r(1, 2),
      );
      materials.set([i, i + 0.25, i + 0.5, 1], i * MATERIAL_STRIDE);
    }
  });
  if (!n) hide(matrices, 0);
  return { mesh: stone(), matrices, materials, count: n };
}

const triangleCorners = (g: GameGroup, t: number) =>
  [0, 1, 2].map((k) => {
    const v = g.mesh.indices[t * 3 + k] * 3;
    return Array.from(g.mesh.positions.subarray(v, v + 3));
  });

/** A point through a placement. */
const through = (m: Float32Array, i: number, [x, y, z]: number[]) =>
  [0, 1, 2].map((r) => m[i * 16 + r] * x + m[i * 16 + 4 + r] * y + m[i * 16 + 8 + r] * z + m[i * 16 + 12 + r]);

function inside(span: Span, point: number[], what: string) {
  for (let k = 0; k < 3; k++) {
    expect(point[k], `${what}, axis ${k}, low`).toBeGreaterThanOrEqual(span.box.min[k] - 1e-3);
    expect(point[k], `${what}, axis ${k}, high`).toBeLessThanOrEqual(span.box.max[k] + 1e-3);
  }
}

/** The square a point of the floor is in, along then down, as a number that goes up along a row and then to the next. */
const squareOf = (x: number, y: number) => Math.floor(y / SIDE) * 1000 + Math.floor(x / SIDE);
const middle = (corners: number[][]) => [0, 1].map((k) => (corners[0][k] + corners[1][k] + corners[2][k]) / 3);

function accepted(g: GameGroup) {
  const capacity = g.matrices.length / 16;
  checkSpans(g.spans!, {
    triangles: g.mesh.indices.length / 3,
    placements: Math.min(g.count ?? capacity, capacity),
    dynamic: false,
    sway: false,
    clear: false,
  });
}

describe('a group of one placement, in spans of its triangles', () => {
  const triangles = scatter(200);
  const given = surface(meshOf(triangles));
  const out = spanned(given, SIDE, 'triangles');

  it('covers the mesh, each triangle once and wound as it was', () => {
    accepted(out);
    expect(out.spans!.of).toBe('triangles');
    const key = (c: number[][]) => c.flat().join(',');
    const count = out.mesh.indices.length / 3;
    expect(count).toBe(200);
    expect(Array.from({ length: count }, (_, t) => key(triangleCorners(out, t))).sort()).toEqual(
      Array.from({ length: count }, (_, t) => key(triangleCorners(given, t))).sort(),
    );
  });

  it('keeps every corner in its span’s box, with a square to a span, along a row and then the next', () => {
    let last = -Infinity;
    out.spans!.list.forEach((s, k) => {
      const squares = new Set<number>();
      for (let t = s.first; t < s.first + s.count; t++) {
        const corners = triangleCorners(out, t);
        for (const c of corners) inside(s, c, `span ${k}`);
        const [x, y] = middle(corners);
        squares.add(squareOf(x, y));
      }
      expect(squares.size, `span ${k}`).toBe(1);
      const [square] = squares;
      expect(square, `span ${k}`).toBeGreaterThan(last);
      last = square;
    });
    expect(out.spans!.list.length).toBeGreaterThan(20);
  });

  it('keeps the order the triangles were in within a square', () => {
    const was = new Map(Array.from({ length: 200 }, (_, t) => [triangleCorners(given, t).flat().join(), t]));
    for (const s of out.spans!.list)
      for (let t = s.first + 1; t < s.first + s.count; t++)
        expect(was.get(triangleCorners(out, t).flat().join())).toBeGreaterThan(
          was.get(
            triangleCorners(out, t - 1)
              .flat()
              .join(),
          )!,
        );
  });

  it('shares the vertices and leaves what was handed in as it was', () => {
    const mesh = meshOf(triangles);
    const group = surface(mesh);
    const before = Array.from(mesh.indices),
      matrices = Array.from(group.matrices);
    const sorted = spanned(group, SIDE, 'triangles');
    expect(sorted.mesh.positions).toBe(mesh.positions);
    expect(sorted.mesh.normals).toBe(mesh.normals);
    expect(sorted.matrices).toBe(group.matrices);
    expect(sorted.materials).toBe(group.materials);
    expect(Array.from(mesh.indices)).toEqual(before);
    expect(Array.from(group.matrices)).toEqual(matrices);
    expect(group.mesh).toBe(mesh);
    expect(group.spans).toBeUndefined();
  });

  it('boxes the triangles where the placement puts them', () => {
    const m = new Float32Array(16);
    placePart(m, 0, 100, -40, 5, 0.7, 0, 0, 0, 0, 0.3, 2, 2, 2);
    const placed = spanned(surface(meshOf(scatter(50)), m), SIDE, 'triangles');
    let last = -Infinity;
    for (const s of placed.spans!.list) {
      for (let t = s.first; t < s.first + s.count; t++) {
        const corners = triangleCorners(placed, t).map((c) => through(m, 0, c));
        for (const c of corners) inside(s, c, 'placed');
        const [x, y] = middle(corners);
        expect(squareOf(x, y)).toBeGreaterThanOrEqual(last);
        last = squareOf(x, y);
      }
    }
  });

  it('puts a middle on a square’s edge in the square past it, on both sides of nought', () => {
    // middles at x = -64, -63.9, 0 and 64: three squares, the two by -64 sharing one
    const flat = (x: number) => [
      [x - 3, 0, 0],
      [x + 3, 0, 0],
      [x, 6, 0],
    ];
    const g = spanned(
      surface(meshOf([flat(64), flat(-64), flat(0), flat(-63), flat(-65), flat(63)])),
      SIDE,
      'triangles',
    );
    expect(g.spans!.list.map((s) => s.count)).toEqual([1, 2, 2, 1]);
    expect(middle(triangleCorners(g, 0))[0]).toBe(-65);
  });

  it('gives no spans to a group with nothing live, which the renderer takes', () => {
    const g = spanned({ ...surface(meshOf(scatter(4))), count: 0 }, SIDE, 'triangles');
    expect(g.spans).toBeUndefined();
    expect(g.count).toBe(0);
  });
});

describe('a group of many placements, in spans of them', () => {
  const given = stones(150);
  const out = spanned(given, SIDE, 'placements');
  const idOf = (g: GameGroup, i: number) => g.materials![i * MATERIAL_STRIDE];

  it('covers the group, each placement once, with its own material', () => {
    accepted(out);
    expect(out.spans!.of).toBe('placements');
    expect(out.mesh).toBe(given.mesh);
    const seen = new Set<number>();
    for (let i = 0; i < 150; i++) {
      const was = idOf(out, i);
      seen.add(was);
      expect(Array.from(out.matrices.subarray(i * 16, i * 16 + 16))).toEqual(
        Array.from(given.matrices.subarray(was * 16, was * 16 + 16)),
      );
      expect(Array.from(out.materials!.subarray(i * 4, i * 4 + 4))).toEqual([was, was + 0.25, was + 0.5, 1]);
    }
    expect(seen.size).toBe(150);
  });

  it('keeps every corner of every placed mesh in its span’s box, however it is turned and stretched', () => {
    const p = out.mesh.positions;
    out.spans!.list.forEach((s, k) => {
      for (let i = s.first; i < s.first + s.count; i++)
        for (let v = 0; v < p.length; v += 3)
          inside(s, through(out.matrices, i, [p[v], p[v + 1], p[v + 2]]), `span ${k}`);
    });
  });

  it('has one square to a span, along a row and then the next, in the order they were in', () => {
    let last = -Infinity;
    for (const s of out.spans!.list) {
      const square = squareOf(out.matrices[s.first * 16 + 12], out.matrices[s.first * 16 + 13]);
      expect(square).toBeGreaterThan(last);
      last = square;
      for (let i = s.first + 1; i < s.first + s.count; i++) {
        expect(squareOf(out.matrices[i * 16 + 12], out.matrices[i * 16 + 13])).toBe(square);
        expect(idOf(out, i)).toBeGreaterThan(idOf(out, i - 1));
      }
    }
    expect(out.spans!.list.length).toBeGreaterThan(10);
  });

  it('moves a pattern and a texture with its placement too', () => {
    const patterns = new Float32Array(150 * PATTERN_STRIDE),
      texture = new Float32Array(150 * TEXTURE_STRIDE);
    for (let i = 0; i < 150; i++) {
      patterns[i * PATTERN_STRIDE + 1] = i;
      texture[i * TEXTURE_STRIDE + 1] = i;
    }
    const g = spanned({ ...given, patterns, texture }, SIDE, 'placements');
    for (let i = 0; i < 150; i++) {
      expect(g.patterns![i * PATTERN_STRIDE + 1]).toBe(idOf(g, i));
      expect(g.texture![i * TEXTURE_STRIDE + 1]).toBe(idOf(g, i));
    }
    expect(patterns[PATTERN_STRIDE + 1]).toBe(1);
  });

  it('leaves what was handed in as it was', () => {
    const group = stones(60);
    const matrices = Array.from(group.matrices),
      materials = Array.from(group.materials!);
    spanned(group, SIDE, 'placements');
    expect(Array.from(group.matrices)).toEqual(matrices);
    expect(Array.from(group.materials!)).toEqual(materials);
    expect(group.spans).toBeUndefined();
  });

  it('sorts only the live ones, and leaves those past the count where they are', () => {
    const group = stones(20, 50);
    const g = spanned(group, SIDE, 'placements');
    accepted(g);
    expect(g.count).toBe(20);
    expect(g.spans!.list.reduce((n, s) => n + s.count, 0)).toBe(20);
    expect(g.matrices.length).toBe(group.matrices.length);
    expect(Array.from(g.matrices.subarray(20 * 16))).toEqual(Array.from(group.matrices.subarray(20 * 16)));
    expect(Array.from(g.materials!.subarray(20 * 4))).toEqual(Array.from(group.materials!.subarray(20 * 4)));
    expect(new Set(Array.from({ length: 20 }, (_, i) => idOf(g, i))).size).toBe(20);
    expect(Math.max(...Array.from({ length: 20 }, (_, i) => idOf(g, i)))).toBe(19);
  });

  it('takes a group of one placement as a placement, not as a mesh to be cut up', () => {
    const g = spanned(stones(1), SIDE, 'placements');
    accepted(g);
    expect(g.spans!.of).toBe('placements');
    expect(g.spans!.list.map((s) => s.count)).toEqual([1]);
    const p = g.mesh.positions;
    for (let v = 0; v < p.length; v += 3)
      inside(g.spans!.list[0], through(g.matrices, 0, [p[v], p[v + 1], p[v + 2]]), 'one stone');
  });

  it('has no box about the hidden one of a group with nothing live', () => {
    const g = spanned(stones(0), SIDE, 'placements');
    accepted(g);
    expect(g.spans!.list).toEqual([]);
    expect(g.count).toBe(0);
  });
});
