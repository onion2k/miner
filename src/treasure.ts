/**
 * What is worth money, as drawn: the coin at every rung of its detail, the four stones, each cut its own way, and the
 * gold bar. All of it is the size it always was, since the physics holds each by a ball and knows nothing of this.
 *
 * Every face carries what it is besides its shape (`Mesh.surface`): how open it is to the light, how strong its colour,
 * how rough. A coin is struck, bright on its rim and frosted down in its field; a stone's faces are each a little
 * lighter or darker than the next, which is what a cut stone is seen by.
 *
 * No corner is shared but by the two halves of one flat face. Sharing them round a ring is cheaper, but a GPU works what
 * is between shared corners out a hair differently by what was drawn before: a heap with a coin left out for being off
 * the screen was then not quite the heap with it drawn, and what is out of sight must change nothing (`sight.ts`).
 *
 * Shapes and numbers only, in world units with Z up. Nothing here draws.
 */
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';

type V3 = [number, number, number];
type V2 = [radius: number, z: number];

/** What a corner is made of: how strong its colour, how open to the light (1 all of it), how rough beside its group, and how much of the group's glow it has. */
interface Finish {
  tint?: number;
  open?: number;
  rough?: number;
  glow?: number;
}

/** A mesh put together a corner at a time, each with its finish. Faces are turned to look the way their corners' normals do. */
class Work {
  private readonly at: number[] = [];
  private readonly normal: number[] = [];
  private readonly surface: number[] = [];
  private readonly faces: number[] = [];

  corner(p: V3, n: V3, f: Finish = {}): number {
    const l = Math.hypot(...n) || 1;
    this.at.push(...p);
    this.normal.push(n[0] / l, n[1] / l, n[2] / l);
    const tint = f.tint ?? 1;
    this.surface.push(tint, tint, tint, f.open ?? 1, 0, 0, f.rough ?? 1, f.glow ?? 0);
    return this.at.length / 3 - 1;
  }

  face(a: number, b: number, c: number) {
    const f = this.across(a, b, c),
      n = (k: number) => this.normal[a * 3 + k] + this.normal[b * 3 + k] + this.normal[c * 3 + k];
    if (f[0] * n(0) + f[1] * n(1) + f[2] * n(2) >= 0) this.faces.push(a, b, c);
    else this.faces.push(a, c, b);
  }

  /** The way three corners face, by the order they are in. */
  private across(a: number, b: number, c: number): V3 {
    const p = (i: number, k: number) => this.at[i * 3 + k];
    const u = [0, 1, 2].map((k) => p(b, k) - p(a, k)),
      v = [0, 1, 2].map((k) => p(c, k) - p(a, k));
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  }

  /** A flat face with as many corners as it has, looking the way `out` does. */
  flat(points: readonly V3[], out: V3, finish?: Finish) {
    const [a, b, c] = points;
    const u = [0, 1, 2].map((k) => b[k] - a[k]),
      v = [0, 1, 2].map((k) => c[k] - a[k]);
    const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const s = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1;
    const at = (p: V3) => this.corner(p, [n[0] * s, n[1] * s, n[2] * s], finish);
    // in fours from the first corner, and a three to finish with if there is one over
    for (let k = 1; k + 1 < points.length; k += 2) {
      const [p, q, r] = [at(points[0]), at(points[k]), at(points[k + 1])];
      this.face(p, q, r);
      if (k + 2 < points.length) this.face(p, r, at(points[k + 2]));
    }
  }

  build(): Mesh {
    const n = this.at.length / 3;
    if (this.surface.length !== n * SURFACE_VERTEX) throw new Error('a corner without its finish');
    return {
      positions: new Float32Array(this.at),
      normals: new Float32Array(this.normal),
      uvs: new Float32Array(n * 2),
      indices: new Uint32Array(this.faces),
      surface: new Float32Array(this.surface),
    };
  }
}

// ---- the coin ----

/**
 * The coin's rungs, finest first, and how many pixels across a coin has to be on the screen to be drawn at each. A coin
 * is forty across with the camera all the way in, fourteen as the game is played (twenty-one on a fine screen) and six
 * from as high as it goes, so most of a cave's coins are at a rung that costs a part of the first. They look the better for
 * it as well: with its rim and its stamp a pixel or two wide, a whole coin far off is a grey ring, and a plain one flashes.
 * Every rung is as big and as straight at its edge as the last: the reeding, the stamp and the bevel go first, then the
 * rim, then the roundness.
 */
