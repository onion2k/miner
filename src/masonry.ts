/**
 * The bricks of the walls, as they are drawn, standing and fallen: clay, pressed with a hollow in its bed and its corners
 * gone; stone, dressed with a flat margin round a rough face; and dark stone bound in iron, which is the hardest to break.
 *
 * Each is a solid cut by flats, as a mason has it: whatever is left of a block once every flat has taken off what is past
 * it. No two of its edges are cut alike, so a wall of one brick, turned end for end and upside down as it is laid, does
 * not look to be a wall of one brick.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { hash } from './noise';
import { KIND_RADIUS, BRICK_KIND } from './physics';
import { creased, dyed, finished, join, put, separate, shop, type Finish, type V3 } from './shapes';
import { bar } from './treasure';
import { BRICK_SIZE, COURSES, type Brick } from './walls';

/** How hard a wall is, as `WallSpec.grade` counts it. */
export type Grade = 1 | 2 | 3;

const [LONG, DEEP, HIGH] = BRICK_SIZE;
/** As long as a whole one is when it is laid, its joint left off. */
export const LAID = LONG - 0.08;

/** Everything on one side of a flat: the way it faces, and how far out along that it is. */
interface Flat {
  out: V3;
  at: number;
  /** A face, a slant along an edge, or a corner broken off. */
  is: 'face' | 'edge' | 'break';
}

/** How a grade is cut: how wide its edges are taken off, how far back its corners are broken, and what is worked in its faces. */
const CUT = {
  // knocked about, and soft: its edges are only just off, and one corner or another is gone
  1: { edge: 0.05, uneven: 0.05, corner: 0.09, broken: 0.24, panel: { in: 0.72, by: -0.07, on: [2] } },
  2: { edge: 0.05, uneven: 0.03, corner: 0.08, broken: 0.16, panel: { in: 0.8, by: 0.045, on: [0, 1, 2] } },
  3: { edge: 0.07, uneven: 0.06, corner: 0.1, broken: 0.2, panel: null },
} as const;
/** How far the iron stands off the stone it binds, how wide a strap is, and how far along it is from the middle. */
const PROUD = 0.035,
  STRAP = 0.24,
  STRAP_AT = 0.405;

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** The side of each flat that shows once the rest have cut it: its corners in order, anticlockwise as it is looked at. */
function sidesOf(flats: readonly Flat[]): V3[][] {
  return flats.map(({ out, at }, f) => {
    const u = unit(Math.abs(out[2]) > 0.9 ? [out[2], 0, -out[0]] : [-out[1], out[0], 0]),
      v: V3 = [out[1] * u[2] - out[2] * u[1], out[2] * u[0] - out[0] * u[2], out[0] * u[1] - out[1] * u[0]];
    const corner = (a: number, b: number): V3 => [0, 1, 2].map((k) => out[k] * at + u[k] * a + v[k] * b) as V3;
    let side: V3[] = [corner(-9, -9), corner(9, -9), corner(9, 9), corner(-9, 9)];
    flats.forEach((by, g) => {
      if (g === f) return;
      const past = side.map((p) => dot(p, by.out) - by.at);
      side = side.flatMap((p, i) => {
        const j = (i + 1) % side.length,
          kept: V3[] = past[i] <= 0 ? [p] : [];
        if (past[i] <= 0 !== past[j] <= 0) {
          const t = past[i] / (past[i] - past[j]);
          kept.push([0, 1, 2].map((k) => p[k] + (side[j][k] - p[k]) * t) as V3);
        }
        return kept;
      });
    });
    return side;
  });
}

