/**
 * The player's right of way: the road a machine is on, and what a drone does about it. The road and the drive that
 * clears it are looked at alone, on rooms of the test's own, and then with real drones pushing real coins while a
 * loaded machine drives at them.
 */
import { describe, expect, it } from 'vitest';
import { TILE } from '../src/cave';
import { Dozer, separate, touching } from '../src/dozer';
import type { Drive } from '../src/input';
import { Nav } from '../src/nav';
import { makeWorld, type Pusher } from '../src/physics';
import { RightOfWay, offRoad, roadOf, type Going, type Road } from '../src/right-of-way';
import { BOT_SPEC, Bot } from '../src/tools';
import { ORIGIN_X, ORIGIN_Y, PLAYER_SPEC, TEST_BODIES, TEST_GRID as GRID, grid, tileAt, withSeed } from './helpers';

const DT = 1 / 60;
const SIZES = { lane: 7.25, clearance: 2.2 };
const HOLE = { x: -60, y: 0, radius: 5.5, depth: 14 };

/** Rock wherever `rock` says of the middle of a tile, in the world's own units. */
const rockAt = (rock: (x: number, y: number) => boolean) =>
  grid((tx, ty) => rock(ORIGIN_X + (tx + 0.5) * TILE, ORIGIN_Y + (ty + 0.5) * TILE));
const OPEN = rockAt(() => false);
/** A corridor along the x axis, twelve units across: no room for two machines side by side. */
const CORRIDOR = rockAt((_, y) => Math.abs(y) > 6);
const navOf = (solid: Uint8Array) => new Nav(solid, GRID, [HOLE]);

const lengthOf = (road: Road) =>
  road.slice(1).reduce((n, p, k) => n + Math.hypot(p[0] - road[k][0], p[1] - road[k][1]), 0);
const going = (x: number, y: number, yaw = 0, speed = 0): Going => ({ x, y, yaw, speed });

describe('the road', () => {
  const open = navOf(OPEN);

  it('is the way to the hole with a load, round a corner of rock, eighteen or a step over', () => {
    // a wall between the machine and the hole, open only to the north
    const solid = rockAt((x, y) => x > -6 && x < 2 && y < 14);
    const nav = navOf(solid);
    const road = roadOf(going(10, 0, Math.PI, 8), 10, 0, nav)!;
    expect(road[0]).toEqual([10, 0]);
    expect(road.at(-1)![1], 'bent north, round the wall').toBeGreaterThan(6);
    for (const [x, y] of road) expect(solid[tileAt(x, y)]).toBe(0);
    expect(lengthOf(road)).toBeGreaterThanOrEqual(18);
    expect(lengthOf(road.slice(0, -1)), 'and no step more than it takes').toBeLessThan(18);
  });

  it('goes to the hole whichever way the machine faces, from a load of four', () => {
    const road = roadOf(going(0, 0, Math.PI / 2, 5), 4, 0, open)!;
    expect(road.at(-1)![0]).toBeLessThan(-10);
    expect(roadOf(going(0, 0, Math.PI / 2, 5), 3, 0, open)!.at(-1)).toEqual([expect.closeTo(0), expect.closeTo(10)]);
  });

  it('is two seconds of where it is going, without a load', () => {
    expect(roadOf(going(3, 4, 0, 8), 0, 0, open)).toEqual([
      [3, 4],
      [19, 4],
    ]);
  });

  it('runs behind a machine reversing, load or none', () => {
    for (const load of [0, 30])
      expect(roadOf(going(0, 0, 0, -5), load, 0, open)).toEqual([
        [0, 0],
        [-10, 0],
      ]);
  });

  it('is none for a slow machine without a load', () => {
    expect(roadOf(going(0, 0, 0, 0.9), 0, 0, open)).toBeNull();
    expect(roadOf(going(0, 0, 0, -0.9), 3, 0, open)).toBeNull();
  });

  it('is given up after two seconds standing still, load and all, and had again on moving', () => {
    const way = new RightOfWay();
    const stood = going(0, 0, Math.PI, 0);
    let road: Road | null = null;
    for (let f = 0; f < 114; f++) road = way.step(DT, stood, 10, open);
    expect(road, 'a load, stood with a moment').not.toBeNull();
    for (let f = 0; f < 12; f++) road = way.step(DT, stood, 10, open);
    expect(road, 'parked').toBeNull();
    expect(way.step(DT, going(0, 0, Math.PI, 3), 10, open), 'off again').not.toBeNull();
    for (let f = 0; f < 60; f++) road = way.step(DT, stood, 10, open);
    expect(road, 'and the count begun again').not.toBeNull();
  });
});

