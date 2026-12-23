/**
 * The belts through the piles, the side rooms with their coins banked against their walls, and the hidden chambers with
 * theirs just inside the door. One cave of each here; every cave in `slow/rooms.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { SECRET, stashCentre } from '../src/cave';
import { rowOf } from '../src/ledger';
import { pileReach } from '../src/pile';
import { stashBehind } from '../src/walls';
import { caveOf, gameIn, specOf, withSeed } from './helpers';
import {
  CHAMBERS,
  ROOMS,
  beltTakes,
  chamberDoor,
  chamberSpills,
  counted,
  countsOf,
  expectSettled,
  from,
  inRock,
  past,
  reload,
  roomWalls,
  stashSource,
  wallDoor,
  wallSpills,
} from './room-helpers';
import { wait } from './waking-helpers';

/** How far in from a wall's middle counts as against it. */
const BAND = 7;

describe('a belt (criterion 5)', () => {
  it('banks at least half of the pile it runs through', () => {
    expect(beltTakes('warrens', 'warrens-belt')).toBeGreaterThanOrEqual(0.5);
  });
});

describe('the walls of a side room', () => {
  it.each(ROOMS)('%s has both of its passage’s walls, and no other', (id) => {
    const cave = caveOf(id);
    const mine = cave.spec.walls.map((_, w) => w).filter((w) => stashBehind(cave, w) === cave.spec.stashes[0]);
    expect(mine).toEqual(roomWalls(id));
    expect(mine).toHaveLength(2);
  });
});

describe('a side room’s coins', () => {
  it.each(ROOMS)('%s: all of them, half against each wall and inside it', (id) => {
    const game = withSeed(1, () => gameIn(id));
    const source = stashSource(game);
    expect(counted(game, source)).toEqual(countsOf(specOf(id).stashes[0].loot));
    const coins = from(game, source);
    for (const w of roomWalls(id)) {
      const door = wallDoor(id, w);
      const depth = coins.map((i) => -past(door, game.world.x[i], game.world.y[i]));
      expect(Math.min(...depth), `inside wall ${w}`).toBeGreaterThan(door.edge);
      expect(depth.filter((d) => d < BAND).length / coins.length, `against wall ${w}`).toBeGreaterThan(0.2);
    }
  });

  it('stay in the room while its walls stand', () => {
    const game = withSeed(2, () => gameIn('south-gallery'));
    withSeed(2, () => wait(game, 5));
    const coins = from(game, stashSource(game));
    expect(coins).toHaveLength(800);
    for (const w of roomWalls('south-gallery')) {
      const door = wallDoor('south-gallery', w);
      expect(coins.filter((i) => past(door, game.world.x[i], game.world.y[i]) > 0)).toEqual([]);
    }
  });

  it('come back against the wall that still stands, what is left of them, with the other’s rubble in its doorway', () => {
    withSeed(3, () => {
      for (const down of roomWalls('south-gallery')) {
        const [up] = roomWalls('south-gallery').filter((w) => w !== down);
        const first = gameIn('south-gallery');
        first.economy.hitWall(down, 1e9);
        const source = stashSource(first);
        const left = first.stock.left.map((l) => [...l]);
        left[source] = [501, 7, 5, 0, 0, 1];
        const game = reload(first, { left });
        expect(counted(game, source)).toEqual([501, 7, 5, 0, 0, 1]);
        const coins = from(game, source);
        const depth = (w: number, i: number) => -past(wallDoor('south-gallery', w), game.world.x[i], game.world.y[i]);
        expect(coins.filter((i) => depth(up, i) < BAND).length / coins.length, 'against the wall up').toBeGreaterThan(
          0.5,
        );
        expect(
          coins.filter((i) => depth(up, i) <= 2),
          'through the wall up',
        ).toEqual([]);
        expect(
          coins.filter((i) => depth(down, i) <= 0),
          'out of the doorway',
        ).toEqual([]);
        expect(coins.filter((i) => inRock(game, i))).toEqual([]);
      }
    });
  });

  it('come back in one pile in the middle with both walls down', () => {
    withSeed(4, () => {
      const first = gameIn('south-gallery');
      for (const w of roomWalls('south-gallery')) first.economy.hitWall(w, 1e9);
      const source = stashSource(first);
      const left = first.stock.left.map((l) => [...l]);
      left[source] = [800, 20, 12, 0, 0, 2];
      const game = reload(first, { left });
      expect(counted(game, source)).toEqual([800, 20, 12, 0, 0, 2]);
      const [mx, my] = stashCentre(game.cave, 0);
      const off = from(game, source).map((i) => Math.hypot(game.world.x[i] - mx, game.world.y[i] - my));
      expect(off.filter((d) => d < pileReach(800) + 3).length / off.length).toBeGreaterThan(0.95);
    });
  });

  it('are found, the room, once either wall is down', () => {
    for (const w of roomWalls('south-gallery')) {
      const game = withSeed(5, () => gameIn('south-gallery'));
      expect(rowOf(game).finds.sideRoom).toBe('left');
      withSeed(5, () => game.economy.hitWall(w, 1e9));
      expect(rowOf(game).finds).toMatchObject({ sideRoom: 'found', wall: 'left' });
    }
  });
});

describe('a wall that comes down (criterion 7)', () => {
  it.each(roomWalls('south-gallery'))('lets a tenth of the room out past the dozer: South Cellar, wall %i', (w) => {
    const { game, share } = wallSpills('south-gallery', w);
    expect(share).toBeGreaterThanOrEqual(0.1);
    expectSettled(game, `wall ${w}`);
  });
});

describe('a hidden chamber’s coins', () => {
  it.each(CHAMBERS)('%s: all of them, on its own floor, just inside the door', (id) => {
    const game = withSeed(6, () => gameIn(id));
    withSeed(6, () => game.economy.reveal(0));
    const source = game.economy.sources.chamber(0);
    expect(counted(game, source)).toEqual(countsOf(specOf(id).secrets[0].loot));
    const { world, cave } = game;
    const coins = from(game, source);
    expect(coins.filter((i) => cave.cells[game.nav.tileOf(world.x[i], world.y[i])] !== SECRET)).toEqual([]);
    const door = chamberDoor(id, 0);
    const depth = coins.reduce((n, i) => n - past(door, world.x[i], world.y[i]), 0) / coins.length;
    expect(depth).toBeGreaterThan(0);
    expect(depth).toBeLessThan(9);
  });

  it('spill a tenth of themselves out past the dozer when it opens', () => {
    const { game, share } = chamberSpills('south-gallery');
    expect(share).toBeGreaterThanOrEqual(0.1);
    expectSettled(game, 'the chamber');
  });
});
