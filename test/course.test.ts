/**
 * The line a current runs along: one smooth course, which the physics, the nav, the map, the picture and the places
 * things are set down all read (`docs/plans/rivers.md`). Held here on courses made for the purpose, straight and bent, so
 * that what a bend does is told apart from what any one cave's river does; the caves' own are in `currents.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import type { CoursePoint, CurrentSpec } from '../src/cave';
import { RIDE, courseOf, currentBelts, drainOf, flowLights, offCourse, onCourse } from '../src/currents';
import { Nav } from '../src/nav';
import { KIND_NAME, makeWorld } from '../src/physics';
import { TEST_BODIES, TEST_GRID, grid } from './helpers';

const river = (course: readonly CoursePoint[], more: Partial<CurrentSpec> = {}): CurrentSpec => ({
  id: 'laid',
  flow: 'water',
  course,
  speed: 9,
  ...more,
});
const STRAIGHT = river([
  [3, -4, 7],
  [23, -4, 7],
]);
/** An S with bends of about ten units' radius, narrow at its head and wide at its end. */
const BENT = river([
  [0, 0, 6],
  [10, 5, 6.5],
  [20, 1, 7],
  [29, -5, 8],
  [40, -2, 9],
]);
const turned = (a: { ux: number; uy: number }, b: { ux: number; uy: number }) =>
  Math.atan2(a.ux * b.uy - a.uy * b.ux, a.ux * b.ux + a.uy * b.uy);

describe('the course of a current', () => {
  it('goes through every point it was given, at the width given there', () => {
    const { samples } = courseOf(BENT);
    for (const [x, y, width] of BENT.course) {
      const near = samples.reduce((a, b) => (Math.hypot(a.x - x, a.y - y) < Math.hypot(b.x - x, b.y - y) ? a : b));
      expect(Math.hypot(near.x - x, near.y - y), `through ${x},${y}`).toBeLessThan(1e-9);
      expect(near.width, `the width at ${x},${y}`).toBeCloseTo(width, 9);
    }
    expect(samples[0]).toMatchObject({ x: 0, y: 0, along: 0 });
    expect(samples.at(-1)).toMatchObject({ x: 40, y: -2 });
  });

  it('is sampled about a unit apart, each sample as far along as the line is to it and facing the way it goes', () => {
    const { samples, length } = courseOf(BENT);
    let along = 0;
    for (let k = 1; k < samples.length; k++) {
      const a = samples[k - 1],
        b = samples[k];
      const step = Math.hypot(b.x - a.x, b.y - a.y);
      along += step;
      expect(step).toBeGreaterThan(0.4);
      expect(step).toBeLessThan(1.3);
      expect(b.along).toBeCloseTo(along, 9);
      expect(Math.hypot(b.ux, b.uy)).toBeCloseTo(1, 9);
      expect((b.x - a.x) * b.ux + (b.y - a.y) * b.uy, 'on ahead').toBeGreaterThan(step * 0.98);
      expect(Math.abs(turned(a, b)), 'no kink').toBeLessThan(0.25);
    }
    expect(length).toBeCloseTo(along, 9);
    expect(length, 'longer than the way straight there').toBeGreaterThan(Math.hypot(40, 2) + 1);
  });

  it('is the same line every time it is asked for, and worked out once', () => {
    expect(courseOf(BENT)).toBe(courseOf(BENT));
    expect(courseOf({ ...BENT }), 'a copy of the spec has the same line').toBe(courseOf(BENT));
  });

  it('says how far a point is from it: along it, to the left or the right of it, and how wide it is there', () => {
    const off = offCourse(STRAIGHT, 9, -2);
    expect(off.along).toBeCloseTo(6, 9);
    expect(off.across, 'to the left of the flow').toBeCloseTo(2, 9);
    expect(off.away).toBeCloseTo(2, 9);
    expect(off.width).toBe(7);
    expect(offCourse(STRAIGHT, 26, 0).away, 'past the end, from the end').toBeCloseTo(5, 9);
    // and on a bend, back to where it was put
    const { length } = courseOf(BENT);
    for (let along = 1; along < length - 1; along += 2.3)
      for (const across of [-2.5, 0, 2.5]) {
        const [x, y] = onCourse(BENT, along, across);
        const back = offCourse(BENT, x, y);
        expect(back.along, `${along}, ${across}`).toBeCloseTo(along, 0);
        expect(Math.abs(back.across - across), `${along}, ${across}`).toBeLessThan(0.15);
      }
  });

  it('puts a drain past the end, the way the line is going there, on a whole unit', () => {
    const drain = drainOf(river(BENT.course, { drain: { radius: 3.5, depth: 10 } }))!;
    const end = courseOf(BENT).samples.at(-1)!;
    expect(Number.isInteger(drain.x) && Number.isInteger(drain.y)).toBe(true);
    expect(Math.abs(Math.hypot(drain.x - end.x, drain.y - end.y) - 5.5)).toBeLessThan(0.75);
    expect((drain.x - end.x) * end.ux + (drain.y - end.y) * end.uy, 'straight on').toBeGreaterThan(4.7);
    expect(drainOf(BENT)).toBeNull();
  });

  it('stands the lights of a bent flow of lava over the line, evenly along it', () => {
    const lava = river(BENT.course, { flow: 'lava' });
    const lights = flowLights(lava);
    expect(lights.length).toBeGreaterThan(5);
    for (const [x, y] of lights) expect(offCourse(lava, x, y).away).toBeLessThan(0.1);
    const along = lights.map(([x, y]) => offCourse(lava, x, y).along);
    for (let k = 1; k < along.length; k++)
      expect(along[k] - along[k - 1]).toBeCloseTo(courseOf(lava).length / lights.length, 0);
    expect(flowLights(BENT)).toEqual([]);
  });
});

