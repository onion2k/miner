/**
 * What a machine pushes with, as drawn: the blade, and the scoop's bucket that takes its place. Each is drawn along the
 * very pieces the physics pushes with (`bladePieces`, `bucketPieces` in `dozer.ts`), so that what is seen is what is
 * felt, and goes by the width bought; so they are made apart from the parts on the shelf (`machine-parts.ts`).
 *
 * All of it is bare steel, bright where the coins have scoured it and dark where they do not reach.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { BLADE_AT, BLADE_FLAT, BLADE_HEIGHT, BUCKET_BACK, BUCKET_DEEP, WING_SWEEP, bucketPieces } from './dozer';
import { slab } from './meshes';
import { finished, join, put, shop, skin, type Finish, type V2, type V3 } from './shapes';

const PLATE: Finish = { metal: 1, tint: 0.62, rough: 1.3 },
  SCOURED: Finish = { metal: 1, tint: 1.4, rough: 0.75, wear: 0.4 },
  BACK: Finish = { metal: 1, tint: 0.45, rough: 1.5 },
  EDGE: Finish = { metal: 1, tint: 0.95, rough: 0.9, wear: 0.2 };

/** How many ribs the blade's plate is stretched over, for the player's and for a small machine's. */
const RIBS = 24,
  RIBS_SMALL = 12;

/** The mouldboard's face, up from its foot, as [how far ahead, how high]: hollow, and rolled forward at the top to turn a load over. */
const FACE: V2[] = [
  [0.16, 0.06],
  [0.02, 0.5],
  [-0.07, 1.0],
  [-0.09, 1.5],
  [-0.03, 2.05],
  [0.1, 2.55],
  [0.27, 2.93],
];

/**
 * The blade, in the machine's own frame: one curved plate from tip to tip, lying along the arc its pieces do, with a
 * bright cutting edge bolted along its foot, a rolled lip, ribs and a beam up its back, and a bit at each end.
 */
export function bladeMesh(width: number, small = false): Mesh {
  const s = shop(small),
    ribs = small ? RIBS_SMALL : RIBS;
  const half = width / 2,
    flat = half * BLADE_FLAT,
    wing = half - flat,
    sweep = WING_SWEEP * width;
  /** Where a rib stands, and which way the blade faces there: the arc `bladePieces` lays its pieces along. */
  const rib = (k: number) => {
    const y = -half + (k / ribs) * width,
      t = Math.max(0, (Math.abs(y) - flat) / wing);
    const slope = ((2 * sweep * t) / wing) * Math.sign(y),
      l = Math.hypot(1, slope);
    return { x: BLADE_AT + sweep * t * t, y, ahead: [1 / l, -slope / l] as const, yaw: Math.atan2(-slope, 1) };
  };
  /** A section run along the blade from one rib to another: given anticlockwise with ahead to the right, which is clockwise about the way the ribs lead. */
  const along = (section: V2[], from = 0, to = ribs) =>
    skin(
      Array.from({ length: to - from + 1 }, (_, i) => {
        const r = rib(from + i);
        return section.map(([o, z]): V3 => [r.x + r.ahead[0] * o, r.y + r.ahead[1] * o, z]).reverse();
      }),
      0.75,
    );
  const plate: V2[] = [...FACE, ...FACE.map(([o, z]): V2 => [o - 0.13, z]).reverse()];
  const cutting: V2[] = [
      [0.18, 0.02],
      [0.205, 0.05],
      [0.085, 0.46],
      [0.06, 0.46],
      [0.02, 0.4],
    ],
    lip: V2[] = [
      [0.26, 2.84],
      [0.34, 2.9],
      [0.32, 3.0],
      [0.12, 3.0],
      [0.08, 2.86],
    ],
    beam: V2[] = [
      [-0.16, 0.95],
      [-0.16, 1.45],
      [-0.4, 1.38],
      [-0.4, 1.02],
    ],
    stay: V2[] = [
      [-0.42, 0.35],
      [-0.16, 0.3],
      [-0.16, 2.7],
      [-0.26, 2.7],
    ],
    bit: V2[] = [
      [-0.2, 0.02],
      [0.3, 0.02],
      [0.24, 0.6],
      [0.02, 1.5],
      [0.16, 2.6],
      [0.34, 2.96],
      [-0.1, 2.96],
      [-0.22, 1.5],
    ];
  const parts = [
    finished(along(plate), PLATE),
    finished(along(cutting), SCOURED),
    finished(along(lip), { ...PLATE, tint: 0.55, rough: 1.1 }),
    // the beam the arms take hold of, along the middle of the back
    finished(along(beam, Math.round(ribs * 0.22), Math.round(ribs * 0.78)), BACK),
  ];
  for (let k = 1; k < ribs; k += small ? 3 : 2) {
    const r = rib(k);
    parts.push(
      finished(
        s.bolts(0.075, [[r.x + r.ahead[0] * 0.14, r.y + r.ahead[1] * 0.14, 0.28]], [0, Math.PI / 2 - 0.27, r.yaw]),
        { metal: 1, tint: 0.8 },
      ),
    );
    if (small || k % 4 === 1) parts.push(finished(put(s.plate(stay, 0.1, 0.02), [r.x, r.y, 0], [0, 0, r.yaw]), BACK));
  }
  for (const k of [0, ribs]) {
    const r = rib(k);
    parts.push(finished(put(s.plate(bit, 0.13, 0.03), [r.x, r.y, 0], [0, 0, r.yaw]), EDGE));
  }
  return join(...parts);
}

