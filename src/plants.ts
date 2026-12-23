/**
 * What grows in the caves, as it is drawn: ferns, grass, vines and trees; mushrooms, small and as tall as a house; and the
 * fungus that is not a mushroom. Each is about a unit across and a unit tall, standing on z = 0, and is stretched to the
 * size it is where it stands, so what should be round there is not round here where a thing is drawn out to be tall.
 *
 * A leaf is a sheet, folded along its middle. It is lit from the way the plant it is on faces as much as from its own, or
 * a tree would be a heap of bright and black scraps; and it is darker the nearer it is to the middle, where less light gets.
 *
 * Every triangle's corners are its own (`separate`), since what stands in a cave is drawn a part at a time.
 */
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { hash } from './noise';
import { creased, dyed, join, put, raised, separate, skin, type Ring, type V3 } from './shapes';

const TURN = Math.PI * 2;
/** The angle that never comes round to where it has been: leaves about a stem, spots about a cap. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A corner of a leaf: where, which way it is lit from, its colour, and how open it is. */
type Corner = readonly [at: V3, facing: V3, tint: V3, open: number];

/** Leaves put together a triangle at a time, each corner its own. */
class Leaves {
  private readonly at: number[] = [];
  private readonly facing: number[] = [];
  private readonly surface: number[] = [];

  tri(...corners: [Corner, Corner, Corner]) {
    for (const [p, n, [r, g, b], open] of corners) {
      this.at.push(...p);
      this.facing.push(...unit(n));
      this.surface.push(r, g, b, open, 0, 0, 1, 0);
    }
  }

  mesh(): Mesh {
    const n = this.at.length / 3;
    return {
      positions: new Float32Array(this.at),
      normals: new Float32Array(this.facing),
      uvs: new Float32Array(n * 2),
      surface: new Float32Array(this.surface),
      indices: Uint32Array.from({ length: this.surface.length / SURFACE_VERTEX }, (_, i) => i),
    };
  }
}

/** The caves' greens are laid on strong. A leaf is some of that, yellower where it is young and bluer where it is old. */
const YOUNG: V3 = [1.4, 0.92, 0.9],
  OLD: V3 = [0.75, 0.5, 1.15];
const green = (young: number, bright: number): V3 =>
  [0, 1, 2].map((k) => Math.min(2, mix(OLD[k], YOUNG[k], young) * bright)) as V3;

/** A fern: long fronds arching out and over with short ones standing up in the middle, each cut into leaflets down both sides. */
export function fern(): Mesh {
  const out = new Leaves();
  const frond = (bearing: number, long: number, high: number, own: number) => {
    const c = Math.cos(bearing),
      s = Math.sin(bearing),
      side: V3 = [-s, c, 0];
    /** The stem, up and then over. */
    const stem = (t: number): V3 => [c * long * t, s * long * t, high * (2.15 * t - 1.35 * t * t)];
    const facing = (t: number): V3 => unit([-c * high * (2.15 - 2.7 * t), -s * high * (2.15 - 2.7 * t), long]);
    const shade = (t: number, tip: number) =>
      green(0.25 + t * 0.45 + tip * 0.25 + own * 0.2, 0.5 + t * 0.45 + tip * 0.2);
    const pairs = 6;
    for (let i = 0; i < pairs; i++) {
      const from = (i / pairs) * 0.9,
        to = from + 0.9 / pairs,
        reach = 0.3 * long ** 0.5 * Math.sin(Math.PI * (0.16 + from * 0.78));
      for (const way of [1, -1]) {
        const up = facing(from),
          lit = add(up, side, way * 0.45),
          tip = add(add(stem(Math.min(1, to + 0.07)), side, way * reach), [0, 0, 1], -reach * 0.35);
        out.tri(
          [stem(from), lit, shade(from, 0), 0.35 + from * 0.6],
          [stem(to), lit, shade(to, 0), 0.4 + to * 0.6],
          [tip, lit, shade(from, 1), 1],
        );
      }
    }
    // the last of it, a leaflet that points on
    const [a, b] = [stem(0.9), stem(1)];
    out.tri(
      [add(a, side, 0.045), facing(0.9), shade(0.9, 0), 1],
      [add(a, side, -0.045), facing(0.9), shade(0.9, 0), 1],
      [b, facing(1), shade(1, 1), 1],
    );
  };
  for (let k = 0; k < 6; k++)
    frond(
      (k / 6) * TURN + hash(k, 1, 701) * 0.5,
      0.92 + hash(k, 2, 701) * 0.13,
      0.62 + hash(k, 3, 701) * 0.2,
      hash(k, 4, 701),
    );
  for (let k = 0; k < 4; k++) frond((k / 4 + 0.09) * TURN, 0.5 + hash(k, 5, 701) * 0.14, 0.92, hash(k, 6, 701));
  return out.mesh();
}

