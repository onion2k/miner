/**
 * No cave has rock in it that catches the machine: a prong off a wall, or a loose rock in the way, too thin to be seen
 * for a wall. The machine slides along rock it meets at a slant and is stopped dead by what it meets square on, which is
 * fair of a wall and maddening of a spike a yard wide in the middle of the floor, under the blade where it cannot be seen.
 */
import { describe, expect, it } from 'vitest';
import { BRICK, EXIT, OPEN, ROCK, TILE, carveShapes, gridOf, withoutSpikes, type Cave, type Shape } from '../src/cave';
import { BODY_RADIUS, Dozer } from '../src/dozer';
import { IDS, PLAYER_SPEC, caveOf } from './helpers';

/** Whether the rock at a tile is part of a piece at least three tiles each way, all of it something other than floor. */
function stout(cells: Uint8Array, cols: number, rows: number, tx: number, ty: number): boolean {
  const solid = (x: number, y: number) => x < 0 || y < 0 || x >= cols || y >= rows || cells[y * cols + x] !== OPEN;
  for (let oy = -2; oy <= 0; oy++)
    for (let ox = -2; ox <= 0; ox++) {
      let all = true;
      for (let k = 0; k < 9; k++) all &&= solid(tx + ox + (k % 3), ty + oy + Math.floor(k / 3));
      if (all) return true;
    }
  return false;
}

/** The tiles of rock a cave's plan puts there by name: its pillars, and the rows of rock down the West Gallery. */
const pillars = (cave: Cave) => cave.spec.shapes.flatMap((s) => (s.kind === 'rect' && s.rock ? [s.tiles] : []));
const within = (x: number, y: number, [x0, y0, x1, y1]: readonly number[], by = 0) =>
  x >= x0 - by && x <= x1 + by && y >= y0 - by && y <= y1 + by;

describe('the rock of a cave', () => {
  it.each(IDS)(
    'has no spikes in %s: it is three tiles thick, or a pillar, or what a brick wall stands between',
    (id) => {
      const cave = caveOf(id);
      const { cols, rows, originX, originY } = cave.grid;
      const spikes: string[] = [];
      for (let ty = 0; ty < rows; ty++)
        for (let tx = 0; tx < cols; tx++) {
          if (cave.cells[ty * cols + tx] !== ROCK || stout(cave.cells, cols, rows, tx, ty)) continue;
          if (pillars(cave).some((p) => within(tx, ty, p))) continue;
          if (cave.spec.walls.some((w) => within(tx, ty, w.tiles, 2))) continue;
          spikes.push(`${originX + (tx + 0.5) * TILE},${originY + (ty + 0.5) * TILE}`);
        }
      expect(spikes).toEqual([]);
    },
  );

  it.each(IDS)('has no pillar in %s less than two tiles each way, which would be a spike by another name', (id) => {
    for (const [x0, y0, x1, y1] of pillars(caveOf(id))) {
      expect(x1 - x0 + 1).toBeGreaterThanOrEqual(2);
      expect(y1 - y0 + 1).toBeGreaterThanOrEqual(2);
    }
  });

  it.each(IDS)(
    'has no gap in %s with room for the machine on both sides of it and none in it, to drive into and stay',
    (id) => {
      const { cells, grid } = caveOf(id);
      const { cols, rows, originX, originY } = grid;
      const rock = (tx: number, ty: number) =>
        tx < 0 || ty < 0 || tx >= cols || ty >= rows || cells[ty * cols + tx] === ROCK;
      /** How far a point is from the nearest rock, as far as it matters to a machine. */
      const clear = (x: number, y: number) => {
        const cx = Math.floor((x - originX) / TILE),
          cy = Math.floor((y - originY) / TILE);
        let near = Infinity;
        for (let ty = cy - 1; ty <= cy + 1; ty++)
          for (let tx = cx - 1; tx <= cx + 1; tx++) {
            if (!rock(tx, ty)) continue;
            const dx = Math.max(originX + tx * TILE - x, 0, x - originX - (tx + 1) * TILE),
              dy = Math.max(originY + ty * TILE - y, 0, y - originY - (ty + 1) * TILE);
            near = Math.min(near, Math.hypot(dx, dy));
          }
        return near;
      };
      const gaps: string[] = [];
      for (let ty = 0; ty < rows; ty++)
        for (let tx = 0; tx < cols; tx++)
          for (let oy = 0; oy <= 2; oy++)
            for (let ox = -2; ox <= 2; ox++) {
              // two pieces of rock with floor between them: the points of each nearest the other
              if ((oy === 0 && ox < 2) || !rock(tx, ty) || !rock(tx + ox, ty + oy)) continue;
              const ends = (t: number, o: number, origin: number): [number, number] =>
                o === 0
                  ? [origin + (t + 0.5) * TILE, origin + (t + 0.5) * TILE]
                  : o > 0
                    ? [origin + (t + 1) * TILE, origin + (t + o) * TILE]
                    : [origin + t * TILE, origin + (t + o + 1) * TILE];
              const [ax, bx] = ends(tx, ox, originX),
                [ay, by] = ends(ty, oy, originY);
              const wide = Math.hypot(bx - ax, by - ay);
              const x = (ax + bx) / 2,
                y = (ay + by) / 2;
              if (wide === 0 || wide >= 2 * BODY_RADIUS || clear(x, y) < wide / 2 - 1e-6) continue;
              // room on a side of it is a place for the machine in sight of the gap, not only straight on through: a way
              // round a pillar bends
              const across = Math.atan2(by - ay, bx - ax);
              const beyond = (side: number) =>
                [-4, -3, -2, -1, 0, 1, 2, 3, 4].some((turn) => {
                  const way = across + (side * Math.PI) / 2 + (turn * Math.PI) / 12;
                  for (let d = 1; d <= 10; d++) {
                    const room = clear(x + Math.cos(way) * d, y + Math.sin(way) * d);
                    if (room === 0) return false;
                    if (room >= BODY_RADIUS) return true;
                  }
                  return false;
                });
              if (beyond(1) && beyond(-1)) gaps.push(`${x},${y}: ${wide.toFixed(1)}`);
            }
      expect(gaps).toEqual([]);
    },
  );

  it('lets the machine through the Hollow on a straight run, but for a wall', () => {
    const cave = caveOf('hollow');
    const { grid } = cave;
    const solid = cave.solid(false);
    const rock = (x: number, y: number) =>
      solid[Math.floor((y - grid.originY) / TILE) * grid.cols + Math.floor((x - grid.originX) / TILE)] === 1;
    /** How far along its heading it gets before rock stops it. */
    const run = (x: number, y: number, yaw: number, far: number) => {
      const dozer = new Dozer(solid, grid);
      Object.assign(dozer, { x, y, yaw, speed: 10 });
      let went = 0;
      for (let f = 0; f < 360 && went < far; f++) {
        dozer.update(1 / 60, { throttle: 1, steer: 0 }, PLAYER_SPEC);
        went = (dozer.x - x) * Math.cos(yaw) + (dozer.y - y) * Math.sin(yaw);
        if (dozer.speed < 1.5 && f > 20) break;
      }
      return went;
    };
    // from all over, sixteen ways: stopped dead, where a yard or two to either side would have gone well past
    const caught: string[] = [];
    let runs = 0;
    for (let ty = 0; ty < grid.rows; ty += 2)
      for (let tx = 0; tx < grid.cols; tx += 2) {
        const x = grid.originX + (tx + 0.5) * TILE,
          y = grid.originY + (ty + 0.5) * TILE;
        if (
          rock(x, y) ||
          Array.from({ length: 8 }, (_, a) => (a * Math.PI) / 4).some((a) =>
            rock(x + Math.cos(a) * 5, y + Math.sin(a) * 5),
          )
        )
          continue;
        for (let k = 0; k < 16; k++) {
          const yaw = (k * Math.PI) / 8;
          const went = run(x, y, yaw, 32);
          runs++;
          if (went > 31 || went < 6) continue;
          const past = [-6.5, 6.5].every((o) => {
            const sx = x - Math.sin(yaw) * o,
              sy = y + Math.cos(yaw) * o;
            return !rock(sx, sy) && run(sx, sy, yaw, went + 12) >= went + 11;
          });
          if (past) caught.push(`${x},${y} at ${k * 22.5}°`);
        }
      }
    expect(runs).toBeGreaterThan(900);
    // it was 29; a corner of a bay, come at just so, is still a corner
    expect(caught.length, caught.join('; ')).toBeLessThan(6);
  });
});

