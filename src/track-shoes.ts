/**
 * A machine's tracks: the shoe they are made of, and where each is as the track goes round. A shoe on the ground stays
 * where it was put while the machine goes on over it, which is what tells a track from a stripe running along a box.
 *
 * All in the machine's own frame, at the player's size: X ahead, Z up, the ground at nought.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { finished, join, shop, type V2 } from './shapes';

/** How far the wheels at the two ends are from the middle, and how far out from their axles the shoes run. */
export const WHEEL_X = 2.55,
  TRACK_ROUND = 0.866;
/** How far a shoe's bar stands out past where the shoes run, which is what the machine stands on. */
const BITE = 0.195;
/** How high the axles are, with the bars on the ground. */
export const AXLE_Z = TRACK_ROUND + BITE;

const RUN = WHEEL_X * 2,
  ROUND = Math.PI * TRACK_ROUND;
/** The way round a track, how many shoes make it up, and how far apart they are, which is how far apart their marks are. */
export const TRACK_LOOP = 2 * (RUN + ROUND);
export const SHOES = 22;
export const SHOE_PITCH = TRACK_LOOP / SHOES;

/** How wide a track is. */
export const TRACK_WIDTH = 1.7;

/**
 * Where a shoe is that has gone `s` round its track, from under the front wheel: ahead, up, and how far it is turned about
 * the machine's Y, nought being the right way up along the top. Back along the ground, up round the sprocket, on over the
 * top and down round the front: the way a track goes as its machine goes forward.
 */
export function shoeAt(s: number): [x: number, z: number, turn: number] {
  let d = ((s % TRACK_LOOP) + TRACK_LOOP) % TRACK_LOOP;
  if (d < RUN) return [WHEEL_X - d, AXLE_Z - TRACK_ROUND, Math.PI];
  d -= RUN;
  if (d < ROUND) return round(-WHEEL_X, Math.PI + d / TRACK_ROUND);
  d -= ROUND;
  if (d < RUN) return [-WHEEL_X + d, AXLE_Z + TRACK_ROUND, 0];
  return round(WHEEL_X, (d - RUN) / TRACK_ROUND);
}

const round = (x: number, turn: number): [number, number, number] => [
  x + Math.sin(turn) * TRACK_ROUND,
  AXLE_Z + Math.cos(turn) * TRACK_ROUND,
  turn,
];

/** A shoe, about where the track runs, its bar up: the plate, the bar across it that bites, and the links it is pinned by. */
export function shoeMesh(): Mesh {
  // there are a great many, and each is a dozen pixels: cut plain
  const { plate, box } = shop(true);
  const across: V2[] = [
    [-0.33, -0.02],
    [0.34, -0.02],
    [0.34, 0.05],
    [-0.12, 0.07],
    [-0.16, BITE],
    [-0.23, BITE],
    [-0.27, 0.07],
    [-0.33, 0.05],
  ];
  const iron = { metal: 0.85, rough: 0.8 };
  return join(
    finished(plate(across, TRACK_WIDTH, 0), { ...iron, edge: 0.7 }),
    ...[0.27, -0.27].map((y) => finished(box(0.5, 0.15, 0.15, 0, 0, y, -0.095), { ...iron, tint: 0.7, open: 0.6 })),
  );
}
