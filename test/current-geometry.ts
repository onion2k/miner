/**
 * What a current's route must keep clear of, written out for the tests and for whoever lays a new one: every
 * rule of the plan's fourth criterion, each answered by what stands in the cave and not by the code that
 * built the cave round it. A current that breaks one is a line saying which.
 */
import { OPEN, TILE, nearCutting, type Cave, type CurrentSpec, type HoleSpec } from '../src/cave';
import { courseOf, type Sample } from '../src/currents';
import { pileReach } from '../src/pile';

/** How far a point is from a segment, and how far along it, 0 to 1. */
export function toSegment(
  x: number,
  y: number,
  [x0, y0, x1, y1]: [number, number, number, number],
): { d: number; k: number } {
  const dx = x1 - x0,
    dy = y1 - y0;
  const k = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
  return { d: Math.hypot(x - (x0 + dx * k), y - (y0 + dy * k)), k };
}

/** The nearest two points of two segments, by the least distance between their ends and the other's line; crossing counts as 0. */
export function segmentGap(a: [number, number, number, number], b: [number, number, number, number]): number {
  const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d1 = cross(a[0], a[1], a[2], a[3], b[0], b[1]),
    d2 = cross(a[0], a[1], a[2], a[3], b[2], b[3]),
    d3 = cross(b[0], b[1], b[2], b[3], a[0], a[1]),
    d4 = cross(b[0], b[1], b[2], b[3], a[2], a[3]);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(
    toSegment(b[0], b[1], a).d,
    toSegment(b[2], b[3], a).d,
    toSegment(a[0], a[1], b).d,
    toSegment(a[2], a[3], b).d,
  );
}

type Segment = [number, number, number, number];

/** A current's line as the straight bits between its samples, each with how wide the current is at its start. */
function bitsOf(c: CurrentSpec): { bit: Segment; width: number }[] {
  const { samples } = courseOf(c);
  return samples.slice(1).map((s, k) => ({ bit: [samples[k].x, samples[k].y, s.x, s.y], width: samples[k].width }));
}

/** How far a point is from a current's line, less half the current's width there: nought is its bank. */
export function offBank(c: CurrentSpec, x: number, y: number): number {
  return Math.min(...bitsOf(c).map(({ bit, width }) => toSegment(x, y, bit).d - width / 2));
}

/** How much floor lies between a current's bank and a straight line. */
const bankGap = (c: CurrentSpec, to: Segment) =>
  Math.min(...bitsOf(c).map(({ bit, width }) => segmentGap(bit, to) - width / 2));

/** The open tile a point is over, or false: floor for the physics to carry a body over. */
function onFloor(cave: Cave, x: number, y: number): boolean {
  const { cols, rows, originX, originY } = cave.grid;
  const tx = Math.floor((x - originX) / TILE),
    ty = Math.floor((y - originY) / TILE);
  return tx >= 0 && ty >= 0 && tx < cols && ty < rows && cave.cells[ty * cols + tx] === OPEN;
}

/** The points across a current at one of its samples, a unit apart, from one bank to the other. */
function bankToBank(s: Sample): [number, number][] {
  const half = s.width / 2;
  const n = Math.max(2, Math.ceil(half * 2));
  return Array.from({ length: n + 1 }, (_, k): [number, number] => {
    const across = -half + (2 * half * k) / n;
    return [s.x - s.uy * across, s.y + s.ux * across];
  });
}

/** How much further than half its own width a current may run before it is clear of the rock it rises from. */
const RISE = 5;

/** How far along a current it is first clear of the rock it rises from, floor from one bank to the other. */
export function risesAt(cave: Cave, c: CurrentSpec): number {
  return courseOf(c).samples.find((s) => bankToBank(s).every(([x, y]) => onFloor(cave, x, y)))?.along ?? 0;
}

