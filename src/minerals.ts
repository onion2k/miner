/**
 * What stands in the caves that never grew: ice, crystal, black glass, basalt, snow, and the crust round a pool of lava.
 * Each is about a unit across, standing on z = 0, and is stretched to its size where it stands.
 *
 * A crystal is seen by its faces and its edges. Its faces are flat, each a little lighter or darker than the next, and
 * every edge of a big one is cut off at a slant narrow enough to be a bright line; it is pale at its point and deep at its
 * root, and one that is lit from inside gives most of its light where it is deepest.
 *
 * Every triangle's corners are its own (`separate`), since what stands in a cave is drawn a part at a time.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { scaled } from './meshes';
import { hash } from './noise';
import { creased, dyed, join, put, raised, separate, type Ring, type V3 } from './shapes';
import { boulder } from './stones';

const TURN = Math.PI * 2;
/** Two faces that turn from each other by more than this cosine meet at a hard edge: any two at all, of a crystal. */
const FACETED = 0.985;

/** Where a crystal grows from, and the way it points: how far over from upright, and the bearing it leans to. */
interface Growth {
  at?: V3;
  over?: number;
  bearing?: number;
}

/**
 * One crystal, `sides` flat sides and a point that is not over its middle, `long` from its root. A `cut` one has its edges
 * taken off, and is twice the triangles.
 */
function crystalOf(
  r: number,
  long: number,
  seed: number,
  cut: boolean,
  { at = [0, 0, 0], over = 0, bearing = 0 }: Growth = {},
  sides = 6,
): Mesh {
  const corners: [number, number][] = [];
  for (let k = 0; k < sides; k++) {
    const a = ((k + (hash(k, seed, 801) - 0.5) * 0.24) / sides) * TURN;
    if (cut) corners.push([a - 0.075, 1], [a + 0.075, 1]);
    else corners.push([a, 1]);
  }
  const n = corners.length,
    points: number[] = [],
    faces: number[] = [];
  corners.forEach(([a]) => points.push(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86, 0));
  corners.forEach(([a], i) => {
    // the sides end at different heights, which is what makes the point's faces different shapes
    const side = cut ? i >> 1 : i,
      z = long * (0.66 + hash(side, seed, 802) * 0.16);
    points.push(Math.cos(a) * r, Math.sin(a) * r, z);
  });
  points.push((hash(1, seed, 803) - 0.5) * r * 0.7, (hash(2, seed, 803) - 0.5) * r * 0.7, long);
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    faces.push(k, j, n + j, k, n + j, n + k, n + k, n + j, n * 2);
  }
  const shade = (nx: number, ny: number) =>
    0.86 + 0.28 * hash(Math.round((Math.atan2(ny, nx) / TURN + 1) * sides) % sides, seed, 804);
  /** How near a bearing is to one of the cut edges: they are the narrow faces between the broad ones. */
  const edge = (nx: number, ny: number) => {
    const a = (Math.atan2(ny, nx) / TURN + 1) % 1;
    const near = Math.min(
      ...corners
        .filter((_, i) => i % 2 === 0)
        .map(([b]) => {
          const d = Math.abs((((b + 0.075) / TURN + 1) % 1) - a);
          return Math.min(d, 1 - d);
        }),
    );
    return near < 0.025;
  };
  const grown = dyed(creased(points, faces, FACETED), ([, , z], [nx, ny, nz]) => {
    const up = z / long;
    if (cut && edge(nx, ny)) return { tint: 1.75, rough: 1.2, open: 1, glow: 0.75 };
    const body = shade(nx, ny) * (nz > 0.25 ? 1.2 : 1);
    return { tint: body * (0.62 + up * 0.6), open: 0.5 + up * 0.5, glow: 0.62 - up * 0.4, rough: 1 };
  });
  return put(grown, at, [0, over, bearing]);
}

/** Ice in a cluster: one big crystal, and one that began at its foot. How it leans is where it stands. */
export const iceCrystal = (): Mesh =>
  separate(
    join(
      crystalOf(0.84, 2, 1, true),
      crystalOf(0.34, 0.95, 2, false, { at: [0.42, 0.24, 0], over: 0.3, bearing: 0.5 }),
      crystalOf(0.24, 0.6, 3, false, { at: [-0.5, -0.32, 0], over: 0.42, bearing: 3.7 }),
    ),
  );

