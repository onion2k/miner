/**
 * Currents: strips of the floor that are always running, and what the page and
 * the cave need to know of one without asking the physics. A current is a belt
 * that nobody bought and nothing switches off, so the physics carries what lies
 * on it with its belts; what is here is the line it runs along, the belts it is
 * to the physics, where its drain is, and how far a point is from it, for the
 * cave that is carved round it, the nav that keeps the drones off it and the
 * tests that hold every route clear of what stands in the way.
 *
 * Without this one place for it, the cave, the game and the scene would each
 * work out where a drain stands, and a drain that is a hand's breadth out in
 * one of them is a coin that falls down it unseen.
 *
 * It imports types only, so the cave can build on it and the tools can build on
 * the cave.
 */
import type { CurrentSpec, Flow, HoleSpec } from './cave';
import type { Strip } from './nav';

/** How far short of the drain's rim a current ends: near enough that the floor's slope into the pit takes what it carries, as a belt's end is. */
export const DRAIN_GAP = 2;
/** How far short of a hole's rim a current to a hole ends, on the same count. */
export const HOLE_GAP = 2;

/** A place on a current's line: where it is, the way the current runs there, how far along it is, and how wide the current is. */
export interface Sample {
  x: number;
  y: number;
  /** The unit step the way it runs. */
  ux: number;
  uy: number;
  /** How far along the line, from its head. */
  along: number;
  width: number;
}

/** A current's line, worked out: places about a unit apart, from its head to its end, and how long it is. */
export interface Course {
  samples: readonly Sample[];
  length: number;
}

/** How many looks at the curve are taken to a unit, to find where along it the samples fall. */
const FINE = 8;

/** Lines already worked out, by the points they were drawn through: a cave asks for one at every tile it might stand a lamp on. */
const worked = new WeakMap<CurrentSpec['course'], Course>();

/**
 * The line a current runs along: a smooth curve through the points its spec gives, sampled about a unit apart. Everything
 * that needs to know where a current is reads this (the physics' belts, the nav, the map, the picture, the lights and
 * what is stood clear of it), so what is seen and what carries are one line.
 *
 * The curve is a Catmull-Rom one, spaced by the root of the distance between its points, which is the spacing that never
 * loops or cusps however unevenly they are put. At each end it runs straight out of its last two points, so one aimed at
 * a hole by them arrives aimed at it.
 */
export function courseOf(c: CurrentSpec): Course {
  let course = worked.get(c.course);
  if (!course) worked.set(c.course, (course = work(c.course)));
  return course;
}

function work(points: CurrentSpec['course']): Course {
  const n = points.length;
  const at = (k: number): readonly [number, number] => {
    if (k >= 0 && k < n) return [points[k][0], points[k][1]];
    // past either end, as far again the same way
    const [end, next] = k < 0 ? [points[0], points[1]] : [points[n - 1], points[n - 2]];
    return [2 * end[0] - next[0], 2 * end[1] - next[1]];
  };
  const places: { x: number; y: number; ux: number; uy: number; width: number }[] = [];
  for (let k = 0; k + 1 < n; k++) {
    const span = spanOf(at(k - 1), at(k), at(k + 1), at(k + 2));
    const [w0, w1] = [points[k][2], points[k + 1][2]];
    // where along the span each share of its length falls, so that the samples are even
    const looks = Math.max(4, Math.ceil(Math.hypot(at(k + 1)[0] - at(k)[0], at(k + 1)[1] - at(k)[1]) * FINE));
    const reach = [0];
    for (let j = 1, was = span(0); j <= looks; j++) {
      const now = span(j / looks);
      reach.push(reach[j - 1] + Math.hypot(now[0] - was[0], now[1] - was[1]));
      was = now;
    }
    const steps = Math.max(1, Math.round(reach[looks]));
    for (let i = k ? 1 : 0, j = 0; i <= steps; i++) {
      const want = (i / steps) * reach[looks];
      while (j < looks - 1 && reach[j + 1] < want) j++;
      const t = i === steps ? 1 : (j + (want - reach[j]) / (reach[j + 1] - reach[j] || 1)) / looks;
      const [x, y] = i === 0 ? at(k) : i === steps ? at(k + 1) : span(t);
      const [ax, ay] = span(t - 1e-3),
        [bx, by] = span(t + 1e-3);
      const len = Math.hypot(bx - ax, by - ay) || 1;
      places.push({ x, y, ux: (bx - ax) / len, uy: (by - ay) / len, width: w0 + (w1 - w0) * t * t * (3 - 2 * t) });
    }
  }
  let length = 0;
  const samples = places.map((p, k): Sample => {
    if (k) length += Math.hypot(p.x - places[k - 1].x, p.y - places[k - 1].y);
    return { ...p, along: length };
  });
  return { samples, length };
}

type Point = readonly [number, number];

