/**
 * The cave's lamps, as they are drawn: one on a post, one hung over a hole, and the studs beside the runway. Each is a
 * miner's lamp, a thick glass in an iron cage, with a hat narrow enough that the glass still shows from above, since a
 * lamp that is all hat from the camera is a light with nothing giving it.
 *
 * Where each stands and what becomes of it are `lamps.ts`'s and the cave's. The light itself is `lighting.ts`'s, and is
 * put in the middle of the glass: `test/lanterns.test.ts` holds the two together.
 *
 * None of them shares a corner between its triangles (`parted`). The GPU blends across a shared one a hair differently
 * according to what else is in the frame, and with a hundred lamps in a cave what was left out off the screen showed.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { LAMP_FOOT, LAMP_HAT } from './lamps';
import { creased, finished, join, put, separate, shop, type Finish, type V2, type V3 } from './shapes';

const IRON: Finish = { tint: 0.13, rough: 1.1 },
  PIPE: Finish = { tint: 0.2 },
  BRIGHT: Finish = { tint: 0.45, metal: 1, rough: 0.8 },
  YELLOW: Finish = { tint: [0.7, 0.44, 0.03], edge: 0.6, wear: 0.12 },
  BLACK: Finish = { tint: 0.035, edge: 0.6 },
  /** The hats over the holes are enamelled green, as their light is. */
  ENAMEL: Finish = { tint: [0.07, 0.17, 0.1], rough: 0.7 },
  LIT: Finish = { edge: 0, glow: 1 };

const s = shop();
/** Pieces put together with every triangle's corners its own. */
const parted = (...pieces: Mesh[]): Mesh => separate(join(...pieces));

/** A shape turned from an outline and lit as one curve, as blown glass is. */
const blown = (outline: V2[], sides: number): Mesh => {
  const { positions, indices } = s.turned(outline, sides);
  return finished(creased(positions, indices, 0.4), LIT);
};
/** A hoop of flat bar about Z, from one radius to another and one height to another. */
const hoop = (r0: number, r1: number, z0: number, z1: number, sides: number): Mesh =>
  s.turned(
    [
      [r0, z0],
      [r1, z0],
      [r1, z1],
      [r0, z1],
      [r0, z0],
    ],
    sides,
  );
/** Upright bars standing in a ring. */
const bars = (n: number, r: number, thick: number, z0: number, z1: number): Mesh[] =>
  Array.from({ length: n }, (_, k) =>
    put(s.box(thick, thick, z1 - z0, 0, r, 0, (z0 + z1) / 2), [0, 0, 0], [0, 0, ((k + 0.5) / n) * Math.PI * 2]),
  );

/**
 * A lamp's post, `height` the lamp's own: bolted down by a square foot, with a box and a pipe up it for the wire and a
 * warning painted on it at the height of a machine's nose. It ends inside the head's socket.
 */
export function lampPost(height: number): Mesh {
  const top = height - 0.52;
  const pole = s.turned(
    [
      [0, 0.03],
      [0.165, 0.03],
      [0.165, 0.62],
      [0.115, 0.7],
      [0.115, top],
      [0, top],
    ],
    10,
  );
  const gusset = (k: number) =>
    put(
      s.plate(
        [
          [0.12, 0.05],
          [0.29, 0.05],
          [0.29, 0.1],
          [0.15, 0.42],
          [0.12, 0.42],
        ],
        0.045,
        0,
      ),
      [0, 0, 0],
      [0, 0, (k * Math.PI) / 2],
    );
  const stripe = (k: number): Mesh => {
    const z = 1.95 + k * 0.17;
    return finished(
      s.turned(
        [
          [0, z],
          [0.13, z],
          [0.13, z + 0.17],
          [0, z + 0.17],
        ],
        10,
      ),
      k % 2 ? BLACK : YELLOW,
    );
  };
  const wire = (from: V3, to: V3) => s.rod(0.034, from, to, 5);
  return parted(
    finished(s.box(LAMP_FOOT * 2, LAMP_FOOT * 2, 0.08, 0.02, 0, 0, 0.04), IRON),
    ...[0, 1, 2, 3].map((k) => finished(gusset(k), IRON)),
    finished(pole, PIPE),
    ...[0, 1, 2].map(stripe),
    finished(s.box(0.15, 0.24, 0.36, 0.025, 0.17, 0, 1.3), IRON),
    finished(wire([0.155, 0, 1.4], [0.145, 0, top]), BRIGHT),
  );
}

