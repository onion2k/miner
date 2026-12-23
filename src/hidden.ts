/**
 * Whether the rock stands between the eye and a point. A lamp's glow is laid over the finished picture and knows
 * nothing of what is in front of the lamp, so whoever lays it asks first, or a lamp behind a ridge is a pale disc on it.
 */
import type { Samples } from './terrain';

/** How far the eye's line is followed at a step, in units, and how high the rock can stand: past that nothing is in the way. */
const STRIDE = 1.2,
  TALLEST = 26;
/** How far under the rock the line has to pass for the glow to be quite gone, and how far over it for it to be whole. */
const UNDER = -0.8,
  OVER = 0.5;

/** The height of the ground at a point, between the four samples round it; far down, off the edge of them. */
function groundAt({ gx, gy, step, x, y, z }: Samples, px: number, py: number): number {
  const u = (px - x[0]) / step,
    v = (py - y[0]) / step;
  const i = Math.floor(u),
    j = Math.floor(v);
  if (i < 0 || j < 0 || i >= gx - 1 || j >= gy - 1) return -Infinity;
  const at = (a: number, b: number) => z[(j + b) * gx + i + a];
  const s = u - i,
    t = v - j;
  return (at(0, 0) * (1 - s) + at(1, 0) * s) * (1 - t) + (at(0, 1) * (1 - s) + at(1, 1) * s) * t;
}

/** How much of what is at a point is seen from `eye`, over the ground: 1 in the open, 0 behind the rock, and between the two as it comes round the edge. */
export function seenFrom(ground: Samples, eye: readonly number[], x: number, y: number, z: number): number {
  const dx = eye[0] - x,
    dy = eye[1] - y,
    dz = eye[2] - z;
  const length = Math.hypot(dx, dy, dz);
  let clear = OVER;
  // from the point outward, past the post it is on, until the line is over all there is
  for (let d = STRIDE; d < length; d += STRIDE) {
    const h = z + (dz / length) * d;
    if (h > TALLEST) break;
    clear = Math.min(clear, h - groundAt(ground, x + (dx / length) * d, y + (dy / length) * d));
    if (clear <= UNDER) return 0;
  }
  const t = (clear - UNDER) / (OVER - UNDER);
  return t * t * (3 - 2 * t);
}
