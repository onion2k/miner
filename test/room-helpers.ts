/**
 * What the tests of belts, side rooms and hidden chambers share: where each door is and which way is out of it, worked
 * out here from the spec and the carved cells and not asked of the game, and what is played through them. Tried on a
 * cave or two in the quick tests, and on every cave in the slow ones.
 */
import { expect } from 'vitest';
import { SECRET, TILE, chamberCentre, stashCentre, tileCentre } from '../src/cave';
import { Economy, memoryStore, type Save } from '../src/economy';
import { Game } from '../src/game';
import { pileReach } from '../src/pile';
import { RUN, caveOf, gameIn, specOf, withSeed } from './helpers';
import { hanging, wait } from './waking-helpers';

export const ROOMS = RUN.filter((c) => c.stashes.length).map((c) => c.id);
export const CHAMBERS = RUN.filter((c) => c.secrets.length).map((c) => c.id);
export const BELTS = RUN.flatMap((c) => c.belts.map((b): [string, string] => [c.id, b.id]));

/** A doorway: its middle, and the way out of it. `edge` is how far past the middle is out of it altogether. */
export interface Door {
  x: number;
  y: number;
  ux: number;
  uy: number;
  edge: number;
}

/** The walls of a cave's side room, by their places in its list: those across its passage. */
export function roomWalls(id: string): number[] {
  const { walls, stashes } = specOf(id);
  const [cx0, cy0, cx1, cy1] = stashes[0].corridor!;
  return walls
    .map((_, w) => w)
    .filter((w) => {
      const [x0, y0, x1, y1] = walls[w].tiles;
      return x0 >= cx0 && x1 <= cx1 && y0 >= cy0 && y1 <= cy1;
    });
}

export function wallDoor(id: string, w: number): Door {
  const cave = caveOf(id);
  const [x0, y0, x1, y1] = cave.spec.walls[w].tiles;
  const [x, y] = tileCentre(cave.grid, (x0 + x1) / 2, (y0 + y1) / 2);
  const [mx, my] = stashCentre(cave, 0);
  const alongX = x1 - x0 >= y1 - y0;
  return { x, y, ux: alongX ? 0 : Math.sign(x - mx), uy: alongX ? Math.sign(y - my) : 0, edge: TILE / 2 };
}

/** The outer face of the rock that breaks into a chamber. */
export function chamberDoor(id: string, k: number): Door {
  const cave = caveOf(id);
  const { grid, cells } = cave;
  const [x0, y0, x1, y1] = cave.spec.secrets[k].wall;
  const [cx, cy] = chamberCentre(cave, k);
  const tiles: [number, number][] = [];
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++)
      if (cells[ty * grid.cols + tx] === SECRET + k) tiles.push(tileCentre(grid, tx, ty));
  const [mx, my] = tileCentre(grid, (x0 + x1) / 2, (y0 + y1) / 2);
  const alongX = Math.abs(mx - cx) > Math.abs(my - cy);
  const ux = alongX ? Math.sign(mx - cx) : 0,
    uy = alongX ? 0 : Math.sign(my - cy);
  const far = Math.max(...tiles.map(([x, y]) => x * ux + y * uy));
  const face = tiles.filter(([x, y]) => x * ux + y * uy === far);
  const x = face.reduce((n, p) => n + p[0], 0) / face.length + (ux * TILE) / 2,
    y = face.reduce((n, p) => n + p[1], 0) / face.length + (uy * TILE) / 2;
  return { x, y, ux, uy, edge: 0 };
}

/** How far out of a door a point is: more than nought is past its middle, the way out. */
export const past = (door: Door, x: number, y: number) => (x - door.x) * door.ux + (y - door.y) * door.uy;

/** The slots of what came from a source, of the kinds asked: the coins, unless said. */
export function from(game: Game, source: number, kinds: readonly number[] = [0]): number[] {
  const out: number[] = [];
  for (let i = 0; i < game.world.count; i++)
    if (game.world.alive[i] && game.stock.origin[i] === source && kinds.includes(game.world.kind[i])) out.push(i);
  return out;
}

export const stashSource = (game: Game) => game.economy.sources.stash(0);