/** A tuft of grass: blades leaning out from one place, bent over at the top, no two as long. */
export function tuft(): Mesh {
  const out = new Leaves();
  for (let k = 0; k < 15; k++) {
    const a = k * GOLDEN,
      c = Math.cos(a),
      s = Math.sin(a);
    const lean = 0.1 + hash(k, 1, 711) * 0.22,
      high = 0.32 + hash(k, 2, 711) * 0.27,
      wide = 0.022 + hash(k, 3, 711) * 0.012;
    const blade = (t: number): V3 => [
      c * (0.03 + lean * t * t),
      s * (0.03 + lean * t * t),
      high * (1.25 * t - 0.25 * t * t),
    ];
    const side: V3 = [-s, c, 0],
      up: V3 = [c * 0.5, s * 0.5, 1];
    const young = 0.35 + hash(k, 4, 711) * 0.6;
    const edge = (t: number, way: number, w: number): Corner => [
      add(blade(t), side, way * w),
      add(up, side, way * 0.3),
      green(young, 0.45 + t * 0.75),
      0.3 + t * 0.7,
    ];
    out.tri(edge(0, -1, wide), edge(0, 1, wide), edge(0.55, 1, wide * 0.8));
    out.tri(edge(0, -1, wide), edge(0.55, 1, wide * 0.8), edge(0.55, -1, wide * 0.8));
    out.tri(edge(0.55, -1, wide * 0.8), edge(0.55, 1, wide * 0.8), edge(1, 0, 0));
  }
  return out.mesh();
}

/** How much a vine is drawn out where it hangs, about: a hand across, and as long as the rock is high. */
const VINE: V3 = [0.15, 0.15, 7];
/** A vine down a rock face: two stems wound about each other, and leaves hanging off them all the way. */
export function vine(): Mesh {
  const strand = (phase: number, r: number) => {
    const rings = Array.from({ length: 11 }, (_, i): Ring => {
      const z = i / 10,
        a = z * 11 + phase;
      return [z, r * (1.15 - z * 0.3), Math.cos(a) * 0.55 + Math.sin(z * 9) * 0.5, Math.sin(a) * 0.55];
    });
    return dyed(raised(rings, 4, 0.2), () => ({ tint: [1.9, 0.62, 1.1], rough: 1 }));
  };
  const out = new Leaves();
  for (let k = 0; k < 26; k++) {
    const z = 0.985 - (k / 26) * 0.95,
      a = k * GOLDEN,
      c = Math.cos(a),
      s = Math.sin(a);
    const long = 1.7 + hash(k, 1, 721) * 0.8,
      wide = 0.75 + hash(k, 2, 721) * 0.35,
      drop = 0.028 + hash(k, 3, 721) * 0.022;
    const root: V3 = [c * 0.4, s * 0.4, z],
      side: V3 = [-s, c, 0];
    const middle: V3 = [c * (0.4 + long * 0.5), s * (0.4 + long * 0.5), z - drop * 0.3],
      tip: V3 = [c * (0.4 + long), s * (0.4 + long), z - drop];
    /** The way it is lit from where it hangs, as it has to be said here for the drawing out to make it that. */
    const facing = (way: number): V3 => {
      const n: V3 = [c * 0.75 - s * way * 0.5, s * 0.75 + c * way * 0.5, 0.8];
      return [n[0] * VINE[0], n[1] * VINE[1], n[2] * VINE[2]];
    };
    const young = hash(k, 4, 721),
      near = [green(young, 1.25), green(young, 1.9)] as const;
    for (const way of [1, -1]) {
      const edge = add(middle, side, way * wide);
      out.tri([root, facing(way), near[0], 0.5], [edge, facing(way), near[1], 1], [middle, facing(way), near[0], 0.8]);
      out.tri([edge, facing(way), near[1], 1], [tip, facing(way), near[1], 1], [middle, facing(way), near[0], 0.8]);
    }
  }
  return separate(join(strand(0, 0.3), strand(Math.PI, 0.24), out.mesh()));
}

