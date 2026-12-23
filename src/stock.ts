/**
 * What is in the cave: every coin, gem, bar and brick the world holds, where
 * each came from, and how much of the cave, each chamber, side room and wall
 * is still lying about. Put back from the save when the game starts, added to
 * as walls come down, and taken from as things go down the hole.
 *
 * It keeps its own counts rather than asking the world, and hands the counts
 * of what is left to the save as they are, so the save is never behind.
 */
import {
  TILE,
  stashCentre,
  tileCentre,
  type BarrelSpot,
  type Cave,
  type CaveSpec,
  type GemKind,
  type Grid,
  type Heap,
} from './cave';
import { caveStock, sourcesOf, type Sources } from './economy';
import { BARREL_KIND, BRICK_KIND, GEODE_KIND, KINDS, KIND_RADIUS, KIND_VALUE, type World } from './physics';
import { layPile, type Taken } from './pile';
import { chamberPile, inChamber, roomPiles } from './rooms';

/**
 * Room the vein and the cracking floors have in a cave, in bodies, once the game is done: they stop adding
 * when the world is within sixty of full, and this is what they may add to what the cave held.
 */
export const VEIN_ROOM = 2500;
/** Room for the gems the vein brings, by kind (ruby to gold bar), over what the cave holds of each. */
const VEIN_GEMS = [0, 60, 60, 60, 40, 10];
/** Barrels over the ones a cave stands, for one set down by hand. */
const BARREL_SPARE = 4;
/** Geodes over the ones a cave stands, for one set down by hand. */
const GEODE_SPARE = 4;
/** Bricks over the ones its walls are laid with, for the fall of one being a little more than its count. */
const BRICK_SPARE = 60;

/** What a cave can hold at once: bodies in all, and of each kind past the coins, for the world and for what draws them. */
export interface Capacity {
  bodies: number;
  /** By kind; coins are not capped apart from the bodies, so the first is 0. The last three are bricks, barrels and geodes. */
  kinds: number[];
}

/**
 * A cave's capacity, worked out from its content: every heap, every hidden chamber and side room opened, and
 * every wall's treasure; the bricks its walls are laid with, the barrels and geodes it stands, and the gems the
 * geodes hold; and room for the vein.
 * The renderer is sized to the largest of the run (`runCapacity`).
 */
export function capacityOf(spec: CaveSpec): Capacity {
  const coins = { n: 0 };
  const gems = [0, 0, 0, 0, 0, 0];
  const add = (c: number, list: [GemKind, number][]) => {
    coins.n += c;
    for (const [k, n] of list) gems[k] += n;
  };
  for (const h of spec.heaps) add(h.coins, h.gems);
  for (const s of spec.secrets) add(s.loot.coins, s.loot.gems);
  for (const s of spec.stashes) add(s.loot.coins, s.loot.gems);
  for (const w of spec.walls) add(0, w.treasure);
  // every geode's gems at once, over and above the cave's own
  const geodes = spec.geodes?.count ?? 0;
  for (const [k, n] of spec.geodes?.holds ?? []) gems[k] += n * geodes;
  // a wall of n tiles is laid as four courses of a brick and a half a side, two deep, about a brick to two units
  const bricks = spec.walls.reduce((n, { tiles: [x0, y0, x1, y1] }) => {
    const span = (Math.max(x1 - x0, y1 - y0) + 1) * TILE;
    return n + 8 * (Math.ceil(span / 1.9) + 1);
  }, 0);
  const kinds = [0, ...VEIN_GEMS.slice(1).map((room, k) => gems[k + 1] + room)];
  kinds[BRICK_KIND] = spec.walls.length ? bricks + BRICK_SPARE : 0;
  kinds[BARREL_KIND] = spec.barrels.length + BARREL_SPARE;
  kinds[GEODE_KIND] = geodes + GEODE_SPARE;
  const held = coins.n + gems.reduce((a, b) => a + b, 0) + kinds[BRICK_KIND] + spec.barrels.length + geodes;
  // to the next five hundred, so a small change in a heap does not move the world's size
  return { bodies: Math.ceil((held + VEIN_ROOM) / 500) * 500, kinds };
}

/** The most of each over a run: what the renderer is sized to, so that it draws any cave in it. */
export function runCapacity(run: readonly CaveSpec[]): Capacity {
  const all = run.map(capacityOf);
  return {
    bodies: Math.max(...all.map((c) => c.bodies)),
    kinds: all[0].kinds.map((_, k) => Math.max(...all.map((c) => c.kinds[k]))),
  };
}

/** Where a body came from when it came from nowhere that counts: a brick. */
export const NO_SOURCE = 255;

