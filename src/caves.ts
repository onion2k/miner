/**
 * The run the game is, as content: seven caves one after another, each its own
 * grid, hole, heaps, vein, belt, hidden chamber, brick wall and side room, a
 * way in and (but for the last) a way out. Each is one `CaveSpec`, handed to
 * the game by whoever wires it up; nothing below the page imports this, so
 * another cave is another spec and the machinery in `cave.ts` does not change.
 *
 * Each is laid out round its piles: a big one stands clear of the rock, with a barrel behind it from the hole and
 * room to drive round to it, and a conveyor runs through the middle of it. No pile is further from a hole than its
 * cave's haul limit (`scripts/hauls.ts`), and floor where nothing happens is not carved.
 *
 * Each cave is laid out in tiles from its hole: `plan` turns those into tiles
 * from the grid's corner for the carving and the chambers, and into world
 * units for the heaps. The hole stands where the cave wants it in its grid, not
 * at the middle of it, so a cave hugs its grid and its ways in and out are a
 * short cutting and not a long one out to the far side of the page.
 */
import {
  TILE,
  type BeltOffer,
  type CaveSpec,
  type CoursePoint,
  type CurrentSpec,
  type Cutting,
  type Flow,
  type Heap,
  type HoleSpec,
  type Shape,
  type Stash,
  type Wall,
} from './cave';
import { DRAIN_GAP, HOLE_GAP } from './currents';
import { pileReach } from './pile';

/**
 * A cave's grid, with its hole at the tile `hx`, `hy` from the grid's corner, and the ways of saying
 * where a place in it is: counted in tiles east and north of the hole, or in world units from it.
 */
function plan(cols: number, rows: number, hx: number, hy: number) {
  return {
    cols,
    rows,
    /** The hole, where the tile it is over is centred in the world. */
    hole: { x: (hx - cols / 2) * TILE, y: (hy - rows / 2) * TILE, radius: 5.5, depth: 14 },
    /** Another hole of the cave's, `a` tiles east and `b` north of the first, the same size. */
    holeAt: (a: number, b: number) => ({
      x: (hx - cols / 2) * TILE + a * TILE,
      y: (hy - rows / 2) * TILE + b * TILE,
      radius: 5.5,
      depth: 14,
    }),
    /** An ellipse of floor, or of rock put back, its middle `a` tiles east and `b` north of the hole. */
    ellipse: (a: number, b: number, rx: number, ry: number, seed: number, rock = false): Shape =>
      rock
        ? { kind: 'ellipse', cx: hx + a, cy: hy + b, rx, ry, seed, rock: true }
        : { kind: 'ellipse', cx: hx + a, cy: hy + b, rx, ry, seed },
    /** A winding tunnel through points `a`, `b` tiles east and north of the hole, `width` tiles across. */
    tunnel: (points: [number, number][], width: number, seed: number): Shape => ({
      kind: 'tunnel',
      points: points.map(([a, b]): [number, number] => [hx + a, hy + b]),
      width,
      seed,
    }),
    /** A cavern of noise, `fill` of the box from the tile `a0`, `b0` to `a1`, `b1`, counted from the hole. */
    cavern: (a0: number, b0: number, a1: number, b1: number, seed: number, fill: number): Shape => ({
      kind: 'cavern',
      box: [hx + a0, hy + b0, hx + a1, hy + b1],
      seed,
      fill,
    }),
    /** A box of floor, or of rock put back, from the tile `a0`, `b0` to `a1`, `b1`, inclusive. */
    rect: (a0: number, b0: number, a1: number, b1: number, rock = false): Shape =>
      rock
        ? { kind: 'rect', tiles: [hx + a0, hy + b0, hx + a1, hy + b1], rock: true }
        : { kind: 'rect', tiles: [hx + a0, hy + b0, hx + a1, hy + b1] },
    /** The tiles from `a0`, `b0` to `a1`, `b1`, counted from the grid's corner. */
    tiles: (a0: number, b0: number, a1: number, b1: number): [number, number, number, number] => [
      hx + a0,
      hy + b0,
      hx + a1,
      hy + b1,
    ],
    /** A cutting over those tiles, out of the cave toward `out`. */
    cutting: (a0: number, b0: number, a1: number, b1: number, out: [number, number]): Cutting => ({
      tiles: [hx + a0, hy + b0, hx + a1, hy + b1],
      out,
    }),
    /** A point `dx` east and `dy` north of the hole, in world units. */
    pt: (dx: number, dy: number) => ({ x: (hx - cols / 2) * TILE + dx, y: (hy - rows / 2) * TILE + dy }),
    /** The same point, as the pair the cracks are listed in. */
    spot: (dx: number, dy: number): [number, number] => [(hx - cols / 2) * TILE + dx, (hy - rows / 2) * TILE + dy],
    /** A middle, in tiles from the grid's corner, for a room off the cave: `a` east and `b` north of the hole. */
    mid: (a: number, b: number): [number, number] => [hx + a, hy + b],
  };
}