export const COIN_LADDER = [
  { name: 'full', segments: 20, from: 26, bevel: true, rim: true, struck: true },
  { name: 'medium', segments: 14, from: 12, rim: true },
  { name: 'simple', segments: 10, from: 5, bevel: true },
  { name: 'minimal', segments: 8, from: 0 },
] as const satisfies readonly Rung[];

interface Rung {
  name: string;
  segments: number;
  /** The fewest pixels across a coin is drawn at this rung for. */
  from: number;
  bevel?: boolean;
  rim?: boolean;
  /** Its edge reeded and its field stamped. */
  struck?: boolean;
}

/** How big a coin is, across its face and through it. */
export const COIN_RADIUS = 0.52,
  COIN_THICKNESS = 0.26;

/** The rung for a coin so many pixels across, on a machine that draws every coin `less` rungs plainer than it might. */
export function rungAt(pixels: number, less: number): number {
  const rung = COIN_LADDER.findIndex((r) => pixels >= r.from);
  return Math.min(COIN_LADDER.length - 1, rung + less);
}

/**
 * How far off a coin may be and still be drawn at each rung but the last, squared, where a unit of the world is `scale`
 * pixels at a distance of one: `rungAt` turned about, for asking of every coin every frame.
 */
export function rungLimits(scale: number): number[] {
  return COIN_LADDER.slice(0, -1).map((r) => ((2 * COIN_RADIUS * scale) / r.from) ** 2);
}

/** A coin's bright rim, its frosted field, and the field's foot, where the rim's shadow lies. */
const RIM: Finish = { rough: 0.85 },
  FIELD: Finish = { tint: 0.92, open: 0.86, rough: 1.5 },
  FOOT: Finish = { tint: 0.8, open: 0.55, rough: 1.5 };

/** A coin about the origin with its axis up Z, at a rung of `COIN_LADDER`. */
export function coin(radius: number, thickness: number, detail = 0): Mesh {
  const rung: Rung = COIN_LADDER[Math.max(0, Math.min(COIN_LADDER.length - 1, detail))];
  const { segments } = rung;
  const w = new Work();
  const h = thickness / 2,
    bevel = rung.bevel ? thickness * 0.13 : 0,
    rimIn = radius * 0.8,
    field = h - thickness * 0.16;
  const round = (i: number): [number, number] => {
    const a = (i / segments) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)];
  };
  /** A band turned about the axis from one point of the outline to the next, lit as though smooth round it and hard at either edge. */
  const band = ([r0, z0]: V2, [r1, z1]: V2, f0?: Finish, f1?: Finish) => {
    const out = z1 - z0,
      up = r0 - r1;
    const at = (i: number, r: number, z: number, f?: Finish) => {
      const [c, s] = round(i);
      return w.corner([c * r, s * r, z], [c * out, s * out, up], f);
    };
    for (let i = 0; i < segments; i++) {
      w.face(at(i, r0, z0, f0), at(i + 1, r0, z0, f0), at(i + 1, r1, z1, f1));
      w.face(at(i, r0, z0, f0), at(i + 1, r1, z1, f1), at(i, r1, z1, f1));
    }
  };
  /** The outline's other half is the first turned over: a band and its like on the face below. */
  const both = ([r0, z0]: V2, [r1, z1]: V2, f0?: Finish, f1?: Finish) => {
    band([r0, z0], [r1, z1], f0, f1);
    band([r1, -z1], [r0, -z0], f1, f0);
  };

  // the edge
  const side = h - bevel;
  if (rung.struck)
    // reeded: each flat of it halved, and the halves leant opposite ways, so that a coin on its edge is seen to be milled
    for (let i = 0; i < segments; i++) {
      const [p, q] = [round(i), round(i + 1)].map(([c, s]): [number, number] => [c * radius, s * radius]);
      const mid: [number, number] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      for (const [a, b, lean] of [
        [p, mid, -0.55],
        [mid, q, 0.55],
      ] as const) {
        const n: V3 = [mid[0] - mid[1] * lean, mid[1] + mid[0] * lean, 0];
        const [k, l, m, o] = (
          [
            [a, -side],
            [b, -side],
            [b, side],
            [a, side],
          ] as const
        ).map(([[x, y], z]) => w.corner([x, y, z], n));
        w.face(k, l, m);
        w.face(k, m, o);
      }
    }
  else band([radius, -side], [radius, side]);
  if (bevel) both([radius, side], [radius - bevel, h], RIM, RIM);

  // the faces: a rim with the field sunk inside it, or flat
  const flatFrom = radius - bevel;
  if (rung.rim) {
    both([flatFrom, h], [rimIn, h], RIM, RIM);
    both([rimIn, h], [rimIn * 0.96, field], FOOT, FOOT);
  }
  const [r, z] = rung.rim ? [rimIn * 0.96, field] : [flatFrom, h];
  // what is too small to have a rim is as bright all over as one with a rim is on the whole
  const finish: Finish = rung.rim ? FIELD : { tint: 0.95, open: 0.93, rough: 1.25 };
  for (const s of [1, -1] as const) {
    w.flat(
      Array.from({ length: segments }, (_, i): V3 => [round(i)[0] * r, round(i)[1] * r, z * s]),
      [0, 0, s],
      finish,
    );
    if (!rung.struck) continue;
    // the stamp: a cut stone, standing out of the field as high as the rim
    const six = (across: number, up: number) =>
      Array.from({ length: 6 }, (_, i): V3 => {
        const a = (i / 6) * Math.PI * 2;
        return [Math.cos(a) * across, Math.sin(a) * across, up * s];
      });
    const foot = six(radius * 0.5, field),
      table = six(radius * 0.27, h - thickness * 0.02);
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const out: V3 = [foot[i][0] + foot[j][0], foot[i][1] + foot[j][1], s];
      w.flat([foot[i], foot[j], table[j], table[i]], out, { rough: 0.8 });
    }
    w.flat(table, [0, 0, s], { rough: 0.8 });
  }
  return w.build();
}

