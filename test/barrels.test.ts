import { describe, expect, it } from 'vitest';
import { BLAST_RADIUS, Barrels, FUSE } from '../src/barrels';
import { BARREL_KIND, BRICK_KIND, GEODE_KIND, KIND_RADIUS, makeWorld, type Pusher, type World } from '../src/physics';
import { TEST_BODIES, caveOf } from './helpers';

/** The Hollow, where the hole is at the origin and the floor is open all round it. */
const cave = caveOf('hollow');
const DT = 1 / 60;
const world = () => makeWorld(TEST_BODIES, cave.solid(true), cave.grid, cave.holes);
/** A box of a machine's, at (x, y) facing +x, `owner`'s. */
const box = (x: number, y: number, owner: number): Pusher => ({
  x,
  y,
  z: 1.2,
  yaw: 0,
  hx: 0.4,
  hy: 3,
  hz: 1.2,
  vx: 0,
  vy: 0,
  spin: 0,
  px: x,
  py: y,
  owner,
});
const barrelAt = (w: World, x: number, y: number) => w.spawn(BARREL_KIND, x, y, KIND_RADIUS[BARREL_KIND]);

describe('the barrels', () => {
  it('have their fuses lit by the player’s machine against them, and not by a drone’s, or from afar', () => {
    const w = world();
    const b = barrelAt(w, -30, 10);
    const barrels = new Barrels(w);
    expect(barrels.hitBy([box(-30 - KIND_RADIUS[BARREL_KIND] - 0.4, 10, 1)], 0)).toEqual([]);
    expect(barrels.hitBy([box(-40, 10, 0)], 0)).toEqual([]);
    expect(barrels.hitBy([box(-30 - KIND_RADIUS[BARREL_KIND] - 0.4, 10, 0)], 0)).toEqual([b]);
    expect(barrels.fuseLeft(b)).toBe(FUSE);
    // lit once: hitting it again is not lighting it again
    expect(barrels.hitBy([box(-30 - KIND_RADIUS[BARREL_KIND] - 0.4, 10, 0)], 0)).toEqual([]);
  });

  it('flash faster and faster as the fuse burns, and go off when it has burned', () => {
    const w = world();
    const b = barrelAt(w, -30, 10);
    const barrels = new Barrels(w);
    barrels.light(b);
    const flashesIn = (seconds: number) => {
      let flashes = 0,
        was = barrels.flashing(b);
      for (let t = 0; t < seconds; t += DT) {
        barrels.update(DT, (i) => w.remove(i));
        const now = barrels.flashing(b);
        if (now && !was) flashes++;
        was = now;
      }
      return flashes;
    };
    const early = flashesIn(1);
    const late = flashesIn(1.5);
    expect(late / 1.5).toBeGreaterThan(early * 1.5);
    let blasts = 0;
    for (let t = 0; t < 1; t += DT) blasts += barrels.update(DT, (i) => w.remove(i)).length;
    expect(blasts).toBe(1);
    expect(w.alive[b]).toBe(0);
    expect(barrels.lit).toEqual([]);
  });

  it('throw what is near outward and up, the nearer the harder, and leave what is out of reach', () => {
    const w = world();
    const near = w.spawn(0, -26, 10, 0.42),
      nearer = w.spawn(0, -28, 10, 0.42),
      far = w.spawn(0, -30 + BLAST_RADIUS + 2, 10, 0.42);
    const barrels = new Barrels(w);
    const thrown = barrels.blast(-30, 10, 1);
    expect(thrown).toBe(2);
    expect(w.vx[nearer]).toBeGreaterThan(w.vx[near]);
    expect(w.vx[near]).toBeGreaterThan(0);
    expect(w.vz[near]).toBeGreaterThan(0);
    expect(w.vx[far]).toBe(0);
    for (let f = 0; f < 30; f++) w.step(DT, () => {});
    expect(w.x[near]).toBeGreaterThan(-26 + 3);
  });

  it('set off the barrels caught in a blast soon after, nearest first', () => {
    const w = world();
    const first = barrelAt(w, -30, 10),
      close = barrelAt(w, -26, 10),
      edge = barrelAt(w, -30 + BLAST_RADIUS - 2, 10);
    const barrels = new Barrels(w);
    barrels.light(first, 0.01);
    barrels.update(DT, (i) => w.remove(i));
    expect(barrels.fuseLeft(close)).not.toBeNull();
    expect(barrels.fuseLeft(edge)).not.toBeNull();
    expect(barrels.fuseLeft(close)!).toBeLessThan(barrels.fuseLeft(edge)!);
    expect(barrels.fuseLeft(edge)!).toBeLessThan(FUSE);
    const went: number[] = [];
    for (let t = 0; t < 2; t += DT) for (const b of barrels.update(DT, (i) => w.remove(i))) went.push(Math.round(b.x));
    expect(went).toHaveLength(2);
  });

  it('forget a lit barrel that is gone, whatever takes its slot after', () => {
    const w = world();
    const b = barrelAt(w, -30, 10);
    const barrels = new Barrels(w);
    barrels.light(b);
    w.remove(b);
    const coin = w.spawn(0, -30, 10, 1);
    expect(coin).toBe(b);
    expect(barrels.update(FUSE + 1, () => {})).toEqual([]);
    expect(barrels.lit).toEqual([]);
    expect(w.alive[coin]).toBe(1);
  });
});