describe('taking the spikes off', () => {
  const grid = gridOf({ cols: 24, rows: 16 });
  const at = (cells: Uint8Array, x: number, y: number) => cells[y * 24 + x];
  const room: Shape = { kind: 'rect', tiles: [2, 2, 21, 13] };
  const rock = (...tiles: [number, number, number, number]): Shape => ({
    kind: 'ellipse',
    cx: (tiles[0] + tiles[2]) / 2,
    cy: (tiles[1] + tiles[3]) / 2,
    rx: (tiles[2] - tiles[0] + 1) / 2,
    ry: (tiles[3] - tiles[1] + 1) / 2,
    seed: 0,
    rock: true,
  });

  it('opens a loose rock and leaves a big one, and leaves a pillar the plan names', () => {
    const shapes: Shape[] = [
      room,
      rock(5, 6, 5, 6),
      rock(9, 5, 13, 9),
      { kind: 'rect', tiles: [17, 6, 18, 7], rock: true },
    ];
    const cells = carveShapes(grid, shapes);
    expect(at(cells, 5, 6), 'a loose rock, as it is carved').toBe(ROCK);
    withoutSpikes(cells, grid, shapes, []);
    expect(at(cells, 5, 6)).toBe(OPEN);
    expect(at(cells, 11, 7)).toBe(ROCK);
    expect(at(cells, 17, 6)).toBe(ROCK);
  });

  it('takes a prong back to the wall it stands on, and the wall is not moved', () => {
    const cells = carveShapes(grid, [room]);
    for (let y = 2; y < 8; y++) cells[y * 24 + 10] = cells[y * 24 + 11] = ROCK;
    withoutSpikes(cells, grid, [room], []);
    expect(cells).toEqual(carveShapes(grid, [room]));
  });

  it('never opens a way through to what is hidden or shut: a chamber, the way out, or rock beside a brick wall', () => {
    const cells = carveShapes(grid, [room]);
    // a chamber two tiles behind the wall, the way out one tile behind it, and rock either end of bricks across the room
    cells[7 * 24 + 0] = 2;
    cells[4 * 24 + 23] = EXIT;
    for (let y = 2; y <= 13; y++) cells[y * 24 + 12] = y < 6 || y > 9 ? ROCK : BRICK;
    const was = cells.slice();
    withoutSpikes(cells, grid, [room], [[12, 6, 12, 9]]);
    expect(at(cells, 1, 7)).toBe(ROCK);
    expect(at(cells, 22, 4)).toBe(ROCK);
    for (const y of [4, 5, 10, 11]) expect(at(cells, 12, y), `beside the bricks at ${y}`).toBe(ROCK);
    for (let t = 0; t < was.length; t++) if (was[t] !== ROCK) expect(cells[t], 'only rock is touched').toBe(was[t]);
  });
});
