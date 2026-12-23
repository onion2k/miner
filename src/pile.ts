/**
 * How big a pile of coins is. A cave is carved round its piles, and what stands in it keeps clear of them, so
 * how far one reaches has to be one figure: the lamps, the geodes, the maps and the caves' own tests all ask it here.
 *
 * It imports nothing, so that the cave can build on it.
 */

/** How many layers a pile stands, at most, and how far in from the one below each is, in world units. */
export const PILE_LAYERS = 6,
  PILE_STEP = 1.6;

/**
 * How far a pile of so many coins reaches from its middle, in world units, on open floor: a pile stands in layers, so
 * four times the coins is not twice the width, as it is for a heap that has spread. Within half a unit of the layers
 * counted out, from 400 coins to 2,000. One cut off by rock reaches further the other way.
 */
export function pileReach(coins: number): number {
  return Math.sqrt(coins) * 0.2 + 3;
}

/** A body laid in a pile: what it is and where. `loose` is for one there was no floor for, dropped and left to fall. */
export interface Spot {
  kind: number;
  x: number;
  y: number;
  z: number;
  loose: boolean;
}

/** A ball already there, which a pile is laid round. */
export interface Taken {
  x: number;
  y: number;
  z: number;
  r: number;
}

/** How much wider than a coin the coins of a layer stand apart, so that none is into its neighbour once jittered. */
const APART = 1.05;
/** How far each coin is nudged off its place, so that a pile does not catch the light as a crystal does. */
const JITTER = 0.015;
/** How much a pile's outline waves, so that it is not a perfect circle. */
const WAVE = 0.06;

/**
 * Where each coin and gem of a heap lies, coins first and then the gems by kind. Coins are laid in a hexagonal
 * lattice, each layer in the hollows of the one below, nearest the middle first and each layer `PILE_STEP` further
 * in than the one under it, so that a pile has sloping sides. A coin goes in an upper layer only if the three it
 * would rest on are there, so that none hangs when nothing has touched it. Gems rest on top.
 *
 * Nothing is laid in the rock, on the far side of it from the middle, or into what is `taken`. Every one asked for
 * comes back: where there is no floor for some, they are `loose` above the pile.
 *
 * `counts[kind]` is how many of each kind, `radii[kind]` how big each is, `rock` whether a point is in the rock.
 */
export function layPile(
  at: { x: number; y: number },
  counts: readonly number[],
  radii: readonly number[],
  rock: (x: number, y: number) => boolean,
  random: () => number,
  taken: readonly Taken[] = [],
): Spot[] {
  const balls = new Balls();
  for (const b of taken) balls.add(b);
  const inRock = (x: number, y: number, clear: number) =>
    rock(x + clear, y) || rock(x - clear, y) || rock(x, y + clear) || rock(x, y - clear);

  const r = radii[0];
  const coins = counts[0] ?? 0;
  const a = 2 * r * APART,
    row = (a * Math.sqrt(3)) / 2,
    up = Math.sqrt(4 * r * r - (a * a) / 3) + 0.002;
  const wave = [random() * Math.PI * 2, random() * Math.PI * 2];
  const out: Spot[] = [];
  // where the coins on the floor are, which is the ground the gems are spread over
  const floor: Spot[] = [];
  for (const p of coins ? coinSites(at, coins, r, a, row, wave, inRock, balls) : []) {
    const spot = {
      kind: 0,
      x: p.x + (random() * 2 - 1) * JITTER,
      y: p.y + (random() * 2 - 1) * JITTER,
      z: r + p.layer * up,
      loose: false,
    };
    out.push(spot);
    balls.add({ ...spot, r });
    if (!p.layer) floor.push(spot);
  }
  const laid = out.length;
  for (let k = laid; k < coins; k++) {
    // no floor for it: stacked over those that found some, to fall where it may
    const over = laid ? out[k % laid] : at;
    const storey = laid ? Math.floor(k / laid) : k;
    out.push({ kind: 0, x: over.x, y: over.y, z: r + PILE_LAYERS * up + 1 + storey * (2 * r + 0.05), loose: true });
  }

  const gems = counts.reduce((n, c, kind) => (kind ? n + c : n), 0);
  for (let kind = 1; kind < counts.length; kind++) {
    const size = radii[kind];
    for (let k = 0; k < counts[kind]; k++) {
      const spot = gemSite(at, size, floor, gems, random, inRock, balls) ?? {
        x: at.x,
        y: at.y,
        z: PILE_LAYERS * up + 3 + out.length * 0.01,
        loose: true,
      };
      const gem = { kind, ...spot };
      out.push(gem);
      if (!gem.loose) balls.add({ x: gem.x, y: gem.y, z: gem.z, r: size, gem: true });
    }
  }
  return out;
}

