/**
 * Barrels blown in their caves: the pile beside one is thrown on its way. One cave or two here; every pile of every
 * cave in `slow/blasts.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { barrelBy, blowAll, blowPile } from './blast-helpers';
import { gameIn, specOf, withSeed } from './helpers';
import { expectSettled } from './room-helpers';

const still = { throttle: 0, steer: 0 };

/** The way a coin set down beside the barrel by a heap is thrown, in degrees off the way `field` would have it go. */
function thrownOff(id: string, k: number, field: 'toHole' | 'drop'): number {
  return withSeed(1, () => {
    const game = gameIn(id, { belts: specOf(id).belts.map((b) => b.id) });
    const { world, nav } = game;
    const b = barrelBy(game, specOf(id).heaps[k]);
    const x = world.x[b],
      y = world.y[b];
    const coin = world.spawn(0, x, y, world.z[b] + 3);
    game.barrels.light(b, 0.001);
    game.step(1 / 60, still);
    const aim = nav.ahead(field === 'toHole' ? nav.toHole : nav.dropField(), x, y, 1, 8)!;
    const turn = Math.atan2(world.vy[coin], world.vx[coin]) - Math.atan2(aim[1] - y, aim[0] - x);
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * (180 / Math.PI);
  });
}

describe('a barrel blown in a cave', () => {
  it('throws by the way to the hole, whatever belt has been bought', () => {
    // the North Vault's belt is well off to one side of the way to the hole from the barrel behind its pile
    expect(thrownOff('north-vault', 1, 'drop')).toBeGreaterThan(45);
    expect(thrownOff('north-vault', 1, 'toHole')).toBeLessThan(10);
  });

  it.each([false, true])(
    'takes the pile beside it on its way, belts bought %s (criterion 6)',
    (belts) => {
      const { game, share } = blowPile('south-gallery', 0, belts);
      expect(share).toBeGreaterThanOrEqual(0.8);
      expectSettled(game, 'the blast');
    },
    20_000,
  );

  it('loses next to nothing down a drain with every barrel of the cave blown', () => {
    expect(blowAll('east-gallery', false).share).toBeLessThan(0.02);
  });
});