/** A block `size` about its middle, cut as its grade is. `salt` is which of its edges and corners fared worst. */
function hewn(size: V3, grade: Grade, salt: number): Mesh {
  const { edge, uneven, corner, broken, panel } = CUT[grade];
  const half = size.map((s) => s / 2) as V3,
    // a face worked proud of its margin is let in by as much, so that the block is no bigger for it
    raised = panel && panel.by > 0 ? panel.on : [];
  for (const k of raised) half[k] -= panel!.by;
  const flats: Flat[] = [],
    ways = [-1, 1];
  for (let k = 0; k < 3; k++)
    for (const s of ways) flats.push({ out: [0, 1, 2].map((q) => (q === k ? s : 0)) as V3, at: half[k], is: 'face' });
  let n = 0;
  for (let k = 0; k < 3; k++)
    for (const s of ways)
      for (const t of ways) {
        const signs = [0, 0, 0] as V3;
        signs[(k + 1) % 3] = s;
        signs[(k + 2) % 3] = t;
        // leaning a little along the edge, so that it is wider at one end than at the other
        signs[k] = (hash(n, salt, 911) - 0.5) * 0.05;
        const out = unit(signs),
          off = edge + hash(n++, salt, 912) * uneven;
        flats.push({
          out,
          at: dot(out, signs.map((g, q) => (q === k ? 0 : Math.sign(g) * half[q])) as V3) - off * 0.72,
          is: 'edge',
        });
      }
  for (const x of ways)
    for (const y of ways)
      for (const z of ways) {
        const worst = hash(n, salt, 921) > 0.66,
          out = unit([x, y, z].map((s, q) => s * (0.6 + hash(n, q + salt * 7, 922) * 0.8)) as V3);
        const reach = dot(out, [x * half[0], y * half[1], z * half[2]]);
        flats.push({ out, at: reach - corner - (worst ? broken * (0.6 + hash(n, salt, 923) * 0.4) : 0), is: 'break' });
        n++;
      }

  const points: number[] = [],
    faces: number[] = [];
  const fan = (side: V3[]) => {
    const first = points.length / 3;
    points.push(...side.flat());
    for (let i = 1; i + 1 < side.length; i++) faces.push(first, first + i, first + i + 1);
  };
  sidesOf(flats).forEach((side, f) => {
    if (side.length < 3) return;
    const { out, is } = flats[f],
      across = out.findIndex((c) => Math.abs(c) > 0.99);
    if (is !== 'face' || !panel || !(panel.on as readonly number[]).includes(across)) return fan(side);
    // a face with a panel in it: its margin, the slope from it, and the panel
    const middle = [0, 1, 2].map((k) => side.reduce((sum, p) => sum + p[k], 0) / side.length) as V3;
    const drawn = (by: number, off: number) =>
      side.map((p) => p.map((c, k) => middle[k] + (c - middle[k]) * by + out[k] * off) as V3);
    const inner = drawn(panel.in, 0),
      worked = drawn(panel.in - 0.07, panel.by);
    side.forEach((_, i) => {
      const j = (i + 1) % side.length;
      fan([side[i], side[j], inner[j], inner[i]]);
      fan([inner[i], inner[j], worked[j], worked[i]]);
    });
    fan(worked);
  });
  return finishedStone(creased(points, faces, 0.94), half, grade);
}

/** The finish of a cut block: worn where it is cut off its edges, dark in what is pressed into it. */
function finishedStone(m: Mesh, half: V3, grade: Grade): Mesh {
  return dyed(m, (at, facing) => {
    const square = Math.max(...facing.map(Math.abs)),
      k = facing.findIndex((c) => Math.abs(c) === square),
      off = Math.abs(at[k]) - half[k];
    // what wears on a bound one is its iron, and its stone only pales
    if (grade === 3) return { tint: square < 0.97 ? 1.5 : 1, wear: -1 };
    if (square < 0.97) return { tint: 1.06, wear: 0.42, open: 0.95 };
    // in the hollow of a clay one, and on the face a stone one was dressed to
    if (off < -0.05) return { tint: [0.6, 0.5, 0.46], open: 0.6, wear: -0.2 };
    if (off > 0.02) return { tint: 1.08, open: 1, wear: -0.05 };
    // a clay one is fired darker than the dust its grade is told by
    return { tint: grade === 2 ? 0.84 : [0.78, 0.68, 0.62], open: grade === 2 ? 0.8 : 1, wear: -0.1 };
  });
}

