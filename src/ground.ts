/**
 * The ground's colours: what shade the floor and the rock are where, and how wet, worn or dusty.
 *
 * Colour goes by the place and not by the triangle. Each corner of the terrain's two skins is painted from where it is,
 * how far it is from the rock and which way it lies, so one shade runs into the next and no edge shows but one that is
 * there: patches a few strides across, a finer mottle, pale where it is packed and dark where it is damp; the foot of
 * the rock darker than the open floor; and up the rock beds a shade apart, with the floor's own dust lying on what is
 * level. The shades themselves are handed in, a cave's or its biome's.
 *
 * The mouth of a hole is laid in from the same paint (`mouth.ts`), which is why it meets the floor with no line.
 */
import type { GameGroup } from 'artshape-render/game/renderer';
import type { Mesh } from 'artshape-render/mesh/types';
import { SURFACE_VERTEX } from 'artshape-render/mesh/types';
import type { CurrentSpec, Flow, HoleSpec } from './cave';
import { courseOf, offCourse } from './currents';
import { SKINS, type SkinName } from './materials';
import { fbm, noise, smoothstep } from './noise';
import type { Samples, Terrain } from './terrain';

/** A shade: colour and roughness. */
export type Tone = [number, number, number, number];

/** What a cave's ground is painted from. */
export interface GroundLook {
  /** The floor's shades, three of the open floor and one of the foot of the rock; and the rock's: steep and dark, steep, the tops. */
  floor: readonly Tone[];
  rock: readonly Tone[];
  /** What each is made of. */
  skin: { floor: SkinName; rock: SkinName };
}

/** Which of a floor's shades is the foot: the band along the bottom of every cliff, where the scree lies. */
export const FOOT_TONE = 3;
/** How far out from the rock the floor is the foot, in world units, give or take the raggedness of its edge. */
export const FOOT_BAND = 2.4;
/** What the groups are drawn in, for the paint to be laid over: half, since a corner's tint goes from nought to two. */
export const GROUND = { albedo: [0.5, 0.5, 0.5] as [number, number, number], roughness: 0.9 };

/** How light the floor and the rock are against their shades, and how strong their colour is: more than was asked, since the lamps' own takes some of it away. */
const FLOOR_LIGHT = 0.62,
  ROCK_LIGHT = 1.05,
  COLOUR = 1.12;
/** How dark the darkest floor may be, about: a floor of black rock is still a floor, and what is on it has to be seen. */
const DARKEST = 0.045;
/** How far out from a hole's edge its broken rock shows through the floor. */
const BROKEN = 3.2;

/**
 * What a current does to the floor beside it, and how far out: water wets it, lava scorches it and ice frosts it. Each is
 * a shade the floor is taken toward, by how much at the bank, and what its colour is multiplied by there besides.
 */
const BESIDE: Record<Flow, { to: Tone; share: number; light: number }> = {
  water: { to: [0.02, 0.022, 0.02, 0.28], share: 0.4, light: 0.45 },
  lava: { to: [0.012, 0.009, 0.008, 0.95], share: 0.75, light: 0.45 },
  ice: { to: [0.62, 0.72, 0.8, 0.45], share: 0.5, light: 1.1 },
};
const BESIDE_REACH = 2.8;

/** How a mark on the floor is drawn, all of a cave's alike. */
export type Pressed = Required<Pick<GameGroup, 'albedo' | 'roughness' | 'surface'>>;

export interface GroundPaint {
  /** The floor at a place, `edge` from the rock. */
  floor(x: number, y: number, edge: number): Tone;
  /** The rock at a place, facing up by `up` (its normal's z), `depth` in from the floor. */
  rock(x: number, y: number, z: number, up: number, depth: number): Tone;
}

const mix = (a: Tone, b: Tone, t: number): Tone => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
  a[3] + (b[3] - a[3]) * t,
];

/** A shade as strong and as light as asked. */
function weathered([r, g, b, rough]: Tone, light: number): Tone {
  const grey = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const c = (x: number) => Math.max(0, grey + (x - grey) * COLOUR) * light;
  return [c(r), c(g), c(b), rough];
}

/** The floor's shades with the open ones no darker than may be, and the foot as much darker than they are as it was. */
function seen(floors: Tone[]): Tone[] {
  const mean = (t: Tone) => (t[0] + t[1] + t[2]) / 3,
    to = (t: Tone, m: number): Tone => {
      const lift = m - mean(t);
      return [t[0] + lift, t[1] + lift, t[2] + lift, t[3]];
    };
  const open = floors.slice(0, FOOT_TONE),
    lifted = open.map((t) => to(t, Math.max(DARKEST, mean(t)))),
    all = (tones: Tone[]) => tones.reduce((sum, t) => sum + mean(t), 0);
  const foot = floors[FOOT_TONE];
  return [...lifted, to(foot, (mean(foot) * all(lifted)) / all(open))];
}