/** A drone's machine left to do nothing but what the road asks of it, for some seconds: where it ends. */
function clearing(solid: Uint8Array, road: Road, x: number, y: number, yaw: number, seconds = 3) {
  const nav = navOf(solid);
  const d = new Dozer(solid, GRID, 0.68, 1);
  Object.assign(d, { x, y, yaw });
  const player = going(road[0][0], road[0][1]);
  for (let f = 0; f < seconds * 60; f++) {
    const drive = offRoad(road, d, { throttle: 0, steer: 0 }, d.speed, player, nav, SIZES);
    d.update(DT, drive ?? { throttle: 0, steer: 0 }, BOT_SPEC);
  }
  return d;
}

describe('a drone and the road', () => {
  const road: Road = [
    [0, 0],
    [18, 0],
  ];
  const still: Drive = { throttle: 0, steer: 0 };
  const ask = (me: Going, solid = OPEN, want = still, pace = me.speed) =>
    offRoad(road, me, want, pace, going(0, 0), navOf(solid), SIZES);

  it('goes off to the nearer side', () => {
    for (const side of [-1, 1]) {
      const d = clearing(OPEN, road, 10, side * 1.5, 0);
      expect(d.y * side).toBeGreaterThanOrEqual(SIZES.lane);
    }
  });

  it('goes to the other side with rock at the nearer', () => {
    const d = clearing(
      rockAt((_, y) => y > 6),
      road,
      10,
      1.5,
      0,
    );
    expect(d.y).toBeLessThanOrEqual(-SIZES.lane);
  });

  it('goes on ahead of the player where there is room at neither side', () => {
    const d = clearing(CORRIDOR, road, 10, 0, 0, 2);
    expect(d.x).toBeGreaterThan(18);
  });

  it('stays put behind the player where there is no room at either side', () => {
    expect(ask(going(-4, 0), CORRIDOR)).toBeNull();
  });

  it('gets there tail first when that is the less turning', () => {
    expect(ask(going(10, 1.5, Math.PI / 2))!.throttle).toBeGreaterThan(0);
    expect(ask(going(10, 1.5, -Math.PI / 2))!.throttle).toBeLessThan(0);
  });

  it('waits short of a road it is about to cross, and only one it is nearing', () => {
    const crossing = going(10, 11, -Math.PI / 2, 6);
    expect(ask(crossing)).toEqual({ throttle: 0, steer: 0 });
    // setting off, it goes by the pace it is asking for
    const off = going(10, 9, -Math.PI / 2, 0);
    expect(ask(off, OPEN, { throttle: 1, steer: 0.5 }, 3.75)).toEqual({ throttle: 0, steer: 0.5 });
    expect(ask(going(10, 9, Math.PI / 2, 6))).toBeNull();
  });

  it('takes no notice of a road it is clear of, or a player a long way off', () => {
    expect(ask(going(10, 20, 0, 5))).toBeNull();
    const long: Road = [
      [0, 0],
      [80, 0],
    ];
    const far = (x: number) => offRoad(long, going(x, 1), still, 0, going(0, 0), navOf(OPEN), SIZES);
    expect(far(45)).not.toBeNull();
    expect(far(47)).toBeNull();
  });
});

/**
 * A drone set to work in a room or a corridor on a stack of coins, and once it has them on its blade, a loaded
 * machine driving down the same line at the hole, at full speed. What happened while it passed.
 */
