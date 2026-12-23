/** A geode as it is drawn: a rough stone the size of the ball it is pushed by, split so that the crystal in it is seen whichever way up it has rolled. */
import { describe, expect, it } from 'vitest';
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { nodule } from '../src/nodule';
import { GEODE_KIND, KIND_RADIUS } from '../src/physics';
import { closed, loose, tris } from './solid';

const R = KIND_RADIUS[GEODE_KIND];
const { rind, heart } = nodule(R);

/** Ways to look, spread evenly all round. */
const WAYS = Array.from({ length: 24 }, (_, k) => {
  const z = 1 - (2 * (k + 0.5)) / 24,
    a = k * 2.399963,
    r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z] as const;
});
type Way = readonly [number, number, number];
const dot = (a: Way, b: Way) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossed = (a: Way, b: Way): Way => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** The faces of a mesh turned toward the eye, laid flat as the eye sees them: each three corners across, up and toward it. */
function facing(m: Mesh, [right, up, eye]: readonly [Way, Way, Way]) {
  const out: number[][] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const f = [0, 1, 2].flatMap((k) => {
      const i = m.indices[t + k] * 3,
        p: Way = [m.positions[i], m.positions[i + 1], m.positions[i + 2]];
      return [dot(p, right), dot(p, up), dot(p, eye)];
    });
    if ((f[3] - f[0]) * (f[7] - f[1]) - (f[4] - f[1]) * (f[6] - f[0]) > 0) out.push(f);
  }
  return out;
}
/** How near the eye the nearest of these faces is at a place, or nothing there. */
function nearest(faces: number[][], x: number, y: number): number {
  let near = -Infinity;
  for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of faces) {
    const whole = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const b = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / whole,
      c = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / whole;
    if (b >= 0 && c >= 0 && b + c <= 1) near = Math.max(near, az + b * (bz - az) + c * (cz - az));
  }
  return near;
}
/** The three ways of an eye looking from `eye`. */
const eyeAt = (eye: Way): [Way, Way, Way] => {
  const side = crossed(Math.abs(eye[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], eye),
    l = Math.hypot(...side);
  const right: Way = [side[0] / l, side[1] / l, side[2] / l];
  return [right, crossed(eye, right), eye];
};

describe('a geode', () => {
  it('is as big as its ball every way, so it lies on the floor however it has rolled', () => {
    for (const way of WAYS) {
      let out = 0;
      for (const m of [rind, heart])
        for (let i = 0; i < m.positions.length; i += 3)
          out = Math.max(out, dot([m.positions[i], m.positions[i + 1], m.positions[i + 2]], way));
      expect(out, `toward ${way.map((v) => v.toFixed(2)).join()}`).toBeGreaterThan(R * 0.93);
      expect(out, `toward ${way.map((v) => v.toFixed(2)).join()}`).toBeLessThan(R * 1.1);
    }
  });

  it('shows its crystal from every side, and is mostly stone from every side', () => {
    for (const way of WAYS) {
      const frame = eyeAt(way),
        stone = facing(rind, frame),
        crystal = facing(heart, frame);
      let seen = 0,
        shown = 0;
      for (let x = -R; x <= R; x += R / 14)
        for (let y = -R; y <= R; y += R / 14) {
          const [a, b] = [nearest(stone, x, y), nearest(crystal, x, y)];
          if (Math.max(a, b) === -Infinity) continue;
          seen++;
          if (b > a) shown++;
        }
      expect(shown / seen, `from ${way.map((v) => v.toFixed(2)).join()}`).toBeGreaterThan(0.1);
      expect(shown / seen, `from ${way.map((v) => v.toFixed(2)).join()}`).toBeLessThan(0.45);
    }
  });

  it('is lit from inside by its crystal, and by nothing on its stone', () => {
    const glows = (m: Mesh) => m.surface!.filter((_, i) => i % SURFACE_VERTEX === 7);
    expect(Math.max(...glows(rind))).toBe(0);
    expect(Math.max(...glows(heart))).toBeGreaterThan(0.3);
  });

  it('is closed and faces out, all of it fast, and costs what four in a cave may', () => {
    for (const [name, m] of Object.entries({ rind, heart })) {
      const { open, insideOut } = closed(m);
      expect(open, name).toBe(0);
      expect(insideOut, name).toBe(0);
    }
    expect(loose([rind, heart], 0.02)).toEqual([]);
    expect(tris(rind) + tris(heart)).toBeLessThanOrEqual(3000);
  });
});