// ---- the stones and the bar: rings of corners one above another, with flat faces between ----

/** A ring: how far out its corners are along X and Y, how high it stands, and how far round it is turned, in corners. */
interface Ring {
  x: number;
  y?: number;
  z: number;
  turn?: number;
}

/**
 * The faces between rings of `corners` corners, from the bottom up, and a flat one at either end. Between two rings
 * turned alike the faces are four-sided, and between two that are not they are pairs of three-sided ones.
 */
function cut(corners: number, rings: readonly Ring[], finish: (face: number) => Finish, shape = roundRing): Mesh {
  const w = new Work();
  const rows = rings.map((r) => shape(corners, r));
  let face = 0;
  for (let k = 0; k + 1 < rows.length; k++) {
    const [lo, hi] = [rows[k], rows[k + 1]];
    const lean = (rings[k + 1].turn ?? 0) - (rings[k].turn ?? 0);
    for (let i = 0; i < corners; i++) {
      const j = (i + 1) % corners;
      // out from the axis, and up or down by which ring is the wider
      const out = (...p: V3[]): V3 => {
        const x = p.reduce((s, q) => s + q[0], 0) / p.length,
          y = p.reduce((s, q) => s + q[1], 0) / p.length;
        const rise = rings[k + 1].z - rings[k].z,
          narrows = rings[k].x - rings[k + 1].x;
        const l = Math.hypot(x, y) || 1;
        return [(x / l) * rise, (y / l) * rise, narrows];
      };
      if (lean === 0) w.flat([lo[i], lo[j], hi[j], hi[i]], out(lo[i], lo[j], hi[j], hi[i]), finish(face++));
      else if (lean > 0) {
        w.flat([lo[i], lo[j], hi[i]], out(lo[i], lo[j], hi[i]), finish(face++));
        w.flat([lo[j], hi[j], hi[i]], out(lo[j], hi[j], hi[i]), finish(face++));
      } else {
        w.flat([lo[i], hi[j], hi[i]], out(lo[i], hi[j], hi[i]), finish(face++));
        w.flat([lo[i], lo[j], hi[j]], out(lo[i], lo[j], hi[j]), finish(face++));
      }
    }
  }
  w.flat(rows[0], [0, 0, -1], finish(face++));
  w.flat(rows[rows.length - 1], [0, 0, 1], finish(face++));
  return w.build();
}

function roundRing(corners: number, { x, y = x, z, turn = 0 }: Ring): V3[] {
  return Array.from({ length: corners }, (_, i): V3 => {
    const a = ((i + turn) / corners) * Math.PI * 2;
    return [Math.cos(a) * x, Math.sin(a) * y, z];
  });
}

