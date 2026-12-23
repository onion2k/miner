/**
 * The doors of what lies behind them, side rooms and hidden chambers: where each is and which way is out of it, where
 * a room's loot is laid so that it comes out, and the shove that lets it out when the door goes.
 *
 * Laid flat over a room's floor, or in a heap in the middle of it, hardly any of the loot came out when a wall fell,
 * and next to none with the dozer in the doorway, which is where it is at that moment. So a room's loot is banked
 * against the walls still standing, and what is by a door when it goes is given one shove outward.
 *
 * It is handed the cave and the world it works on, and knows nothing of the game.
 */
import { SECRET, TILE, chamberCentre, stashCentre, tileCentre, wallAlongX, type Cave } from './cave';
import { BRICK_KIND } from './physics';
import { stashBehind } from './walls';

/** A doorway: its middle, and the way out of it, a unit along x or y. */
export interface Door {
  x: number;
  y: number;
  ux: number;
  uy: number;
}

/** How far in from a wall's middle, toward the room's, the pile banked against it has its own. */
const BANKED = 3;
/** How far in from a chamber's door its pile has its middle: near enough to spill, with room to turn behind it. */
const IN_DOOR = 5;

/** The walls in front of a side room, by their places in the cave's list. */
export function roomWalls(cave: Cave, k: number): number[] {
  const room = cave.spec.stashes[k];
  return cave.spec.walls.map((_, w) => w).filter((w) => stashBehind(cave, w) === room);
}

/** A wall as a door of the room behind it: its middle, and across it away from the room. */
export function wallDoor(cave: Cave, w: number, k: number): Door {
  const [x0, y0, x1, y1] = cave.spec.walls[w].tiles;
  const [x, y] = tileCentre(cave.grid, (x0 + x1) / 2, (y0 + y1) / 2);
  const [mx, my] = stashCentre(cave, k);
  const alongX = wallAlongX(cave.spec, w);
  return { x, y, ux: alongX ? 0 : Math.sign(x - mx) || 1, uy: alongX ? Math.sign(y - my) || 1 : 0 };
}

/** The outer face of the rock that breaks into a hidden chamber: the far side of it from the chamber. */
export function chamberDoor(cave: Cave, k: number): Door {
  const { cells, grid } = cave;
  const [x0, y0, x1, y1] = cave.spec.secrets[k].wall;
  const [cx, cy] = chamberCentre(cave, k);
  const [mx, my] = tileCentre(grid, (x0 + x1) / 2, (y0 + y1) / 2);
  const alongX = Math.abs(mx - cx) > Math.abs(my - cy);
  const ux = alongX ? Math.sign(mx - cx) : 0,
    uy = alongX ? 0 : Math.sign(my - cy);
  // the rect may run on into floor that was open already, so the face is the furthest of the tiles that were rock
  let far = -Infinity,
    face: [number, number][] = [];
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (cells[ty * grid.cols + tx] !== SECRET + k) continue;
      const [x, y] = tileCentre(grid, tx, ty);
      const out = x * ux + y * uy;
      if (out > far) [far, face] = [out, []];
      if (out === far) face.push([x, y]);
    }
  }
  const mean = (i: 0 | 1) => face.reduce((n, p) => n + p[i], 0) / face.length;
  return { x: mean(0) + (ux * TILE) / 2, y: mean(1) + (uy * TILE) / 2, ux, uy };
}

/** Where a chamber's loot is piled: just inside its door. */
export function chamberPile(cave: Cave, k: number): { x: number; y: number } {
  const door = chamberDoor(cave, k);
  return { x: door.x - door.ux * IN_DOOR, y: door.y - door.uy * IN_DOOR };
}

/** Whether a point is on the floor a chamber is broken open to: its own, or the doorway that was rock. */
export function inChamber(cave: Cave, k: number): (x: number, y: number) => boolean {
  const { cells, grid } = cave;
  return (x, y) =>
    cells[Math.floor((y - grid.originY) / TILE) * grid.cols + Math.floor((x - grid.originX) / TILE)] === SECRET + k;
}

/**
 * Where a room's loot is piled: a share just inside each wall still standing, `down` saying which are not, or all of it
 * in the middle once none stands.
 */
export function roomPiles(cave: Cave, k: number, down: readonly boolean[]): { x: number; y: number }[] {
  const at = roomWalls(cave, k)
    .filter((w) => !down[w])
    .map((w) => wallDoor(cave, w, k))
    .map((d) => ({ x: d.x - d.ux * BANKED, y: d.y - d.uy * BANKED }));
  const [x, y] = stashCentre(cave, k);
  return at.length ? at : [{ x, y }];
}

/** The shove a door gives what is by it as it goes: out and up at the door itself. */
const SHOVE_OUT = 40,
  SHOVE_UP = 8;
/** How far out of a door and into it is shoved, and how far to either side of its middle. */
const OUTSIDE = 3,
  INSIDE = 12,
  ASIDE = 10;
/** How far in from the door the shove would fall to nothing. */
const FADE = 16;

/** What a shove is given to work on: the world's own arrays. */
export interface Shoved {
  readonly count: number;
  readonly alive: ArrayLike<number>;
  readonly carried: ArrayLike<number>;
  readonly kind: ArrayLike<number>;
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  hit(i: number, vx: number, vy: number, vz: number): void;
}

/** Every coin, gem and brick by a door that has just gone, shoved out of it, the nearer the door the harder. */
export function spill(world: Shoved, door: Door) {
  for (let i = 0; i < world.count; i++) {
    if (!world.alive[i] || world.carried[i] || world.kind[i] > BRICK_KIND) continue;
    const dx = world.x[i] - door.x,
      dy = world.y[i] - door.y;
    const inside = -(dx * door.ux + dy * door.uy),
      aside = Math.abs(dx * door.uy - dy * door.ux);
    if (inside < -OUTSIDE || inside > INSIDE || aside > ASIDE) continue;
    const near = 1 - Math.max(0, inside) / FADE;
    world.hit(i, door.ux * SHOVE_OUT * near, door.uy * SHOVE_OUT * near, SHOVE_UP * near);
  }
}
