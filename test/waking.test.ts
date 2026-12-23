/**
 * What a change to the cave wakes. Woken, a body is stepped for a while before it lies down again, so waking the whole
 * cave for a coat of paint is a stutter: only what the change could have moved is woken. And what it could have moved
 * has to be, or it hangs in the air where its pile, or the rock it leaned on, was. Every cave is in `test/slow/`.
 */
import { describe, expect, it } from 'vitest';
import { BLADE_AT, BLADE_HEIGHT, bladePieces } from '../src/dozer';
import { gameIn, specOf, withSeed } from './helpers';
import { leftHangingBy, rock, sleeping, wait, wakesWhatLeansOn, wokenBy } from './waking-helpers';

/** How far from the machine, or a belt's side, a body may be and still be woken by it: a heap's breadth, and no more. */
const FAR = 12;

describe('a purchase that moves nothing', () => {
  const game = withSeed(1, () => gameIn('hollow', { bank: 1e6 }));
  for (const id of ['engine', 'magnet', 'horn', 'flag', 'paint:red', 'body:spider', 'drone'])
    it(`wakes nothing: ${id}`, () => {
      wait(game, 2);
      expect(sleeping(game.world).length, 'a cave asleep').toBeGreaterThan(500);
      const woken = wokenBy(game.world, () => expect(game.economy.buy(id), 'bought').toBe(true));
      expect(woken).toHaveLength(0);
    });
});

describe('a blade or a scoop bought', () => {
  for (const id of ['blade', 'scoop'])
    it(`wakes only what is by the machine: ${id}`, () => {
      const game = withSeed(1, () => gameIn('hollow', { bank: 1e6 }));
      wait(game, 2);
      const { world, dozer } = game;
      const woken = wokenBy(world, () => expect(game.economy.buy(id), 'bought').toBe(true));
      expect(woken.filter((i) => Math.hypot(world.x[i] - dozer.x, world.y[i] - dozer.y) > FAR)).toHaveLength(0);
      expect(sleeping(world).length, 'the rest of the cave sleeps on').toBeGreaterThan(500);
    });
});

describe('a belt bought', () => {
  it('wakes what lies on it and beside it, and nothing across the cave', () => {
    const spec = specOf('south-gallery').belts[0];
    const { x0, y0, x1, y1 } = spec.spec;
    const game = withSeed(1, () => gameIn('south-gallery', { bank: 1e6 }));
    wait(game, 2);
    const { x, y } = game.world;
    const off = (i: number) => {
      const t = ((x[i] - x0) * (x1 - x0) + (y[i] - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2);
      const u = Math.max(0, Math.min(1, t));
      return Math.hypot(x[i] - x0 - u * (x1 - x0), y[i] - y0 - u * (y1 - y0)) - spec.spec.width / 2;
    };
    const on = sleeping(game.world).filter((i) => off(i) < 1);
    expect(on.length, 'something lies on it').toBeGreaterThan(0);
    const woken = wokenBy(game.world, () => expect(game.economy.buy(`belt:${spec.id}`)).toBe(true));
    expect(woken).toEqual(expect.arrayContaining(on));
    expect(woken.filter((i) => off(i) > FAR)).toHaveLength(0);
    expect(sleeping(game.world).length, 'the rest of the cave sleeps on').toBeGreaterThan(500);
  });
});

describe('the pile over a belt bought', () => {
  it('comes down with what the belt takes from under it, and none of it is left in the air', () => {
    const { id } = specOf('south-gallery').belts[0];
    expect(leftHangingBy('south-gallery', id, 3)).toBe(0);
  }, 20_000);
});

describe('rock that goes', () => {
  for (const gone of rock(specOf('south-gallery')))
    it(`wakes what lies against it, and nothing across the cave: ${gone.name}`, () =>
      wakesWhatLeansOn('south-gallery', gone));
});

describe('the machine refitted', () => {
  it('drops what was asleep on the top of the blade when the blade comes off', () => {
    const game = withSeed(1, () => gameIn('hollow', { bank: 1e6, blade: 3, scoop: 1, fitted: 'blade' }));
    const { world, dozer } = game;
    // out at the blade's end, past where the magnet keeps everything awake
    const end = bladePieces(game.economy.spec().bladeWidth).at(-1)!;
    const c = Math.cos(dozer.yaw),
      s = Math.sin(dozer.yaw);
    expect(end.x, 'the piece is the blade’s').toBeGreaterThanOrEqual(BLADE_AT);
    const coin = world.spawn(
      0,
      dozer.x + c * end.x - s * end.y,
      dozer.y + s * end.x + c * end.y,
      BLADE_HEIGHT + world.r[0] + 0.02,
    );
    wait(game, 3);
    expect(world.asleep[coin], 'asleep up there').toBe(1);
    expect(world.z[coin]).toBeGreaterThan(BLADE_HEIGHT);
    expect(game.economy.buy('fit:scoop')).toBe(true);
    wait(game, 2);
    expect(world.z[coin], 'on the floor').toBeLessThan(1);
  });
});