/** How thick the bucket's floor is, lying on the ground, and its plates. */
const BUCKET_FLOOR = 0.08,
  BUCKET_PLATE = 0.3;
/** How far apart its teeth are, about. */
const TOOTH_GAP = 0.95;

/**
 * The scoop's bucket, in the machine's own frame and level and down: a back and a wall each side flaring out to the
 * mouth, each as tall as the blade, and a floor lying on the ground between them out to a row of flat teeth, low enough
 * for a coin to ride over.
 */
export function scoopMesh(width: number, small = false): Mesh {
  const s = shop(small);
  // a wall's section: square on the ground, and its top edge rounded off
  const r = BUCKET_PLATE / 2,
    wall: V2[] = [
      [-r, 0],
      [r, 0],
      [r, BLADE_HEIGHT - 0.08],
      [r - 0.08, BLADE_HEIGHT],
      [0.08 - r, BLADE_HEIGHT],
      [-r, BLADE_HEIGHT - 0.08],
    ];
  const plates = bucketPieces(width).map((p, i) =>
    put(
      join(
        finished(put(s.plate(wall, p.length, 0), [0, 0, -BLADE_HEIGHT / 2]), PLATE),
        // a rail along the top, proud of the plate on the outside
        finished(s.box(BUCKET_PLATE + 0.26, p.length, 0.22, 0.07, -0.1, 0, BLADE_HEIGHT / 2 - 0.11), {
          ...PLATE,
          tint: 0.5,
        }),
        // the lower half of the inside scoured bright by what slides on it
        finished(s.box(0.03, p.length - 1.1, 1.15, 0, BUCKET_PLATE / 2 + 0.005, 0, -BLADE_HEIGHT / 2 + 0.6), {
          ...SCOURED,
          edge: 0,
        }),
        // and ribs up the outside
        ...(i === 0 ? [-0.3, 0, 0.3] : [-0.16, 0.16]).map((at) =>
          finished(s.box(0.22, 0.16, 1.9, 0.04, -BUCKET_PLATE / 2 - 0.09, at * p.length, 0.1), BACK),
        ),
      ),
      [p.x, p.y, BLADE_HEIGHT / 2],
      [0, 0, p.turn],
    ),
  );
  const back = (width * BUCKET_BACK) / 2,
    mouth = width / 2;
  const x0 = BLADE_AT,
    x1 = BLADE_AT + BUCKET_DEEP;
  const teeth = Math.max(3, Math.round(width / TOOTH_GAP)),
    apart = (width - 0.4) / (teeth - 1);
  const tooth: V2[] = [
    [-0.42, 0.005],
    [0.32, 0.005],
    [0.32, 0.03],
    [-0.02, 0.14],
    [-0.42, 0.14],
  ];
  return join(
    ...plates,
    // the floor, on the ground: as wide as the back at the back and as the bucket at the mouth
    finished(
      slab(
        [
          [x0, -back],
          [x1, -mouth],
          [x1, mouth],
          [x0, back],
        ],
        0,
        BUCKET_FLOOR,
      ),
      { ...SCOURED, tint: 1.1, wear: 0, edge: 0 },
    ),
    finished(s.box(0.3, width, 0.12, 0.03, x1 - 0.05, 0, 0.065), EDGE),
    ...Array.from({ length: teeth }, (_, k) =>
      finished(put(s.plate(tooth, 0.34, 0.02), [x1, -mouth + 0.2 + k * apart, 0]), EDGE),
    ),
  );
}