/** How deep and wide a drain is. */
const DRAIN = { radius: 3.5, depth: 10 };
/** How fast each flow runs: water and lava at about the pace of a belt, ice faster. */
const FLOW_SPEED: Record<Flow, number> = { water: 9, lava: 9, ice: 13 };

/**
 * A current's line, through the points given to the edge of the pit it runs to: each is x and y, in world units as
 * `npm run caves:map` prints them, and how wide it is there. The first is in the rock it rises out of. The last stretch
 * runs straight at the pit's middle and ends `gap` short of its rim, `width` wide, so that the floor's slope into the pit
 * takes what it carries, as a belt's end does.
 *
 * No bend may be tighter than about its own width, or what it carries jams on the inside of it, and nothing that stands
 * in the cave may be on it: `test/currents.test.ts` says which rule a route breaks.
 */
function courseTo(
  pit: { x: number; y: number; radius: number },
  gap: number,
  width: number,
  ...through: CoursePoint[]
): CoursePoint[] {
  const [x, y] = through[through.length - 1];
  const off = Math.hypot(x - pit.x, y - pit.y),
    end = (pit.radius + gap) / off;
  return [...through, [pit.x + (x - pit.x) * end, pit.y + (y - pit.y) * end, width]];
}

/** A current that runs to a hole, through the points given, and is `width` wide when it gets there. */
const riverTo = (id: string, flow: Flow, hole: HoleSpec, width: number, ...through: CoursePoint[]): CurrentSpec => ({
  id,
  flow,
  course: courseTo(hole, HOLE_GAP, width, ...through),
  speed: FLOW_SPEED[flow],
});

/**
 * A current that ends in a drain at a point, on a whole unit each way: that is the lattice the floor is drawn on, and a
 * collar laid off it meets the floor in a ragged edge.
 */
const riverDown = (
  id: string,
  flow: Flow,
  [x, y]: readonly [number, number],
  width: number,
  ...through: CoursePoint[]
): CurrentSpec => ({
  id,
  flow,
  course: courseTo({ x, y, radius: DRAIN.radius }, DRAIN_GAP, width, ...through),
  speed: FLOW_SPEED[flow],
  drain: { ...DRAIN },
});

/** How wide a conveyor is: near enough half of a big pile, so that one run through the middle of it carries most of it off. */
const BELT_WIDTH = 11;

type Point = { x: number; y: number };

/** The place `past` units beyond a pile's edge, on the far side of it from `to`. */
function beyond(pile: Heap, to: Point, past: number): Point {
  const len = Math.hypot(pile.x - to.x, pile.y - to.y),
    out = (len + pileReach(pile.coins) + past) / len;
  return { x: to.x + (pile.x - to.x) * out, y: to.y + (pile.y - to.y) * out };
}

/** Where a barrel stands to throw a pile at a hole: behind the pile from there, close up against it, with room to drive round to it. */
const behind = (pile: Heap, to: Point): Point => beyond(pile, to, 2.5);

/**
 * A conveyor through the middle of a pile to a hole, from just short of the pile's far edge to a rim's gap from the
 * hole. `to` is what it is aimed at, the hole's middle unless it has to miss something on the way.
 */
function beltThrough(pile: Heap, hole: HoleSpec, speed: number, to: Point = hole): BeltOffer['spec'] {
  const from = beyond(pile, to, -2);
  const len = Math.hypot(from.x - to.x, from.y - to.y),
    end = (hole.radius + HOLE_GAP) / len;
  return {
    x0: from.x,
    y0: from.y,
    x1: to.x + (from.x - to.x) * end,
    y1: to.y + (from.y - to.y) * end,
    width: BELT_WIDTH,
    speed,
  };
}

/**
 * A side room that is a short cut: a passage from one part of a cave to another, bricked up at both ends, with coins
 * packed between the walls. The machine can only push, so a room with one door could never be emptied; this one is
 * pushed right through, toward a hole, and is the short way to it from then on.
 */
function shortCut(
  name: string,
  grade: 1 | 2 | 3,
  corridor: [number, number, number, number],
  walls: [[number, number, number, number], [number, number, number, number]],
  loot: Stash['loot'],
  treasure: Wall['treasure'],
  room?: Stash['room'],
): { walls: Wall[]; stash: Stash } {
  const [a, b] = walls;
  return {
    // the treasure is all in the first
    walls: [
      { grade, tiles: a, treasure },
      { grade, tiles: b, treasure: [] },
    ],
    stash: { name, at: [(a[0] + b[2]) / 2, (a[1] + b[3]) / 2], loot, corridor, ...(room ? { room } : {}) },
  };
}

