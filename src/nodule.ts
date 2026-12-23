/**
 * A geode, as it is drawn: a rough grey stone the size of the ball it is pushed by, split open in places all round it, so
 * that whichever way up it has rolled there is crystal to be seen in it. That is what tells it from the rubble and the
 * rock: the crystal is violet, and has a little light of its own.
 *
 * It is in two parts, since a stone and a crystal are not made of the same stuff: the rind, which is one skin with its
 * splits let into it, and the heart, which is the crystal that grew in each.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { hash } from './noise';
import { creased, dyed, join, put, raised, separate, type Ring, type V3 } from './shapes';

/** The splits: the way each faces, and how far from its middle its edge is, as an angle. Six, no two alike, so that no way of looking at it misses them all. */
const SPLITS: readonly { out: V3; wide: number }[] = [
  { out: [0.16, -0.22, 1], wide: 0.6 },
  { out: [1, 0.18, 0.12], wide: 0.5 },
  { out: [-0.24, 1, -0.1], wide: 0.56 },
  { out: [-1, -0.14, 0.2], wide: 0.53 },
  { out: [0.12, -1, 0.02], wide: 0.57 },
  { out: [-0.12, 0.2, -1], wide: 0.58 },
];
/** How deep a split goes, and how far out the longest of its crystals reaches, of the stone's radius. */
const FLOOR = 0.66,
  TIP = 1.02;
/** Two of its faces that turn from each other by more than this cosine meet at a hard edge. */
const HARD = 0.93;

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const mixed = (a: V3, b: V3, by: number): V3 => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * by) as V3;

/** A ball of triangles all of a size, each side of the plainest one halved `times` over: its points, a unit out, and its faces. */
function ball(times: number): { points: V3[]; faces: number[] } {
  const g = (1 + Math.sqrt(5)) / 2;
  const points = (
    [
      [-1, g, 0],
      [1, g, 0],
      [-1, -g, 0],
      [1, -g, 0],
      [0, -1, g],
      [0, 1, g],
      [0, -1, -g],
      [0, 1, -g],
      [g, 0, -1],
      [g, 0, 1],
      [-g, 0, -1],
      [-g, 0, 1],
    ] as V3[]
  ).map(unit);
  let faces = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2,
    3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ];
  for (let t = 0; t < times; t++) {
    const halves = new Map<string, number>();
    const half = (a: number, b: number) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (!halves.has(key)) halves.set(key, points.push(unit(mixed(points[a], points[b], 0.5))) - 1);
      return halves.get(key)!;
    };
    const finer: number[] = [];
    for (let i = 0; i < faces.length; i += 3) {
      const [a, b, c] = [faces[i], faces[i + 1], faces[i + 2]],
        [ab, bc, ca] = [half(a, b), half(b, c), half(c, a)];
      finer.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }
    faces = finer;
  }
  return { points, faces };
}

/** Two ways across a split, for going round it by. */
function across(out: V3): [V3, V3] {
  const u = unit(Math.abs(out[2]) > 0.8 ? [out[2], 0, -out[0]] : [-out[1], out[0], 0]);
  return [u, [out[1] * u[2] - out[2] * u[1], out[2] * u[0] - out[0] * u[2], out[0] * u[1] - out[1] * u[0]]];
}

/** Each split, with how far out its edge is at a bearing round it: no split is round. */
const OPENED = SPLITS.map(({ out, wide }, n) => {
  const way = unit(out),
    [u, v] = across(way);
  const edge = (bearing: number) =>
    wide *
    (1 +
      0.17 * Math.sin(bearing * 2 + hash(n, 1, 941) * 6) +
      0.1 * Math.sin(bearing * 3 + hash(n, 2, 941) * 6) +
      0.07 * Math.sin(bearing * 5 + hash(n, 3, 941) * 6));
  return { way, u, v, edge };
});

