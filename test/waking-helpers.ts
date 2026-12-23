/**
 * What the tests of waking share: what is asleep, what a change woke, and which coins are left hanging. The physics
 * never wakes a body for having lost what it lay on, so whatever the game takes away from under one, it has to wake.
 * Tried on a cave or two in the quick tests, and on every cave in the slow ones.
 */
import { expect } from 'vitest';
import { BRICK, EXIT, SECRET, TILE, tileCentre, type CaveSpec } from '../src/cave';
import type { Game } from '../src/game';
import { KIND_RADIUS, type World } from '../src/physics';
import { RUN, gameIn, withSeed } from './helpers';

const still = { throttle: 0, steer: 0 };

/** Plays `seconds` with nobody at the controls. */
export function wait(game: Game, seconds: number) {
  for (let f = 0; f < seconds * 60; f++) game.step(1 / 60, still);
}

/** The slots of what is asleep. */
export function sleeping(world: World): number[] {
  const out: number[] = [];
  for (let i = 0; i < world.count; i++) if (world.alive[i] && world.asleep[i]) out.push(i);
  return out;
}

/** The slots of what was asleep before `act` and is awake after it. */
export function wokenBy(world: World, act: () => void): number[] {
  const before = sleeping(world);
  act();
  return before.filter((i) => world.alive[i] && !world.asleep[i]);
}

/** The slots of what sleeps in the air: off the floor, with nothing lower than it in reach of holding it up. */
export function hanging(world: World): number[] {
  const { x, y, z, r } = world;
  return sleeping(world).filter((i) => {
    if (world.carried[i] || z[i] <= r[i] + 0.15) return false;
    for (let j = 0; j < world.count; j++) {
      if (j === i || !world.alive[j] || z[j] >= z[i]) continue;
      if (Math.hypot(x[j] - x[i], y[j] - y[i], z[j] - z[i]) < r[i] + r[j] + 0.1) return false;
    }
    return true;
  });
}

/** Rock of a cave that goes: what it is, the cell its tiles are marked with, and how it is brought down. */
interface Rock {
  name: string;
  cell: number;
  act: (game: Game) => void;
}

/** The rock of a cave that goes: each wall and chamber of it, and its way out if it has one. */
export function rock(spec: CaveSpec): Rock[] {
  return [
    ...spec.walls.map((_, k) => ({
      name: `wall ${k}`,
      cell: BRICK + k,
      act: (g: Game) => void g.economy.hitWall(k, 1e9),
    })),
    ...spec.secrets.map((_, k) => ({ name: `chamber ${k}`, cell: SECRET + k, act: (g: Game) => g.economy.reveal(k) })),
    ...(spec === RUN.at(-1) ? [] : [{ name: 'the way out', cell: EXIT, act: (g: Game) => g.economy.open() }]),
  ];
}

/**
 * A belt bought in a cave at rest, from a seed, and played on until what it moved has lain down again: how many
 * coins hang that did not before. Settling leaves one or so of a cave's thousands a hair over its pile, so it is
 * what is new that is counted.
 */
export function leftHangingBy(cave: string, belt: string, seed: number): number {
  return withSeed(seed, () => {
    const game = gameIn(cave, { bank: 1e6 });
    wait(game, 2);
    const before = new Set(hanging(game.world));
    expect(game.economy.buy(`belt:${belt}`), 'bought').toBe(true);
    wait(game, 8);
    return hanging(game.world).filter((i) => !before.has(i)).length;
  });
}

/**
 * Rock gone from a cave at rest wakes the coins put down against it, and nothing further than a tile and a bit off: but
 * for a wall, whose going shoves what is banked behind it, as far in as that shove reaches.
 */
export function wakesWhatLeansOn(cave: string, { cell, act }: Rock) {
  const game = withSeed(1, () => gameIn(cave));
  const { world } = game;
  const { grid, cells } = game.cave;
  const gone = [...cells.keys()].filter((t) => cells[t] === cell);
  expect(gone.length, 'some rock goes').toBeGreaterThan(0);
  const middle = (t: number) => tileCentre(grid, t % grid.cols, (t / grid.cols) | 0);
  const at = TILE / 2 + KIND_RADIUS[0] + 0.03;
  const against: number[] = [];
  for (const t of gone)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      if (world.solid[t + dx + dy * grid.cols]) continue;
      const [cx, cy] = middle(t);
      against.push(world.spawn(0, cx + dx * at, cy + dy * at, 0.45));
    }
  wait(game, 3);
  const asleep = against.filter((i) => world.asleep[i]);
  expect(asleep.length, 'coins asleep against its face').toBeGreaterThan(0);
  const woken = wokenBy(world, () => act(game));
  expect(
    gone.every((t) => !world.solid[t]),
    'the rock has gone',
  ).toBe(true);
  expect(woken).toEqual(expect.arrayContaining(asleep));
  const off = (i: number) =>
    Math.min(
      ...gone.map((t) => {
        const [cx, cy] = middle(t);
        return Math.hypot(world.x[i] - cx, world.y[i] - cy);
      }),
    );
  const reach = cell >= BRICK && cell < EXIT ? 16 : 8;
  expect(woken.filter((i) => off(i) > reach)).toHaveLength(0);
  expect(sleeping(world).length, 'the rest of the cave sleeps on').toBeGreaterThan(500);
}