/** The first `coins` places of the lattice, nearest first, of those joined to the middle by floor. */
function coinSites(
  at: { x: number; y: number },
  coins: number,
  r: number,
  a: number,
  row: number,
  wave: readonly number[],
  inRock: (x: number, y: number, clear: number) => boolean,
  balls: Balls,
) {
  const clear = r + 0.08;
  const up = Math.sqrt(4 * r * r - (a * a) / 3) + 0.002;
  const place = (i: number, j: number, layer: number) => ({
    x: at.x + i * a + (j & 1 ? a / 2 : 0) + (layer & 1 ? a / 2 : 0),
    y: at.y + j * row + (layer & 1 ? row / 3 : 0),
  });
  const id = (i: number, j: number, layer: number) => `${i},${j},${layer}`;
  let reach = pileReach(coins) * 1.3 + 3;
  for (;;) {
    // out over the floor from the middle, so that a pile is never laid on the far side of a wall
    const from = nearestFloor(reach, a, row, (i, j) => {
      const p = place(i, j, 0);
      return !inRock(p.x, p.y, clear);
    });
    const queue = from ? [from] : [];
    const seen = new Set(queue.map(([i, j]) => id(i, j, 0)));
    let cut = false;
    const sites: { i: number; j: number; layer: number; x: number; y: number; key: number }[] = [];
    for (let q = 0; q < queue.length; q++) {
      const [i, j] = queue[q];
      for (let layer = 0; layer < PILE_LAYERS; layer++) {
        const { x, y } = place(i, j, layer);
        if (inRock(x, y, clear)) continue;
        const d = Math.hypot(x - at.x, y - at.y),
          angle = Math.atan2(y - at.y, x - at.x);
        const key =
          d * (1 - WAVE * (Math.sin(3 * angle + wave[0]) + Math.sin(5 * angle + wave[1]))) + layer * PILE_STEP;
        sites.push({ i, j, layer, x, y, key });
      }
      const lean = j & 1 ? 1 : -1;
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [lean, 1],
        [0, -1],
        [lean, -1],
      ]) {
        const ni = i + di,
          nj = j + dj,
          k = id(ni, nj, 0);
        if (seen.has(k)) continue;
        const p = place(ni, nj, 0);
        if (inRock(p.x, p.y, clear)) continue;
        if (Math.hypot(p.x - at.x, p.y - at.y) > reach) {
          cut = true;
          continue;
        }
        seen.add(k);
        queue.push([ni, nj]);
      }
    }
    sites.sort((p, q) => p.key - q.key || p.layer - q.layer || p.j - q.j || p.i - q.i);
    const chosen = new Set<string>();
    const out: typeof sites = [];
    for (const s of sites) {
      if (out.length === coins) break;
      if (s.layer && !supports(s.i, s.j, s.layer).every(([i, j]) => chosen.has(id(i, j, s.layer - 1)))) continue;
      if (balls.into(s.x, s.y, r + s.layer * up, r + 2 * JITTER)) continue;
      chosen.add(id(s.i, s.j, s.layer));
      out.push(s);
    }
    // a site past the window might have come before the last taken, or made up the number: look further and again
    const short = out.length < coins || out[out.length - 1].key > reach * (1 - 2 * WAVE);
    if (!short || !cut) return out;
    reach *= 1.5;
  }
}

/** The three places a coin at (i, j) of a layer rests on, in the layer below. */
function supports(i: number, j: number, layer: number): [number, number][] {
  const odd = j & 1;
  return layer & 1
    ? [
        [i, j],
        [i + 1, j],
        [i + odd, j + 1],
      ]
    : [
        [i, j],
        [i - 1, j],
        [i - 1 + odd, j - 1],
      ];
}