/** A lamp's head without its glass: a socket, a ring of bars, and a hat. Where it is placed is 0.3 under its light. */
export function lampCage(): Mesh {
  const socket = s.turned(
    [
      [0, -0.36],
      [0.17, -0.36],
      [0.205, -0.31],
      [0.205, -0.17],
      [0.385, -0.12],
      [0.385, -0.07],
      [0, -0.07],
    ],
    12,
  );
  const hat = s.turned(
    [
      [0, 0.52],
      [LAMP_HAT - 0.05, 0.47],
      [LAMP_HAT, 0.47],
      [LAMP_HAT, 0.51],
      [0.19, 0.66],
      [0.15, 0.75],
      [0, 0.75],
    ],
    12,
  );
  return parted(
    finished(socket, IRON),
    finished(hat, IRON),
    finished(join(...bars(6, 0.35, 0.05, -0.1, 0.49), hoop(0.325, 0.38, 0.17, 0.215, 12)), { ...BRIGHT, edge: 0 }),
  );
}

/** And the glass in it, which is all of it that gives light. */
export const lampGlass = (): Mesh =>
  parted(
    blown(
      [
        [0, -0.09],
        [0.2, -0.09],
        [0.265, 0.02],
        [0.27, 0.24],
        [0.23, 0.42],
        [0.13, 0.54],
        [0, 0.54],
      ],
      10,
    ),
  );

/** A lamp to hang over a hole, from where its cord is made fast to it; the cord goes on up as far as `cord`. */
export function hangingLamp(cord: number): { iron: Mesh; glass: Mesh } {
  const gear = s.turned(
    [
      [0, -0.2],
      [0.3, -0.2],
      [0.3, 0.22],
      [0.22, 0.32],
      [0.07, 0.36],
      [0.07, 0.5],
      [0, 0.5],
    ],
    14,
  );
  const hat = s.turned(
    [
      [0, -0.16],
      [0.62, -0.31],
      [0.66, -0.31],
      [0.66, -0.26],
      [0.3, -0.07],
      [0, -0.07],
    ],
    20,
  );
  return {
    iron: parted(
      finished(gear, IRON),
      finished(hat, ENAMEL),
      finished(s.rod(0.05, [0, 0, 0.45], [0, 0, cord], 6), IRON),
      finished(
        join(
          ...bars(8, 0.51, 0.055, -0.97, -0.26),
          hoop(0.48, 0.54, -0.64, -0.59, 16),
          hoop(0.4, 0.54, -1.0, -0.95, 16),
        ),
        { ...BRIGHT, edge: 0 },
      ),
    ),
    glass: parted(
      blown(
        [
          [0, -0.22],
          [0.3, -0.22],
          [0.4, -0.36],
          [0.41, -0.62],
          [0.33, -0.82],
          [0.16, -0.93],
          [0, -0.95],
        ].reverse() as V2[],
        14,
      ),
    ),
  };
}

/** A runway light: a low iron ring let into the floor, and the lens in it. */
export const runwayStud = (): Mesh =>
  parted(
    finished(
      s.turned(
        [
          [0, 0],
          [0.5, 0],
          [0.5, 0.09],
          [0.4, 0.21],
          [0.33, 0.21],
          [0.33, 0.12],
          [0, 0.12],
        ],
        12,
      ),
      { tint: 0.08, edge: 0 },
    ),
    blown(
      [
        [0, 0.08],
        [0.31, 0.08],
        [0.31, 0.26],
        [0.22, 0.4],
        [0, 0.46],
      ],
      12,
    ),
  );
