/**
 * The shelf of parts a machine is assembled from. A part goes in one place on the machine, its slot, and any part that
 * goes there may be put there: the player's bulldozer, a drone and the Spiderdozer are three choices from one shelf
 * (`BUILDS` in `machine.ts`), and a workshop that let the player choose would need only to say which.
 *
 * What lets them be changed for each other is that each keeps to its own place, in the machine's own frame: X ahead, Y to
 * the left, Z up, the pivot on the floor under the middle of the tracks. An engine stands ahead of the cab from the
 * chassis' top, at 2.45; a cab behind it, its roof about 5.15 up; and whatever stands on the roof stands on any roof. Its
 * lights are where its sockets say, and are lit there (`lighting.ts`).
 *
 * A part is made in up to four meshes by what each is made of, which are drawn as four groups: the coat of paint, dull
 * dark stuff, bare metal, and glass. What must stay one colour under any paint is among the metal, and says it is not
 * metal. What it pushes with is not here: it goes by the width bought (`machine-tools.ts`).
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { TRACK_GAUGE } from './dozer';
import { scaled } from './meshes';
import { both, creased, finished, join, put, shop, type Finish, type Shop, type V2, type V3 } from './shapes';
import { AXLE_Z, TRACK_ROUND, WHEEL_X } from './track-shoes';

export const MATERIALS = ['paint', 'dark', 'metal', 'glass'] as const;
export type Material = (typeof MATERIALS)[number];
export type PartMeshes = Partial<Record<Material, Mesh>>;

export const SLOTS = ['chassis', 'running', 'engine', 'cab', 'lights', 'topknot'] as const;
export type Slot = (typeof SLOTS)[number];

/** Where on a part something else goes: its lamps' lenses, a beacon's middle, where a pennant's pole stands, and the top of a stack. */
export interface Sockets {
  lamps?: readonly V3[];
  beacon?: V3;
  pole?: V3;
  stack?: V3;
}

export interface Part {
  slot: Slot;
  sockets?: Sockets;
  /** Its meshes, cut as finely as the machine is big. */
  make(small?: boolean): PartMeshes;
}

// ---- finishes ----

/** Less light the lower on the machine, down among its own tracks. */
const low = (_x: number, _y: number, z: number) => Math.min(1, 0.45 + z * 0.24);
/** Paint, and paint low down. */
const COAT: Finish = {},
  COAT_LOW: Finish = { open: low };
/** Bright steel; steel that is worked and dirty; and iron, among the dull. */
const STEEL: Finish = { metal: 1 },
  WORKED: Finish = { metal: 1, tint: 0.6, rough: 1.5, open: low },
  IRON: Finish = { metal: 0.85, rough: 0.8 };
/** What is black and dull: a grille's well, a vent, a step. */
const WELL: Finish = { tint: 0.35, rough: 1.2, edge: 0 },
  RUBBER: Finish = { rough: 1.2, edge: 0.2 };
/** What is one colour whatever the paint: a drone's orange, and the works' yellow and black. */
const ORANGE: Finish = { tint: [1.6, 0.62, 0.1], rough: 1.5 },
  WARNING: Finish = { tint: [1.45, 0.88, 0.08], rough: 1.6 },
  WARNING_BLACK: Finish = { tint: 0.07, rough: 1.7, edge: 0 },
  RED: Finish = { tint: [1.1, 0.08, 0.05], rough: 1.3 };
/** Glass that only shines, a lamp that is lit, and a lamp at the back. */
const PANE: Finish = { edge: 0 },
  LIT: Finish = { tint: [2, 1.12, 0.6], glow: 1, edge: 0 },
  TAIL: Finish = { tint: [2, 0.1, 0.04], glow: 0.35, edge: 0 };

/** The way a thing turned about Z is turned to face ahead. */
const AHEAD: V3 = [0, Math.PI / 2, 0];
/** Evenly from one number to another, both ends in. */
const spread = (n: number, from: number, to: number) =>
  Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));

/** A board across the machine's back, slanting black on yellow, facing behind. */
function warningBoard(s: Shop, x: number, z: number, wide: number, high: number): Mesh {
  const lean = high * 0.7,
    step = 0.44;
  const bars = Math.floor((wide - lean) / step);
  return join(
    finished(s.box(0.07, wide, high, 0.02, x, 0, z), WARNING),
    ...Array.from({ length: bars }, (_, i) => {
      const y = -wide / 2 + 0.06 + i * step;
      const bar: V2[] = [
        [y, z - high / 2 + 0.03],
        [y + step / 2, z - high / 2 + 0.03],
        [y + step / 2 + lean, z + high / 2 - 0.03],
        [y + lean, z + high / 2 - 0.03],
      ];
      // cut in X and Z like any plate, and turned to lie across
      return finished(put(s.plate(bar, 0.02, 0), [x - 0.035, 0, 0], [0, 0, Math.PI / 2]), WARNING_BLACK);
    }),
  );
}