/** The place of the floor's lattice nearest the middle that is not in rock, if any is within `reach`. */
function nearestFloor(reach: number, a: number, row: number, open: (i: number, j: number) => boolean) {
  let best: [number, number] | null = null,
    least = reach;
  if (open(0, 0)) return [0, 0] as [number, number];
  for (let j = -Math.ceil(reach / row); j <= reach / row; j++) {
    for (let i = -Math.ceil(reach / a); i <= reach / a; i++) {
      const d = Math.hypot(i * a + (j & 1 ? a / 2 : 0), j * row);
      if (d < least && open(i, j)) {
        least = d;
        best = [i, j];
      }
    }
  }
  return best;
}

/** How many places are tried for a gem before there is taken to be no floor for it. */
const TRIES = 400;

/**
 * Somewhere on the pile for a gem to lie: over a coin of the floor picked by chance, off any other gem if there is
 * room to be, and then rolled down into the nearest hollow. A heap of no coins has its gems about its middle.
 */
function gemSite(
  at: { x: number; y: number },
  r: number,
  floor: readonly { x: number; y: number }[],
  gems: number,
  random: () => number,
  inRock: (x: number, y: number, clear: number) => boolean,
  balls: Balls,
) {
  const clear = r + 0.05;
  let best: { x: number; y: number; z: number; onGem: boolean } | null = null;
  for (let t = 0; t < TRIES && (t < 8 || !best); t++) {
    let x: number, y: number;
    // past the first tries the pile's own floor has not done, so wider and wider about the middle
    if (floor.length && t < TRIES / 2) {
      const c = floor[Math.floor(random() * floor.length)];
      x = c.x + random() - 0.5;
      y = c.y + random() - 0.5;
    } else {
      const d = Math.sqrt(random()) * (Math.sqrt(gems) * r + 2 + t * 0.05),
        angle = random() * Math.PI * 2;
      x = at.x + Math.cos(angle) * d;
      y = at.y + Math.sin(angle) * d;
    }
    if (inRock(x, y, clear)) continue;
    const rest = { x, y, ...balls.rest(x, y, r) };
    if (!best || (best.onGem && !rest.onGem) || (best.onGem === rest.onGem && rest.z < best.z)) best = rest;
    if (!rest.onGem) break;
  }
  if (!best) return null;
  let low: { x: number; y: number; z: number } = best;
  for (let step = 0; step < 6; step++) {
    const from = low;
    for (let k = 0; k < 8; k++) {
      const x = from.x + Math.cos((k * Math.PI) / 4) * 0.25,
        y = from.y + Math.sin((k * Math.PI) / 4) * 0.25;
      if (inRock(x, y, clear)) continue;
      const rest = { x, y, ...balls.rest(x, y, r) };
      if (rest.z < low.z) low = rest;
    }
    if (low === from) break;
  }
  return { x: low.x, y: low.y, z: low.z, loose: false };
}

/** How wide a cell of the balls' grid is: no two balls of the game are as far apart as this and touching. */
const CELL = 4;

/** What has been put down, found by where it is. */
class Balls {
  private readonly cells = new Map<string, (Taken & { gem?: boolean })[]>();

  add(b: Taken & { gem?: boolean }) {
    const k = `${Math.floor(b.x / CELL)},${Math.floor(b.y / CELL)}`;
    const cell = this.cells.get(k);
    if (cell) cell.push(b);
    else this.cells.set(k, [b]);
  }

  private near(x: number, y: number, fn: (b: Taken & { gem?: boolean }) => void) {
    const cx = Math.floor(x / CELL),
      cy = Math.floor(y / CELL);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) for (const b of this.cells.get(`${cx + dx},${cy + dy}`) ?? []) fn(b);
  }

  /** Whether a ball of radius `r` at a point would be into any. */
  into(x: number, y: number, z: number, r: number): boolean {
    let hit = false;
    this.near(x, y, (b) => {
      hit ||= Math.hypot(b.x - x, b.y - y, b.z - z) < b.r + r - JITTER;
    });
    return hit;
  }

  /** How high a ball of radius `r` let down at (x, y) comes to rest, and whether that is on a gem. */
  rest(x: number, y: number, r: number) {
    let z = r,
      onGem = false;
    this.near(x, y, (b) => {
      const reach = b.r + r;
      const d2 = (b.x - x) ** 2 + (b.y - y) ** 2;
      if (d2 >= reach * reach) return;
      const on = b.z + Math.sqrt(reach * reach - d2) + 0.002;
      if (on > z) {
        z = on;
        onGem = !!b.gem;
      }
    });
    return { z, onGem };
  }
}
