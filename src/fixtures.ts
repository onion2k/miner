/**
 * What somebody put in the last cave but one: the crates along its walls, the masts on its tops, and the tubes of light
 * along the foot of it. The crates and the masts are a unit each way and stretched to their size; a tube is its real size
 * across, and a unit long to be stretched from one place to the next.
 *
 * Every triangle's corners are its own (`separate`), since what stands in a cave is drawn a part at a time.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { finished, join, put, separate, shop, type Finish, type V3 } from './shapes';

const FRAME: Finish = { tint: 0.42, rough: 0.9 },
  PANEL: Finish = { tint: 1, edge: 0.4, wear: -0.15 },
  STEEL: Finish = { tint: 1.9, metal: 1, rough: 0.7 },
  LENS: Finish = { tint: [2, 0.16, 0.1], edge: 0, glow: 1, rough: 0.4 };

const s = shop(),
  plain = shop(true);

/** A crate: panels sunk in a frame, steel corners on it, and a lid with a handle let into it. */
export function crate(): Mesh {
  const ends = [-1, 1],
    half = 0.455;
  const posts = ends.flatMap((x) =>
    ends.map((y) => finished(s.box(0.09, 0.09, 1, 0.022, x * half, y * half, 0.5), FRAME)),
  );
  const rails = ends.flatMap((side) =>
    [0.045, 0.94].flatMap((z) => [
      finished(plain.box(0.82, 0.07, 0.09, 0, 0, side * half, z), FRAME),
      finished(plain.box(0.07, 0.82, 0.09, 0, side * half, 0, z), FRAME),
    ]),
  );
  return separate(
    join(
      finished(plain.box(0.9, 0.9, 0.94, 0, 0, 0, 0.475), PANEL),
      ...posts,
      ...rails,
      finished(plain.box(0.5, 0.11, 0.05, 0, 0, 0, 0.955), STEEL),
      ...ends.map((side) => finished(plain.box(0.16, 0.05, 0.2, 0, 0, side * 0.47, 0.74), STEEL)),
    ),
  );
}

/** A mast: bolted down by a plate, narrower as it goes up, with a cabinet at its foot, arms near its top, and a red lamp over all. */
export function pylon(): Mesh {
  // it is five times as tall as it is wide, so what is up it is said a fifth as big
  const leg = (x: number, y: number): Mesh =>
    finished(plain.rod(0.045, [x * 0.36, y * 0.36, 0.02], [x * 0.11, y * 0.11, 0.86], 8), FRAME);
  const ends = [-1, 1];
  const hoop = (z: number): Mesh => {
    const w = 0.76 - z * 0.58;
    return finished(plain.box(w, w, 0.012, 0, 0, 0, z), PANEL);
  };
  const arm = (z: number, long: number, turn: number): Mesh =>
    put(finished(plain.box(long, 0.07, 0.016, 0, 0, 0, z), FRAME), [0, 0, 0], [0, 0, turn]);
  return separate(
    join(
      finished(s.box(0.98, 0.98, 0.03, 0.01, 0, 0, 0.015), FRAME),
      ...ends.flatMap((x) => ends.map((y) => leg(x, y))),
      ...[0.22, 0.42, 0.6, 0.76].map(hoop),
      finished(plain.box(0.34, 0.44, 0.13, 0, 0.1, 0, 0.09), PANEL),
      arm(0.8, 0.9, 0),
      arm(0.72, 0.7, Math.PI / 2),
      finished(plain.box(0.3, 0.3, 0.05, 0, 0, 0, 0.875), FRAME),
      finished(
        s.turned(
          [
            [0, 0.89],
            [0.15, 0.89],
            [0.15, 0.95],
            [0.09, 0.985],
            [0, 0.995],
          ],
          8,
        ),
        LENS,
      ),
    ),
  );
}

/** How thick the light of a tube is, and the channel it lies in. */
const TUBE = 0.075;
/** A length of tube along Y about its middle, in a channel fixed to the wall behind and under it, a little over a unit so that one runs into the next. */
export function tube(): Mesh {
  const ring = (y: number): V3 => [0, y, 0.03];
  return separate(
    join(
      finished(s.rod(TUBE, ring(-0.52), ring(0.52), 8), { edge: 0, glow: 1 }),
      finished(plain.box(0.26, 1, 0.1, 0, 0, 0, -0.06), { tint: 0.03, edge: 0, rough: 1.4, glow: 0 }),
    ),
  );
}
