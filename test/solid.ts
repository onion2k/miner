/**
 * What is asked of any made thing by its faces alone: whether it is closed and looks out, how far it reaches, and whether
 * all of it is fast to the rest or some of it hangs in the air.
 */
import type { Mesh } from 'artshape-render/mesh/types';

export const tris = (m: Mesh) => m.indices.length / 3;

/** The least and the most of each of its three ways. */
export function reach({ positions }: Mesh) {
  const least = [Infinity, Infinity, Infinity],
    most = [-Infinity, -Infinity, -Infinity];
  positions.forEach((v, i) => {
    least[i % 3] = Math.min(least[i % 3], v);
    most[i % 3] = Math.max(most[i % 3], v);
  });
  return { least, most };
}

/**
 * Six times what a closed mesh holds, for its sign; how many of its edges are not shared by two faces; and how many of the
 * pieces it is in are inside out, which the whole of it would never show for a small one.
 */
export function closed(m: Mesh) {
  const all = pieces(m);
  const holds = all.map((piece) => {
    // about its own middle, or one with a side left off, where it is sunk in another, would hold more the further out it is
    const mid = [0, 1, 2].map(
      (k) => piece.reduce((sum, t) => sum + t[k] + t[k + 3] + t[k + 6], 0) / (piece.length * 3),
    );
    return piece.reduce((sum, t) => {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = t.map((v, i) => v - mid[i % 3]);
      return sum + ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    }, 0);
  });
  // rounded as a number and not as words, or a hair under nought and a hair over it are two places
  const key = (t: number[], i: number) => [0, 1, 2].map((k) => Math.round(t[i + k] * 1e4)).join();
  const sides = new Set<string>();
  for (const t of all.flat())
    for (const [q, r] of [
      [0, 3],
      [3, 6],
      [6, 0],
    ]) {
      const [from, to] = [key(t, q), key(t, r)];
      if (from !== to) sides.add(`${from}|${to}`);
    }
  let open = 0;
  for (const side of sides) if (!sides.has(side.split('|').reverse().join('|'))) open++;
  // a leaf has no inside, so of a thing with leaves on it only the pieces that are shut can be asked
  const shut = all.map((piece) => {
    const mine = new Set(
      piece.flatMap((t) =>
        [
          [0, 3],
          [3, 6],
          [6, 0],
        ]
          .map(([q, r]) => [key(t, q), key(t, r)])
          .filter(([from, to]) => from !== to)
          .map((side) => side.join('|')),
      ),
    );
    return [...mine].every((side) => mine.has(side.split('|').reverse().join('|')));
  });
  return {
    volume: holds.reduce((a, b) => a + b, 0),
    open,
    insideOut: holds.filter((v) => v < -1e-6).length,
    shut: shut.filter(Boolean).length,
    shutInsideOut: holds.filter((v, i) => shut[i] && v < -1e-6).length,
  };
}

