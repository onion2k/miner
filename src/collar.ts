/**
 * The collar round a hole: steel plates let into the floor, an arrow painted on each that points in, and a green lamp
 * between each and the next. It is what says that this is a hole somebody made, to push things into, where a drain is a
 * place the floor fell in. Green is what a belt is lit with where it delivers, and the hole's ring on the map.
 *
 * It is only drawn. What the physics has is a level floor with a round hole in it, so the steel is flush, and stops where
 * a coin falls. Each arrow is cut into its plate and not laid on it, since two faces that close together would flicker.
 *
 * Where a river runs to the hole there are no plates: a collar is handed the gates to leave, and the plates share what is
 * left of the way round. It is about the hole's own middle, on the floor.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import type { HoleSpec } from './cave';
import { creased, ears, finished, join, put, separate, shop, type Finish, type V2, type V3 } from './shapes';

/** How far out from the hole's edge it goes. */
export const COLLAR_WIDTH = 2.5;
/** How far round a plate goes, as near as what there is to share allows. */
const PLATE = Math.PI / 6;
/** How far over the level of the floor the steel is, how far down into it its sides go, and how far down the shaft its lip does. */
const TOP = 0.03,
  SUNK = -0.12,
  LIP = -1.15;
/** How wide the slant round the edge of a plate is, and how far down it goes: two of them are the seam between two plates. */
const SLANT = 0.07,
  DROP = 0.05;
/** How many sides the round of a plate is cut in: even, so that there is a corner on its middle line. */
const SIDES = 6;
/** How far out from the hole's edge the steel begins, which is what the flat of a side comes in by, and a little. */
const CLEAR = 0.02;
/** An arrow: how far in from the hole's edge its tip is, how far back its arms go, how broad they are along the way in, and how far to each side they reach. */
const ARROW = { tip: 0.32, back: 0.98, broad: 0.78, side: 1.12 } as const;
/** How far out the lamps are, and how big. */
const LAMP_OUT = 2.02,
  LAMP = 0.27;
/** How many circles a river is looked at on, from the hole's edge to the collar's, for where its banks are. */
const LOOKS = 7;

const STEEL: Finish = { tint: 0.27, wear: 0.36, metal: 0.35 },
  SEAM: Finish = { tint: 0.05, wear: 0.3, edge: 0 },
  IRON: Finish = { tint: 0.16, edge: 0 },
  /** Paint that gives a little light of its own, so that it is seen where no lamp reaches. */
  PAINT: Finish = { tint: [0.06, 1.15, 0.18], edge: 0, wear: 0.36, glow: 0.075 },
  LENS: Finish = { tint: [0.2, 2, 0.55], edge: 0, glow: 1, rough: 0.4 };

/** One side of a gate: its bearing at the hole's edge, and at the collar's. A bank is nearer straight than it is a line to the middle. */
export type Side = readonly [inner: number, outer: number];

/** A part of the way round a hole, from one side anticlockwise to another, whose bearings are the greater. */
export interface Gate {
  from: Side;
  to: Side;
}

const s = shop();
const lamp = join(
  finished(
    s.turned(
      [
        [0, -0.02],
        [LAMP * 1.45, -0.02],
        [LAMP * 1.45, TOP + 0.03],
        [LAMP * 1.15, TOP + 0.08],
        [LAMP, TOP + 0.08],
        [LAMP, TOP + 0.03],
        [0, TOP + 0.03],
      ],
      12,
    ),
    IRON,
  ),
  finished(
    s.turned(
      [
        [0, TOP],
        [LAMP * 0.96, TOP],
        [LAMP * 0.96, TOP + 0.09],
        [LAMP * 0.6, TOP + 0.15],
        [0, TOP + 0.17],
      ],
      12,
    ),
    LENS,
  ),
);

/** Flat faces from outlines that go anticlockwise from above, all at one height. */
function level(outlines: readonly V2[][], z: number): Mesh {
  const points: number[] = [],
    faces: number[] = [];
  for (const outline of outlines) {
    const first = points.length / 3;
    for (const [x, y] of outline) points.push(x, y, z);
    for (const k of ears(outline)) faces.push(first + k);
  }
  return creased(points, faces, 0.9);
}