/** The curve between the middle two of four points, by how far through it, 0 to 1. */
function spanOf(p0: Point, p1: Point, p2: Point, p3: Point): (t: number) => [number, number] {
  const knot = (a: Point, b: Point) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-6;
  const t1 = knot(p0, p1),
    t2 = t1 + knot(p1, p2),
    t3 = t2 + knot(p2, p3);
  const between = (a: Point, b: Point, ta: number, tb: number, t: number): [number, number] => {
    const k = (t - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  return (share) => {
    const t = t1 + (t2 - t1) * share;
    const a1 = between(p0, p1, 0, t1, t),
      a2 = between(p1, p2, t1, t2, t),
      a3 = between(p2, p3, t2, t3, t);
    return between(between(a1, a2, 0, t2, t), between(a2, a3, t1, t3, t), t1, t2, t);
  };
}

/** The place `along` a current from its head, on its line, and `across` to the left of the way it runs there. */
export function onCourse(c: CurrentSpec, along: number, across = 0): [number, number] {
  const { samples } = courseOf(c);
  let k = 0;
  while (k < samples.length - 2 && samples[k + 1].along < along) k++;
  const a = samples[k],
    b = samples[k + 1];
  const share = (along - a.along) / (b.along - a.along || 1);
  const ux = a.ux + (b.ux - a.ux) * share,
    uy = a.uy + (b.uy - a.uy) * share;
  const len = Math.hypot(ux, uy) || 1;
  return [a.x + (b.x - a.x) * share - (uy / len) * across, a.y + (b.y - a.y) * share + (ux / len) * across];
}

/** Where a point is by a current: how far from its line, how far along, how far to the left of the flow, and how wide it is there. */
export interface Off {
  away: number;
  along: number;
  across: number;
  width: number;
}

/** How far a point is from a current's line, and where along it the nearest of it is; past either end, from that end. */
export function offCourse(c: CurrentSpec, x: number, y: number): Off {
  const { samples } = courseOf(c);
  let best = Infinity,
    near = 0,
    share = 0;
  for (let k = 0; k + 1 < samples.length; k++) {
    const a = samples[k],
      b = samples[k + 1];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const s = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const d = (x - a.x - dx * s) ** 2 + (y - a.y - dy * s) ** 2;
    if (d < best) [best, near, share] = [d, k, s];
  }
  const a = samples[near],
    b = samples[near + 1];
  const away = Math.sqrt(best);
  const left = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0;
  return {
    away,
    along: a.along + (b.along - a.along) * share,
    across: left ? away : -away,
    width: a.width + (b.width - a.width) * share,
  };
}

/**
 * How far a current may leave one of the belts it is to the physics before the next is begun: the turn in it, in radians,
 * how far its line strays from the belt's own, and how much it widens. The turn alone would not do: where a bend one way
 * runs into a bend the other the turns cancel, and a belt laid straight through both leaves out a strip of each bank.
 */
const TURN = 0.3,
  STRAY = 0.1,
  WIDEN = 0.5;

/** The turn from one direction to another, to the left positive. */
const turn = (ax: number, ay: number, bx: number, by: number) => Math.atan2(ax * by - ay * bx, ax * bx + ay * by);

/**
 * The current as belts for the physics, always running. A belt there is straight, so a current that bends is a row of
 * them, a new one wherever it has turned or widened enough to show, and one that does not is the one belt. Where two
 * meet at an angle there would be a wedge of bare floor on the outside of the bend, so each runs on past the joint by as
 * much as closes it, and no more: past the bank it would carry what is seen to lie beside it. The two ends run on the
 * same way, to be square to the line there and not to the belt.
 */
export function currentBelts(c: CurrentSpec): Strip[] {
  const { samples, length } = courseOf(c);
  const cuts = [0];
  const strays = (from: number, to: number) => {
    const a = samples[from],
      b = samples[to];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    for (let k = from + 1; k < to; k++)
      if (Math.abs((samples[k].x - a.x) * (b.y - a.y) - (samples[k].y - a.y) * (b.x - a.x)) / len > STRAY) return true;
    return false;
  };
  for (let k = 1; k < samples.length - 1; k++) {
    const from = cuts[cuts.length - 1];
    const a = samples[from],
      b = samples[k + 1];
    const turned = Math.abs(turn(a.ux, a.uy, b.ux, b.uy)) > TURN;
    if (turned || Math.abs(b.width - a.width) > WIDEN || strays(from, k + 1)) cuts.push(k);
  }
  cuts.push(samples.length - 1);
  const pieces = cuts.slice(1).map((end, k) => {
    const a = samples[cuts[k]],
      b = samples[end];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { a, b, len, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len };
  });
  return pieces.map((p, k): Strip => {
    const { a, b, len, dx, dy } = p;
    const width = (a.width + b.width) / 2;
    const past = (q: (typeof pieces)[number] | undefined, end: Sample) => {
      const by = Math.abs(q ? turn(dx, dy, q.dx, q.dy) / 2 : turn(dx, dy, end.ux, end.uy));
      // a straight one is the length it is, to the last figure
      return by < 1e-6 ? 0 : (width / 2) * Math.tan(by);
    };
    const back = past(pieces[k - 1], a),
      on = past(pieces[k + 1], b);
    return {
      cx: (a.x + b.x) / 2 + (dx * (on - back)) / 2,
      cy: (a.y + b.y) / 2 + (dy * (on - back)) / 2,
      half: (len + on + back) / 2,
      width,
      dx,
      dy,
      speed: c.speed,
      before: a.along,
      beyond: length - b.along,
    };
  });
}

/** The drain a current ends in, centred a rim's gap past its end, the way it runs there; null for a current that runs to a hole. */
export function drainOf(c: CurrentSpec): HoleSpec | null {
  if (!c.drain) return null;
  const end = courseOf(c).samples.at(-1)!;
  const past = c.drain.radius + DRAIN_GAP;
  // on a whole unit each way, where the cave's spec aimed it: the lattice the floor is drawn on, so that the
  // square the floor leaves for it is centred on it
  return {
    x: Math.round(end.x + end.ux * past),
    y: Math.round(end.y + end.uy * past),
    radius: c.drain.radius,
    depth: c.drain.depth,
  };
}

/** What flows into the drain nearest a point: for the colour of a splash where something went down. Water if the cave has none. */
export function drainFlow(currents: readonly CurrentSpec[], x: number, y: number): Flow {
  let flow: Flow = 'water',
    best = Infinity;
  for (const c of currents) {
    const d = drainOf(c);
    if (!d) continue;
    const away = Math.hypot(d.x - x, d.y - y);
    if (away < best) {
      best = away;
      flow = c.flow;
    }
  }
  return flow;
}

/**
 * What a body on a current settles to, as a share of the current's speed: the belt draws it on and the floor
 * drags at it, and this is where the two meet. The picture of a current moves at this pace and not the belt's
 * own, or the water would outrun the coins it carries; a test rides a coin down every current to hold it true.
 */
export const RIDE = 0.72;

type Rgb = [number, number, number];

/**
 * How each flow is drawn: the kind of surface it is, its two colours, how rough it is, how big its pattern is
 * for a unit of the strip, and how much light it gives out of itself. Chosen from a mock of two looks each
 * (`docs/plans/currents-mock.html`): water that ripples and glints, with foam along its banks; lava as dark
 * plates on glowing cracks; ice as a frosted slide with snow drifting down it. The cave is dark, so water and
 * ice are what the headlights and lamps make of them, and only lava is seen by its own light.
 */
export const FLOW_LOOK = {
  water: {
    kind: 'ripple',
    albedo: [0.012, 0.072, 0.12] as Rgb,
    second: [0.1, 0.42, 0.55] as Rgb,
    roughness: 0.08,
    scale: 1,
    glow: 0,
    /** The foam along each bank: its colour, how wide it lies, and how fine its pattern is beside the stream's. */
    foam: [0.45, 0.54, 0.57] as Rgb,
    foamWidth: 0.8,
    foamScale: 2.2,
  },
  lava: {
    kind: 'crust',
    albedo: [0.03, 0.018, 0.017] as Rgb,
    second: [1, 0.24, 0.03] as Rgb,
    roughness: 0.85,
    scale: 1,
    glow: 4,
  },
  ice: {
    kind: 'drift',
    // bluer and darker than the vault's own pale floor, or a slide laid on ice is lost in it
    albedo: [0.1, 0.22, 0.36] as Rgb,
    second: [0.92, 0.96, 1] as Rgb,
    roughness: 0.22,
    scale: 1,
    glow: 0,
  },
} as const;

/** The lights along a flow of lava, which lights what lies beside it: how far apart, how high, and what each gives. */
export const LAVA_LIGHT = {
  every: 6,
  z: 1.8,
  colour: [1, 0.36, 0.06] as Rgb,
  radius: 13,
  intensity: 5,
} as const;

/** Where the lights along a current stand: over its line, evenly, and none for a flow that gives no light. */
export function flowLights(c: CurrentSpec): [number, number][] {
  if (c.flow !== 'lava') return [];
  const { length } = courseOf(c);
  const n = Math.max(2, Math.round(length / LAVA_LIGHT.every));
  return Array.from({ length: n }, (_, k) => onCourse(c, ((k + 0.5) / n) * length));
}

/** The same colours for the map, as CSS: what a current is drawn in, which is what it looks like. */
export const FLOW_MAP = {
  water: 'rgba(70, 150, 235, 0.95)',
  lava: 'rgba(245, 100, 30, 0.95)',
  ice: 'rgba(190, 235, 255, 0.95)',
} as const;