function driveThrough(solid: Uint8Array) {
  return withSeed(4, () => {
    const world = makeWorld(TEST_BODIES, solid, GRID, [HOLE]);
    for (let k = 0; k < 8; k++) world.spawn(0, 8 + (k % 3) * 0.7, -1 + ((k / 3) | 0) * 0.7, 0.6);
    for (let f = 0; f < 60; f++) world.step(DT, () => {});
    const nav = navOf(solid);
    const bot = new Bot(solid, GRID, 1, 20, 0);
    bot.dozer.yaw = Math.PI;
    const player = new Dozer(solid, GRID);
    Object.assign(player, { x: 90, y: 0, yaw: Math.PI });
    const way = new RightOfWay();
    const choose = () => (bot.shuns(0) ? -1 : 0);
    const pushers: Pusher[] = [],
      own: Pusher[] = [];
    let t = 0;
    const frame = (throttle: number) => {
      t++;
      player.update(DT, { throttle, steer: 0 }, PLAYER_SPEC, 0);
      // ten coins' worth of road, which the machine is not slowed by: it is its speed that is being tried
      const road = way.step(DT, player, 10, nav);
      bot.update(DT, world, world.loads[1] ?? 0, nav, choose, { bots: [bot], player, road: throttle ? road : null });
      const met = touching(player, bot.dozer);
      separate(player, bot.dozer);
      bot.dozer.pushers(BOT_SPEC, pushers);
      player.pushers(PLAYER_SPEC, own);
      world.pushers = [...pushers, ...own];
      world.wakeNear(bot.x, bot.y, 8);
      world.step(DT, () => {});
      return met;
    };
    while (bot.state !== 'push' || !(world.loads[1] > 0)) {
      frame(0);
      if (t > 600) throw new Error(`never got to pushing: ${bot.state}`);
    }
    const coin = bot.coin;
    // brought up close behind, down the middle of the line the drone is pushing along
    Object.assign(player, { x: bot.x + 22, y: 0 });
    // how far round it has to turn to face the hole
    const off = () =>
      Math.abs(
        Math.atan2(
          Math.sin(Math.atan2(-bot.y, HOLE.x - bot.x) - bot.yaw),
          Math.cos(Math.atan2(-bot.y, HOLE.x - bot.x) - bot.yaw),
        ),
      );
    let met = 0,
      gaveWay = 0,
      passed = 0,
      // what it was about when it was last out of the way, and how far round from the hole it then faced
      after = { state: bot.state, coin: bot.coin },
      from = off();
    for (let f = 0; f < 60 * 4; f++) {
      if (frame(1)) met++;
      if (player.x < bot.x) passed++;
      // done with making way, and the machine gone by
      if (gaveWay && !bot.yielding && player.x < bot.x) break;
      if (!bot.yielding) continue;
      gaveWay++;
      after = { state: bot.state, coin: bot.coin };
      from = off();
    }
    // and the machine gone, a second more of the drone's own
    for (let f = 0; f < 60; f++) frame(0);
    return { met, gaveWay, passed, coin, after, turned: from - off(), on: bot.x, state: bot.state };
  });
}

describe('a loaded machine driven at a working drone', () => {
  it('never touches it in a room, and the drone keeps its coin and gets on with it', () => {
    const r = driveThrough(OPEN);
    expect(r.gaveWay).toBeGreaterThan(0);
    expect(r.passed, 'and drove past it').toBeGreaterThan(0);
    expect(r.met).toBe(0);
    expect(r.after).toEqual({ state: 'push', coin: r.coin });
    expect(r.state).toBe('push');
    expect(r.turned, 'turning for the hole again').toBeGreaterThan(0.25);
  });

  it('never touches it in a corridor, the drone keeping ahead', () => {
    const r = driveThrough(CORRIDOR);
    expect(r.gaveWay).toBeGreaterThan(0);
    expect(r.passed).toBe(0);
    expect(r.met).toBe(0);
    expect(r.after).toEqual({ state: 'push', coin: r.coin });
    expect(r.on, 'on its way to the hole still').toBeLessThan(-20);
  });
});

describe('a drone that waits', () => {
  it('says it is out of the way, and does not give its coin up for having waited', () => {
    const world = makeWorld(TEST_BODIES, OPEN, GRID, [HOLE]);
    const coin = world.spawn(0, 0, 20, 0.6);
    const nav = navOf(OPEN);
    const bot = new Bot(OPEN, GRID, 1, 10, -14);
    bot.dozer.yaw = Math.PI / 2;
    // a road lying across the drone's way to where it would set up behind its coin, and standing there
    const road: Road = [
      [30, 0],
      [-30, 0],
    ];
    const player = new Dozer(OPEN, GRID);
    Object.assign(player, { x: 30, y: 0, yaw: Math.PI });
    for (let f = 0; f < 60 * 8; f++)
      // a coin given up is not handed straight back, so that giving it up shows
      bot.update(DT, world, 0, nav, () => (bot.shuns(coin) ? -1 : coin), { bots: [bot], player, road });
    expect(Math.abs(bot.y), 'short of the road').toBeGreaterThanOrEqual(SIZES.lane - 0.5);
    expect(bot.y).toBeLessThan(0);
    expect(bot.yielding).toBe(true);
    expect(bot.state).toBe('approach');
    expect(bot.coin).toBe(coin);
  });
});

/** A drone on the road of a machine at the middle of an open floor, to be stepped with that road or without it. */
function onTheRoad() {
  const world = makeWorld(TEST_BODIES, OPEN, GRID, [HOLE]);
  const nav = navOf(OPEN);
  const bot = new Bot(OPEN, GRID, 1, 10, 1.5);
  bot.dozer.yaw = 0;
  const player = new Dozer(OPEN, GRID);
  Object.assign(player, { x: 0, y: 0 });
  const road: Road = [
    [0, 0],
    [30, 0],
  ];
  const step = (on: Road | null) => bot.update(DT, world, 0, nav, () => -1, { bots: [bot], player, road: on });
  return { bot, step, road };
}