/** Faces between each ring of points and the next, each ring going anticlockwise from above and the first the uppermost; closed at the bottom if asked. */
function sides(rings: readonly V3[][], bottom: boolean): Mesh {
  const n = rings[0].length,
    faces: number[] = [];
  for (let r = 0; r + 1 < rings.length; r++)
    for (let i = 0; i < n; i++) {
      const a = r * n + i,
        b = r * n + ((i + 1) % n);
      faces.push(a, a + n, b + n, a, b + n, b);
    }
  if (bottom) {
    const last = (rings.length - 1) * n;
    const under = ears(rings[rings.length - 1].map(([x, y]): V2 => [x, y]));
    for (let k = 0; k < under.length; k += 3) faces.push(last + under[k], last + under[k + 2], last + under[k + 1]);
  }
  return creased(rings.flat(2), faces, 0.9);
}

/**
 * One plate, from the side on its right to the one on its left, about the bearing of nought: its face with the arrow cut
 * into it, its edges, and its lip down the shaft.
 */
function plate(radius: number, right: Side, left: Side): Mesh {
  const r0 = radius + CLEAR,
    r1 = radius + COLLAR_WIDTH,
    n = SIDES + 1,
    mid = SIDES / 2;
  const at = (r: number, a: number): V2 => [Math.cos(a) * r, Math.sin(a) * r];
  /** The bearing of a side as far out as this. */
  const sideAt = (side: Side, r: number) => side[0] + ((side[1] - side[0]) * (r - r0)) / (r1 - r0);
  /** The bearings of its corners as far out as this, from its right to its left, drawn in at either side by as much. */
  const round = (r: number, by = 0) =>
    Array.from({ length: n }, (_, k) =>
      k < mid ? (sideAt(right, r) + by / r) * (1 - k / mid) : (sideAt(left, r) - by / r) * (k / mid - 1),
    );
  /** Its outline, drawn in all round by as much: out along the outer edge and back along the inner. */
  const outline = (by: number): V2[] => [
    ...round(r1 - by, by).map((a) => at(r1 - by, a)),
    ...round(r0 + by, by)
      .reverse()
      .map((a) => at(r0 + by, a)),
  ];
  const face = outline(SLANT);
  // the face in two halves along its middle line, each going round its half of the arrow, which is so cut out of it
  const tip = radius + ARROW.tip,
    back = tip + ARROW.back,
    room = Math.min(...[back, back + ARROW.broad].flatMap((r) => [-sideAt(right, r), sideAt(left, r)])),
    arm = Math.min(ARROW.side, Math.tan(room) * back * 0.8);
  const arrow: V2[] = [
    [tip, 0],
    [back, arm],
    [back + ARROW.broad, arm],
    [tip + ARROW.broad, 0],
  ];
  const flip = (o: V2[]): V2[] => o.map(([x, y]): V2 => [x, -y]).reverse();
  const inner = face[n + mid],
    outer = face[mid];
  const halves: V2[][] = [
    [inner, ...arrow, outer, ...face.slice(mid + 1, n + mid)],
    [outer, ...flip(arrow), inner, ...face.slice(n + mid + 1), ...face.slice(0, mid)],
  ];
  const head: V2[] = [arrow[0], arrow[3], arrow[2], arrow[1]];
  const ring = (by: number, z: number) => outline(by).map(([x, y]): V3 => [x, y, z]);
  const lipOut = r0 + 0.18;
  const lip = (z: number): V3[] => [
    ...round(lipOut).map((a): V3 => [...at(lipOut, a), z]),
    // a hair behind the plate's own edge, or the two would flicker
    ...round(r0)
      .reverse()
      .map((a): V3 => [...at(r0 + 0.012, a), z]),
  ];
  const top = lip(TOP - DROP);
  return join(
    finished(level(halves, TOP), STEEL),
    finished(level([head, flip(head)], TOP), PAINT),
    finished(sides([ring(SLANT, TOP), ring(0, TOP - DROP), ring(0, SUNK)], true), SEAM),
    finished(join(level([top.map(([x, y]): V2 => [x, y])], TOP - DROP), sides([top, lip(LIP)], true)), {
      ...STEEL,
      tint: 0.13,
    }),
    bolts([radius + 0.32, radius + COLLAR_WIDTH - 0.3].map((r) => [r, sideAt(right, r), sideAt(left, r)])),
  );
}

/** A bolt's head by either side of a plate as far out as each of these, given with the bearings of its sides there. */
function bolts(rows: readonly (readonly number[])[]): Mesh {
  const head = s.turned(
    [
      [0, TOP - 0.02],
      [0.11, TOP - 0.02],
      [0.11, TOP + 0.04],
      [0.075, TOP + 0.07],
      [0, TOP + 0.07],
    ],
    6,
  );
  return finished(
    join(
      ...rows.flatMap(([r, right, left], k) => {
        const by = (k ? 0.5 : 0.3) / r;
        return [right + by, left - by].map((a) => put(head, [Math.cos(a) * r, Math.sin(a) * r, 0]));
      }),
    ),
    { tint: 0.3, metal: 0.8, edge: 0 },
  );
}