/** A spire of clear ice, that dripped where it stands: swollen where it froze and froze again, with a little one at its foot. */
export function iceSpire(): Mesh {
  const drip = (rings: Ring[], sides: number, seed: number) =>
    dyed(
      raised(rings, sides, 0.2, (a, i) => 0.93 + hash(i, Math.round(a * 10), seed) * 0.14),
      ([, , z], [, , up]) => ({
        // blue where it is thick, white where it is thin and where the frost lies on it
        tint: [0.62 + z * 0.75 + Math.max(0, up) * 0.4, 0.75 + z * 0.55 + Math.max(0, up) * 0.3, 0.95 + z * 0.3],
        open: 0.45 + Math.min(1, z * 2.5) * 0.55,
        rough: 0.7 + Math.max(0, up) * 1.2,
        glow: 0,
      }),
    );
  return separate(
    join(
      drip(
        [
          [0, 0.93],
          [0.07, 0.7],
          [0.2, 0.62],
          [0.3, 0.42],
          [0.46, 0.45, 0.03, 0.02],
          [0.6, 0.27, 0.04, 0.02],
          [0.74, 0.26, 0.05, 0.04],
          [0.9, 0.1, 0.03, 0.03],
          [1, 0.015, 0.02, 0.04],
        ],
        7,
        811,
      ),
      put(
        drip(
          [
            [0, 0.3],
            [0.12, 0.21],
            [0.28, 0.16],
            [0.45, 0.02],
          ],
          5,
          812,
        ),
        [0.62, 0.2, 0],
      ),
    ),
  );
}

/** A drift of snow: low, soft, and blown up on one side. */
export function drift(): Mesh {
  return separate(
    dyed(
      raised(
        [
          [-0.45, 1.06],
          [-0.02, 1.06],
          [0.36, 0.92, 0.03, 0.02],
          [0.72, 0.66, 0.08, 0.05],
          [0.98, 0.34, 0.14, 0.08],
          [1.08, 0.08, 0.17, 0.1],
        ],
        14,
        0.1,
        (a, i) => 0.9 + 0.1 * Math.sin(a * 3 + 0.5) * (1 - i * 0.12) + 0.04 * Math.sin(a * 7 + i),
      ),
      ([, , z]) => ({ tint: [1.05 + z * 0.25, 1.07 + z * 0.2, 1.12 + z * 0.12], open: 0.6 + Math.max(0, z) * 0.4 }),
    ),
  );
}

/** Black glass, as it breaks: blades of it, no two sides alike, standing out of one another. */
export const obsidian = (): Mesh =>
  separate(
    join(
      crystalOf(0.62, 2, 21, true, {}, 5),
      crystalOf(0.42, 1.2, 22, false, { at: [0.28, 0.2, 0], over: 0.22, bearing: 0.7 }, 4),
      crystalOf(0.36, 0.8, 23, false, { at: [-0.36, 0.1, 0.04], over: 0.45, bearing: 2.7 }, 5),
      crystalOf(0.3, 0.6, 24, false, { at: [0.05, -0.4, 0.04], over: 0.5, bearing: 4.6 }, 4),
    ),
  );

