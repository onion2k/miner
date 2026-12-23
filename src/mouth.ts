/**
 * The mouth of a hole: the ground from where the floor stops, over a broken lip, and down the rock into the dark.
 *
 * It is laid in from the floor's own corners there (`Terrain.rims`) in the floor's own paint, so the two are one
 * ground. What the physics has below is a plain round shaft, and nothing here comes inside it: the lip is bitten and the
 * wall ledged outward only, so nothing falls through rock that is drawn, nor rests on air.
 */
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import type { HoleSpec } from './cave';
import { setPaint, type GroundPaint, type Tone } from './ground';
import { noise, smoothstep } from './noise';
import { partOf, smoothed } from './shapes';
import type { Rim } from './terrain';

/** From the floor's edge in to the lip, as shares of the way out from it; and then down the wall, in world units. */
const OVER = [1, 0.7, 0.45, 0.26, 0.12, 0.04],
  DOWN = [0.12, 0.4, 0.85, 1.4, 2.1, 3, 4.1, 5.5, 7.2, 9.4];
/** Two faces of its rock that turn from each other by more than this cosine meet at a hard edge. */
const LEDGE = 0.62;

/** The ground out to the lip, which is the floor and wears what it wears, and the shaft below, which is rock. */
export interface Mouth {
  brink: Mesh;
  shaft: Mesh;
}

export function mouthOf(pit: HoleSpec, rim: Rim, paint: GroundPaint, drain: boolean): Mouth {
  const round = rim.length;
  const points: number[] = [],
    tones: Tone[] = [],
    open: number[] = [];
  const add = (x: number, y: number, z: number, tone: Tone, light: number) => {
    points.push(x, y, z);
    tones.push(tone);
    open.push(light);
  };
  /** How far outside the shaft the rock stands at a depth, going round. */
  const bite = (c: number, s: number, z: number) =>
    0.03 +
    noise(c * 3.3 + 9, s * 3.3 + z * 0.35, 401) * (0.28 + Math.min(1, z / 3) * 0.35) +
    // ledges, which come and go round the wall
    (noise(z * 1.3 + noise(c * 2 + 5, s * 2, 403) * 2, 0.5, 405) > 0.55 ? 0.22 * Math.min(1, z / 1.2) : 0);
  const way = rim.map(([x, y]) => {
    const out = Math.hypot(x - pit.x, y - pit.y);
    return [(x - pit.x) / out, (y - pit.y) / out, out] as const;
  });
  // a drain's edge is darker than a hole's, so the two are not taken for each other from the ends of a current
  const shade = drain ? 0.55 : 1;
  const depths = [...DOWN.filter((z) => z < pit.depth - 0.5), pit.depth];
  for (const share of OVER)
    way.forEach(([c, s, out], i) => {
      const lip = pit.radius + bite(c, s, 0),
        r = lip + (out - lip) * share;
      const [rx, ry, rz, edge] = rim[i];
      if (share === 1) return add(rx, ry, rz, paint.floor(rx, ry, edge), 1);
      const [x, y] = [pit.x + c * r, pit.y + s * r];
      const f = paint.floor(x, y, edge + out - r),
        // the very edge catches the light, where it is broken clean
        k = 1 + (smoothstep(0.3, 0.02, share) * 0.5 + (shade - 1) * smoothstep(1, 0.3, share));
      add(x, y, Math.min(0, rz * share - (1 - share) * 0.012), [f[0] * k, f[1] * k, f[2] * k, f[3]], 1);
    });
  for (const z of depths)
    way.forEach(([c, s]) => {
      const r = pit.radius + bite(c, s, z);
      const [x, y] = [pit.x + c * r, pit.y + s * r];
      const [red, green, blue, rough] = paint.rock(x + z, y - z, -z, 0, 9);
      // the light goes with the depth, and by the bottom is gone
      const light = Math.exp(-z * 0.3) * shade * 1.5;
      add(x, y, -z, [red * light, green * light, blue * light, rough], Math.max(0.1, 1 - z / 6));
    });
  const rows = OVER.length + depths.length,
    faces: number[] = [];
  for (let r = 0; r + 1 < rows; r++)
    for (let i = 0; i < round; i++) {
      const j = (i + 1) % round,
        a = r * round,
        b = a + round;
      faces.push(a + i, a + j, b + j, a + i, b + j, b + i);
    }
  const middle = points.length / 3,
    last = (rows - 1) * round;
  add(pit.x, pit.y, -pit.depth, [0, 0, 0, 1], 0);
  for (let i = 0; i < round; i++) faces.push(last + i, last + ((i + 1) % round), middle);
  const whole = smoothed(new Float32Array(points), new Uint32Array(faces), LEDGE);
  // lit as one and then parted at the lip, where the floor is broken off and what it is made of ends
  const below = new Uint8Array(faces.length / 3).fill(1, (OVER.length - 1) * round * 2);
  const [brink, shaft] = [0, 1].map((want) => {
    const { mesh, of } = partOf(whole, below, want);
    const surface = new Float32Array(of.length * SURFACE_VERTEX);
    of.forEach((p, v) => setPaint(surface, v, tones[p], open[p]));
    return { ...mesh, surface };
  });
  return { brink, shaft };
}