// ---- 1. The Hollow: the hole in the middle, and three bays round it, each a different push ----

const hollow = (() => {
  const p = plan(60, 40, 30, 20);
  // one with a clear run at the hole, one a longer push from the north, and one across the brook, which takes what is
  // pushed into it
  const west: Heap = { ...p.pt(-18, 13.5), coins: 1350, gems: [[1, 18]] },
    north: Heap = { ...p.pt(18, 29), coins: 1300, gems: [[1, 16]] },
    south: Heap = { ...p.pt(23, -27), coins: 1350, gems: [[1, 16]] };
  return {
    id: 'hollow',
    name: 'The Hollow',
    blurb: 'coins and a few rubies',
    biome: null,
    cols: p.cols,
    rows: p.rows,
    shapes: [
      p.ellipse(0, 0, 6.5, 5, 1.7),
      p.ellipse(-6.5, 5, 5.2, 4.8, 0.6),
      p.ellipse(5, 7.8, 5.2, 4.8, 2.8),
      p.ellipse(6.3, -7.3, 5.2, 4.8, 4.4),
      p.ellipse(-6, -5.5, 4, 3.2, 3.1),
      p.ellipse(6, 1, 4, 3, 1.1),
      // the mouth of the way out, as wide as the way itself
      p.rect(7, -2, 10, 1),
    ],
    holes: [p.hole],
    heaps: [west, north, south],
    vein: { ...p.pt(-26, -20), every: 1.2, coins: 1, gems: [[1, 0.04]] },
    cracks: [p.spot(-22, -14), p.spot(20, 10), p.spot(-28, -4), p.spot(34, 4)],
    belts: [],
    // a brook that rises beside the way out and winds down into the hole, near as wide as the belts by the time it is there:
    // there are none to buy here, and what the barrels scatter is slow to gather with the first blade
    currents: [
      riverTo('hollow-brook', 'water', p.hole, 10.5, [40, 12, 6], [32.5, 11.5, 6.8], [19.5, 1.2, 7.8], [14.5, 0, 9]),
    ],
    entry: p.cutting(-28, -2, -6, 1, [-1, 0]),
    exit: p.cutting(11, -2, 27, 1, [1, 0]),
    secrets: [],
    walls: [],
    stashes: [],
    // nearer together than the usual, since there is little rock in the middle for lamps to stand against
    floorLampSpacing: 16,
    barrels: [behind(west, p.hole), behind(north, p.hole), behind(south, p.hole)],
    geodes: {
      count: 1,
      holds: [
        [1, 6],
        [2, 4],
        [3, 2],
      ],
    },
  } satisfies CaveSpec;
})();

// ---- 2. The South Gallery: a spur of rock between the west pile and the hole, a way round it, and the cellar through it ----