// ---- the chassis ----

/** What takes hold of the blade or the bucket, on any chassis: an arm each side, a brace, and the rams that lift. */
function yoke(s: Shop): Mesh {
  const arm: V2[] = [
    [0.2, 1.16],
    [3.6, 1.0],
    [4.0, 1.05],
    [4.0, 1.4],
    [3.6, 1.42],
    [0.2, 1.62],
  ];
  return join(
    both((side) =>
      join(
        finished(s.plate(arm, 0.3, 0.05, side * 1.12), WORKED),
        // the ram: its barrel, a collar at the barrel's end, the bright rod, and the pin it swings on
        finished(s.rod(0.18, [2.0, side * 1.42, 3.05], [3.0, side * 1.42, 2.51], 12, 0.03), {
          ...STEEL,
          tint: 0.45,
          rough: 1.4,
        }),
        finished(s.rod(0.215, [2.9, side * 1.42, 2.56], [3.05, side * 1.42, 2.48], 12, 0.02), {
          ...STEEL,
          tint: 0.6,
        }),
        finished(s.rod(0.09, [3.0, side * 1.42, 2.51], [4.12, side * 1.42, 1.9], 10), {
          ...STEEL,
          tint: 1.5,
          rough: 0.4,
          edge: 0,
        }),
        finished(s.rod(0.22, [2.0, side * 0.6, 3.05], [2.0, side * 1.62, 3.05], 12, 0.04), WORKED),
      ),
    ),
    finished(s.box(0.3, 2.5, 0.3, 0.06, 3.35, 0, 1.22), WORKED),
  );
}

const hull: Part = {
  slot: 'chassis',
  make(small) {
    const s = shop(small);
    const tub: V2[] = [
      [-3.0, 0.95],
      [-2.5, 0.66],
      [2.0, 0.66],
      [2.55, 1.05],
      [2.55, 2.5],
      [-3.0, 2.5],
    ];
    return {
      paint: join(
        finished(s.plate(tub, 2.5, 0.09), COAT_LOW),
        // the tank behind the cab, its corners round
        finished(s.box(0.78, 2.9, 1.2, 0.2, -3.05, 0, 2.55), COAT),
      ),
      metal: join(
        yoke(s),
        finished(s.box(0.78, 0.5, 0.42, 0.08, -3.335, 0, 1.3), WORKED),
        warningBoard(s, -3.46, 2.5, 2.3, 0.42),
        // the tank's cap, on a neck, and the strap each side of it
        finished(
          put(
            s.turned(
              [
                [0.13, 0],
                [0.13, 0.1],
                [0.2, 0.1],
                [0.2, 0.2],
                [0.16, 0.24],
                [0, 0.24],
              ],
              14,
            ),
            [-3.05, 0.95, 3.12],
          ),
          STEEL,
        ),
        both((side) => finished(s.box(0.84, 0.12, 1.24, 0.06, -3.05, side * 0.62, 2.55), { ...WORKED, tint: 0.45 })),
      ),
      dark: join(
        finished(s.box(0.46, 3.4, 0.14, 0.05, -3.48, 0, 1.74), IRON),
        both((side) => finished(s.box(0.5, 0.16, 0.24, 0.02, -3.16, side * 0.8, 1.74), IRON)),
        finished(s.box(0.12, 2.1, 0.7, 0.05, -3.0, 0, 1.36), WELL),
      ),
      glass: both((side) => finished(s.box(0.06, 0.3, 0.2, 0.03, -3.46, side * 1.33, 2.5), TAIL)),
    };
  },
};

/** The way round a leg's hip is: `HIPS` in `spider.ts` has them here, and the gait walks from them. */
const HIP_X = [2.25, 0.825, -0.75, -2.175],
  HIP_Z = 1.7;

const thorax: Part = {
  slot: 'chassis',
  make(small) {
    const s = shop(small);
    const keel: V2[] = [
      [-2.2, 1.05],
      [-1.8, 0.78],
      [1.9, 0.78],
      [2.5, 1.15],
      [2.5, 2.5],
      [-2.2, 2.5],
    ];
    // the abdomen: plates lapped one over the next, turned about the way the machine goes, wider than it is high
    const lapped: V2[] = [
      [0, 0],
      [0.42, 0.06],
      [0.72, 0.26],
      [0.98, 0.56],
      [0.9, 0.6],
      [1.12, 0.96],
      [1.02, 1.0],
      [1.12, 1.4],
      [1.0, 1.44],
      [0.72, 1.82],
      [0, 1.86],
    ];
    const abdomen = scaled(put(s.turned(lapped, 22), [0, 0, 0], AHEAD), 1, 1.36, 1);
    return {
      paint: join(
        finished(s.plate(keel, 2.7, 0.12), COAT_LOW),
        finished(put(creased(abdomen.positions, abdomen.indices, 0.72), [-3.76, 0, 1.68]), COAT_LOW),
      ),
      metal: join(
        yoke(s),
        // a spinneret, where a hitch would be
        finished(put(s.turned([[0, 0], [0.09, 0], [0.24, 0.24], [0.24, 0.34], [0, 0.34]], 12), [-3.78, 0, 1.6], AHEAD), WORKED), // prettier-ignore
      ),
      dark: finished(s.box(0.7, 1.7, 1.1, 0.2, -2.3, 0, 1.6), WELL),
      glass: both((side) => finished(s.box(0.1, 0.14, 0.14, 0.03, -3.62, side * 0.34, 1.98), TAIL)),
    };
  },
};