/** A tree's trunk: roots spread at its foot like the fins of a rocket, moss up one side, and not quite straight. */
export function trunk(): Mesh {
  const rings: Ring[] = [
    [0, 1.42],
    [0.035, 1.14],
    [0.09, 0.9, 0.02, 0.01],
    [0.2, 0.7, 0.06, 0.02],
    [0.42, 0.6, 0.13, 0.05],
    [0.7, 0.55, 0.06, 0.12],
    [1, 0.5, -0.05, 0.1],
  ];
  const bole = raised(rings, 15, 0.35, (a, i) => {
    // five fins, that are gone by the height of a man
    const fin = Math.max(0, Math.cos(a * 5)) ** 1.5,
      by = [0.5, 0.45, 0.34, 0.18, 0.06, 0.05, 0.04][i];
    return 1 - by + by * fin + (hash(i, Math.round(a * 10), 731) - 0.5) * 0.07;
  });
  return separate(
    dyed(bole, ([x, y, z]) => {
      const moss = Math.max(0, 0.75 - z * 1.1) * (0.5 + 0.5 * Math.sin(Math.atan2(y, x) * 2 + 1 + z * 6));
      const bright = 0.75 + z * 0.35;
      return {
        tint: [mix(1.05, 0.75, moss) * bright, mix(1.1, 1.95, moss) * bright, mix(1.2, 0.9, moss) * bright],
        open: 0.55 + Math.min(1, z * 6) * 0.45 - Math.max(0, z - 0.8) * 1.6,
        rough: 1,
      };
    }),
  );
}

/** One of the heads of a tree: small leaves laid one over another from the crown of it out and down, over a dark green middle. */
export function canopy(): Mesh {
  const heart = dyed(
    raised(
      [
        [-0.42, 0.25],
        [-0.15, 0.66],
        [0.25, 0.74],
        [0.58, 0.46],
        [0.72, 0.12],
      ],
      7,
      0.2,
      (a, i) => 0.92 + (hash(i, Math.round(a * 10), 741) - 0.5) * 0.24,
    ),
    ([, , z]) => ({ tint: green(0.3, 0.42 + Math.max(0, z) * 0.25), open: 0.3 + Math.max(0, z) * 0.5 }),
  );
  const out = new Leaves(),
    count = 84;
  for (let k = 0; k < count; k++) {
    // more of them where it is seen from, which is above
    const z = 0.99 - 1.22 * ((k + 0.5) / count) ** 1.15,
      a = k * GOLDEN + (hash(k, 1, 751) - 0.5) * 0.5,
      r = Math.sqrt(1 - z * z);
    const [c, s] = [Math.cos(a), Math.sin(a)],
      from: V3 = [c * r, s * r, z],
      /** Down over the dome from the crown, and off to one side or the other. */
      off = (hash(k, 2, 751) - 0.5) * 1.1,
      down: V3 = [c * z - s * off, s * z + c * off, -r];
    const along = unit(add(add([0, 0, 0], down, 0.8), from, 0.42 + hash(k, 8, 751) * 0.3)),
      side = unit(cross(along, from)),
      up = cross(side, along);
    const long = 0.34 + hash(k, 3, 751) * 0.16,
      wide = 0.1 + hash(k, 4, 751) * 0.045,
      sunk = 0.66 + hash(k, 5, 751) * 0.1;
    const root: V3 = [from[0] * sunk, from[1] * sunk, from[2] * sunk * 0.92];
    const young = hash(k, 6, 751) * 0.75 + Math.max(0, z) * 0.25,
      bright = 0.6 + hash(k, 7, 751) * 0.5 + Math.max(0, z) * 0.2;
    // folded along its middle, so that one half of it takes the light and the other does not
    const middle = add(root, along, long * 0.45),
      tip = add(add(root, along, long), up, -0.07);
    for (const way of [1, -1]) {
      const n = add(add([from[0] * 0.7, from[1] * 0.7, from[2] * 0.7 + 0.3], up, 0.7), side, way * 0.5),
        edge = add(add(middle, side, way * wide), up, -0.035);
      const corners: [Corner, Corner, Corner] = [
        [root, n, green(young, bright * 0.5), 0.35],
        [edge, n, green(young, bright), 0.9],
        [tip, n, green(Math.min(1, young + 0.2), bright * 1.2), 1],
      ];
      out.tri(...(way > 0 ? corners : ([corners[0], corners[2], corners[1]] as typeof corners)));
    }
  }
  return separate(join(heart, out.mesh()));
}