const southGallery = (() => {
  const p = plan(94, 54, 50, 26);
  const cellar = shortCut(
    'South Cellar',
    1,
    p.tiles(-14, -2, -4, 1),
    [p.tiles(-11, -2, -11, 1), p.tiles(-6, -2, -6, 1)],
    {
      coins: 800,
      gems: [
        [1, 20],
        [2, 12],
        [5, 2],
      ],
    },
    [[2, 3]],
  );
  const west: Heap = {
      ...p.pt(-66, 0),
      coins: 1920,
      gems: [
        [1, 22],
        [2, 12],
      ],
    },
    east: Heap = {
      ...p.pt(68, 7),
      coins: 1920,
      gems: [
        [1, 18],
        [2, 16],
      ],
    };
  return {
    id: 'south-gallery',
    name: 'South Gallery',
    blurb: 'rubies and emeralds',
    biome: 'jungle',
    cols: p.cols,
    rows: p.rows,
    shapes: [
      p.ellipse(-17.5, 0, 8, 8.5, 0.4),
      p.ellipse(0, 0, 7, 6.3, 3.3),
      // the way round, over the top of the spur
      p.tunnel(
        [
          [-15, 5],
          [-9, 9],
          [-3, 6],
          [0, 2],
        ],
        4.6,
        1.2,
      ),
      // the spur itself, which the cellar is cut through
      p.rect(-11, 2, -6, 4, true),
      p.rect(-11, -5, -6, -3, true),
      p.rect(5, -3, 12, 4),
      p.ellipse(18.5, 2, 10, 9.5, 5.2),
      // the wall set back behind the first of the pillars, so that there is room to go round it
      p.ellipse(12, 7.8, 3.4, 2.6, 1.9),
      // a stand of pillars about the east pile, each with room for the machine between it and the wall
      p.rect(13, 6, 14, 7, true),
      p.rect(21, 6, 22, 7, true),
      p.rect(14, -5, 15, -4, true),
      p.rect(21, -3, 22, -2, true),
      // the mouth of the way out, as wide as the way itself
      p.rect(17, 8, 22, 11),
    ],
    holes: [p.hole],
    heaps: [west, east],
    vein: {
      ...p.pt(80, -22),
      every: 0.9,
      coins: 1,
      gems: [
        [1, 0.08],
        [2, 0.03],
      ],
    },
    cracks: [p.spot(-84, 10), p.spot(76, -18), p.spot(98, 10)],
    belts: [{ id: 'south-belt', spec: beltThrough(east, p.hole, 9), cost: 500 }],
    // a runnel out of the west wall along the foot of its lobe, under the pile: what slips off it is gone
    currents: [
      riverDown(
        'south-runnel',
        'water',
        [-51, -25],
        7.5,
        [-84, -24, 5.5],
        [-78.5, -21.5, 6],
        [-74.5, -21, 6.3],
        [-67.5, -23.5, 6.7],
        [-60.5, -23, 7],
      ),
    ],
    entry: p.cutting(-48, -2, -24, 1, [-1, 0]),
    exit: p.cutting(18, 12, 21, 25, [0, 1]),
    secrets: [
      {
        wall: p.tiles(16, -10, 19, -8),
        chamber: { cx: p.mid(17.5, -13)[0], cy: p.mid(17.5, -13)[1], rx: 3.8, ry: 3, seed: 1.1 },
        loot: {
          coins: 300,
          gems: [
            [2, 6],
            [5, 3],
          ],
        },
      },
    ],
    walls: cellar.walls,
    stashes: [cellar.stash],
    barrels: [behind(west, p.hole), behind(east, p.hole), p.pt(-36, 36), p.pt(40, -8), p.pt(66, 34)],
    geodes: {
      count: 2,
      holds: [
        [1, 4],
        [2, 4],
        [3, 4],
      ],
    },
  } satisfies CaveSpec;
})();

// ---- 3. The East Gallery: a ring round an island of rock, the hole on the west of it, and the annex through the island ----

const eastGallery = (() => {
  const p = plan(76, 58, 27, 30);
  const annex = shortCut(
    'East Annex',
    2,
    p.tiles(7, -2, 32, 1),
    [p.tiles(15, -2, 15, 1), p.tiles(24, -2, 24, 1)],
    {
      coins: 900,
      gems: [
        [1, 16],
        [3, 18],
        [5, 3],
      ],
    },
    [
      [3, 4],
      [5, 1],
    ],
  );
  // one along the top of the ring and one along the bottom, each with its belt past the end of the island, and one at
  // the far side of it, which has a long way round or a short way through
  const top: Heap = {
      ...p.pt(86, 46),
      coins: 950,
      gems: [
        [1, 14],
        [3, 17],
      ],
    },
    bottom: Heap = {
      ...p.pt(82, -51),
      coins: 950,
      gems: [
        [1, 13],
        [3, 17],
      ],
    },
    far: Heap = {
      ...p.pt(142, -16),
      coins: 900,
      gems: [
        [1, 13],
        [3, 16],
      ],
    };
  return {
    id: 'east-gallery',
    name: 'East Gallery',
    blurb: 'rubies and sapphires',
    biome: 'lava',
    cols: p.cols,
    rows: p.rows,
    shapes: [p.ellipse(17.5, -1, 24.5, 16.5, 5.2), p.ellipse(21.5, -0.6, 11, 4.9, 2.4, true)],
    holes: [p.hole],
    heaps: [top, bottom, far],
    vein: {
      ...p.pt(146, 6),
      every: 0.85,
      coins: 1,
      gems: [
        [1, 0.07],
        [3, 0.03],
      ],
    },
    cracks: [p.spot(30, 44), p.spot(130, -34), p.spot(40, -52)],
    belts: [
      { id: 'east-belt', label: 'Conveyor, top of the ring', spec: beltThrough(top, p.hole, 10), cost: 800 },
      {
        id: 'east-belt-bottom',
        label: 'Conveyor, bottom of the ring',
        spec: beltThrough(bottom, p.hole, 10),
        cost: 900,
      },
    ],
    // a flow of lava across the top way round from the far pile, which pours away into a drain: the bottom way is clear of it
    currents: [
      riverDown('east-lava', 'lava', [83, 40], 7.5, [120, 8, 5.5], [114, 16.5, 6], [100, 21.5, 6.5], [92.5, 32.5, 7]),
    ],
    entry: p.cutting(-25, -2, -6, 1, [-1, 0]),
    exit: p.cutting(11, 14, 14, 25, [0, 1]),
    secrets: [
      {
        wall: p.tiles(30, -18, 33, -14),
        chamber: { cx: p.mid(31.5, -21.5)[0], cy: p.mid(31.5, -21.5)[1], rx: 3.8, ry: 2.6, seed: 0.6 },
        loot: {
          coins: 300,
          gems: [
            [3, 6],
            [5, 4],
          ],
        },
      },
    ],
    walls: annex.walls,
    stashes: [annex.stash],
    barrels: [behind(top, p.hole), behind(bottom, p.hole), behind(far, p.hole), p.pt(24, -30), p.pt(24, 32)],
    geodes: {
      count: 2,
      holds: [
        [1, 4],
        [2, 4],
        [3, 4],
      ],
    },
  } satisfies CaveSpec;
})();