describe('the signal that a drone is making way for the player', () => {
  it('rises within a tenth of a second, holds for half a second after, and fades over a quarter', () => {
    const { bot, step, road } = onTheRoad();
    expect(bot.signal).toBe(0);
    step(road);
    expect(bot.yielding).toBe(true);
    expect(bot.signal, 'rising, not jumping').toBeGreaterThan(0);
    expect(bot.signal).toBeLessThan(1);
    for (let f = 1; f < 6; f++) step(road);
    expect(bot.signal, 'full in a tenth of a second').toBe(1);
    // half a second is thirty frames
    for (let f = 0; f < 29; f++) step(null);
    expect(bot.yielding).toBe(false);
    expect(bot.signal, 'held').toBe(1);
    for (let f = 0; f < 3; f++) step(null);
    expect(bot.signal, 'fading').toBeLessThan(1);
    for (let f = 0; f < 10; f++) step(null);
    expect(bot.signal, 'not gone yet').toBeGreaterThan(0);
    for (let f = 0; f < 4; f++) step(null);
    expect(bot.signal, 'gone').toBe(0);
  });

  it('is never left a hair short of gone', () => {
    const { bot, step, road } = onTheRoad();
    for (let f = 0; f < 6; f++) step(road);
    for (let f = 0; f < 60; f++) {
      step(null);
      expect(bot.signal === 0 || bot.signal > 0.01, `${bot.signal} at frame ${f}`).toBe(true);
    }
  });

  it('is shown for half a second by a drone that made way for a single frame', () => {
    const { bot, step, road } = onTheRoad();
    step(road);
    for (let f = 0; f < 29; f++) step(null);
    expect(bot.signal).toBe(1);
  });

  it('stays dark for a drone making way for another drone', () => {
    const world = makeWorld(TEST_BODIES, OPEN, GRID, [HOLE]);
    const nav = navOf(OPEN);
    const loaded = new Bot(OPEN, GRID, 1, 10, 0),
      empty = new Bot(OPEN, GRID, 2, 0, 0);
    loaded.state = 'push';
    loaded.dozer.yaw = Math.PI;
    loaded.dozer.speed = 5;
    const player = new Dozer(OPEN, GRID);
    Object.assign(player, { x: 90, y: 40 });
    let gaveWay = 0;
    for (let f = 0; f < 30; f++) {
      empty.update(DT, world, 0, nav, () => -1, { bots: [loaded, empty], player, road: null });
      if (empty.yielding) gaveWay++;
      expect(empty.signal).toBe(0);
    }
    expect(gaveWay, 'it did make way').toBeGreaterThan(0);
  });

  it('stays dark for a drone working round a parked player', () => {
    const world = makeWorld(TEST_BODIES, OPEN, GRID, [HOLE]);
    const coin = world.spawn(0, -20, 0, 0.6);
    const nav = navOf(OPEN);
    const bot = new Bot(OPEN, GRID, 1, 16, 0.5);
    bot.dozer.yaw = Math.PI;
    const player = new Dozer(OPEN, GRID);
    Object.assign(player, { x: 0, y: 0 });
    const way = new RightOfWay();
    let near = Infinity,
      wide = 0;
    for (let f = 0; f < 60 * 8; f++) {
      const road = way.step(DT, player, 10, nav);
      bot.update(DT, world, 0, nav, () => coin, { bots: [bot], player, road });
      // the first two seconds are the machine's to be taken for parked in
      if (f < 130) Object.assign(bot.dozer, { x: 16, y: 0.5, yaw: Math.PI, speed: 0 });
      else {
        expect(road).toBeNull();
        near = Math.min(near, Math.hypot(bot.x, bot.y));
        wide = Math.max(wide, Math.abs(bot.y));
        expect(bot.signal).toBe(0);
      }
    }
    expect(near, 'it came by the machine').toBeLessThan(14);
    expect(wide, 'and went round it').toBeGreaterThan(4);
  });

  it('is never shown by the autopilot’s machine, which is the one whose road it is', () => {
    const world = makeWorld(TEST_BODIES, OPEN, GRID, [HOLE]);
    const nav = navOf(OPEN);
    const player = new Dozer(OPEN, GRID);
    Object.assign(player, { x: 10, y: 1.5 });
    const mind = new Bot(OPEN, GRID, 0, 0, 0, { dozer: player, spec: () => PLAYER_SPEC });
    const road: Road = [
      [0, 0],
      [30, 0],
    ];
    for (let f = 0; f < 30; f++) {
      mind.update(DT, world, 0, nav, () => -1, { bots: [], player, road });
      expect(mind.signal).toBe(0);
    }
  });
});