describe('the belts a course is to the physics', () => {
  /** Whether a point is on a belt, as the physics has it. */
  const on = (
    b: { cx: number; cy: number; dx: number; dy: number; half: number; width: number },
    x: number,
    y: number,
  ) =>
    Math.abs((x - b.cx) * b.dx + (y - b.cy) * b.dy) <= b.half &&
    Math.abs(-(x - b.cx) * b.dy + (y - b.cy) * b.dx) <= b.width / 2;

  it('are one belt for a straight one, end to end and no further', () => {
    const [belt, ...rest] = currentBelts(STRAIGHT);
    expect(rest).toEqual([]);
    expect(belt).toMatchObject({ cx: 13, cy: -4, half: 10, width: 7, dx: 1, dy: 0, speed: 9 });
  });

  it('leave no gap round a bend, on the inside, the outside or at a joint, and reach no more than half a unit past its banks', () => {
    const belts = currentBelts(BENT);
    expect(belts.length, 'a bend is more than one').toBeGreaterThan(4);
    expect(belts.length, 'and no more than it needs, since the physics asks every body of every one').toBeLessThan(20);
    const { samples, length } = courseOf(BENT);
    for (let along = 0.05; along < length; along += 0.2) {
      const { width } = offCourse(BENT, ...onCourse(BENT, along));
      for (let across = -width / 2 + 0.25; across <= width / 2 - 0.25; across += 0.25) {
        const [x, y] = onCourse(BENT, along, across);
        expect(
          belts.some((b) => on(b, x, y)),
          `bare at ${along.toFixed(1)}, ${across.toFixed(1)}`,
        ).toBe(true);
      }
      for (const side of [-1, 1]) {
        const [x, y] = onCourse(BENT, along, side * (width / 2 + 0.5));
        expect(
          belts.some((b) => on(b, x, y)),
          `past the bank at ${along.toFixed(1)}`,
        ).toBe(false);
      }
    }
    expect(samples.length).toBeGreaterThan(belts.length);
  });

  it('say how much of the ride is before each and how much is still to come', () => {
    const belts = currentBelts(BENT);
    const { length } = courseOf(BENT);
    expect(belts[0].before).toBe(0);
    expect(belts.at(-1)!.beyond).toBe(0);
    for (let k = 1; k < belts.length; k++) {
      expect(belts[k].before, 'joined on').toBeGreaterThan(belts[k - 1].before!);
      expect(belts[k].beyond).toBeLessThan(belts[k - 1].beyond!);
    }
    expect(belts[0].beyond! + belts[1].before!).toBeCloseTo(length, 6);
  });
});