/** Basalt, which cools into six-sided columns: a stand of them, close as a comb is, each broken off at a height of its own. */
export function columns(): Mesh {
  const r = 0.355,
    apart = r * Math.sqrt(3) * 1.02;
  // the tallest in the middle, and one at each side of it but the last
  const stand: [side: number | null, high: number][] = [
    [null, 1],
    [0, 0.8],
    [1, 0.56],
    [2, 0.88],
    [3, 0.4],
    [4, 0.68],
  ];
  return separate(
    join(
      ...stand.map(([side, high], k) => {
        const a = side === null ? 0 : ((side + 0.5) / 6) * TURN,
          x = side === null ? 0 : Math.cos(a) * apart,
          y = side === null ? 0 : Math.sin(a) * apart;
        const points: number[] = [],
          faces: number[] = [];
        /** Broken not quite level: how much lower it is on one side than the other. */
        const dip = (px: number, py: number) => (px * (hash(k, 1, 821) - 0.5) + py * (hash(k, 2, 821) - 0.5)) * 0.14;
        for (const [z, w, broken] of [
          [0, 1, 0],
          [high - 0.03, 1, 1],
          [high, 0.86, 1],
        ])
          for (let c = 0; c < 6; c++) {
            const px = Math.cos((c / 6) * TURN) * r * w * 0.985,
              py = Math.sin((c / 6) * TURN) * r * w * 0.985;
            points.push(x + px, y + py, Math.min(1, z + dip(px, py) * broken));
          }
        for (let c = 0; c < 6; c++) {
          const d = (c + 1) % 6;
          for (const from of [0, 6]) faces.push(from + c, from + d, from + 6 + d, from + c, from + 6 + d, from + 6 + c);
          if (c > 1) faces.push(12, 12 + c - 1, 12 + c);
        }
        const own = 0.75 + hash(k, 3, 821) * 0.55;
        return dyed(creased(points, faces, 0.95), ([, , z], [, , up]) => ({
          // dust and ash lie on the tops
          tint: up > 0.9 ? own * 1.5 : up > 0.2 ? 1.9 : own * (0.7 + z * 0.45),
          open: 0.35 + Math.min(1, z * 1.6) * 0.65,
          rough: up > 0.9 ? 1.15 : 0.85,
        }));
      }),
    ),
  );
}

/** How many sides a pool has, its lava and what is round it, and where the lava's edge is and how high it stands. */
const POOL_SIDES = 20;
/** The lava of a pool, a unit across the middle and a unit thick, its edge out of sight in the rim. */
export const lavaPool = (): Mesh =>
  separate(
    dyed(
      raised(
        [
          [0, 0.98],
          [1, 0.98],
        ],
        POOL_SIDES,
        0.9,
      ),
      () => ({}),
    ),
  );

/**
 * What a pool of lava has thrown up round itself: a lip of clinker, hot where the lava touches it and black outside, that
 * goes down far enough to stand on whatever slope it is on. As the pool is: a tenth of a unit high for a unit across.
 */
export function poolRim(): Mesh {
  // round the lip from inside to out: how far out, and how high
  const lip: [number, number][] = [
    [0.84, -4],
    [0.86, 1.1],
    [0.94, 2.8],
    [1.06, 1.9],
    [1.24, -1.2],
    [1.42, -5],
    [1.55, -14],
  ];
  const points: number[] = [],
    faces: number[] = [],
    n = lip.length;
  for (let i = 0; i < POOL_SIDES; i++) {
    const a = (i / POOL_SIDES) * TURN;
    lip.forEach(([r, z], k) => {
      const out = r * (1 + (hash(i, k > 3 ? k : 1, 831) - 0.5) * (k > 3 ? 0.13 : 0.05)),
        up = z + (k > 1 && k < 6 ? (hash(i, k, 832) - 0.35) * (k > 3 ? 1.8 : 2.2) : 0);
      points.push(Math.cos(a) * out, Math.sin(a) * out, up);
    });
  }
  for (let i = 0; i < POOL_SIDES; i++)
    for (let k = 0; k + 1 < n; k++) {
      const [a, b] = [i * n + k, ((i + 1) % POOL_SIDES) * n + k];
      faces.push(a, a + 1, b + 1, a, b + 1, b);
    }
  return separate(
    dyed(creased(points, faces, 0.96), ([x, y, z]) => {
      const r = Math.hypot(x, y),
        hot = Math.max(0, Math.min(1, (0.93 - r) / 0.07));
      // its group is the colour of the lava, and the clinker is what is left of that when it has gone out
      return {
        tint: [0.03 + hot * 0.95, 0.07 + hot * 0.75, 0.42 + hot * 0.4],
        glow: hot ** 1.5,
        open: 1,
        rough: 1 - (z > 2 ? 0.1 : 0),
      };
    }),
  );
}

/**
 * A crack with lava in it, along X and flat on the floor: a line that wanders and comes to nothing at both ends, white hot
 * along its middle, with the floor burnt black beside it. What it is drawn out by is long, narrow and next to nothing high.
 */