// ---- 4. The North Vault: two vaults, a neck below between them and the loft above, and columns about the second hole ----

const northVault = (() => {
  const p = plan(86, 50, 29, 19);
  const loft = shortCut(
    'North Loft',
    2,
    p.tiles(2, 6, 19, 9),
    [p.tiles(8, 6, 8, 9), p.tiles(15, 6, 15, 9)],
    {
      coins: 1000,
      gems: [
        [2, 16],
        [3, 12],
        [4, 4],
        [5, 3],
      ],
    },
    [
      [4, 2],
      [5, 1],
    ],
  );
  // far enough past the neck that the belt is the nearer way out for the pile it runs through
  const far = p.holeAt(28, 0);
  // one in the first cavern, and two in the second, either side of the neck: the belt is through the near one of those,
  // and down the neck to the first hole
  const near: Heap = {
      ...p.pt(-7, 25),
      coins: 1200,
      gems: [
        [2, 12],
        [3, 9],
        [4, 1],
      ],
    },
    south: Heap = {
      ...p.pt(80, -20),
      coins: 1400,
      gems: [
        [2, 14],
        [3, 11],
        [4, 2],
      ],
    },
    north: Heap = {
      ...p.pt(88, 25),
      coins: 1400,
      gems: [
        [2, 14],
        [3, 10],
        [4, 1],
      ],
    };
  return {
    id: 'north-vault',
    name: 'North Vault',
    blurb: 'emeralds, sapphires, diamonds',
    biome: 'ice',
    cols: p.cols,
    rows: p.rows,
    shapes: [
      p.ellipse(0, 0, 9.5, 8.5, 2.2),
      p.ellipse(-2, 7, 7.5, 5.5, 1.2),
      p.rect(7, -5, 16, -1),
      p.ellipse(27, 0, 13.5, 12.5, 4.1),
      p.rect(32, 5, 33, 6, true),
      p.rect(33, -7, 34, -6, true),
      p.rect(26, -9, 27, -8, true),
      p.rect(23, 0, 24, 1, true),
    ],
    holes: [p.hole, far],
    heaps: [near, south, north],
    vein: {
      ...p.pt(100, 10),
      every: 0.7,
      coins: 1,
      gems: [
        [2, 0.08],
        [3, 0.05],
        [4, 0.015],
      ],
    },
    cracks: [p.spot(-20, 10), p.spot(90, -14), p.spot(100, 20)],
    belts: [{ id: 'north-belt', spec: beltThrough(south, p.hole, 9), cost: 1000 }],
    // a fast stream of ice down into the second hole, from the north wall of its cavern
    currents: [riverTo('north-ice', 'ice', far, 7.5, [68, 28, 5.5], [64.5, 20, 6], [67, 4, 6.5], [58.5, -9.5, 7])],
    entry: p.cutting(-27, -2, -6, 1, [-1, 0]),
    exit: p.cutting(37, -2, 52, 1, [1, 0]),
    secrets: [
      {
        wall: p.tiles(-9, -10, -6, -8),
        chamber: { cx: p.mid(-7.5, -13.5)[0], cy: p.mid(-7.5, -13.5)[1], rx: 3.8, ry: 3, seed: 2.7 },
        loot: {
          coins: 300,
          gems: [
            [4, 3],
            [5, 5],
          ],
        },
      },
    ],
    walls: loft.walls,
    stashes: [loft.stash],
    barrels: [behind(near, p.hole), behind(south, far), behind(north, far), p.pt(-14, -28), p.pt(140, 22)],
    geodes: {
      count: 3,
      holds: [
        [1, 4],
        [2, 4],
        [3, 2],
        [4, 2],
      ],
    },
  } satisfies CaveSpec;
})();

// ---- 5. The Warrens: five caverns in a chain, joined by winding tunnels: a pile, a hole, a pile, a hole and a pile ----