describe('a barrel with a way out to be found', () => {
  /** The way out is north, wherever the barrel is. */
  const north = (): [number, number] => [0, 1];
  /** A coin `d` east of a barrel at (-30, 10), as high as the blast is, and what a blast there gives it. */
  const thrownAt = (d: number, kind = 0, wayOut: (x: number, y: number) => [number, number] | null = north) => {
    const w = world();
    const i = w.spawn(kind, -30 + d, 10, 1);
    const barrels = new Barrels(w);
    const thrown = barrels.blast(-30, 10, 1, wayOut);
    return { thrown, i, barrels, vx: w.vx[i], vy: w.vy[i], vz: w.vz[i] };
  };

  it('throws loose coins and gems the way out, further off than it would otherwise, and a little out from itself', () => {
    for (const [kind, d] of [
      [0, 4],
      [0, 18],
      [1, 18],
      [5, 18],
    ]) {
      const near = 1 - d / 22;
      const { thrown, vx, vy, vz } = thrownAt(d, kind);
      expect(thrown, `kind ${kind} at ${d}`).toBe(1);
      expect(vy).toBeCloseTo(90 * near, 3);
      expect(vx).toBeCloseTo(30 * near, 3);
      expect(vz).toBeCloseTo(16 * near + 2, 3);
    }
    expect(thrownAt(23).thrown).toBe(0);
  });

  it('throws everything else as it would with none: bricks, geodes and barrels, out from itself and no further', () => {
    for (const kind of [BRICK_KIND, GEODE_KIND, BARREL_KIND]) {
      const near = 1 - 8 / BLAST_RADIUS;
      const { vx, vy, vz } = thrownAt(8, kind);
      expect(vx, `kind ${kind}`).toBeCloseTo(30 * near, 3);
      expect(vy).toBe(0);
      expect(vz).toBeCloseTo(16 * near + 2, 3);
      expect(thrownAt(BLAST_RADIUS + 1, kind).thrown).toBe(0);
    }
    expect(thrownAt(BLAST_RADIUS + 1, BARREL_KIND).barrels.lit).toEqual([]);
    expect(thrownAt(BLAST_RADIUS - 1, BARREL_KIND).barrels.lit).toHaveLength(1);
  });

  it('throws every way, as it does with no one to ask, when there is no way out', () => {
    const near = 1 - 4 / BLAST_RADIUS;
    const { vx, vy } = thrownAt(4, 0, () => null);
    expect(vx).toBeCloseTo(30 * near, 3);
    expect(vy).toBe(0);
    expect(thrownAt(18, 0, () => null).thrown).toBe(0);
  });

  it('leaves what is carried where it is held', () => {
    const w = world();
    const i = w.spawn(0, -26, 10, 1);
    w.carried[i] = 1;
    expect(new Barrels(w).blast(-30, 10, 1, north)).toBe(0);
    expect(w.vx[i]).toBe(0);
    expect(w.vy[i]).toBe(0);
  });

  it('asks the way from where it stands as it goes off', () => {
    const w = world();
    const b = barrelAt(w, -30, 10);
    const barrels = new Barrels(w);
    barrels.light(b, 1);
    w.x[b] = -12;
    w.y[b] = -7;
    const asked: number[][] = [];
    barrels.update(
      2,
      (i) => w.remove(i),
      (x, y) => (asked.push([x, y]), [0, 1]),
    );
    expect(asked).toHaveLength(1);
    expect(asked[0][0]).toBeCloseTo(-12, 4);
    expect(asked[0][1]).toBeCloseTo(-7, 4);
  });
});