// ---- mushrooms ----

/** A mushroom's stem: thick where it stands and where its cap sits on it, with a torn ring round it where the cap came away. */
export function stem(sides: number, foot: number, ring: boolean): Mesh {
  const torn: Ring[] = [
    [0.7, 0.62],
    [0.705, 1.02],
    [0.73, 0.98],
    [0.755, 0.62],
  ];
  const rings: Ring[] = [
    [0, foot],
    [0.05, foot * 0.88],
    [0.16, 0.76],
    [0.42, 0.62],
    ...(ring ? torn : []),
    [0.88, 0.66],
    [1, 0.84],
  ];
  const at = rings.findIndex(([, r]) => r === 1.02);
  return separate(
    dyed(
      raised(rings, sides, 0.35, (a, i) =>
        ring && (i === at || i === at + 1) ? 0.94 + 0.06 * Math.sin(a * 4 + i) : 1 - 0.05 * Math.cos(a * 5),
      ),
      ([x, y, z]) => {
        // the threads up it, and the dirt at its foot
        const thread = 0.94 + 0.09 * Math.sin(Math.atan2(y, x) * sides * 0.5);
        const clean = 0.5 + Math.min(1, z * 3.2) * 0.5;
        return {
          tint: [thread * clean, thread * clean * 0.94, thread * clean * 0.88],
          open: z > 0.8 ? 1 - (z - 0.8) * 3 : 0.55 + Math.min(1, z * 5) * 0.45,
        };
      },
    ),
  );
}

/**
 * A mushroom's cap, its rim drawn down and in, gilled below and spotted above. Where it is lit from inside, it is the
 * spots, the rim and the gills that the light comes through, and the crown over the flesh is darker.
 */
export function cap(sides: number, spots: number, rise: number): Mesh {
  const rings: Ring[] = [
    [-0.05, 0.16],
    [0.07, 0.6],
    [-0.13, 0.95],
    [-0.1, 1],
    [0.02, 0.985],
    [rise * 0.45, 0.85],
    [rise * 0.78, 0.58],
    [rise * 0.96, 0.28],
    [rise, 0.05],
  ];
  /** Out by a bearing: the rim wavers, and the crown does not. */
  const waver = (a: number, i: number) => 1 - (i >= 2 && i <= 5 ? 0.035 * (1 + Math.sin(a * 3 + 0.6)) : 0);
  const flesh = dyed(raised(rings, sides, 0.3, waver), ([x, y], [, , up]) => {
    const r = Math.hypot(x, y);
    if (up < -0.15) {
      const gill = Math.round((Math.atan2(y, x) / TURN) * sides) % 2 ? 1.5 : 0.75;
      return { tint: gill, open: 0.75, glow: gill > 1 ? 1 : 0.45 };
    }
    const rim = Math.max(0, r - 0.72) / 0.28;
    return { tint: 0.72 + r * 0.3 + rim * 0.35, glow: 0.12 + r * 0.14 + rim * 0.7, rough: 0.8 + rim * 0.4, open: 1 };
  });
  /** How high the crown is so far out, and how it slopes there. */
  const crown = (r: number): [number, number] => {
    const over = rings.slice(4);
    const k = over.findIndex(([, w], i) => i > 0 && w <= r),
      [z1, r1] = over[k],
      [z0, r0] = over[k - 1];
    return [mix(z0, z1, (r0 - r) / (r0 - r1)), Math.atan2(z1 - z0, r0 - r1)];
  };
  const spot = (k: number): Mesh => {
    const r = 0.16 + 0.62 * Math.sqrt((k + 0.4) / spots),
      a = k * GOLDEN + 0.8,
      big = 0.075 + hash(k, sides, 761) * 0.06,
      [z, slope] = crown(r);
    // a low cone sunk in the crown, lit as the round scale it is
    const points = [0, 0, 0.05],
      faces: number[] = [];
    for (let c = 0; c < 6; c++) {
      const far = big * (0.9 + 0.1 * Math.sin(c * 2 + k));
      points.push(Math.cos((c / 6) * TURN) * far, Math.sin((c / 6) * TURN) * far, -0.035);
      faces.push(0, c + 1, ((c + 1) % 6) + 1);
    }
    const bump = creased(points, faces, 0);
    return put(
      dyed(bump, () => ({ tint: [1.8, 1.7, 1.55], glow: 1, rough: 1.3 })),
      [Math.cos(a) * r, Math.sin(a) * r, z],
      [0, slope, a],
    );
  };
  return separate(join(flesh, ...Array.from({ length: spots }, (_, k) => spot(k))));
}