/**
 * The collar for a hole as wide as this, with nothing in the gates. Where there are none it goes all the way round, and
 * where there are, its plates are a little longer or shorter than they would be, and the last on each side is cut along the
 * gate's own.
 */
export function collarOf(radius: number, gates: readonly Gate[] = []): Mesh {
  const turn = Math.PI * 2;
  const middle = ([inner, outer]: Side) => (inner + outer) / 2;
  const on = ([inner, outer]: Side, by: number): Side => [inner + by, outer + by];
  const sorted = [...gates].sort((a, b) => middle(a.from) - middle(b.from));
  /** What is left to go round, between each gate and the next. */
  const runs = sorted.length
    ? sorted.map((g, k) => ({ from: g.to, to: k + 1 < sorted.length ? sorted[k + 1].from : on(sorted[0].from, turn) }))
    : [{ from: [-PLATE / 2, -PLATE / 2] as Side, to: [turn - PLATE / 2, turn - PLATE / 2] as Side }];
  const pieces = runs.flatMap(({ from, to }) => {
    const start = middle(from),
      wide = middle(to) - start;
    if (wide < PLATE / 2) return [];
    const count = Math.max(1, Math.round(wide / PLATE)),
      each = wide / count;
    const whole: Side = [each / 2, each / 2];
    return Array.from({ length: count }, (_, k) => {
      const about = start + (k + 0.5) * each;
      const one = plate(radius, k ? on(whole, -each) : on(from, -about), k + 1 < count ? whole : on(to, -about));
      const laid = put(one, [0, 0, 0], [0, 0, about]);
      // none at the open end of a run, where it would hang over the bank
      if (k + 1 === count && sorted.length) return laid;
      const a = about + each / 2;
      return join(laid, put(lamp, [Math.cos(a) * (radius + LAMP_OUT), Math.sin(a) * (radius + LAMP_OUT), 0]));
    });
  });
  return separate(join(...pieces));
}

/** What something laid over the floor takes of the way round a hole to get into it, read from what is drawn of it, or null if it does not go in. */
export function gateOf(hole: Pick<HoleSpec, 'x' | 'y' | 'radius'>, over: Mesh): Gate | null {
  const { positions: p, indices } = over;
  const r0 = hole.radius + CLEAR,
    r1 = hole.radius + COLLAR_WIDTH;
  const looks = Array.from({ length: LOOKS }, (_, k) => ({
    r: r0 + ((r1 - r0) * k) / (LOOKS - 1),
    bearings: [] as number[],
  }));
  const outs = Float32Array.from({ length: p.length / 3 }, (_, v) =>
    Math.hypot(p[v * 3] - hole.x, p[v * 3 + 1] - hole.y),
  );
  // where its faces' sides cross each circle, but for what of it is under the floor, as its banks are
  for (let t = 0; t < indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = indices[t + k],
        b = indices[t + ((k + 1) % 3)];
      for (const look of looks) {
        if (outs[a] > look.r === outs[b] > look.r) continue;
        const s = (look.r - outs[a]) / (outs[b] - outs[a]);
        const [x, y, z] = [0, 1, 2].map((q) => p[a * 3 + q] + (p[b * 3 + q] - p[a * 3 + q]) * s);
        if (z > 0) look.bearings.push(Math.atan2(y - hole.y, x - hole.x));
      }
    }
  const all = looks.flatMap((l) => l.bearings);
  if (!looks[0].bearings.length) return null;
  const middle = Math.atan2(
    all.reduce((n, a) => n + Math.sin(a), 0),
    all.reduce((n, a) => n + Math.cos(a), 0),
  );
  const off = (a: number) => Math.atan2(Math.sin(a - middle), Math.cos(a - middle));
  const seen = looks.filter((l) => l.bearings.length);
  /** The side that way: straight from where it is at the hole to where it is furthest out, and moved off by the most the bank wanders over that. */
  const side = (way: 1 | -1): Side => {
    const most = seen.map((l) => ({ r: l.r, a: Math.max(...l.bearings.map((b) => off(b) * way)) }));
    const inner = most[0].a,
      outer = most[most.length - 1].a;
    const past = Math.max(...most.map(({ r, a }) => a - inner - ((outer - inner) * (r - r0)) / (r1 - r0)));
    return [middle + (inner + past) * way, middle + (outer + past) * way];
  };
  return { from: side(-1), to: side(1) };
}
