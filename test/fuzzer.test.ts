/**
 * The fuzzer's own working parts that have to find something in the cave before they can do anything: where to stand
 * to blow a pile from behind, and which wall of a side room is left to bring down. Either could quietly find nothing, and
 * the monkey would go on reporting that no rule was broken.
 */
import { describe, expect, it } from 'vitest';
import { behindBarrels, fuzz, roomWallToBreak } from '../scripts/fuzzer';
import { BARREL_KIND } from '../src/physics';
import { gameIn, specOf, tileIn, withSeed } from './helpers';

const DT = 1 / 60;

describe('the fuzzer blows a pile from behind', () => {
  it('finds a place to drive at each of the Hollow’s barrels from, beyond it from its pile and out of the rock', () => {
    withSeed(1, () => {
      const game = gameIn('hollow');
      const places = behindBarrels(game);
      expect(places.length, 'the Hollow has a barrel behind each of its piles').toBe(3);
      for (const { barrel, heap, x, y, yaw } of places) {
        const { world } = game;
        expect(world.kind[barrel]).toBe(BARREL_KIND);
        const far = (px: number, py: number) => Math.hypot(px - heap.x, py - heap.y);
        expect(far(x, y), 'beyond the barrel').toBeGreaterThan(far(world.x[barrel], world.y[barrel]));
        expect(Math.cos(yaw - Math.atan2(world.y[barrel] - y, world.x[barrel] - x)), 'facing it').toBeCloseTo(1, 5);
        expect(world.solid[tileIn(game.cave, x, y)], 'out of the rock').toBe(0);
      }
    });
  });

  it('lights the barrel by driving from there into it, as a player does', () => {
    withSeed(1, () => {
      const game = gameIn('hollow');
      const [{ barrel, x, y, yaw }] = behindBarrels(game);
      Object.assign(game.dozer, { x, y, yaw, speed: 0 });
      for (let f = 0; f < 120 && !game.barrels.lit.length; f++) game.step(DT, { throttle: 1, steer: 0 });
      expect(game.barrels.lit).toEqual([barrel]);
    });
  });

  it('finds nothing where there is no pile left to blow', () => {
    withSeed(1, () => {
      const game = gameIn('hollow');
      for (let i = 0; i < game.world.count; i++)
        if (game.world.alive[i] && game.world.kind[i] !== BARREL_KIND) game.world.remove(i);
      expect(behindBarrels(game)).toEqual([]);
    });
  });
});

describe('the fuzzer brings down a side room’s walls', () => {
  it('takes the second once the first is down, and nothing once both are', () => {
    withSeed(1, () => {
      const game = gameIn('south-gallery');
      expect(specOf('south-gallery').walls).toHaveLength(2);
      for (const down of [0, 1]) {
        game.economy.save.walls = [down === 0, down === 1];
        expect(roomWallToBreak(game, () => 0.99)).toBe(1 - down);
        expect(roomWallToBreak(game, () => 0)).toBe(1 - down);
      }
      game.economy.save.walls = [false, false];
      expect([roomWallToBreak(game, () => 0), roomWallToBreak(game, () => 0.99)]).toEqual([0, 1]);
      game.economy.save.walls = [true, true];
      expect(roomWallToBreak(game, () => 0)).toBeUndefined();
    });
  });

  it('does both, and blows a pile from behind, in a short run of play', () => {
    // a seed that begins in the Deep, where both come up early
    const result = fuzz(6, 1500);
    expect(result.failure).toBeNull();
    expect(result.done['blow a pile from behind']).toBeGreaterThan(0);
    expect(result.done['a side room’s wall']).toBeGreaterThan(0);
  }, 20_000);
});