/** A bracket of fungus, +Y the way it stands out of the rock: a thick half of a plate, banded as a tree is, thin at its lip. */
export function shelf(): Mesh {
  const around = 11,
    // over the top of it from the rock to the lip, and back under: how far out, and how high
    over: [number, number][] = [
      [0.04, 0.27],
      [0.4, 0.27],
      [0.7, 0.19],
      [0.93, 0.08],
      [1, 0.0],
      [0.9, -0.07],
      [0.5, -0.17],
      [0.04, -0.27],
    ];
  const plate = Array.from({ length: around }, (_, i) => {
    const a = -0.35 + (i / (around - 1)) * (Math.PI + 0.7),
      lobe = 0.88 + 0.11 * Math.sin(a * 5 + 0.4);
    return over.map(([r, z]): V3 => [
      Math.cos(a) * r * lobe,
      Math.sin(a) * r * lobe * 0.95,
      z * (0.8 + 0.2 * Math.sin(a)),
    ]);
  });
  return separate(
    dyed(skin(plate, 0.35), ([x, y], [, , up]) => {
      const r = Math.hypot(x, y);
      if (up < 0) return { tint: [1.7, 1.75, 1.6], open: 0.6 };
      const band = 0.5 + 0.5 * Math.sin(r * 19);
      return { tint: r > 0.86 ? [1.85, 1.9, 1.75] : mix(0.55, 1.15, band), open: 0.55 + r * 0.45, rough: 1 };
    }),
  );
}

/** Puffballs, three together, each with the hole in its top that the spores come out of. */
export function puffballs(): Mesh {
  const ball = (r: number, x: number, y: number, tall: number) =>
    put(
      dyed(
        raised(
          [
            [-0.4 * r, r * 0.6],
            [0.25 * r * tall, r],
            [0.8 * r * tall, r * 0.74],
            [1.05 * r * tall, r * 0.22],
            [0.92 * r * tall, r * 0.09],
          ],
          7,
          0.2,
          (a) => 0.965 + 0.035 * Math.sin(a * 3 + x * 9),
        ),
        ([px, py, z]) => {
          const top = z / (r * tall),
            hole = Math.hypot(px, py) < r * 0.1;
          return { tint: hole ? 0.34 : 0.62 + top * 0.42, open: hole ? 0.4 : 0.45 + Math.max(0, top) * 0.55, rough: 1 };
        },
      ),
      [x, y, 0],
    );
  return separate(join(ball(0.5, -0.12, 0.16, 1.1), ball(0.35, 0.5, -0.14, 1.05), ball(0.27, -0.2, -0.56, 1.15)));
}

/** Coral fungus: fingers up out of one foot, the outer ones leaning away, pale at their tips. */
export function coral(): Mesh {
  const finger = (k: number) => {
    const a = k * GOLDEN,
      far = k ? 0.24 + hash(k, 1, 771) * 0.32 : 0.08,
      high = k ? 0.45 + hash(k, 2, 771) * 0.42 : 1;
    const ring = (t: number, r: number): Ring => [
      high * t,
      r,
      Math.cos(a) * far * t ** 0.7,
      Math.sin(a) * far * t ** 0.7,
    ];
    return dyed(raised([ring(0, 0.36), ring(0.72, 0.25), ring(1, 0.09)], 5, 0.2), ([, , z]) => {
      const tip = Math.max(0, z / high - 0.55) / 0.45;
      return {
        tint: [0.7 + z * 0.4 + tip * 0.6, 0.7 + z * 0.4 + tip * 0.9, 0.75 + z * 0.4 + tip * 0.6],
        open: 0.35 + z * 0.65,
      };
    });
  };
  return separate(join(...Array.from({ length: 7 }, (_, k) => finger(k))));
}
