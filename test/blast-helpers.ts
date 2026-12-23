/** What the tests of barrels blown in their caves share. Tried on a cave or two in the quick tests, and on every cave in the slow ones. */
import type { Game } from '../src/game';
import { pileReach } from '../src/pile';
import { BARREL_KIND } from '../src/physics';
import { gameIn, specOf, withSeed } from './helpers';
import { from } from './room-helpers';
import { wait } from './waking-helpers';

/** The slot of the barrel standing nearest a point. */
export function barrelBy(game: Game, at: { x: number; y: number }): number {
  const { world } = game;
  let best = -1;
  const off = (i: number) => Math.hypot(world.x[i] - at.x, world.y[i] - at.y);
  for (let i = 0; i < world.count; i++)
    if (world.alive[i] && world.kind[i] === BARREL_KIND && (best < 0 || off(i) < off(best))) best = i;
  return best;
}

/** A game in a cave, its belts bought and running or none of them. */
const caveWith = (id: string, belts: boolean) => gameIn(id, belts ? { belts: specOf(id).belts.map((b) => b.id) } : {});

/**
 * Criterion 6: the barrel by heap `k` blown where it stands, and 6 s on, what share of that heap's pile is nearer a
 * hole along the floor, or nearer somewhere to be left, or banked.
 */
export function blowPile(id: string, k: number, belts: boolean, seed = 1) {
  return withSeed(seed, () => {
    const game = caveWith(id, belts);
    const heap = specOf(id).heaps[k];
    const { world, nav } = game;
    const mine = from(game, 0).filter(
      (i) => Math.hypot(world.x[i] - heap.x, world.y[i] - heap.y) < pileReach(heap.coins) + 4,
    );
    const fields = [nav.toHole, nav.dropField()];
    const was = mine.map((i) => fields.map((f) => nav.distance(f, world.x[i], world.y[i])));
    const drained = game.economy.save.drained;
    game.barrels.light(barrelBy(game, heap), 0.01);
    let worst = 0;
    for (let f = 0; f < 360; f++) {
      const start = performance.now();
      game.step(1 / 60, { throttle: 0, steer: 0 });
      worst = Math.max(worst, performance.now() - start);
    }
    // a slot that is free is one that went down, and nothing is spawned here to take it
    const nearer = mine.filter(
      (i, n) => !world.alive[i] || fields.some((f, j) => nav.distance(f, world.x[i], world.y[i]) < was[n][j]),
    ).length;
    return {
      game,
      coins: mine.length,
      share: nearer / mine.length,
      drained: game.economy.save.drained - drained,
      worst,
    };
  });
}

/** Every barrel of a cave blown at once: what share of its heaps' coins went down a drain, and the worst step in ms. */
export function blowAll(id: string, belts: boolean, seed = 1) {
  return withSeed(seed, () => {
    let drained = 0;
    const game = gameIn(id, belts ? { belts: specOf(id).belts.map((b) => b.id) } : {}, {
      drained: (kind) => void (kind === 0 && drained++),
    });
    const { world } = game;
    for (let i = 0; i < world.count; i++)
      if (world.alive[i] && world.kind[i] === BARREL_KIND) game.barrels.light(i, 0.01);
    let worst = 0;
    for (let f = 0; f < 360; f++) {
      const start = performance.now();
      game.step(1 / 60, { throttle: 0, steer: 0 });
      worst = Math.max(worst, performance.now() - start);
    }
    const heaps = specOf(id).heaps.reduce((n, h) => n + h.coins, 0);
    wait(game, 2);
    return { game, share: drained / heaps, worst };
  });
}