/**
 * A heap laid in a world's cave as `pile.ts` says: `counts[kind]` of each kind about `at`, round the rock as it stands
 * and whatever is already there or `also` will be. `put` makes each body and hands back its slot, or -1; each is
 * put to sleep where it is laid, which the physics takes it for on its next step. The game lays its heaps this way,
 * and so do the drone simulation and the bench. `within` keeps a pile to a part of the floor, a room or a chamber.
 */
export function layHeap(
  world: World,
  grid: Grid,
  at: { x: number; y: number },
  counts: readonly number[],
  random: () => number,
  put: (kind: number, x: number, y: number, z: number) => number,
  also: readonly Taken[] = [],
  within: (x: number, y: number) => boolean = () => true,
) {
  const { cols, rows, originX, originY } = grid;
  const rock = (x: number, y: number) => {
    const tx = Math.floor((x - originX) / TILE),
      ty = Math.floor((y - originY) / TILE);
    return tx < 0 || ty < 0 || tx >= cols || ty >= rows || world.solid[ty * cols + tx] === 1 || !within(x, y);
  };
  const taken: Taken[] = [...also];
  for (let i = 0; i < world.count; i++)
    if (world.alive[i]) taken.push({ x: world.x[i], y: world.y[i], z: world.z[i], r: world.r[i] });
  for (const s of layPile(at, counts, KIND_RADIUS, rock, random, taken)) {
    const i = put(s.kind, s.x, s.y, s.z);
    if (i >= 0 && !s.loose) world.asleep[i] = 1;
  }
}

/** A hidden chamber's loot, as a heap just inside its door. */
export function lootHeap(cave: Cave, k: number): Heap {
  return { ...chamberPile(cave, k), ...cave.spec.secrets[k].loot };
}

/** A side room's loot as one heap in the middle of it, which `spawnRoom` shares out to its walls. */
export function stashHeap(cave: Cave, k: number): Heap {
  const [x, y] = stashCentre(cave, k);
  return { x, y, ...cave.spec.stashes[k].loot };
}

/** What was set in a wall now down, put back by where the wall stood. */
export function treasureHeap(cave: Cave, w: number): Heap {
  const wall = cave.spec.walls[w];
  const [x0, y0, x1, y1] = wall.tiles,
    [x, y] = tileCentre(cave.grid, (x0 + x1) / 2, (y0 + y1) / 2);
  return { x, y, coins: 0, gems: wall.treasure };
}

/** How many of each kind a heap holds, or `share[kind]` of them. */
function countsOf(h: Heap, share?: readonly number[]): number[] {
  const counts = new Array<number>(KINDS).fill(0);
  counts[0] = Math.round(h.coins * (share?.[0] ?? 1));
  for (const [kind, n] of h.gems) counts[kind] += Math.round(n * (share?.[kind] ?? 1));
  return counts;
}

/** The parts of the save that say what was left. */
export interface SavedStock {
  /** What was left of each source, by kind, when last saved; any shape an older save had. */
  left: readonly (readonly number[] | number | undefined)[];
  done: boolean;
  secrets: readonly boolean[];
  walls: readonly boolean[];
  /** Every brick lying about, four numbers each: x, y, z and the grade of wall it came from. */
  rubble: readonly number[];
  /** Every barrel still about, three numbers each: x, y and z; null for none ever placed. */
  barrels: readonly number[] | null;
  /** Every geode still whole, likewise; null for a cave just begun, which stands them where they start. */
  geodes: readonly number[] | null;
}

export class Stock {
  /** Which source each body came from, by slot. */
  readonly origin: Uint8Array;
  /** The grade of wall each brick came from, by slot. */
  readonly brickGrade: Uint8Array;
  /** How many of each kind are in the world. */
  readonly kinds = new Array<number>(KINDS).fill(0);
  /** How many of each kind are left from each source. */
  readonly left: number[][];
  private readonly sources: Sources;
  private readonly stocked: { value: number; kinds: number[] };

  /**
   * `cave` is what is being kept, for where its chambers and walls are and what is in it.
   * `capacity[kind]` is how many of each kind past the coins may be in the
   * world at once, for drawing; anything spawned without a source is counted
   * to the cave. `barrels` is where its barrels stand when it begins.
   */
  constructor(
    private readonly cave: Cave,
    private readonly world: World,
    private readonly capacity: readonly number[],
    private readonly barrels: readonly BarrelSpot[] = [],
    private readonly random: () => number = Math.random,
  ) {
    this.sources = sourcesOf(cave.spec);
    this.left = Array.from({ length: this.sources.count }, () => new Array<number>(KINDS).fill(0));
    this.stocked = caveStock(cave.spec);
    this.origin = new Uint8Array(world.capacity);
    this.brickGrade = new Uint8Array(world.capacity);
  }