const warrens = (() => {
  // everything below is counted in tiles from the second cavern's middle, and its hole stands a little west of that, clear of the
  // cavern's eastern rim where the drones wait
  const p = plan(120, 60, 38, 42);
  const store = shortCut(
    'Warren Store',
    2,
    p.tiles(22, -14, 44, -11),
    [p.tiles(31, -14, 31, -11), p.tiles(38, -14, 38, -11)],
    {
      coins: 900,
      gems: [
        [2, 16],
        [3, 14],
        [5, 2],
      ],
    },
    [[3, 3]],
  );
  const hole = p.holeAt(-2, 0),
    farHole = p.holeAt(44, -2);
  const gems: Heap['gems'] = [
    [2, 22],
    [3, 14],
  ];
  // the first stands at the mouth of the shaft the belt runs down, which is the straight way out of the first cavern
  const west: Heap = { ...p.pt(-84, -4), coins: 880, gems },
    middle: Heap = { ...p.pt(78, -64), coins: 880, gems },
    east: Heap = { ...p.pt(256, -58), coins: 880, gems };
  return {
    id: 'warrens',
    name: 'The Warrens',
    blurb: 'emeralds and sapphires, in caverns joined by tunnels',
    biome: 'fungal',
    cols: p.cols,
    rows: p.rows,
    shapes: [
      p.cavern(-30, -20, -16, 5, 1.3, 0.62),
      p.rect(-24, -3, -5, 1),
      p.cavern(-7, -12, 7, 12, 2.4, 0.62),
      p.cavern(13, -27, 27, -8, 3.5, 0.66),
      p.cavern(37, -14, 51, 10, 4.6, 0.62),
      p.cavern(60, -28, 72, -10, 5.7, 0.62),
      p.tunnel(
        [
          [-22, -14],
          [-13, -12],
          [-9, -4],
          [0, 0],
        ],
        4,
        1.1,
      ),
      p.tunnel(
        [
          [0, 0],
          [8, 0],
          [12, -9],
          [18, -14],
        ],
        4,
        2.2,
      ),
      p.tunnel(
        [
          [20, -20],
          [30, -26],
          [42, -26],
          [50, -20],
          [48, -9],
          [44, -2],
        ],
        4,
        3.3,
      ),
      p.tunnel(
        [
          [44, -2],
          [53, 0],
          [57, -12],
          [62, -16],
          [66, -18],
        ],
        4,
        4.4,
      ),
      // a nook at the top of the fourth cavern, filled in: its mouth was narrower than the machine
      p.rect(43, 8, 44, 10, true),
    ],
    holes: [hole, farHole],
    heaps: [west, middle, east],
    vein: {
      ...p.pt(272, -64),
      every: 0.75,
      coins: 1,
      gems: [
        [2, 0.07],
        [3, 0.05],
      ],
    },
    cracks: [p.spot(-88, -56), p.spot(180, -90), p.spot(196, 8)],
    belts: [{ id: 'warrens-belt', spec: beltThrough(west, hole, 9), cost: 1100 }],
    // one the length of the fourth cavern into its hole, up from the south wall, and one into a drain beside the
    // first cavern's heap, on the side away from the tunnel
    currents: [
      riverTo(
        'warrens-spring',
        'water',
        farHole,
        7.5,
        [80, -12, 5.5],
        [82.5, -6.5, 5.9],
        [82.5, 4.5, 6.3],
        [87.5, 15.5, 6.7],
        [85.5, 27.5, 7],
      ),
      riverDown(
        'warrens-sump',
        'water',
        [-188, 12],
        7.5,
        [-152, -12, 5.5],
        [-156.5, -8, 6],
        [-169.5, -4, 6.5],
        [-177, 5.5, 7],
      ),
    ],
    lampSpacing: 18,
    // its glowing caps want the dark between them
    floorLampSpacing: 28,
    dressing: 0.6,
    entry: p.cutting(-36, -16, -26, -13, [-1, 0]),
    exit: p.cutting(64, -24, 78, -21, [1, 0]),
    secrets: [
      {
        wall: p.tiles(-10, 6, -8, 8),
        chamber: { cx: p.mid(-13.5, 7.5)[0], cy: p.mid(-13.5, 7.5)[1], rx: 3.8, ry: 3, seed: 5.1 },
        loot: {
          coins: 300,
          gems: [
            [3, 5],
            [5, 5],
          ],
        },
      },
    ],
    walls: store.walls,
    stashes: [store.stash],
    barrels: [
      behind(west, hole),
      behind(middle, p.pt(48, -36)),
      behind(east, p.pt(236, -50)),
      p.pt(4, 30),
      p.pt(160, 4),
    ],
    geodes: {
      count: 2,
      holds: [
        [1, 6],
        [2, 4],
        [3, 2],
        [4, 1],
      ],
    },
  } satisfies CaveSpec;
})();

// ---- 6. The West Gallery: a nave with an aisle either side, the south one bricked up, and a way out to the Deep ----