export function groundPaint(
  look: GroundLook,
  pits: readonly HoleSpec[],
  currents: readonly CurrentSpec[] = [],
): GroundPaint {
  // each current with the box it and its banks are in, since most of a floor is nowhere near one
  const rivers = currents.map((c) => {
    const { samples } = courseOf(c);
    const reach = Math.max(...samples.map((s) => s.width)) / 2 + BESIDE_REACH + 1;
    const xs = samples.map((s) => s.x),
      ys = samples.map((s) => s.y);
    return {
      c,
      x0: Math.min(...xs) - reach,
      x1: Math.max(...xs) + reach,
      y0: Math.min(...ys) - reach,
      y1: Math.max(...ys) + reach,
    };
  });
  const floors = seen(look.floor.map((t) => weathered(t, FLOOR_LIGHT))),
    rocks = look.rock.map((t) => weathered(t, ROCK_LIGHT));
  /** A shade as a current near it leaves it: wet, or scorched, or white with frost, out to a ragged edge. */
  const beside = (x: number, y: number, shade: Tone): Tone => {
    let c = shade;
    for (const r of rivers) {
      if (x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1) continue;
      const off = offCourse(r.c, x, y);
      const out = off.away - off.width / 2 + (noise(x * 0.8, y * 0.8, 421) - 0.5) * 1.6;
      const by = 1 - smoothstep(0.3, BESIDE_REACH, out);
      if (by <= 0) continue;
      const { to, share, light } = BESIDE[r.c.flow];
      const lit = 1 + (light - 1) * by;
      const t = mix(c, to, share * by);
      c = [t[0] * lit, t[1] * lit, t[2] * lit, t[3]];
    }
    return c;
  };
  const floor = (x: number, y: number, edge: number): Tone => {
    // the open floor's three shades, each run into the next, a stretch of the cave at a time
    const at = noise(x * 0.09, y * 0.09, 29) * 2;
    let c = at < 1 ? mix(floors[0], floors[1], at) : mix(floors[1], floors[2], at - 1);
    const band = FOOT_BAND + (noise(x * 0.5, y * 0.5, 31) - 0.5) * 2;
    c = mix(c, floors[FOOT_TONE], 1 - smoothstep(band * 0.35, band * 1.25, edge));
    // Read askew and bent, since the noise is square and shows it where it is laid flat: packed pale where it has been
    // driven over, and between that damp and dark, and with a shine to it.
    const u = x * 0.81 + y * 0.59 + noise(x * 0.21, y * 0.21, 361) * 7,
      v = y * 0.81 - x * 0.59 + noise(x * 0.21, y * 0.21, 363) * 7;
    const packed = smoothstep(0.4, 0.66, fbm(u * 2.2 + 40, v * 2.2, 351)),
      damp = smoothstep(0.52, 0.72, fbm(u * 3.1, v * 3.1, 353));
    const patch = 0.8 + fbm(x * 1.4, y * 1.4, 311) * 0.4,
      mottle = 0.9 + noise(x * 1.7, y * 1.7, 313) * 0.2;
    const k = patch * mottle * (0.84 + packed * 0.36) * (1 - damp * 0.4);
    c = [c[0] * k, c[1] * k, c[2] * k, c[3] * (1 - damp * 0.42)];
    c = beside(x, y, c);
    // round a hole the floor is broken through to the rock it stands on
    for (const p of pits) {
      const out = Math.hypot(x - p.x, y - p.y) - p.radius;
      if (out > BROKEN + 1) continue;
      const ragged = out + (noise(x * 0.9, y * 0.9, 409) - 0.5) * 1.8;
      const share = 1 - smoothstep(0.2, BROKEN, ragged);
      const m = 0.75 + noise(x * 1.3, y * 1.3, 411) * 0.5;
      const bare = rocks[1].map((q, i) => (i < 3 ? (q * 0.8 + 0.02) * m : q)) as Tone;
      c = mix(c, bare, share * 0.85);
    }
    return c;
  };
  const rock = (x: number, y: number, z: number, up: number, depth: number): Tone => {
    // the plateau past where the rock is drawn in detail: far from every lamp, and one shade does
    if (!Number.isFinite(depth)) return rocks[2];
    const level = smoothstep(0.62, 0.92, up);
    const steep = mix(rocks[0], rocks[1], 0.25 + noise(x * 0.35 + z * 0.2, y * 0.35, 23) * 0.75);
    const c = mix(steep, rocks[2], level);
    // in beds a shade apart, wandering, seen on the faces and not the tops
    const bed = noise(z * 1.1 + fbm(x, y, 331) * 5, x * 0.03, 337);
    const k =
      (0.8 + fbm(x * 1.4, y * 1.4, 311) * 0.4) *
      (0.88 + noise(x * 1.7, y * 1.7, 313) * 0.24) *
      (1 + (bed - 0.5) * 0.75 * (1 - level));
    // the floor's own dust, on what is level, and up the foot of it from the floor
    const dust = floor(x, y, 0);
    const lies = Math.max(
      level * (0.12 + noise(x * 0.4, y * 0.4, 341) * 0.34),
      1 - smoothstep(0, 0.35 + noise(x * 0.6, y * 0.6, 347) * 0.9, depth),
    );
    return mix(beside(x, y, [c[0] * k, c[1] * k, c[2] * k, c[3]]), dust, lies);
  };
  return { floor, rock };
}

