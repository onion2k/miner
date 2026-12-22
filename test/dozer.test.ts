import { describe, expect, it } from 'vitest';
import { TILE, tileCentre } from '../src/cave';
import { Dozer, separate, touching } from '../src/dozer';
import {
  IDS,
  PLAYER_SPEC,
  ROWS,
  ORIGIN_X,
  ORIGIN_Y,
  TEST_GRID as GRID,
  caveOf,
  grid,
  tileAt,
  tileIn,
  withSeed,
} from './helpers';

const DT = 1 / 60;

function drive(d: Dozer, seconds: number, throttle = 1, steer = 0) {
  let path = 0;
  for (let f = 0; f < seconds * 60; f++) {
    const x = d.x,
      y = d.y;
    d.update(DT, { throttle, steer }, PLAYER_SPEC, 0);
    path += Math.hypot(d.x - x, d.y - y);
  }
  return path;
}

/** A grid with a straight north-south wall of rock from column `wall` westward. */
const WALL_COL = 30;
const walled = grid((tx) => tx <= WALL_COL);
const wallFace = ORIGIN_X + (WALL_COL + 1) * TILE;
const middleY = ORIGIN_Y + (ROWS / 2) * TILE;

describe('the dozer', () => {
  it('drives at its top speed on open floor', () => {
    const d = new Dozer(grid(), GRID);
    d.x = 0;
    d.y = middleY;
    d.yaw = 0;
    const path = drive(d, 3);
    // up to speed in under a second, then the rest at top speed
    expect(path).toBeGreaterThan(PLAYER_SPEC.maxSpeed * 2);
    expect(Math.abs(d.speed)).toBeCloseTo(PLAYER_SPEC.maxSpeed, 0);
  });

  it('slides along a wall it meets at a slant rather than sticking', () => {
    for (const into of [5, 20, 35]) {
      const d = new Dozer(walled, GRID);
      d.x = wallFace + 3.7;
      d.y = middleY - 40;
      d.yaw = Math.PI / 2 + (into * Math.PI) / 180;
      const path = drive(d, 3);
      expect(path, `${into} degrees into the wall`).toBeGreaterThan(PLAYER_SPEC.maxSpeed * 1.2);
      expect(d.x).toBeGreaterThan(wallFace);
    }
  });

  it('is stopped by a wall it drives square into, and backs off it again', () => {
    const d = new Dozer(walled, GRID);
    d.x = wallFace + 12;
    d.y = middleY;
    d.yaw = Math.PI;
    drive(d, 3);
    expect(d.x).toBeGreaterThan(wallFace + 3);
    expect(Math.abs(d.speed)).toBeLessThan(1);
    expect(drive(d, 1, -1)).toBeGreaterThan(2);
  });

  it('is got out of rock it finds itself inside', () => {
    const d = new Dozer(walled, GRID);
    d.x = wallFace - 10;
    d.y = middleY;
    d.yaw = 0;
    drive(d, 0.1, 0);
    expect(walled[tileAt(d.x, d.y)]).toBe(0);
  });

  it.each(IDS)('never ends up in the rock, driven about the cave %s at random', (id) => {
    const cave = caveOf(id);
    const { cols } = cave.grid;
    const solid = cave.solid(true);
    const open: number[] = [];
    for (let t = 0; t < solid.length; t++) if (!solid[t]) open.push(t);
    withSeed(3, () => {
      for (let run = 0; run < 12; run++) {
        const d = new Dozer(solid, cave.grid);
        const t = open[Math.floor(Math.random() * open.length)];
        [d.x, d.y] = tileCentre(cave.grid, t % cols, (t / cols) | 0);
        d.yaw = Math.random() * Math.PI * 2;
        let throttle = 1,
          steer = 0;
        for (let f = 0; f < 60 * 20; f++) {
          if (f % 45 === 0) {
            throttle = Math.random() < 0.8 ? 1 : -1;
            steer = Math.random() * 2 - 1;
          }
          d.update(DT, { throttle, steer }, PLAYER_SPEC, 0);
          const at = tileIn(cave, d.x, d.y);
          if (at < 0 || solid[at]) expect.fail(`run ${run} frame ${f}: in rock at ${d.x.toFixed(1)},${d.y.toFixed(1)}`);
        }
      }
    });
  });

  it('keeps two machines out of each other', () => {
    const a = new Dozer(grid(), GRID),
      b = new Dozer(grid(), GRID);
    a.x = 0;
    a.y = middleY;
    a.yaw = 0;
    b.x = 1;
    b.y = middleY;
    b.yaw = Math.PI;
    for (let k = 0; k < 4; k++) separate(a, b);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(4);
  });

  /** A drone of the player's size or smaller, `owner` 1 or more, at a point. */
  const drone = (solid: Uint8Array, x: number, y: number, yaw: number, owner = 1) =>
    Object.assign(new Dozer(solid, GRID, 0.68, owner), { x, y, yaw });

  it('lets the player shove a drone aside without losing speed, from any side', () => {
    for (let k = 0; k < 64; k++) {
      const angle = (k / 64) * Math.PI * 2;
      const player = new Dozer(grid(), GRID),
        alone = new Dozer(grid(), GRID),
        other = drone(grid(), Math.cos(angle) * 9, middleY + Math.sin(angle) * 9, angle * 3);
      // driving at it, a little off its middle
      Object.assign(player, { x: 0, y: middleY, yaw: angle + 0.07 });
      Object.assign(alone, { x: 0, y: middleY, yaw: angle + 0.07 });
      let met = 0;
      for (let f = 0; f < 120; f++) {
        player.update(DT, { throttle: 1, steer: 0 }, PLAYER_SPEC, 0);
        alone.update(DT, { throttle: 1, steer: 0 }, PLAYER_SPEC, 0);
        if (touching(player, other)) met++;
        // twice a step, as the game does, and with the drone named first one time and last the other
        separate(player, other);
        separate(other, player);
      }
      expect(met, `${k}: it did meet the drone`).toBeGreaterThan(0);
      expect([player.x, player.y, player.speed], `${k}`).toEqual([alone.x, alone.y, alone.speed]);
    }
  });

  it('shoves a drone whose spine lies across its own out of the way, at no cost to speed', () => {
    for (const along of [-0.5, 0, 0.5]) {
      const player = Object.assign(new Dozer(grid(), GRID), { x: 0, y: middleY, yaw: 0, speed: 8 }),
        other = drone(grid(), along, middleY, Math.PI / 2);
      for (let k = 0; k < 4; k++) separate(player, other);
      expect([player.x, player.y, player.speed]).toEqual([0, middleY, 8]);
      expect(touching(player, other)).toBe(false);
    }
  });

  it('stops the player against a drone that rock will not let go, and passes through neither', () => {
    for (const yaw of [Math.PI, Math.PI - 0.15, Math.PI + 0.15]) {
      const other = drone(walled, wallFace + 2.5, middleY, Math.PI / 2),
        player = Object.assign(new Dozer(walled, GRID), { x: wallFace + 16, y: middleY, yaw });
      for (let f = 0; f < 240; f++) {
        player.update(DT, { throttle: 1, steer: 0 }, PLAYER_SPEC, 0);
        other.update(DT, { throttle: 0, steer: 0 }, PLAYER_SPEC, 0);
        for (let pass = 0; pass < 2; pass++) separate(player, other);
        expect(walled[tileAt(player.x, player.y)] + walled[tileAt(other.x, other.y)], `frame ${f}`).toBe(0);
        // straight on, it can only be stopped; at a slant the drone may slide out along the wall
        if (yaw === Math.PI) expect(player.x, `frame ${f}: past the drone`).toBeGreaterThan(other.x + 4);
      }
      if (yaw === Math.PI) expect(Math.abs(player.speed)).toBeLessThan(1);
    }
  });

  it('settles two drones half and half, each losing half its speed, as it always has', () => {
    // nose to nose along x: the spines run from 0.9 behind each pivot to 1.8 ahead, at 0.68, and may come
    // 2 * 2.8 * 0.68 near
    const a = drone(grid(), 0, middleY, 0, 1),
      b = drone(grid(), 5, middleY, Math.PI, 2);
    a.speed = 4;
    b.speed = 6;
    const over = 2 * 2.8 * 0.68 - (5 - 2 * 1.8 * 0.68);
    separate(a, b);
    expect(a.x).toBeCloseTo(-over / 2, 10);
    expect(b.x).toBeCloseTo(5 + over / 2, 10);
    expect([a.speed, b.speed]).toEqual([2, 3]);
  });
});