const westGallery = (() => {
  const p = plan(58, 56, 11, 27);
  // the near half of the south aisle, bricked at both ends: the straight way to the hole for the pile stuck in the far half
  const annex = shortCut(
    'West Annex',
    3,
    p.tiles(4, -9, 33, -6),
    [p.tiles(11, -9, 11, -6), p.tiles(21, -9, 21, -6)],
    {
      coins: 1000,
      gems: [
        [3, 16],
        [4, 8],
        [5, 4],
      ],
    },
    [
      [4, 3],
      [5, 2],
    ],
  );
  // one at the far end of the nave, with the belt, one in the north aisle, and one that fills the south aisle side to side
  const nave: Heap = {
      ...p.pt(120, 0),
      coins: 950,
      gems: [
        [3, 17],
        [4, 7],
      ],
    },
    north: Heap = {
      ...p.pt(126, 33),
      coins: 950,
      gems: [
        [3, 17],
        [4, 7],
      ],
    },
    south: Heap = {
      ...p.pt(114, -28),
      coins: 900,
      gems: [
        [3, 16],
        [4, 7],
      ],
    };
  return {
    id: 'west-gallery',
    name: 'West Gallery',
    blurb: 'sapphires and diamonds',
    biome: 'future',
    cols: p.cols,
    rows: p.rows,
    shapes: [
      p.rect(-8, -9, 41, 11),
      // what stands between the nave and the aisles: gaps in the north wall, and none in the south
      p.rect(5, 4, 13, 5, true),
      p.rect(18, 4, 26, 5, true),
      p.rect(4, -5, 33, -4, true),
    ],
    holes: [p.hole],
    heaps: [nave, north, south],
    vein: {
      ...p.pt(154, 8),
      every: 0.65,
      coins: 1,
      gems: [
        [3, 0.07],
        [4, 0.025],
      ],
    },
    cracks: [p.spot(60, 8), p.spot(90, 26), p.spot(154, 16)],
    belts: [{ id: 'west-belt', spec: beltThrough(nave, p.hole, 10), cost: 1200 }],
    // a seep from under the row of rock into the north aisle and along it to a drain, on the far side from the nave: there
    // is room to push past it, or out by the gaps before it
    currents: [
      riverDown('west-seep', 'water', [-33, 34], 7.5, [0, 16, 5.5], [-4, 19, 6], [-14, 21.5, 6.5], [-21, 29, 7]),
    ],
    entry: p.cutting(-4, -25, -1, -9, [0, -1]),
    // up out of the north aisle
    exit: p.cutting(18, 12, 21, 26, [0, 1]),
    secrets: [
      {
        wall: p.tiles(34, 12, 37, 13),
        chamber: { cx: p.mid(35.5, 16)[0], cy: p.mid(35.5, 16)[1], rx: 3.8, ry: 3, seed: 3.9 },
        loot: {
          coins: 300,
          gems: [
            [4, 5],
            [5, 6],
          ],
        },
      },
    ],
    walls: annex.walls,
    stashes: [annex.stash],
    barrels: [
      behind(nave, p.hole),
      behind(north, p.pt(60, 32)),
      behind(south, p.pt(60, -28)),
      p.pt(-20, 34),
      p.pt(36, -30),
    ],
    geodes: {
      count: 3,
      holds: [
        [1, 6],
        [2, 4],
        [3, 4],
        [4, 1],
      ],
    },
  } satisfies CaveSpec;
})();

// ---- 7. The Deep: a hall round one great column, with the vault through the heart of it; three holes, two piles to each; the last cave ----