export function seep(): Mesh {
  const n = 9;
  const across = Array.from({ length: n + 1 }, (_, i): V3[] => {
    const t = i / n,
      full = Math.sin(Math.PI * t) ** 0.6,
      y = Math.sin(t * 9 + 1) * 0.45 * full + (hash(i, 1, 841) - 0.5) * 0.7 * full;
    const core = (0.16 + hash(i, 2, 841) * 0.24) * full,
      burnt = core + (0.32 + hash(i, 3, 841) * 0.3) * full;
    return [
      [t - 0.5, y - burnt, 0],
      [t - 0.5, y - core, 0.4],
      [t - 0.5, y + core, 0.4],
      [t - 0.5, y + burnt, 0],
    ];
  });
  const faces: number[] = [];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [i * 4 + k, (i + 1) * 4 + k];
      faces.push(a, b, b + 1, a, b + 1, a + 1);
    }
  const flat = creased(across.flat(2), faces, -1);
  return separate(dyed(flat, ([, , z]) => (z > 0.2 ? { tint: 1, glow: 1 } : { tint: [0.02, 0.05, 0.3], glow: 0 })));
}

/** A cluster out along +X from a point on the rock face: a fan of crystals, the long one in the middle, small ones crowding their roots. */
export function cluster(): Mesh {
  /** A crystal by the way it points: out of the wall, along it and up. */
  const one = (r: number, long: number, x: number, y: number, z: number, seed: number, cut: boolean) =>
    crystalOf(r, long, seed, cut, { over: Math.acos(z / Math.hypot(x, y, z)), bearing: Math.atan2(y, x) });
  return separate(
    join(
      one(0.33, 2.0, 1, 0, 0.1, 31, true),
      one(0.25, 1.5, 1, 0.42, 0.4, 32, true),
      one(0.25, 1.6, 1, -0.36, 0.27, 33, true),
      one(0.2, 1.05, 0.9, 0.2, 0.8, 34, false),
      one(0.18, 1.0, 0.95, -0.35, -0.5, 35, false),
      one(0.15, 0.72, 0.75, 0.8, -0.2, 36, false),
      one(0.13, 0.7, 0.7, -0.75, 0.35, 37, false),
      one(0.12, 0.6, 0.6, 0.5, 0.75, 38, false),
    ),
  );
}

/** A spire at unit size: a long crystal and a short one grown into it, a little off true, with small ones leaning at its foot. */
export const crystalSpire = (): Mesh =>
  separate(
    join(
      crystalOf(0.5, 2, 41, true),
      crystalOf(0.3, 1.05, 42, true, { at: [0.42, 0.12, 0], over: 0.16, bearing: 0.4 }),
      crystalOf(0.2, 0.62, 43, false, { at: [0.12, -0.42, 0], over: 0.42, bearing: 4.9 }),
      crystalOf(0.17, 0.5, 44, false, { at: [-0.4, 0.1, 0], over: 0.5, bearing: 2.8 }),
      crystalOf(0.14, 0.4, 45, false, { at: [-0.12, 0.42, 0], over: 0.55, bearing: 1.7 }),
    ),
  );

/** A glint on the floor: a small bright crystal and a smaller. */
export const glint = (): Mesh =>
  separate(
    join(crystalOf(0.62, 2, 51, false), crystalOf(0.36, 1, 52, false, { at: [0.3, 0.2, 0], over: 0.34, bearing: 0.4 })),
  );

/** Grit off the crystals: a lump of the rock they grew in, with two of them still in it. */
export const grit = (): Mesh =>
  separate(
    join(
      dyed(scaled(boulder(7, false), 0.9, 0.9, 0.9), ([, , z], [nx, ny]) => ({
        tint: 0.75 + 0.35 * hash(Math.round(nx * 6), Math.round(ny * 6), 851) + Math.max(0, z) * 0.2,
        open: 0.55 + Math.max(0, z) * 0.45,
        rough: 1.2,
      })),
      crystalOf(0.2, 0.55, 61, false, { at: [0.32, 0.18, 0.24], over: 0.5, bearing: 0.6 }),
      crystalOf(0.16, 0.48, 62, false, { at: [-0.3, -0.16, 0.3], over: 0.35, bearing: 3.4 }),
    ),
  );