  /** A body into the world from a source, if there is room for another of its kind. */
  spawn(kind: number, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0, from = 0): boolean {
    return this.put(kind, x, y, z, vx, vy, vz, from) >= 0;
  }

  /** As `spawn`, handing back the slot the body went into, or -1 for none. */
  private put(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, from: number): number {
    if (kind > 0 && this.kinds[kind] >= this.capacity[kind]) return -1;
    const i = this.world.spawn(kind, x, y, z, vx, vy, vz);
    if (i < 0) return -1;
    this.origin[i] = from;
    this.kinds[kind]++;
    this.left[from][kind]++;
    return i;
  }

  /** A brick off a wall of `grade`: counted in the world, but from no source, since it is worth nothing. Its slot, or -1. */
  spawnBrick(grade: number, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0): number {
    if (this.kinds[BRICK_KIND] >= this.capacity[BRICK_KIND]) return -1;
    const i = this.world.spawn(BRICK_KIND, x, y, z, vx, vy, vz);
    if (i < 0) return -1;
    this.origin[i] = NO_SOURCE;
    this.brickGrade[i] = grade;
    this.kinds[BRICK_KIND]++;
    return i;
  }

  /** A barrel standing at (x, y): counted in the world, from no source, since it is worth nothing. Its slot, or -1. */
  spawnBarrel(x: number, y: number, z = KIND_RADIUS[BARREL_KIND] + 0.05): number {
    if (this.kinds[BARREL_KIND] >= (this.capacity[BARREL_KIND] ?? Infinity)) return -1;
    const i = this.world.spawn(BARREL_KIND, x, y, z);
    if (i < 0) return -1;
    this.origin[i] = NO_SOURCE;
    this.kinds[BARREL_KIND]++;
    return i;
  }

  /** A barrel gone off, by its slot: out of the world and the counts. */
  removeBarrel(i: number) {
    if (!this.world.alive[i] || this.world.kind[i] !== BARREL_KIND) return;
    this.world.remove(i);
    this.kinds[BARREL_KIND]--;
  }

  /** A geode standing at (x, y): counted in the world, from no source, since whole it is worth nothing. Its slot, or -1. */
  spawnGeode(x: number, y: number, z = KIND_RADIUS[GEODE_KIND] + 0.05): number {
    if (this.kinds[GEODE_KIND] >= (this.capacity[GEODE_KIND] ?? Infinity)) return -1;
    const i = this.world.spawn(GEODE_KIND, x, y, z);
    if (i < 0) return -1;
    this.origin[i] = NO_SOURCE;
    this.kinds[GEODE_KIND]++;
    return i;
  }

  /** A geode cracked, by its slot: out of the world and the counts. */
  removeGeode(i: number) {
    if (!this.world.alive[i] || this.world.kind[i] !== GEODE_KIND) return;
    this.world.remove(i);
    this.kinds[GEODE_KIND]--;
  }

  /** A heap from a source, with `share[kind]` of each kind in it: all of them for one just opened. */
  spawnHeap(
    from: number,
    h: Heap,
    share: readonly number[] = new Array<number>(KINDS).fill(1),
    also: readonly Taken[] = [],
    within?: (x: number, y: number) => boolean,
  ) {
    this.spawnCounted(from, h, countsOf(h, share), also, within);
  }

  /** A hidden chamber's loot into the chamber, `share[kind]` of each kind of it, on the chamber's floor and no further. */
  spawnChamber(from: number, k: number, share?: readonly number[], also: readonly Taken[] = []) {
    this.spawnHeap(from, lootHeap(this.cave, k), share, also, inChamber(this.cave, k));
  }

  /**
   * A side room's loot into the room, `share[kind]` of each kind of it: split evenly between the walls still standing,
   * or in the middle with none of them up. `down` is which walls of the cave are down.
   */
  private spawnRoom(from: number, k: number, share: readonly number[], down: readonly boolean[], also: Taken[]) {
    const at = roomPiles(this.cave, k, down);
    const counts = countsOf(stashHeap(this.cave, k), share);
    at.forEach((pile, j) => {
      // the odd ones out go to the first, so that the shares add up to what there was
      const mine = counts.map((n) => Math.floor(n / at.length) + (j < n % at.length ? 1 : 0));
      this.spawnCounted(from, { ...stashHeap(this.cave, k), ...pile }, mine, also);
    });
  }

