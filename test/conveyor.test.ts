/** A belt as it is drawn: in the room its boxes had, low enough that a coin lies on it, and with nothing on it that comes from nowhere or goes there. */
import { describe, expect, it } from 'vitest';
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { CLEAT, cleat, cleatsOf, conveyor } from '../src/conveyor';
import { KIND_RADIUS } from '../src/physics';
import { COIN_THICKNESS } from '../src/treasure';
import { put } from '../src/shapes';
import { closed, loose, reach, tris } from './solid';

const LENGTH = 70.6,
  WIDTH = 11;
const { bed, frame, mark: end } = conveyor(LENGTH, WIDTH);
/** The mark is about where the belt ends, and is put there. */
const mark = put(end, [LENGTH / 2, 0, 0]);
const chevron = cleat();
/** The corners of a mesh between two places across the belt. */
const corners = (m: Mesh, within: number) =>
  Array.from({ length: m.positions.length / 3 }, (_, i) => [...m.positions.subarray(i * 3, i * 3 + 3)]).filter(
    ([, y]) => Math.abs(y) < within,
  );

describe('a belt', () => {
  it('stands in the room it did: no longer, no wider and no taller, about its own middle and on the floor', () => {
    for (const [name, m, across, up] of [
      ['bed', bed, WIDTH / 2, 0.35],
      ['frame', frame, WIDTH / 2 + 0.6, 0.9],
      ['mark', mark, WIDTH / 2 + 0.9, 0.55],
    ] as const) {
      const { least, most } = reach(m);
      expect(least[2], name).toBeGreaterThanOrEqual(-1e-6);
      expect(most[2], name).toBeLessThanOrEqual(up + 1e-6);
      expect(Math.max(-least[1], most[1]), name).toBeLessThanOrEqual(across + 1e-6);
      expect(least[0], name).toBeGreaterThanOrEqual(-LENGTH / 2 - 1e-6);
      expect(most[0], name).toBeLessThanOrEqual(LENGTH / 2 + 0.7 + 1e-6);
    }
    // the mark is at the end of it, past the frame, and stands out to either side
    expect(reach(mark).least[0]).toBeGreaterThan(LENGTH / 2 - 2);
    expect(reach(mark).most[0]).toBeGreaterThan(LENGTH / 2 + 0.5);
    expect(reach(mark).most[1]).toBeGreaterThan(reach(frame).most[1]);
  });

  it('is under what it carries: a coin lying on it is not sunk in it', () => {
    const under = KIND_RADIUS[0] - COIN_THICKNESS / 2;
    const top = (m: Mesh) => Math.max(...corners(m, WIDTH / 2 - 0.05).map((p) => p[2]));
    expect(top(bed)).toBeLessThanOrEqual(under);
    expect(CLEAT.at + reach(chevron).most[2]).toBeLessThanOrEqual(under + 0.02);
    // the plates at its ends are a little over that, since what runs goes under them
    for (const m of [frame, mark]) expect(top(m)).toBeLessThanOrEqual(under + 0.07);
  });

  it('runs its bars evenly the way it goes, each out from under the plate at one end and in under the one at the other', () => {
    const speed = 9;
    const over = (m: Mesh, from: number) =>
      corners(m, WIDTH / 2 - 0.05)
        .filter(([x, , z]) => x > from && x < from + 3 && z > CLEAT.at + reach(chevron).most[2])
        .map((p) => p[0]);
    const tail = over(frame, -LENGTH / 2 - 0.5),
      head = over(mark, LENGTH / 2 - 2.5);
    const { least, most } = reach(chevron);
    let [first, last] = [Infinity, -Infinity];
    for (let t = 0; t < 3; t += 1 / 60) {
      const at = [...cleatsOf(LENGTH, speed, t)].sort((a, b) => a - b),
        next = [...cleatsOf(LENGTH, speed, t + 1 / 60)].sort((a, b) => a - b);
      expect(next).toHaveLength(at.length);
      const gap = at[1] - at[0];
      expect(gap).toBeGreaterThan(2.4);
      expect(gap).toBeLessThan(2.9);
      for (let k = 1; k < at.length; k++) expect(at[k] - at[k - 1]).toBeCloseTo(gap, 4);
      const moved = (((next[1] - at[1]) % gap) + gap) % gap;
      expect(Math.min(moved, Math.abs(moved - gap)), 'as fast as the belt').toBeCloseTo(speed / 60, 4);
      first = Math.min(first, at[0]);
      last = Math.max(last, at.at(-1)!);
    }
    // where the first begins and the last ends, the whole of it is under a plate
    expect(first + least[0]).toBeGreaterThan(Math.min(...tail));
    expect(first + most[0]).toBeLessThan(Math.max(...tail) + 0.15);
    expect(last + least[0]).toBeGreaterThan(Math.min(...head) - 0.15);
    expect(last + most[0]).toBeLessThan(Math.max(...head));
  });

  it('has bars that point the way it goes', () => {
    const middle = Math.max(...corners(chevron, 0.05).map((p) => p[0])),
      ends = Math.max(
        ...corners(chevron, 1)
          .filter(([, y]) => Math.abs(y) > 0.45)
          .map((p) => p[0]),
      );
    expect(middle - ends).toBeGreaterThan(0.4);
  });

  it('is green and lit where it delivers, and nowhere else', () => {
    const lit = (m: Mesh) =>
      Array.from({ length: m.positions.length / 3 }, (_, i) => [
        ...m.surface!.subarray(i * SURFACE_VERTEX, (i + 1) * SURFACE_VERTEX),
      ]).filter((s) => s[7] > 0);
    expect(lit(bed)).toEqual([]);
    expect(lit(frame)).toEqual([]);
    expect(lit(mark).length).toBeGreaterThan(0);
    for (const [r, g, b] of lit(mark)) expect(g).toBeGreaterThan(Math.max(r, b) * 1.4);
  });

  it('is closed and faces out, nothing of it hangs in the air, and the longest costs little', () => {
    for (const [name, m] of Object.entries({ bed, frame, mark, chevron })) {
      const { open, insideOut } = closed(m);
      expect(open, name).toBe(0);
      expect(insideOut, name).toBe(0);
    }
    expect(loose([bed, frame, mark], 0.03)).toEqual([]);
    const long = conveyor(122.3, WIDTH);
    expect(tris(long.bed) + tris(long.frame) + tris(long.mark)).toBeLessThanOrEqual(12000);
  });
});