// ---- what it stands on ----

/** A wheel's section, the same out from its middle on either side: [radius, how far out] from the rim in. */
const facing = (half: V2[]): V2[] => [...half.map(([r, y]): V2 => [r, -y]).reverse(), ...half];

const tracks: Part = {
  slot: 'running',
  make(small) {
    const s = shop(small);
    const inside = TRACK_ROUND - 0.1;
    // the sprocket's teeth, up through the links, as a plate with its edge cut
    const teeth: V2[] = Array.from({ length: 44 }, (_, i) => {
      const a = (i / 44) * Math.PI * 2,
        r = i % 4 < 2 ? inside - 0.02 : inside - 0.17;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    const frame: V2[] = [
      [-2.0, 0.6],
      [2.0, 0.6],
      [2.15, 0.92],
      [1.7, 1.36],
      [-1.7, 1.36],
      [-2.15, 0.92],
    ];
    const guard: V2[] = [
      [-1.8, 1.0],
      [1.8, 1.0],
      [1.45, 1.34],
      [-1.45, 1.34],
    ];
    // a fender, whose ends come down over the wheels
    const fender: V2[] = [
      [-3.36, 1.94],
      [-3.27, 1.94],
      [-2.88, 2.2],
      [2.72, 2.2],
      [2.96, 2.06],
      [3.02, 2.13],
      [2.76, 2.33],
      [-2.92, 2.33],
      [-3.36, 2.04],
    ];
    const cast: Finish = { ...WORKED, tint: 0.55, open: 0.8 };
    return {
      paint: both((side) => {
        const y = side * TRACK_GAUGE;
        return join(
          finished(s.plate(fender, 1.74, 0.035, y), COAT),
          finished(s.plate(guard, 0.96, 0.05, y), { open: 0.75 }),
        );
      }),
      dark: join(
        both((side) => {
          const y = side * TRACK_GAUGE;
          return join(
            finished(s.plate(frame, 0.86, 0.06, y), { rough: 1.2, open: 0.6 }),
            // the shafts it hangs from the chassis by, and the feet its top rollers stand on
            ...[-1.3, 1.1].map((x) => finished(s.rod(0.24, [x, side * 0.9, 1.1], [x, side * 1.85, 1.1], 12), IRON)),
            ...[-0.9, 0.9].map((x) => finished(s.box(0.16, 0.5, 0.34, 0.02, x, y, 1.46), IRON)),
            // the mat a boot goes on, and the ribs across it
            finished(s.box(4.5, 1.34, 0.03, 0, -0.1, y, 2.34), { tint: 0.8, rough: 1.3, edge: 0 }),
            ...spread(small ? 7 : 13, -2.2, 2.0).map((x) =>
              finished(s.box(0.09, 1.24, 0.06, 0.02, x, y, 2.355), { ...IRON, tint: 1.6 }),
            ),
            // a mudflap behind the wheel
            finished(s.box(0.06, 1.5, 0.46, 0.02, -3.33, y, 1.78), RUBBER),
          );
        }),
        // a box of tools on one side
        finished(s.box(1.25, 0.86, 0.5, 0.06, -0.1, -2.3, 2.6), { tint: 1.5 }),
      ),
      metal: join(
        both((side) => {
          const y = side * TRACK_GAUGE;
          return join(
            finished(put(s.plate(teeth, 0.22, 0.03), [-WHEEL_X, y, AXLE_Z]), cast),
            finished(
              s.wheel(facing([[0.56, 0.5], [0.4, 0.6], [0.34, 0.74], [0, 0.74]]), -WHEEL_X, y, AXLE_Z, 16), // prettier-ignore
              cast,
            ),
            finished(
              s.wheel(facing([[inside, 0.3], [0.64, 0.3], [0.56, 0.42], [0.3, 0.5], [0.24, 0.7], [0, 0.7]]), WHEEL_X, y, AXLE_Z, 22), // prettier-ignore
              cast,
            ),
            // the rollers it rides on, and the two that carry the top run
            ...spread(5, -1.7, 1.7).map(
              (x) =>
              finished(s.wheel(facing([[0.32, 0.46], [0.2, 0.52], [0.16, 0.62], [0, 0.62]]), x, y, 0.56, 14), cast), // prettier-ignore
            ),
            ...[-0.9, 0.9].map((x) => finished(s.wheel(facing([[0.18, 0.4], [0, 0.4]]), x, y, 1.62, 10), cast)), // prettier-ignore
            finished(
              s.bolts(
                0.07,
                spread(7, 0, Math.PI * 2)
                  .slice(1)
                  .map((a) => [-WHEEL_X + Math.cos(a) * 0.23, y + side * 0.74, AXLE_Z + Math.sin(a) * 0.23]),
                [(-side * Math.PI) / 2, 0, 0],
              ),
              STEEL,
            ),
            finished(
              s.bolts(
                0.055,
                spread(5, -1.4, 1.4).map((x) => [x, y + side * 0.48, 1.17]),
                [(-side * Math.PI) / 2, 0, 0],
              ),
              STEEL,
            ),
          );
        }),
        // the tool box's hasps, and an extinguisher lying in its clips on the other side
        ...[-0.42, 0.22].map((x) => finished(s.box(0.13, 0.07, 0.2, 0.02, x, -2.75, 2.66), STEEL)),
        finished(s.rod(0.17, [-0.75, 2.42, 2.55], [0.05, 2.42, 2.55], 14, 0.06), RED),
        finished(s.rod(0.06, [0.05, 2.42, 2.55], [0.24, 2.42, 2.55], 8), { ...STEEL, tint: 0.4 }),
        ...[-0.55, -0.15].map((x) => finished(s.box(0.07, 0.42, 0.3, 0.02, x, 2.42, 2.5), WORKED)),
      ),
    };
  },
};

const hips: Part = {
  slot: 'running',
  make(small) {
    const s = shop(small);
    const socket: V2[] = [
      [0.44, 0],
      [0.5, 0.1],
      [0.5, 0.3],
      [0.4, 0.4],
      [0.3, 0.62],
      [0, 0.68],
    ];
    const each = (make: (x: number, side: 1 | -1) => Mesh) => both((side) => join(...HIP_X.map((x) => make(x, side)))),
      out = (side: number): V3 => [(-side * Math.PI) / 2, 0, 0];
    return {
      // a coxa at each hip: the socket a leg turns in, standing proud of the flank, and a ring round it
      dark: each((x, side) => finished(put(s.turned(socket, 14), [x, side * 1.28, HIP_Z], out(side)), IRON)),
      metal: each((x, side) =>
        finished(
          put(s.turned([[0.44, 0], [0.58, 0], [0.58, 0.1], [0.44, 0.1]], 16), [x, side * 1.5, HIP_Z], out(side)), // prettier-ignore
          WORKED,
        ),
      ),
    };
  },
};

// ---- the engine ----

/** The mouth of the diesel's stack, under its flap. */
export const STACK: V3 = [1.72, 0.66, 5.3];

const diesel: Part = {
  slot: 'engine',
  sockets: { stack: STACK },
  make(small) {
    const s = shop(small);
    const hood: V2[] = [
      [-0.45, 2.45],
      [2.42, 2.45],
      [2.5, 2.6],
      [2.5, 3.28],
      [2.3, 3.5],
      [-0.45, 3.78],
    ];
    /** How far the hood falls to its nose, and how high it is at a place along it. */
    const fall = Math.atan2(0.28, 2.75),
      top = (x: number) => 3.78 - (x + 0.45) * Math.tan(fall);
    const lie = (m: Mesh, x: number, y: number, up: number) => put(m, [x, y, top(x) + up], [0, fall, 0]);
    return {
      paint: join(
        finished(s.plate(hood, 2.42, 0.13), COAT),
        // a panel standing proud down each flank, and the ridge along the top
        both((side) => finished(s.box(1.15, 0.1, 0.78, 0.045, 0.42, side * 1.215, 3.02), COAT)),
        finished(lie(s.box(2.2, 0.62, 0.14, 0.05), 0.92, 0, 0.02), COAT),
      ),
      dark: join(
        // the grille's well with bars across it, and louvres down each flank and along the top
        finished(s.box(0.1, 1.14, 0.86, 0.03, 2.5, 0, 2.96), WELL),
        ...spread(small ? 4 : 6, 2.62, 3.3).map((z) =>
          finished(put(s.box(0.13, 1.08, 0.055, 0.02), [2.56, 0, z], [0, 0.5, 0]), IRON),
        ),
        both((side) =>
          join(
            finished(s.box(0.62, 0.04, 0.72, 0, 1.62, side * 1.205, 2.98), WELL),
            ...spread(small ? 3 : 5, 2.72, 3.26).map((z) =>
              finished(put(s.box(0.56, 0.1, 0.055, 0.02), [1.62, side * 1.23, z], [side * 0.6, 0, 0]), IRON),
            ),
            finished(lie(s.box(1.02, 0.42, 0.03, 0), 0.32, side * 0.66, 0.005), WELL),
            ...spread(small ? 3 : 6, -0.1, 0.74).map((x) =>
              finished(put(s.box(0.1, 0.4, 0.03, 0), [x, side * 0.66, top(x) + 0.035], [0, -0.35, 0]), IRON),
            ),
          ),
        ),
      ),
      metal: join(
        // the stack, darker where it is hot, with its flap up
        finished(
          put(
            s.turned(
              [[0.24, 0], [0.24, 0.42], [0.17, 0.5], [0.17, 1.62], [0.21, 1.68], [0.21, 1.78], [0.14, 1.78], [0.14, 1.4], [0, 1.4]], // prettier-ignore
              16,
            ),
            [1.72, 0.66, 3.5],
          ),
          { ...STEEL, tint: [0.62, 0.5, 0.43], rough: 1.3 },
        ),
        finished(put(s.turned([[0, 0], [0.22, 0], [0.22, 0.035], [0, 0.035]], 14), [1.6, 0.66, 5.34], [0, -0.55, 0]), STEEL), // prettier-ignore
        // a guard round the stack where a hand might go
        finished(put(s.turned([[0.16, 0], [0.31, 0], [0.31, 0.6], [0.16, 0.6]], 12), [1.72, 0.66, 4.15]), WORKED), // prettier-ignore
        // the air cleaner's bowl
        finished(
          put(
            s.turned([[0.15, 0], [0.15, 0.36], [0.33, 0.44], [0.36, 0.52], [0.36, 0.82], [0.28, 0.96], [0, 1.0]], 18), // prettier-ignore
            [1.62, -0.66, 3.5],
          ),
          { ...STEEL, tint: 0.85 },
        ),
        // the radiator's cap, and a rail along each side of the hood
        finished(put(s.turned([[0.12, 0], [0.12, 0.1], [0.17, 0.1], [0.17, 0.19], [0, 0.21]], 12), [2.12, 0, 3.55]), STEEL), // prettier-ignore
        both((side) =>
          join(
            finished(s.rod(0.04, [-0.2, side * 1.08, 3.98], [1.1, side * 1.08, 3.85], 6), STEEL),
            ...[-0.2, 1.1].map((x) =>
              finished(s.rod(0.04, [x, side * 1.08, 3.55], [x, side * 1.08, top(x) + 0.23], 6), STEEL),
            ),
          ),
        ),
        both((side) =>
          finished(
            s.bolts(
              0.05,
              [-0.06, 0.9].flatMap((x) => [2.72, 3.32].map((z): V3 => [x, side * 1.265, z])),
              [(-side * Math.PI) / 2, 0, 0],
            ),
            STEEL,
          ),
        ),
      ),
    };
  },
};

/** A drone's: shut in under one smooth cover, with two fans drawing down through the top of it and no stack. */
const sealed: Part = {
  slot: 'engine',
  make(small) {
    const s = shop(small);
    const cover: V2[] = [
      [-0.45, 2.45],
      [2.36, 2.45],
      [2.52, 2.62],
      [2.52, 3.22],
      [2.12, 3.52],
      [-0.45, 3.62],
    ];
    const fans = [0.32, 1.38];
    return {
      paint: finished(s.plate(cover, 2.46, 0.16), COAT),
      dark: join(
        ...fans.map((x) => finished(put(s.turned([[0.46, 0], [0.46, 0.05], [0, 0.05]], 20), [x, 0, 3.56]), WELL)), // prettier-ignore
        ...fans.flatMap((x) =>
          [0, 1, 2, 3, 4].map((k) =>
            finished(
              put(put(s.box(0.36, 0.15, 0.025, 0), [0.23, 0, 0], [0.5, 0, 0]), [x, 0, 3.625], [0, 0, k * 1.2566]),
              { ...IRON, tint: 1.7 },
            ),
          ),
        ),
        both((side) => finished(s.box(1.1, 0.06, 0.2, 0.02, 1.2, side * 1.225, 2.82), WELL)),
      ),
      metal: join(
        ...fans.map(
          (x) =>
          finished(put(s.turned([[0.46, 0], [0.55, 0], [0.55, 0.12], [0.46, 0.12], [0.46, 0]], 20), [x, 0, 3.55]), WORKED), // prettier-ignore
        ),
        // a band over the cover, in the drones' own colour, and the bar it feels its way by across the nose
        both((side) => finished(s.box(0.24, 0.045, 0.86, 0.02, -0.16, side * 1.235, 2.96), ORANGE)),
        finished(s.box(0.24, 2.3, 0.05, 0.02, -0.16, 0, 3.62), ORANGE),
        finished(s.box(0.14, 1.7, 0.13, 0.04, 2.56, 0, 3.42), { ...STEEL, tint: 0.4 }),
      ),
    };
  },
};

/** The Spiderdozer's: a domed head of lapped plates, with fangs under it and eyes across the front. */
const carapace: Part = {
  slot: 'engine',
  make(small) {
    const s = shop(small);
    const shell: V2[] = [
      [1.0, 0],
      [1.0, 0.3],
      [0.94, 0.33],
      [0.9, 0.62],
      [0.83, 0.65],
      [0.68, 0.95],
      [0.6, 0.97],
      [0.36, 1.16],
      [0, 1.24],
    ];
    const dome = scaled(s.turned(shell, 24), 1.52, 1.28, 1);
    return {
      paint: finished(put(creased(dome.positions, dome.indices, 0.72), [1.02, 0, 2.45]), COAT),
      dark: join(
        finished(s.box(0.3, 1.1, 0.5, 0.1, 2.42, 0, 2.52), WELL),
        // the fangs, hung either side of the mouth and hooked in
        both((side) =>
          join(
            finished(s.rod(0.17, [2.55, side * 0.5, 2.5], [2.92, side * 0.42, 1.75], 8, 0.05), IRON),
            finished(
              put(s.turned([[0, -0.62], [0.13, 0], [0.13, 0.06], [0, 0.06]], 8), [2.93, side * 0.41, 1.75], [side * 0.16, 0, 0]), // prettier-ignore
              { ...IRON, tint: 1.8, rough: 0.4 },
            ),
          ),
        ),
      ),
      metal: finished(put(s.turned([[0.12, 0], [0.12, 0.5], [0.16, 0.54], [0.16, 0.62], [0, 0.62]], 12), [0.2, 0, 3.5]), WORKED), // prettier-ignore
      // six small eyes, in two rows above the lamps
      glass: both((side) =>
        join(
          ...(
            [
              [2.3, 0.28, 3.12, 0.16],
              [2.18, 0.62, 3.2, 0.13],
              [1.94, 0.36, 3.42, 0.11],
            ] as const
          ).map(([x, y, z, r]) =>
            finished(
              put(
                s.turned(
                  [
                    [r, -r],
                    [r, 0],
                    [r * 0.87, r * 0.5],
                    [r * 0.5, r * 0.87],
                    [0, r],
                  ],
                  small ? 10 : 16,
                ),
                [x, side * y, z],
                [0, 1.0, 0],
              ),
              { tint: [2, 0.24, 0.05], glow: 0.12, edge: 0 },
            ),
          ),
        ),
      ),
    };
  },
};

// ---- the cab ----

/** Along the roof's front edge: where its little lamps are. */
const ROOF_LAMPS = [-1.0, -0.42, 0.42, 1.0];

const cab: Part = {
  slot: 'cab',
  make(small) {
    const s = shop(small);
    const x0 = -2.62,
      x1 = -0.5;
    const body: V2[] = [
      [x0 - 0.04, 2.4],
      [x1 + 0.1, 2.4],
      [x1 + 0.1, 3.36],
      [x1 - 0.02, 3.5],
      [x0, 3.5],
      [x0 - 0.04, 3.4],
    ];
    const post = (a: number, b: number, y: number) => s.rod(0.095, [a, y, 3.4], [b, y * 0.965, 4.98], 8, 0.02);
    const lamp: V2[] = [
      [0.12, -0.16],
      [0.16, 0],
      [0.13, 0.02],
      [0, 0],
    ];
    return {
      paint: join(
        finished(s.plate(body, 2.84, 0.08), COAT),
        both((side) =>
          finished(
            join(
              post(x0 + 0.06, x0 + 0.12, side * 1.36),
              post(x1 + 0.02, x1 - 0.18, side * 1.36),
              post(-1.5, -1.5, side * 1.37),
            ),
            COAT,
          ),
        ),
        // the roof, a pan set in it, and the edge of a door down each side
        finished(s.box(2.62, 3.16, 0.24, 0.1, -1.55, 0, 5.05), COAT),
        finished(s.box(1.9, 2.4, 0.08, 0.04, -1.62, 0, 5.18), COAT),
        both((side) => finished(s.box(0.94, 0.06, 0.9, 0.028, -1.0, side * 1.42, 2.95), COAT)),
      ),
      dark: join(
        // the cooler on the roof, a grille in it, and a dark strip under the roof's edge
        finished(s.box(0.92, 1.15, 0.24, 0.07, -1.05, 0, 5.3), { tint: 1.7, rough: 1.1 }),
        ...spread(small ? 3 : 5, -1.35, -0.75).map((x) => finished(s.box(0.06, 0.92, 0.03, 0, x, 0, 5.43), WELL)),
        finished(s.box(2.3, 2.76, 0.1, 0, -1.55, 0, 4.92), WELL),
        both((side) => finished(s.box(0.06, 0.3, 0.46, 0.03, -0.45, side * 1.84, 4.42), { rough: 0.6 })),
        both((side) => finished(s.box(0.2, 0.05, 0.06, 0.02, -0.7, side * 1.47, 3.2), RUBBER)),
      ),
      metal: join(
        both((side) =>
          join(
            finished(s.rod(0.04, [-0.61, side * 1.33, 4.42], [-0.45, side * 1.82, 4.42], 6), STEEL),
            finished(s.rod(0.035, [-0.28, side * 1.5, 2.5], [-0.28, side * 1.5, 3.7], 6), STEEL),
            finished(s.rod(0.035, [-0.28, side * 1.5, 3.7], [-0.52, side * 1.42, 3.7], 6), STEEL),
          ),
        ),
        // bars across the back window
        ...spread(small ? 3 : 5, -0.9, 0.9).map((y) =>
          finished(s.rod(0.03, [x0 + 0.02, y, 3.5], [x0 + 0.06, y, 4.9], 6), { ...STEEL, tint: 0.4 }),
        ),
        // the bar of small lamps
        finished(s.rod(0.045, [-0.26, -1.3, 5.22], [-0.26, 1.3, 5.22], 8), STEEL),
        ...[-1.2, 0, 1.2].map((y) => finished(s.box(0.2, 0.09, 0.14, 0.02, -0.34, y, 5.17), IRON)),
        ...ROOF_LAMPS.map((y) =>
          finished(put(s.turned(lamp, 12), [-0.24, y, 5.32], [0, Math.PI / 2 + 0.2, 0]), { ...STEEL, tint: 0.35 }),
        ),
      ),
      glass: join(
        finished(put(s.box(0.05, 2.5, 1.44, 0.02), [x1 - 0.08, 0, 4.22], [0, -0.13, 0]), PANE),
        finished(s.box(0.05, 2.5, 1.3, 0.02, x0 + 0.09, 0, 4.24), PANE),
        both((side) =>
          join(
            finished(s.box(0.86, 0.05, 1.34, 0.02, -2.02, side * 1.34, 4.22), PANE),
            finished(s.box(0.74, 0.05, 1.34, 0.02, -1.08, side * 1.34, 4.22), PANE),
          ),
        ),
        ...ROOF_LAMPS.map(
          (y) =>
          finished(put(s.turned([[0.125, 0], [0, 0.05]], 12), [-0.235, y, 5.32], [0, Math.PI / 2 + 0.2, 0]), { ...LIT, glow: 0.4 }), // prettier-ignore
        ),
      ),
    };
  },
};

/** A drone's: nobody sits in it, so there is a low deck where the seat would be, and on it a head that looks ahead. */
const sensorHead: Part = {
  slot: 'cab',
  make(small) {
    const s = shop(small);
    const deck: V2[] = [
      [-2.75, 2.4],
      [-0.3, 2.4],
      [-0.3, 3.5],
      [-0.62, 3.9],
      [-2.3, 3.9],
      [-2.75, 3.45],
    ];
    const eye: V2[] = [
      [0.2, 0],
      [0.16, 0.06],
      [0, 0.08],
    ];
    return {
      paint: join(
        finished(s.plate(deck, 2.7, 0.14), COAT),
        finished(s.box(1.75, 2.5, 0.98, 0.26, -1.52, 0, 4.64), COAT),
      ),
      dark: join(
        finished(put(s.turned([[0.72, 0], [0.72, 0.1], [0.58, 0.14], [0.58, 0.34], [0, 0.34]], 20), [-1.5, 0, 3.86]), WELL), // prettier-ignore
        // the visor, a black band round the face of the head
        finished(s.box(0.5, 2.16, 0.48, 0.17, -0.82, 0, 4.66), { tint: 0.22, rough: 0.14, edge: 0 }),
        both((side) =>
          join(
            ...spread(small ? 3 : 4, 2.86, 3.32).map((z) =>
              finished(put(s.box(1.2, 0.09, 0.06, 0.02), [-1.5, side * 1.36, z], [side * 0.5, 0, 0]), IRON),
            ),
          ),
        ),
      ),
      metal: join(
        // the drones' own colour: a plate on the crown, and a cap over each ear
        finished(s.box(1.1, 1.0, 0.07, 0.03, -1.6, 0, 5.12), ORANGE),
        both((side) => finished(put(s.turned([[0.34, 0], [0.34, 0.06], [0.24, 0.12], [0, 0.12]], 16), [-1.62, side * 1.24, 4.64], [(-side * Math.PI) / 2, 0, 0]), ORANGE)), // prettier-ignore
      ),
      glass: join(
        ...[-0.52, 0.52].map((y) =>
          finished(put(s.turned(eye, 14), [-0.58, y, 4.68], AHEAD), { tint: [0.9, 1.6, 1.9], glow: 0.4, edge: 0 }),
        ),
      ),
    };
  },
};

// ---- the lights ----

/** A lamp `r` across facing ahead with its lens at a point: the cowl in one thing and the lens in glass. */
const cowl = (s: Shop, [x, y, z]: V3, r: number): Mesh =>
  put(
    s.turned([[r, -0.42], [r * 1.33, -0.34], [r * 1.37, 0.02], [r * 1.22, 0.06], [r * 1.04, 0.02], [r, -0.1]], 18), // prettier-ignore
    [x, y, z],
    AHEAD,
  );
const lens = (s: Shop, [x, y, z]: V3, r: number): Mesh =>
  finished(put(s.turned([[r, 0], [r * 0.92, 0.05], [0, 0.09]], 18), [x - 0.06, y, z], AHEAD), LIT); // prettier-ignore

/** Where the lenses are: of a pair of lamps either side of the nose, and of one in the middle of it. */
export const TWIN_LAMPS: readonly V3[] = [
    [2.62, 0.95, 3.0],
    [2.62, -0.95, 3.0],
  ],
  NOSE_LAMP: V3 = [2.62, 0, 3.0];

const twinLamps: Part = {
  slot: 'lights',
  sockets: { lamps: TWIN_LAMPS },
  make(small) {
    const s = shop(small);
    return {
      paint: join(...TWIN_LAMPS.map((at) => finished(cowl(s, at, 0.27), COAT))),
      glass: join(...TWIN_LAMPS.map((at) => lens(s, at, 0.27))),
    };
  },
};

const noseLamp: Part = {
  slot: 'lights',
  sockets: { lamps: [NOSE_LAMP] },
  make(small) {
    const s = shop(small);
    return {
      metal: finished(cowl(s, NOSE_LAMP, 0.31), { ...STEEL, tint: 0.5 }),
      glass: lens(s, NOSE_LAMP, 0.31),
    };
  },
};

// ---- what stands on the roof ----

/** Where the pennant's pole stands, and the middle of the beacon. */
export const POLE: V3 = [-2.15, -1.15, 5.15],
  BEACON: V3 = [-1.5, 0, 5.55];

const pennantMount: Part = {
  slot: 'topknot',
  sockets: { pole: POLE },
  make(small) {
    const s = shop(small);
    return {
      paint: finished(s.box(0.4, 0.4, 0.2, 0.06, POLE[0], POLE[1], POLE[2] - 0.1), COAT),
      metal: finished(put(s.turned([[0.15, 0], [0.15, 0.1], [0.1, 0.28], [0, 0.28]], 12), POLE), WORKED), // prettier-ignore
    };
  },
};

const beacon: Part = {
  slot: 'topknot',
  sockets: { beacon: BEACON },
  make(small) {
    const s = shop(small);
    const [x, y, z] = BEACON;
    return {
      dark: join(
        finished(put(s.turned([[0.34, 0], [0.34, 0.1], [0.28, 0.16], [0, 0.16]], 16), [x, y, z - 0.44]), { tint: 0.7 }), // prettier-ignore
        // an aerial, leaning back from one corner
        finished(s.rod(0.035, [-2.1, 1.0, 5.0], [-2.32, 1.18, 6.72], 6), RUBBER),
        finished(s.rod(0.09, [-2.1, 1.0, 5.0], [-2.13, 1.025, 5.26], 8), RUBBER),
      ),
      metal: finished(put(s.turned([[0, -0.06], [0.07, 0], [0, 0.08]], 8), [-2.33, 1.185, 6.74]), ORANGE), // prettier-ignore
      glass: finished(
        put(s.turned([[0.27, 0], [0.27, 0.2], [0.18, 0.4], [0, 0.46]], 14), [x, y, z - 0.3]), // prettier-ignore
        { tint: [2, 0.42, 0.04], glow: 0.55, edge: 0 },
      ),
    };
  },
};

/** Every part there is, by the name it is asked for by. */
export const PARTS = {
  hull,
  thorax,
  tracks,
  hips,
  diesel,
  sealed,
  carapace,
  cab,
  'sensor-head': sensorHead,
  'twin-lamps': twinLamps,
  'nose-lamp': noseLamp,
  'pennant-mount': pennantMount,
  beacon,
} as const satisfies Record<string, Part>;
export type PartId = keyof typeof PARTS;

/** A machine by the part in each of its slots, and whether it is a small one, and so cut plainer. */
export type Build = Record<Slot, PartId> & { small?: boolean };