/** The stone, with its splits let into it. */
function rindOf(radius: number): Mesh {
  const { points, faces } = ball(3);
  // the flats it was broken to, as in `stones.ts`, but none of them deep: it has to fill its ball to roll on it
  const breaks = Array.from({ length: 15 }, (_, k) => {
    const z = 1 - (2 * (k + 0.5)) / 15,
      a = k * 2.399963 + hash(k, 5, 951),
      r = Math.sqrt(1 - z * z);
    return { way: [r * Math.cos(a), r * Math.sin(a), z] as V3, at: 0.94 + hash(k, 6, 951) * 0.05 };
  });
  /** How each corner is to be coloured: outside, on the edge of a split, down the side of one, or on its floor. */
  const kind: number[] = [];
  const skin = points.map((p, i): V3 => {
    let way = p,
      out = 1.08;
    let where = 0;
    for (const s of OPENED) {
      const angle = Math.acos(Math.min(1, dot(p, s.way)));
      const bearing = Math.atan2(dot(p, s.v), dot(p, s.u)),
        edge = s.edge(bearing);
      if (angle > edge + 0.075) continue;
      const at = (a: number): V3 => {
        const [c, r] = [Math.cos(a), Math.sin(a)];
        return [0, 1, 2].map((k) => s.way[k] * c + (s.u[k] * Math.cos(bearing) + s.v[k] * Math.sin(bearing)) * r) as V3;
      };
      // the corners by an edge are drawn to it, or it would go up and down with the triangles it falls among
      if (angle > edge - 0.055) {
        way = at(edge);
        where = 1;
      } else {
        way = angle > edge - 0.17 ? at(Math.min(angle, edge - 0.1)) : p;
        where = angle > edge - 0.17 ? 2 : 3;
      }
    }
    for (const b of breaks) {
      const facing = dot(way, b.way);
      if (facing > 0.2) out = Math.min(out, b.at / facing);
    }
    out *= 0.985 + hash(i, 7, 951) * 0.03;
    if (where === 2) out = FLOOR + 0.12;
    if (where === 3) out = FLOOR + hash(i, 8, 951) * 0.05;
    kind.push(where);
    return way.map((c) => c * out * radius) as V3;
  });
  const m = creased(skin.flat(), faces, HARD);
  // which corner of the ball each of the made mesh's is at, by where it is
  const at = new Map(skin.map((p, i) => [p.map((c) => Math.round(c * 512)).join(), kind[i]]));
  return dyed(m, (p) => {
    switch (at.get(p.map((c) => Math.round(c * 512)).join())) {
      case 1: // the band every split has round it, pale as chalk, that the crystal grew from
        return { tint: [2, 1.8, 2], open: 1, rough: 0.7, wear: 0.5 };
      case 2:
        return { tint: [0.8, 0.2, 1.6], open: 0.5, wear: -1 };
      case 3:
        return { tint: [0.6, 0.08, 1.5], open: 0.4, wear: -1 };
      case undefined:
      default:
        return { tint: 1, open: 1 };
    }
  });
}

/** The crystal in one split: a big one near its middle, and lesser ones round it leaning out from each other. */
function grown(n: number, radius: number): Mesh {
  const { way, u, v, edge } = OPENED[n];
  const crystal = (k: number): Mesh => {
    const bearing = ((k - 1) / 7) * Math.PI * 2 + hash(k, n, 961) * 0.5,
      off = k ? edge(bearing) * (0.5 + hash(k, n, 962) * 0.14) : 0.06;
    const c = Math.cos(off),
      s = Math.sin(off);
    const from = [0, 1, 2].map((q) => way[q] * c + (u[q] * Math.cos(bearing) + v[q] * Math.sin(bearing)) * s) as V3;
    const foot = FLOOR - 0.08,
      // it leans in toward the middle a little, or those by the edge would grow through the side of the split
      toward = unit(mixed(from, way, 0.35));
    const long = (k ? 0.88 + hash(k, n, 963) * 0.1 : TIP) - foot,
      r = k ? 0.115 + hash(k, n, 964) * 0.05 : 0.2;
    const rings: Ring[] = [
      [0, r * 0.8],
      [long * (0.6 + hash(k, n, 965) * 0.12), r],
      [long, r * 0.12, (hash(k, n, 966) - 0.5) * r, (hash(k, n, 967) - 0.5) * r],
    ];
    const faces = dyed(raised(rings, 6, 0.985), ([, , z], [nx, ny, nz]) => {
      const up = z / long,
        face = 0.8 + 0.4 * hash(Math.round((Math.atan2(ny, nx) / Math.PI) * 3 + 3), n * 9 + k, 968);
      // deep where it grew from and pale at its point, where the light comes through it
      return {
        tint: [face * (0.7 + up * 0.5), face * (0.5 + up * 0.75), face * (0.85 + up * 0.35)],
        open: 0.45 + up * 0.55,
        glow: 0.35 + up * 0.35 + (nz > 0.4 ? 0.2 : 0),
      };
    });
    const big = put(
      faces,
      [0, 0, 0],
      [0, Math.acos(toward[2] / Math.hypot(...toward)), Math.atan2(toward[1], toward[0])],
    );
    return {
      ...big,
      positions: big.positions.map((p, i) => (p + from[i % 3] * foot) * radius),
    };
  };
  return join(...Array.from({ length: 8 }, (_, k) => crystal(k)));
}

/** A geode about the middle of its ball, `radius` across from it: the same stone every time. */
export const nodule = (radius: number): { rind: Mesh; heart: Mesh } => ({
  rind: separate(rindOf(radius)),
  heart: separate(join(...OPENED.map((_, n) => grown(n, radius)))),
});
