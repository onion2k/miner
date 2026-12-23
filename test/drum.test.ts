/** A barrel as it is drawn: a drum no bigger than the one the physics has pushed about since there were barrels, and which way up it is, and that it is a barrel, plain to see. */
import { describe, expect, it } from 'vitest';
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { drum } from '../src/drum';
import { BARREL_COLOUR } from '../src/palette';
import { BARREL_KIND, KIND_RADIUS } from '../src/physics';
import { closed, loose, reach, tris } from './solid';

const R = KIND_RADIUS[BARREL_KIND];
const { body, seals } = drum(R);
const corners = (m: Mesh) =>
  Array.from({ length: m.positions.length / 3 }, (_, i) => {
    const [x, y, z] = m.positions.subarray(i * 3, i * 3 + 3);
    const [r, g, b, , wear, metal, , glow] = m.surface!.subarray(i * SURFACE_VERTEX, (i + 1) * SURFACE_VERTEX);
    return { out: Math.hypot(x, y), z, tint: [r, g, b], wear, metal, glow };
  });

describe('a barrel', () => {
  it('is the size it was: as wide as its old hoops, as tall as its old body, and its fuse inside the ball it is pushed by', () => {
    for (const [name, m] of Object.entries({ body, seals })) {
      const { least, most } = reach(m);
      expect(Math.max(...corners(m).map((c) => c.out)), `${name} across`).toBeLessThanOrEqual(R * 0.92 + 1e-4);
      expect(least[2], `${name} down`).toBeGreaterThanOrEqual(-R * 0.95 - 1e-4);
      expect(most[2], `${name} up`).toBeLessThanOrEqual(R);
    }
    // and not much smaller, or it would stand off what it is pushed against
    expect(Math.max(...corners(body).map((c) => c.out))).toBeGreaterThan(R * 0.88);
    expect(reach(body).least[2]).toBeLessThan(-R * 0.93);
  });

  it('is closed and faces out, both the drum and its seals', () => {
    for (const [name, m] of Object.entries({ body, seals })) {
      const { volume, open, insideOut } = closed(m);
      expect(open, name).toBe(0);
      expect(insideOut, `${name}: pieces inside out`).toBe(0);
      expect(volume, name).toBeGreaterThan(0);
    }
  });

  it('is ribbed: two ribs stand out of its side, with the wall lower above, below and between them', () => {
    const wall = corners(body).filter((c) => c.out > R * 0.8);
    /** How far out the drum is somewhere between two heights. */
    const at = (from: number, to: number) =>
      Math.max(...wall.filter((c) => c.z >= from && c.z <= to).map((c) => c.out));
    for (const side of [-1, 1]) {
      const rib = side < 0 ? at(-0.45 * R, -0.2 * R) : at(0.2 * R, 0.45 * R);
      const beyond = side < 0 ? at(-0.8 * R, -0.5 * R) : at(0.5 * R, 0.8 * R);
      expect(rib - beyond, 'proud of the wall beyond it').toBeGreaterThan(0.03);
      expect(rib - at(-0.15 * R, 0.15 * R), 'and of the waist').toBeGreaterThan(0.03);
    }
  });

  it('is the red a barrel is, with a band of yellow and black round its waist and the same on its lid, where it is seen from above', () => {
    const like = (want: readonly number[]) => (c: { tint: number[] }) =>
      Math.hypot(...c.tint.map((v, k) => v - want[k])) < 0.02;
    expect(corners(body).filter(like(BARREL_COLOUR)).length / corners(body).length).toBeGreaterThan(0.25);
    const yellow = (c: { tint: number[] }) => c.tint[0] > 0.5 && c.tint[1] > 0.35 && c.tint[2] < 0.2,
      black = (c: { tint: number[]; metal: number }) => Math.max(...c.tint) < 0.06 && c.metal === 0;
    const waist = corners(body).filter((c) => Math.abs(c.z) < R * 0.2 && c.out > R * 0.8),
      lid = corners(body).filter((c) => c.z > R * 0.8 && c.out < R * 0.7);
    for (const [name, part] of Object.entries({ waist, lid })) {
      expect(part.filter(yellow).length, `${name}, yellow`).toBeGreaterThan(0);
      expect(part.filter(black).length, `${name}, black`).toBeGreaterThan(0);
    }
  });

  it('gives light only at its seals, one round each end and one at the fuse on top, where the sparks fly from', () => {
    expect(corners(body).every((c) => c.glow === 0)).toBe(true);
    expect(corners(seals).every((c) => c.glow > 0)).toBe(true);
    const round = corners(seals).filter((c) => c.out > R * 0.6);
    expect(round.some((c) => c.z > R * 0.8) && round.some((c) => c.z < -R * 0.8)).toBe(true);
    // the sparks start 1.1 over the middle of it
    const tip = corners(seals).reduce((a, b) => (b.z > a.z ? b : a));
    expect(tip.z).toBeGreaterThan(R * 0.95);
    expect(tip.out, 'and near the middle, where they are thrown up from').toBeLessThan(0.45);
  });

  it('has nothing hanging in the air, and costs what a few in a cave may', () => {
    expect(loose([body, seals], 0.02)).toEqual([]);
    expect(tris(body) + tris(seals)).toBeLessThanOrEqual(3000);
  });
});