/** Every rule a current's route keeps, and each broken one said. `drain` is where its drain stands, if it has one. */
export function routeProblems(
  cave: Cave,
  c: CurrentSpec,
  drain: HoleSpec | null,
  others: CurrentSpec[] = [],
): string[] {
  const out: string[] = [];
  const { spec } = cave;
  const { samples } = courseOf(c);
  // where it comes out of the rock, a current is in the rock: it is held to the floor from where it is clear of it
  const risen = samples.findIndex((s) => bankToBank(s).every(([x, y]) => onFloor(cave, x, y)));
  if (risen > 0 && samples[risen].along > samples[risen].width / 2 + RISE)
    out.push(`it is ${samples[risen].along.toFixed(0)} long before it is on floor from bank to bank`);
  const strip = samples.slice(Math.max(0, risen));

  // floor for the whole of its length and width, and the drain's pit with a tile of floor round it, as a hole has
  const off = strip.flatMap((s) => bankToBank(s)).filter(([x, y]) => !onFloor(cave, x, y)).length;
  if (off) out.push(`${off} samples of the strip are not on floor`);
  if (drain) {
    let rock = 0;
    for (let dx = -drain.radius - TILE; dx <= drain.radius + TILE; dx += TILE / 2)
      for (let dy = -drain.radius - TILE; dy <= drain.radius + TILE; dy += TILE / 2)
        if (!onFloor(cave, drain.x + dx, drain.y + dy)) rock++;
    if (rock) out.push(`${rock} samples by the drain are not on floor`);
  }

  // the way in and the way out, and a tile either side of them
  if (strip.some((s) => bankToBank(s).some(([x, y]) => nearCutting(cave.grid, spec, x, y, 1))))
    out.push('it is on or beside a cutting');

  // heaps, with the margin a lamp or barrel keeps
  for (const h of spec.heaps) {
    const reach = pileReach(h.coins);
    if (offBank(c, h.x, h.y) < reach + 1) out.push(`it touches the heap at ${h.x.toFixed(0)},${h.y.toFixed(0)}`);
  }
  // belts that can be bought
  for (const { spec: b } of spec.belts)
    if (bankGap(c, [b.x0, b.y0, b.x1, b.y1]) < b.width / 2 + 1) out.push('it is too near a belt');
  // the vein and the cracks, where coins come up once the cave is done: one on a current to a drain would feed it
  const { vein } = spec;
  if (offBank(c, vein.x, vein.y) < 6) out.push('it is by the vein');
  for (const [x, y] of spec.cracks) if (offBank(c, x, y) < 2.5) out.push(`it is on the crack at ${x},${y}`);
  // barrels and lamps, where the cave stands them
  for (const b of cave.barrels)
    if (offBank(c, b.x, b.y) < 2 + 1.05) out.push(`it is on the barrel at ${b.x.toFixed(0)},${b.y.toFixed(0)}`);
  for (const l of cave.lamps)
    if (offBank(c, l.x, l.y) < 1.5) out.push(`it is on the lamp at ${l.x.toFixed(0)},${l.y.toFixed(0)}`);
  // holes: none but the one it ends at may be near; that one is met at its end and no sooner
  for (const h of cave.holes) {
    const end = samples[samples.length - 1];
    const mine = !drain && Math.hypot(h.x - end.x, h.y - end.y) < h.radius + 4;
    // its own is come to by the last of it and by no other part
    const early = samples.filter((s) => s.along < end.along - h.radius - 4);
    const d = mine
      ? Math.min(...early.map((s) => Math.hypot(h.x - s.x, h.y - s.y) - s.width / 2))
      : offBank(c, h.x, h.y);
    if (d < h.radius + 2) out.push(`it is by the hole at ${h.x.toFixed(0)},${h.y.toFixed(0)}`);
  }
  // a drain, away from everything it is not for
  if (drain) {
    for (const b of cave.barrels)
      if (Math.hypot(b.x - drain.x, b.y - drain.y) < drain.radius + 3) out.push('the drain is by a barrel');
    for (const l of cave.lamps)
      if (Math.hypot(l.x - drain.x, l.y - drain.y) < drain.radius + 1.5) out.push('the drain is by a lamp');
    for (const h of cave.holes)
      if (Math.hypot(h.x - drain.x, h.y - drain.y) < h.radius + drain.radius + 6) out.push('the drain is by a hole');
    for (const h of spec.heaps)
      if (Math.hypot(h.x - drain.x, h.y - drain.y) < pileReach(h.coins) + drain.radius + 2)
        out.push('the drain is in a heap');
  }
  for (const o of others)
    if (bitsOf(o).some(({ bit, width }) => bankGap(c, bit) < width / 2 + 2))
      out.push(`it is too near the current ${o.id}`);
  return out;
}