/** The floor where a track has pressed it down: its own colour, darker, and its own grain, so that it is in it and not on it. */
export function pressed(look: GroundLook): Pressed {
  const floors = seen(look.floor.map((t) => weathered(t, FLOOR_LIGHT)));
  const [r, g, b] = mix(floors[0], floors[1], 0.5);
  return { albedo: [r * 0.55, g * 0.55, b * 0.55], roughness: 0.98, surface: SKINS[look.skin.floor] };
}

/** How open each place is to the light, 0 to 1: how far it stands below the ground round about. */
export function openness(s: Samples): (k: number) => number {
  const { gx, gy, z } = s,
    REACH = 5,
    w = gx + 1;
  // the heights summed from the corner, so that the mean of any square of them is four of these
  const sum = new Float64Array(w * (gy + 1));
  for (let j = 0; j < gy; j++) {
    let row = 0;
    for (let i = 0; i < gx; i++) {
      row += z[j * gx + i];
      sum[(j + 1) * w + i + 1] = sum[j * w + i + 1] + row;
    }
  }
  return (k) => {
    const i = k % gx,
      j = (k / gx) | 0;
    const a = Math.max(0, i - REACH),
      b = Math.min(gx, i + REACH + 1),
      c = Math.max(0, j - REACH),
      d = Math.min(gy, j + REACH + 1);
    const mean = (sum[d * w + b] - sum[c * w + b] - sum[d * w + a] + sum[c * w + a]) / ((b - a) * (d - c));
    return Math.max(0.3, Math.min(1, 1.05 - Math.max(0, mean - z[k]) * 0.17));
  };
}

/** One corner's paint as the renderer's surface has it: its tint over the group's colour, how open it is, and how rough. */
export function setPaint(out: Float32Array, v: number, [r, g, b, rough]: Tone, open: number) {
  const o = v * SURFACE_VERTEX,
    [x, y, z] = GROUND.albedo;
  out[o] = r / x;
  out[o + 1] = g / y;
  out[o + 2] = b / z;
  out[o + 3] = open;
  out[o + 6] = rough / GROUND.roughness;
}

/**
 * How level the ground lies at each place, 1 flat and 0 upright, by every triangle that meets there, the big ones most.
 * A corner's own normal will not do to paint by: at a sharp edge there are several, and one level triangle in the face of
 * a cliff would be the colour of the tops, like a scrap of paper stuck to it.
 */
export function lie(terrain: Pick<Terrain, 'groups' | 'samples'>): Float32Array {
  const n = terrain.samples.z.length,
    sum = new Float32Array(n * 3);
  for (const { mesh, of } of terrain.groups) {
    const p = mesh.positions;
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [a, b, c] = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]];
      const ux = p[b * 3] - p[a * 3],
        uy = p[b * 3 + 1] - p[a * 3 + 1],
        uz = p[b * 3 + 2] - p[a * 3 + 2],
        vx = p[c * 3] - p[a * 3],
        vy = p[c * 3 + 1] - p[a * 3 + 1],
        vz = p[c * 3 + 2] - p[a * 3 + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) {
        const k = of[v] * 3;
        sum[k] += nx;
        sum[k + 1] += ny;
        sum[k + 2] += nz;
      }
    }
  }
  return Float32Array.from({ length: n }, (_, k) => {
    const [x, y, z] = [sum[k * 3], sum[k * 3 + 1], sum[k * 3 + 2]];
    return z / (Math.hypot(x, y, z) || 1);
  });
}

/** The terrain's skins, the floor's and then the rock's, with their paint on. */
export function painted(terrain: Terrain, paint: GroundPaint): Mesh[] {
  const { x, y, z, depth, edge } = terrain.samples,
    open = openness(terrain.samples),
    up = lie(terrain);
  return terrain.groups.map(({ mesh, of }) => {
    const surface = new Float32Array(of.length * SURFACE_VERTEX);
    for (let v = 0; v < of.length; v++) {
      const k = of[v],
        d = depth[k];
      const tone = d === 0 ? paint.floor(x[k], y[k], edge[k]) : paint.rock(x[k], y[k], z[k], up[k], d);
      setPaint(surface, v, tone, open(k));
    }
    return { ...mesh, surface };
  });
}