/** A rectangle with its corners cut off by `nip`, eight corners in all: `x` and `y` are to its sides. */
const oblong =
  (nip: number) =>
  (_: number, { x, y = x, z }: Ring): V3[] => {
    const n = Math.min(nip, x * 0.45, y * 0.45);
    return [
      [x, -y + n, z],
      [x, y - n, z],
      [x - n, y, z],
      [-x + n, y, z],
      [-x, y - n, z],
      [-x, -y + n, z],
      [-x + n, -y, z],
      [x - n, -y, z],
    ];
  };

/** A face of a stone, lighter or darker than those by it: what lies behind it is another face, seen through it. */
const facet = (k: number): Finish => {
  const s = Math.sin(k * 12.9898) * 43758.5453;
  return { tint: 0.72 + 0.56 * (s - Math.floor(s)), glow: 1 };
};

/** A stone by its kind: 1 a ruby, 2 an emerald, 3 a sapphire, 4 a diamond. */
export function cutGem(kind: number): Mesh {
  switch (kind) {
    case 1:
      // six-sided and tall, its faces in diamonds round it
      return cut(
        6,
        [
          { x: 0.32, z: -1.15, turn: 0.5 },
          { x: 0.8, z: -0.62 },
          { x: 1.05, z: -0.12, turn: 0.5 },
          { x: 1.05, z: 0.12, turn: 0.5 },
          { x: 0.8, z: 0.62 },
          { x: 0.32, z: 1.15, turn: 0.5 },
        ],
        facet,
      );
    case 2:
      // the emerald's own cut: long, with its corners off, and stepped up to a broad table
      return cut(
        8,
        [
          { x: 0.42, y: 0.2, z: -1.0 },
          { x: 0.72, y: 0.46, z: -0.6 },
          { x: 0.94, y: 0.68, z: -0.14 },
          { x: 0.94, y: 0.68, z: 0.2 },
          { x: 0.78, y: 0.52, z: 0.58 },
          { x: 0.6, y: 0.36, z: 0.82 },
        ],
        facet,
        oblong(0.3),
      );
    case 3:
      // round, and nearly a ball
      return cut(
        8,
        [
          { x: 0.3, z: -1.06 },
          { x: 0.8, z: -0.66, turn: 0.5 },
          { x: 1.04, z: -0.12 },
          { x: 1.04, z: 0.12 },
          { x: 0.84, z: 0.6, turn: 0.5 },
          { x: 0.5, z: 0.9 },
        ],
        facet,
      );
    default:
      // a brilliant: a low crown over a deep point
      return cut(
        8,
        [
          { x: 0.04, z: -1.15 },
          { x: 0.6, z: -0.38, turn: 0.5 },
          { x: 1.05, z: 0.24 },
          { x: 1.05, z: 0.34 },
          { x: 0.86, z: 0.62, turn: 0.5 },
          { x: 0.58, z: 0.8 },
        ],
        facet,
      );
  }
}

/**
 * A gold bar: an ingot, narrower at its top than its base, its edges knocked off and a panel pressed into the top,
 * `length` along X, `width` along Y and `height` up Z. It stands `lift` below its middle, so a bar the physics holds at
 * its collision radius above the floor lies on the floor.
 */
export function bar(length: number, width: number, height: number, lift: number): Mesh {
  const x = length / 2,
    y = width / 2,
    foot = -lift,
    top = foot + height,
    lean = height * 0.3,
    edge = 0.06;
  const steps = 8 * 6;
  return cut(
    8,
    [
      { x: x - edge, y: y - edge, z: foot },
      { x, y, z: foot + edge },
      { x: x - lean, y: y - lean, z: top - edge },
      { x: x - lean - edge, y: y - lean - edge, z: top },
      { x: x - lean - 0.2, y: y - lean - 0.16, z: top },
      { x: x - lean - 0.24, y: y - lean - 0.2, z: top - 0.05 },
    ],
    // the sides as cast, the edges rubbed bright, and the panel dull at the bottom of its pressing
    (k) =>
      k >= steps - 16 && k < steps - 8
        ? { tint: 0.7, open: 0.6 }
        : k === steps - 7
          ? { tint: 0.88, open: 0.85, rough: 1.6 }
          : {},
    oblong(0.12),
  );
}