/** A loot's count of each kind. */
export function countsOf(loot: { coins: number; gems: readonly (readonly [number, number])[] }) {
  const out = [loot.coins, 0, 0, 0, 0, 0];
  for (const [k, n] of loot.gems) out[k] += n;
  return out;
}

export function counted(game: Game, source: number) {
  return [0, 1, 2, 3, 4, 5].map((k) => from(game, source, [k]).length);
}

/** The dozer where ramming a door leaves it: just outside it, facing it. */
export function parkAt(game: Game, door: Door, off = 6.5) {
  Object.assign(game.dozer, {
    x: door.x + door.ux * off,
    y: door.y + door.uy * off,
    yaw: Math.atan2(-door.uy, -door.ux),
    speed: 0,
  });
}

/** The same game begun again from what is in its save. */
export function reload(game: Game, patch: Partial<Save> = {}): Game {
  game.persist();
  const save = JSON.stringify({ ...game.economy.save, ...patch });
  return new Game(new Economy(memoryStore(save), RUN), game.cave);
}

export const inRock = (game: Game, i: number) => {
  const t = game.nav.tileOf(game.world.x[i], game.world.y[i]);
  return t < 0 || game.world.solid[t] === 1;
};

/** Criterion 5: the share of the pile a belt runs through that it has banked a minute after being bought. */
export function beltTakes(id: string, belt: string, seed = 1) {
  return withSeed(seed, () => {
    const game = gameIn(id, { bank: 1_000_000 });
    const offer = specOf(id).belts.find((b) => b.id === belt)!;
    const { world } = game;
    const heap = [...specOf(id).heaps].sort(
      (p, q) =>
        Math.hypot(p.x - offer.spec.x0, p.y - offer.spec.y0) - Math.hypot(q.x - offer.spec.x0, q.y - offer.spec.y0),
    )[0];
    const mine = from(game, 0).filter(
      (i) => Math.hypot(world.x[i] - heap.x, world.y[i] - heap.y) < pileReach(heap.coins) + 3,
    );
    expect(mine.length, `${belt} has its pile`).toBeGreaterThan(heap.coins * 0.9);
    expect(game.economy.buy(`belt:${belt}`), `${belt} bought`).toBe(true);
    wait(game, 60);
    const gone = mine.filter((i) => !world.alive[i]).length - game.economy.save.drained;
    return gone / mine.length;
  });
}

/** Criterion 7: what share of a room's coins is out of a wall 5 s after it falls, with the dozer in the doorway. */
export function wallSpills(id: string, w: number, seed = 1) {
  return withSeed(seed, () => {
    const game = gameIn(id);
    const door = wallDoor(id, w);
    const mine = from(game, stashSource(game));
    parkAt(game, door);
    game.economy.hitWall(w, 1e9);
    wait(game, 5);
    const { world } = game;
    const out = mine.filter((i) => world.alive[i] && past(door, world.x[i], world.y[i]) > door.edge).length;
    return { game, share: out / mine.length };
  });
}

/** The same for the rock in front of a hidden chamber. */
export function chamberSpills(id: string, seed = 1) {
  return withSeed(seed, () => {
    const game = gameIn(id);
    const door = chamberDoor(id, 0);
    parkAt(game, door);
    game.economy.reveal(0);
    const mine = from(game, game.economy.sources.chamber(0));
    wait(game, 5);
    const { world } = game;
    const out = mine.filter((i) => world.alive[i] && past(door, world.x[i], world.y[i]) > door.edge).length;
    return { game, share: out / mine.length };
  });
}

/**
 * Nothing is left in the rock, and nothing asleep in the air. What a doorway throws at the dozer may come to rest on
 * its roof, where the machine holds it and no body does, so what is up on the machine is not counted as hanging.
 */
export function expectSettled(game: Game, what: string) {
  const { world, dozer } = game;
  const bad: number[] = [];
  for (let i = 0; i < world.count; i++) if (world.alive[i] && inRock(game, i)) bad.push(i);
  expect(bad.length, `${what}: left in rock`).toBe(0);
  const loose = hanging(world).filter(
    (i) => world.z[i] < 2 || Math.hypot(world.x[i] - dozer.x, world.y[i] - dozer.y) > 7,
  );
  expect(loose.length, `${what}: hanging`).toBe(0);
}