const deep = (() => {
  // the hole by the way in is the plan's; every other place is counted in tiles from it: the hall is 120 wide, so the grid is
  // 156 by 78, twice the East Gallery's area
  const p = plan(156, 78, 30, 40);
  const vault = shortCut(
    'Deep Vault',
    3,
    p.tiles(57, -9, 60, 11),
    [p.tiles(57, 6, 60, 6), p.tiles(57, -4, 60, -4)],
    {
      coins: 1200,
      gems: [
        [4, 14],
        [5, 6],
      ],
    },
    [
      [4, 4],
      [5, 2],
    ],
    { cx: p.mid(58.5, 1)[0], cy: p.mid(58.5, 1)[1], rx: 5, ry: 3.4, seed: 6.1 },
  );
  // a pile of the richest there are, sapphires and diamonds
  const rich = (a: number, b: number): Heap => ({
    ...p.pt(a * 4, b * 4),
    coins: 1200,
    gems: [
      [3, 16],
      [4, 8],
    ],
  });
  const h1 = p.hole,
    h2 = p.holeAt(58, -14),
    h3 = p.holeAt(108, 4);
  // two to each hole: the first has one by its belt and one in a cavern, the second one by its belt and one across the
  // column from it, and the last one in the hall and one in a cavern
  const hall1 = rich(28, 12),
    cavern1 = rich(12, 30),
    hall2 = rich(81, -13),
    across = rich(58.5, 14),
    hall3 = rich(92, 11),
    cavern3 = rich(110, 30.5);
  return {
    id: 'deep',
    name: 'The Deep',
    blurb: 'diamonds and gold bars, in a great hall',
    biome: 'geode',
    cols: p.cols,
    rows: p.rows,
    shapes: [
      p.rect(-14, -8, 14, 8),
      p.ellipse(56, 0, 60, 20, 1.3),
      // the last hole's end of it, wider
      p.ellipse(105, 2, 13, 13, 0.9),
      // the side passages, each a winding way out of the hall into a cavern of its own
      p.tunnel(
        [
          [6, 6],
          [4, 14],
          [10, 22],
          [12, 28],
        ],
        4,
        2.1,
      ),
      p.cavern(0, 24, 24, 35, 3.2, 0.66),
      p.tunnel(
        [
          [108, 12],
          [112, 20],
          [106, 28],
        ],
        4.8,
        6.5,
      ),
      p.cavern(98, 24, 122, 35, 7.6, 0.66),
      // the pillars and islands of the hall, put back in rock
      p.rect(42, 11, 45, 14, true),
      p.rect(80, 9, 83, 12, true),
      p.rect(24, -14, 27, -11, true),
      p.rect(42, -15, 45, -12, true),
      p.rect(96, -9, 99, -6, true),
      // the column, which the vault is in
      p.ellipse(58.5, 1, 17, 8.6, 1.9, true),
      p.ellipse(88, 0, 4, 3.5, 2.9, true),
      p.ellipse(34, -2, 5, 4, 3.7, true),
    ],
    holes: [h1, h2, h3],
    heaps: [hall1, cavern1, hall2, across, hall3, cavern3],
    vein: {
      ...p.pt(464, -24),
      every: 0.6,
      coins: 1,
      gems: [
        [3, 0.06],
        [4, 0.03],
      ],
    },
    cracks: [p.spot(120, -60), p.spot(150, 40), p.spot(404, -28), p.spot(280, -64)],
    belts: [
      { id: 'deep-belt-north', label: 'Conveyor, north-west hall', spec: beltThrough(hall1, h1, 10), cost: 1400 },
      { id: 'deep-belt-south', label: 'Conveyor, south-east hall', spec: beltThrough(hall2, h2, 10), cost: 1600 },
    ],
    // one into the far hole, which has no belt, from the south, and one from the south wall into a drain beside the
    // south-west heap
    currents: [
      riverTo('deep-spring', 'water', h3, 7.5, [260, -28, 5.5], [258, -22, 6], [249, -11.5, 6.5], [249, 4.5, 7]),
      riverDown(
        'deep-sump',
        'water',
        [-126, -23],
        7.5,
        [-112, -72, 5.5],
        [-113, -64, 6],
        [-121.5, -52.5, 6.5],
        [-120.5, -36, 7],
      ),
    ],
    entry: p.cutting(-28, -2, -12, 1, [-1, 0]),
    exit: null,
    secrets: [
      {
        wall: p.tiles(-12, 9, -9, 10),
        chamber: { cx: p.mid(-10.5, 13.5)[0], cy: p.mid(-10.5, 13.5)[1], rx: 3.8, ry: 3, seed: 7.3 },
        loot: {
          coins: 300,
          gems: [
            [4, 6],
            [5, 8],
          ],
        },
      },
    ],
    walls: vault.walls,
    stashes: [vault.stash],
    barrels: [
      behind(hall1, h1),
      behind(hall2, h2),
      behind(hall3, h3),
      behind(cavern1, h1),
      behind(across, h2),
      behind(cavern3, h3),
    ],
    geodes: {
      count: 4,
      holds: [
        [1, 10],
        [2, 8],
        [3, 6],
        [4, 4],
      ],
    },
    // a great length of rock face for its floor, with three times the lamps and four times the dressing of the East Gallery
    // at the usual spacing, and a frame over a third heavier to draw from high up; at these it draws no heavier than the East
    // Gallery does (see `smoke/budgets.spec.ts`), and keeps its neon, which goes from the future altogether below a share of 0.35
    lampSpacing: 26,
    // the crystals' own glow is the point of the Deep, so the hall is lit sparsely between them
    floorLampSpacing: 40,
    dressing: 0.4,
  } satisfies CaveSpec;
})();

/** The caves in order, from the first to the last: the run. */
export const RUN: CaveSpec[] = [hollow, southGallery, eastGallery, northVault, warrens, westGallery, deep];
