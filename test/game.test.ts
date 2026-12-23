import { describe, expect, it } from 'vitest';
import { checkInvariants } from '../src/invariants';
import { BARREL_KIND, BRICK_KIND } from '../src/physics';
import { fuzz } from '../scripts/fuzzer';
import { gameIn, newGame, saveIn, specOf, withSeed } from './helpers';

const DT = 1 / 60;
const still = { throttle: 0, steer: 0 };

/** A new game on the first cave, and a note of every event it tells. */
function told(json: string | null = saveIn('hollow')) {
  const log: string[] = [];
  const events = new Proxy(
    {},
    {
      get:
        (_, name: string) =>
        (...args: unknown[]) =>
          log.push(`${name} ${args.filter((a) => typeof a === 'number' || typeof a === 'string').join(' ')}`.trim()),
    },
  );
  const game = newGame(json, events);
  return { game, told: log };
}

describe('the game', () => {
  it('starts in the hollow with its heaps and barrels, and nothing that must hold broken', () => {
    withSeed(1, () => {
      const { game } = told();
      expect(game.economy.save.cave).toBe('hollow');
      expect(game.world.live).toBeGreaterThan(1000);
      expect(game.stock.kinds[BARREL_KIND]).toBe(specOf('hollow').barrels.length);
      expect(checkInvariants(game)).toEqual([]);
    });
  });

  it('banks what goes down the hole, and tells of it', () => {
    withSeed(2, () => {
      const { game, told: log } = told();
      const coin = [...Array(game.world.count).keys()].find((i) => game.world.alive[i] && game.world.kind[i] === 0)!;
      game.world.x[coin] = 0;
      game.world.y[coin] = 0;
      game.world.z[coin] = 2;
      game.world.wake(coin);
      for (let f = 0; f < 120; f++) game.step(DT, still);
      expect(game.economy.bank).toBe(1);
      expect(log.some((t) => t.startsWith('banked'))).toBe(true);
    });
  });

  it('opens the way out when the cave is cleared, and tells of it', () => {
    withSeed(3, () => {
      const { game, told: log } = told();
      game.economy.open();
      expect(log.some((t) => t.startsWith('exitOpened'))).toBe(true);
      expect(game.economy.save.open).toBe(true);
      expect(checkInvariants(game)).toEqual([]);
    });
  });

  it('does not light a barrel of the cave behind in the next: each game has its own fuses', () => {
    withSeed(4, () => {
      const game = gameIn('hollow', { open: true });
      const barrel = [...Array(game.world.count).keys()].find(
        (i) => game.world.alive[i] && game.world.kind[i] === BARREL_KIND,
      )!;
      game.barrels.light(barrel, 30);
      expect(game.barrels.lit).toEqual([barrel]);
      const next = gameIn('south-gallery');
      expect(next.barrels.lit).toEqual([]);
      expect(checkInvariants(next)).toEqual([]);
    });
  });

  it('comes back from its save as it was left', () => {
    withSeed(5, () => {
      const { game } = told();
      game.economy.deposit(700);
      for (let f = 0; f < 60; f++) game.step(DT, { throttle: 1, steer: 0.3 });
      game.persist();
      const json = JSON.stringify(game.economy.save);
      const again = newGame(json);
      expect(again.economy.save.bank).toBe(game.economy.save.bank);
      expect(again.economy.save.cave).toBe(game.economy.save.cave);
      expect(again.stock.left).toEqual(game.stock.left);
      expect(again.stock.kinds[BARREL_KIND]).toBe(game.stock.kinds[BARREL_KIND]);
      expect(checkInvariants(again)).toEqual([]);
    });
  });

  it('finishes a fall saved half way down the hole: the brick and the barrel are gone, and the counts are right', () => {
    withSeed(5, () => {
      // what is saved where it lies: a brick, from the South Gallery's wall, and a barrel, put under the floor over
      // the hole, falling. A coin is saved by count and comes back on its heap.
      const game = gameIn('south-gallery');
      const { world, stock } = game;
      const hole = game.cave.holes[0];
      const barrel = [...Array(world.count).keys()].find((i) => world.alive[i] && world.kind[i] === BARREL_KIND)!;
      world.x[barrel] = hole.x;
      world.y[barrel] = hole.y;
      world.z[barrel] = -hole.depth / 2;
      world.wake(barrel);
      expect(stock.spawnBrick(1, hole.x + 1, hole.y, -hole.depth / 2)).toBeGreaterThanOrEqual(0);
      game.persist();
      const bricks = stock.kinds[BRICK_KIND];
      const barrels = stock.kinds[BARREL_KIND];
      const again = newGame(JSON.stringify(game.economy.save));
      expect(checkInvariants(again), 'the counts right as soon as it is built').toEqual([]);
      for (let f = 0; f < 60; f++) again.step(DT, still);
      expect(checkInvariants(again), 'and after the fall').toEqual([]);
      expect(again.stock.kinds[BRICK_KIND], 'the brick is only gone').toBe(bricks - 1);
      expect(again.stock.kinds[BARREL_KIND], 'and so is the barrel').toBe(barrels - 1);
    });
  });

  it('clears a road for a load carried in a raised scoop, and none once it is parked', () => {
    withSeed(6, () => {
      const game = gameIn('hollow', { scoop: 1 });
      const { dozer, stock } = game;
      // on open floor south of the hole, facing east, so that the way to the hole is not the way it faces
      Object.assign(dozer, { x: -20, y: -26, yaw: 0, speed: 0 });
      for (let k = 0; k < 6; k++) stock.spawn(0, -14.5 + (k % 3) * 0.6, -26.6 + (k % 2) * 0.6, 0.6);
      game.step(DT, still, { scoop: 'lift' });
      for (let f = 0; f < 40; f++) game.step(DT, still);
      expect(game.scoop.held.length, 'a load in the bucket').toBeGreaterThanOrEqual(4);
      expect(game.world.load, 'and none on the floor').toBeLessThan(4);
      const road = game.road!;
      expect(road[0]).toEqual([dozer.x, dozer.y]);
      expect(road.at(-1)![1], 'to the hole, north of it').toBeGreaterThan(-20);
      for (let f = 0; f < 150; f++) game.step(DT, still);
      expect(game.road, 'parked').toBeNull();
    });
  });

  it('has its drones leave alone the heap its own player is by, wherever the player has got to', () => {
    withSeed(7, () => {
      // two games, as a cave left and the next arrived in: each foreman is to mind its own game's player
      const games = [gameIn('hollow', { drones: 1 }), gameIn('hollow', { drones: 1 })];
      for (const [n, game] of games.entries()) {
        const { world, dozer } = game;
        world.alive.fill(0);
        const heaps = [-20, 20].map((x) =>
          Array.from({ length: 20 }, (_, k) => world.spawn(0, x + (k % 5) * 0.4, -26 + Math.floor(k / 5) * 0.4, 0.6)),
        );
        const bot = game.bots[0];
        Object.assign(bot.dozer, { x: -4, y: -28 });
        const picked = () => {
          const i = game['foreman'].choose(bot, (game.t += 1));
          return heaps.findIndex((h) => h.includes(i));
        };
        const other = games[1 - n].dozer;
        Object.assign(other, { x: 20, y: -26 });
        Object.assign(dozer, { x: 0, y: 30 });
        expect(picked(), 'the nearer, the player away').toBe(0);
        Object.assign(dozer, { x: -20, y: -26 });
        Object.assign(other, { x: 0, y: 30 });
        expect(picked(), 'the player by the nearer').toBe(1);
      }
    });
  });

  it('holds together played at random, a seed of the fuzzer, briefly (`npm run fuzz` does the many)', () => {
    for (const seed of [101]) {
      const result = fuzz(seed, 900);
      if (result.failure)
        expect.fail(`seed ${seed}: ${result.failure.problems.join('; ')}\n${result.failure.log.join('\n')}`);
    }
  });
});