describe('what a current that bends does with what is on it', () => {
  /** A river of two bends across the test floor, about its own width in at the tightest, and a hole for it to run to. */
  const hole = { x: 34, y: -2, radius: 4, depth: 10 };
  const winding = river([
    [-36, -6, 6],
    [-26, 0, 7],
    [-15, 7, 7],
    [-3, 6, 7],
    [6, -2, 7],
    [16, -7, 7.5],
    [28, -4, 8],
  ]);
  const { length } = courseOf(winding);
  const world = () => {
    const w = makeWorld(TEST_BODIES, grid(), TEST_GRID, [hole], [], () => 0.5);
    w.belts = currentBelts(winding);
    return w;
  };

  it.each(KIND_NAME.map((name, kind) => [name, kind] as const))(
    'carries a %s laid anywhere on its middle four fifths round both bends to its end',
    (_name, kind) => {
      for (const from of [1.5, length * 0.35, length * 0.6])
        for (const share of [-0.4, -0.2, 0, 0.2, 0.4]) {
          const w = world();
          const { width } = offCourse(winding, ...onCourse(winding, from));
          const [x, y] = onCourse(winding, from, share * width);
          const slot = w.spawn(kind, x, y, 2);
          for (let f = 0; f < 60 * 20; f++) {
            w.step(1 / 60, () => {});
            if (!w.alive[slot]) break;
            const off = offCourse(winding, w.x[slot], w.y[slot]);
            if (off.along < length - 1)
              expect(off.away, `off the bank at ${off.along.toFixed(0)}`).toBeLessThan(off.width / 2 + 0.6);
          }
          const where = `${w.x[slot].toFixed(1)},${w.y[slot].toFixed(1)}`;
          expect(w.alive[slot], `from ${from.toFixed(0)}, ${share} across, left at ${where}`).toBe(0);
        }
    },
  );

  it('carries at the pace its picture moves at, round a bend as on the straight', () => {
    const w = world();
    w.spawn(0, ...onCourse(winding, 1), 1.2);
    const along = () => offCourse(winding, w.x[0], w.y[0]).along;
    for (let f = 0; f < 60; f++) w.step(1 / 60, () => {});
    const from = along();
    let frames = 0;
    for (; along() < length - 6 && frames < 1200; frames++) w.step(1 / 60, () => {});
    const pace = (along() - from) / (frames / 60) / winding.speed;
    expect(pace, `${pace.toFixed(3)} of its speed`).toBeGreaterThan(RIDE - 0.04);
    expect(pace).toBeLessThan(RIDE + 0.06);
  });

  it('clears itself when it is full from bank to bank, with nothing jammed on the inside of a bend', () => {
    const w = world();
    let laid = 0,
      gone = 0;
    for (let along = 2; along < length - 3; along += 1.1)
      for (let across = -2.6; across <= 2.6; across += 1.1) {
        w.spawn(laid % 9 === 4 ? 1 + (laid % 4) : 0, ...onCourse(winding, along, across), 1.2);
        laid++;
      }
    expect(laid).toBeGreaterThan(200);
    for (let f = 0; f < 60 * 40; f++) w.step(1 / 60, () => gone++);
    const belts = currentBelts(winding);
    for (let i = 0; i < w.count; i++) {
      if (!w.alive[i]) continue;
      const off = offCourse(winding, w.x[i], w.y[i]);
      // a coin on the very edge of a bank may lie half on the floor: a quarter of a unit is less than half of one
      const beside = off.away > off.width / 2 - 0.25 || off.along >= length - 0.5;
      expect(beside, `${i} still on it at ${off.along.toFixed(1)}, ${off.away.toFixed(2)} off its line`).toBe(true);
    }
    expect(belts.length).toBeLessThan(25);
    expect(gone, `${gone} of ${laid} went`).toBeGreaterThan(laid * 0.9);
  });

  it('is one strip to the nav: no gap at a joint with a margin kept, and the ride left falling all the way down it', () => {
    const nav = new Nav(grid(), TEST_GRID, [hole]);
    nav.setBelts(currentBelts(winding));
    for (let along = 1.2; along < length - 1.2; along += 0.25) {
      const [x, y] = onCourse(winding, along);
      expect(nav.onBelt(x, y, -1), `a margin in, ${along.toFixed(1)} along`).not.toBeNull();
      expect(nav.onBelt(...onCourse(winding, along, 1.7), -1), `and to the side`).not.toBeNull();
    }
    const { width } = offCourse(winding, ...onCourse(winding, 20));
    expect(nav.onBelt(...onCourse(winding, 20, width / 2 - 0.4), -1), 'inside the margin at the bank').toBeNull();
    expect(nav.onBelt(...onCourse(winding, 0.4), -1), 'and at its head').toBeNull();
    // a load left at the head has further to ride than one left at the end, however many belts lie between
    const drop = (along: number) => nav.distance(nav.toDrop, ...onCourse(winding, along));
    expect(drop(6)).toBeGreaterThan(drop(length * 0.5));
    expect(drop(length * 0.5)).toBeGreaterThan(drop(length - 8));
    // and it is never told as a place to leave a load if it ends in a drain
    nav.setBelts([], currentBelts(winding));
    for (let along = 1.2; along < length - 1.2; along += 2) {
      expect(nav.onBelt(...onCourse(winding, along))).toBeNull();
      expect(nav.onDrain(...onCourse(winding, along), -1)).not.toBeNull();
    }
  });
});