const IRON: Finish = { tint: [0.78, 0.46, 0.27], metal: 0.45, rough: 1.5, wear: 0, edge: 0.8 },
  RIVET: Finish = { tint: [1.3, 0.95, 0.7], metal: 0.8, rough: 1.1, edge: 0 };

/** The iron round a block: two straps right round it, riveted to its top and its underside. */
function bound(size: V3): Mesh {
  const s = shop(),
    // the straps stop short of the block's own room by as much as the rivets stand off them
    head = 0.03;
  const strap = (x: number) => finished(s.box(STRAP, size[1] - head, size[2] - head, 0.03, x), IRON);
  // square-headed, as a smith would have them, and a quarter of the triangles of round ones
  const rivet = s.box(0.1, 0.1, head / 2 + 0.02, 0, 0, 0, head / 4 - 0.01);
  const rivets = (x: number) =>
    [0, Math.PI].flatMap((over) =>
      [-0.3, 0.3].map((y) =>
        finished(put(put(rivet, [x, y * size[1], (size[2] - head) / 2]), [0, 0, 0], [over, 0, 0]), RIVET),
      ),
    );
  return join(...[-STRAP_AT, STRAP_AT].flatMap((x) => [strap(x * size[0]), ...rivets(x * size[0])]));
}

function block(size: V3, grade: Grade, salt: number): Mesh {
  if (grade < 3) return separate(hewn(size, grade, salt));
  const stone = [size[0], size[1] - PROUD * 2 - 0.03, size[2] - PROUD * 2 - 0.03] as V3;
  return separate(join(hewn(stone, 3, salt), bound(size)));
}

/** A whole brick as it is laid, `LAID` long about its own middle: a part one is the same, shorter. */
export const brick = (grade: Grade): Mesh => block([LAID, DEEP, HIGH], grade, grade * 10 + 1);

/** A brick that has come off a wall, half as deep, lying on the floor where the physics holds its ball. */
export const rubble = (grade: Grade): Mesh =>
  put(block([LONG, DEEP * 0.55, HIGH], grade, grade * 10 + 2), [0, 0, HIGH / 2 - KIND_RADIUS[BRICK_KIND]]);

/** A gold bar laid in the wall for a brick. */
export const ingot = (): Mesh => separate(bar(LAID, DEEP, HIGH, HIGH / 2));

/** How far back from the bricks' faces the mortar is, and how much further it has crumbled by the time a wall is all but down. */
const IN = 0.09,
  CRUMBLED = 0.6;
/** What the bricks are laid in, a unit each way about its middle, to be stretched to fill the wall behind their faces. */
export const mortar = (): Mesh => separate(finished(shop().box(1, 1, 1, 0), { edge: 0 }));

/**
 * The room a wall's bricks take up as they were laid, end to end and front to back, drawn in from their faces so that its
 * mortar is seen only between them. The more it has been `hurt`, 0 to 1, the further in: a brick knocked back into a wall
 * would else be gone into its mortar.
 */
export function bedded(bricks: readonly Brick[], hurt = 0) {
  const [first] = bricks,
    c = Math.cos(first.yaw),
    n = Math.sin(first.yaw);
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const b of bricks) {
    const along = b.x * c + b.y * n,
      over = b.y * c - b.x * n;
    x0 = Math.min(x0, along - b.length / 2);
    x1 = Math.max(x1, along + b.length / 2);
    y0 = Math.min(y0, over - DEEP / 2);
    y1 = Math.max(y1, over + DEEP / 2);
  }
  const [along, over] = [(x0 + x1) / 2, (y0 + y1) / 2],
    // and further from the top, or it would come up through the hollows of the clay ones
    gone = IN + hurt * CRUMBLED,
    height = COURSES * HIGH - IN * 2.5 - hurt * CRUMBLED;
  return {
    x: along * c - over * n,
    y: along * n + over * c,
    z: height / 2,
    yaw: first.yaw,
    size: [x1 - x0 - gone * 2, y1 - y0 - gone * 2, height] as V3,
  };
}