  /**
   * A heap from a source with `counts[kind]` of each kind in it, laid in a pile where the heap is and asleep, so that
   * it stands until something touches it. `also` is what will be there and is not yet.
   */
  private spawnCounted(
    from: number,
    h: Heap,
    counts: readonly number[],
    also: readonly Taken[] = [],
    within?: (x: number, y: number) => boolean,
  ) {
    const put = (kind: number, x: number, y: number, z: number) => this.put(kind, x, y, z, 0, 0, 0, from);
    layHeap(this.world, this.cave.grid, h, counts, this.random, put, also, within);
  }

  /**
   * Put the cave back as the save left it: its heaps, as much of them as was
   * left, smaller where they started; whole for a save with nothing said of
   * it, unless the game is done and the last cave was emptied long ago. The
   * hidden chambers broken into, the side rooms, and treasure off walls knocked
   * down, each from what was left of it. And the bricks, where they lay.
   */
  restore(saved: SavedStock) {
    // the bricks, geodes and barrels go in after the heaps, so the heaps are told where they will be
    const after = this.standing(saved);
    const hadOf = (from: number): number[] | null => {
      const was = saved.left[from];
      // a save from before the gold bars has a kind fewer; one from before sources were kept has a number
      if (was === undefined || typeof was === 'number' || was.length < 5) return null;
      return Array.from({ length: KINDS }, (_, k) => was[k] ?? 0);
    };
    const shareOf = (had: number[] | null, stock: readonly number[]) =>
      stock.map((n, k) => (had && n ? Math.min(1, had[k] / n) : 1));
    const shareFor = (from: number, heap: Heap) => shareOf(hadOf(from), countsOf(heap));
    const spawnSaved = (from: number, heap: Heap) => this.spawnHeap(from, heap, shareFor(from, heap), after);
    const had = hadOf(0);
    if (had || !saved.done) {
      // exactly what was left of each kind, shared out over the cave's heaps as they started: a share
      // rounded heap by heap would come back with a few more or fewer than went
      const heaps = this.cave.spec.heaps;
      const counts = heaps.map(() => new Array<number>(KINDS).fill(0));
      for (let kind = 0; kind < KINDS; kind++) {
        const per = heaps.map((h) =>
          kind === 0 ? h.coins : h.gems.reduce((n, [k, m]) => n + (k === kind ? m : 0), 0),
        );
        const total = per.reduce((x, y) => x + y, 0);
        // what the save says is left, even past what the cave was laid with: once the cave is done the vein
        // runs more in, and a reload that capped it at the heaps' size would take back what the player saw
        const want = had ? had[kind] : total;
        if (!want) continue;
        // a kind the heaps never held, which only the vein brings, goes on the first heap
        if (!total) {
          counts[0][kind] = want;
          continue;
        }
        const exact = per.map((n) => (n * want) / total);
        exact.forEach((e, j) => (counts[j][kind] = Math.floor(e)));
        let over = want - counts.reduce((n, c) => n + c[kind], 0);
        for (const j of exact.map((_, j) => j).sort((p, q) => (exact[q] % 1) - (exact[p] % 1))) {
          if (over-- <= 0) break;
          counts[j][kind]++;
        }
      }
      heaps.forEach((h, j) => this.spawnCounted(0, h, counts[j], after));
    }
    const { cave, sources } = this;
    cave.spec.secrets.forEach((_, k) => {
      const from = sources.chamber(k);
      if (saved.secrets[k]) this.spawnChamber(from, k, shareFor(from, lootHeap(cave, k)), after);
    });
    cave.spec.stashes.forEach((_, k) => {
      const from = sources.stash(k);
      this.spawnRoom(from, k, shareFor(from, stashHeap(cave, k)), saved.walls, after);
    });
    cave.spec.walls.forEach((wall, w) => {
      if (saved.walls[w] && wall.treasure.length && hadOf(sources.wall(w)))
        spawnSaved(sources.wall(w), treasureHeap(cave, w));
    });
    for (let k = 0; k + 3 < saved.rubble.length; k += 4) {
      const [x, y, z, grade] = saved.rubble.slice(k, k + 4);
      if (this.spawnBrick(grade, x, y, z) < 0) break;
    }
    // the geodes where they lay, or for a cave just begun, where they start; the gems of those cracked, by count,
    // at the first place a geode stands, as treasure off a wall is put back
    const from = sources.geodes();
    if (from >= 0) {
      if (saved.geodes === null) {
        for (const g of cave.geodes) this.spawnGeode(g.x, g.y);
      } else {
        for (let k = 0; k + 2 < saved.geodes.length; k += 3) {
          const [x, y, z] = saved.geodes.slice(k, k + 3);
          this.spawnGeode(x, y, z);
        }
      }
      const gems = hadOf(from);
      if (gems && cave.geodes.length) {
        const at = cave.geodes[0];
        for (let kind = 1; kind < KINDS; kind++) {
          for (let n = 0; n < gems[kind]; n++) {
            const a = this.random() * Math.PI * 2,
              r = KIND_RADIUS[GEODE_KIND] + 1 + this.random();
            this.spawn(kind, at.x + Math.cos(a) * r, at.y + Math.sin(a) * r, 1 + this.random() * 3, 0, 0, 0, from);
          }
        }
      }
    }
    // the barrels where they were left, or for a cave just begun, where they start
    if (saved.barrels === null) {
      for (const b of this.barrels) this.spawnBarrel(b.x, b.y);
    } else {
      for (let k = 0; k + 2 < saved.barrels.length; k += 3) {
        const [x, y, z] = saved.barrels.slice(k, k + 3);
        this.spawnBarrel(x, y, z);
      }
    }
  }