/** The pieces a mesh is in: its triangles by which of them meet at a corner, each as nine numbers. */
function pieces(m: Mesh): number[][][] {
  const corner = new Map<string, number>(),
    parent: number[] = [];
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const at = Array.from({ length: m.positions.length / 3 }, (_, i) => {
    const where = [0, 1, 2].map((k) => Math.round(m.positions[i * 3 + k] * 1e4)).join();
    if (!corner.has(where)) corner.set(where, parent.push(parent.length) - 1);
    return corner.get(where)!;
  });
  for (let t = 0; t < m.indices.length; t += 3)
    for (const k of [1, 2]) parent[root(at[m.indices[t + k]])] = root(at[m.indices[t]]);
  const found = new Map<number, number[][]>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const r = root(at[m.indices[t]]);
    if (!found.has(r)) found.set(r, []);
    found
      .get(r)!
      .push([0, 1, 2].flatMap((k) => [...m.positions.subarray(m.indices[t + k] * 3, m.indices[t + k] * 3 + 3)]));
  }
  return [...found.values()];
}
/** How far a point is from a triangle. */
function away([x, y, z]: number[], t: number[]): number {
  const sub = (i: number, j: number) => [t[i] - t[j], t[i + 1] - t[j + 1], t[i + 2] - t[j + 2]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const u = sub(3, 0),
    v = sub(6, 0),
    w = [x - t[0], y - t[1], z - t[2]];
  const [uu, uv, vv, wu, wv] = [dot(u, u), dot(u, v), dot(v, v), dot(w, u), dot(w, v)];
  const d = uu * vv - uv * uv,
    a = (vv * wu - uv * wv) / d,
    b = (uu * wv - uv * wu) / d;
  if (a >= 0 && b >= 0 && a + b <= 1) return Math.hypot(...w.map((c, k) => c - a * u[k] - b * v[k]));
  const side = (i: number, j: number) => {
    const e = sub(j, i),
      q = [x - t[i], y - t[i + 1], z - t[i + 2]],
      s = Math.min(1, Math.max(0, dot(q, e) / (dot(e, e) || 1)));
    return Math.hypot(...q.map((c, k) => c - s * e[k]));
  };
  return Math.min(side(0, 3), side(3, 6), side(6, 0));
}
/** Whether a line from one point to another goes through a triangle. */
function through(p: number[], q: number[], t: number[]): boolean {
  const cross = (a: number[], b: number[]) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const from = (a: number[], i: number) => [a[0] - t[i], a[1] - t[i + 1], a[2] - t[i + 2]];
  const u = from([t[3], t[4], t[5]], 0),
    v = from([t[6], t[7], t[8]], 0),
    way = q.map((c, k) => c - p[k]);
  const h = cross(way, v),
    d = dot(u, h);
  if (Math.abs(d) < 1e-12) return false;
  const w = from(p, 0),
    a = dot(w, h) / d,
    e = cross(w, u),
    b = dot(way, e) / d,
    s = dot(v, e) / d;
  return a >= 0 && b >= 0 && a + b <= 1 && s >= 0 && s <= 1;
}
/** What of a machine is not fast to the most of it: how many pieces there are in each such lot, and where the first is. */
export function loose(meshes: Mesh[], gap: number) {
  type Box = { least: number[]; most: number[] };
  const round = (points: number[][]): Box => ({
    least: [0, 1, 2].map((k) => Math.min(...points.map((p) => p[k])) - gap),
    most: [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k])) + gap),
  });
  const meet = (a: Box, b: Box) => [0, 1, 2].every((k) => a.least[k] <= b.most[k] && b.least[k] <= a.most[k]);
  const all = meshes.flatMap(pieces).map((piece) => {
    const faces = piece.map((t) => {
      const corners = [0, 3, 6].map((i) => t.slice(i, i + 3));
      return { t, corners, box: round(corners) };
    });
    return { faces, box: round(faces.flatMap((f) => f.corners)) };
  });
  type Piece = (typeof all)[number];
  /** Whether a corner of one is on the other, or a side of one goes through it. */
  const on = (a: Piece, b: Piece) => {
    const [near, by] = [a.faces.filter((f) => meet(f.box, b.box)), b.faces.filter((f) => meet(f.box, a.box))];
    return near.some((f) =>
      by.some(
        (g) =>
          meet(f.box, g.box) &&
          f.corners.some((c, k) => away(c, g.t) <= gap || through(c, f.corners[(k + 1) % 3], g.t)),
      ),
    );
  };
  const islands: Piece[][] = [];
  const left = new Set(all);
  for (const first of all) {
    if (!left.delete(first)) continue;
    const island = [first];
    for (const p of island)
      for (const q of left) if (meet(p.box, q.box) && (on(p, q) || on(q, p)) && left.delete(q)) island.push(q);
    islands.push(island);
  }
  const middle = ({ box }: Piece) => box.least.map((v, k) => ((v + box.most[k]) / 2).toFixed(2)).join(' ');
  return islands
    .sort((a, b) => b.length - a.length)
    .slice(1)
    .map((island) => `${island.length} at ${middle(island[0])}`);
}

/**
 * The places along the floor a mesh stands over between two heights, where `m` puts it: its corners there, and where its
 * edges come into that band and go out of it. Its corners alone would miss a big triangle that has none there.
 */
export function* between(mesh: Mesh, m: Float32Array, low: number, high: number): Generator<[x: number, y: number]> {
  const q = mesh.positions,
    n = mesh.indices.length;
  const at = (i: number) => {
    const v = mesh.indices[i] * 3;
    return [0, 1, 2].map((k) => m[k] * q[v] + m[4 + k] * q[v + 1] + m[8 + k] * q[v + 2] + m[12 + k]);
  };
  for (let t = 0; t < n; t += 3) {
    const corners = [at(t), at(t + 1), at(t + 2)];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [corners[k], corners[(k + 1) % 3]];
      if (a[2] >= low && a[2] <= high) yield [a[0], a[1]];
      for (const z of [low, high])
        if (a[2] < z !== b[2] < z) {
          const f = (z - a[2]) / (b[2] - a[2]);
          yield [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
        }
    }
  }
}