  /** Where the bricks, geodes and barrels of a save are to be put back, or stand when a cave begins. */
  private standing(saved: SavedStock): Taken[] {
    const out: Taken[] = [];
    const add = (kind: number, x: number, y: number, z = KIND_RADIUS[kind] + 0.05) =>
      out.push({ x, y, z, r: KIND_RADIUS[kind] });
    for (let k = 0; k + 3 < saved.rubble.length; k += 4)
      add(BRICK_KIND, saved.rubble[k], saved.rubble[k + 1], saved.rubble[k + 2]);
    if (this.sources.geodes() >= 0) {
      if (saved.geodes === null) for (const g of this.cave.geodes) add(GEODE_KIND, g.x, g.y);
      else
        for (let k = 0; k + 2 < saved.geodes.length; k += 3)
          add(GEODE_KIND, saved.geodes[k], saved.geodes[k + 1], saved.geodes[k + 2]);
    }
    if (saved.barrels === null) for (const b of this.barrels) add(BARREL_KIND, b.x, b.y);
    else
      for (let k = 0; k + 2 < saved.barrels.length; k += 3)
        add(BARREL_KIND, saved.barrels[k], saved.barrels[k + 1], saved.barrels[k + 2]);
    return out;
  }

  /**
   * A body gone down the hole, by its slot, before the world frees it: taken
   * off the counts. Its value, which for a brick is nothing.
   */
  collect(kind: number, i: number): number {
    this.kinds[kind]--;
    if (kind === BRICK_KIND || kind === BARREL_KIND || kind === GEODE_KIND) return 0;
    this.left[this.origin[i]][kind]--;
    return KIND_VALUE[kind];
  }

  /** What is still in the cave from a source, in coins: the cave itself by default, or a chamber, side room or wall. */
  lying(from = 0): number {
    return this.left[from].reduce((sum, n, k) => sum + n * KIND_VALUE[k], 0);
  }

  /** What is still in the cave from every source, in coins: what leaving it loses. */
  lyingAll(): number {
    return this.left.reduce((sum, _, from) => sum + this.lying(from), 0);
  }

  /** How much of the cave itself is banked, 0 to 1: what a chamber or side room holds is over and above it. */
  banked(): number {
    return Math.max(0, Math.min(1, 1 - this.lying() / this.stocked.value));
  }

  /** Where every barrel is, three numbers each, for the save. */
  barrelRecord(): number[] {
    const { world } = this;
    const out: number[] = [];
    for (let i = 0; i < world.count; i++) {
      if (!world.alive[i] || world.kind[i] !== BARREL_KIND) continue;
      out.push(+world.x[i].toFixed(2), +world.y[i].toFixed(2), +world.z[i].toFixed(2));
    }
    return out;
  }

  /** Where every geode still whole stands, three numbers each, for the save. */
  geodeRecord(): number[] {
    const { world } = this;
    const out: number[] = [];
    for (let i = 0; i < world.count; i++) {
      if (!world.alive[i] || world.kind[i] !== GEODE_KIND) continue;
      out.push(+world.x[i].toFixed(2), +world.y[i].toFixed(2), +world.z[i].toFixed(2));
    }
    return out;
  }

  /** Where every brick lies, four numbers each, for the save. */
  rubble(): number[] {
    const { world } = this;
    const out: number[] = [];
    for (let i = 0; i < world.count; i++) {
      if (!world.alive[i] || world.kind[i] !== BRICK_KIND) continue;
      out.push(+world.x[i].toFixed(2), +world.y[i].toFixed(2), +world.z[i].toFixed(2), this.brickGrade[i]);
    }
    return out;
  }
}
