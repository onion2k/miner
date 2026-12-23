/**
 * Laid piles: where each coin and gem of a heap is put, and what that comes to in every cave. A pile is laid asleep,
 * so what is wrong with where it is put is wrong for as long as nobody touches it. The two minutes of each cave are in
 * `slow/pile.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import type { Game } from '../src/game';
import { PILE_LAYERS, layPile, type Spot, type Taken } from '../src/pile';
import { BARREL_KIND, KIND_RADIUS, type World } from '../src/physics';
import { RUN, gameIn, specOf, withSeed } from './helpers';
import { hanging, wait } from './waking-helpers';

const R = KIND_RADIUS[0];
/** How far one layer stands over the one below, near enough. */
const UP = 0.67;
/** As near as two bodies may be into each other: the jitter a pile is laid with, and no more. */
const HAIR = 0.05;

const open = () => false;
const still = { throttle: 0, steer: 0 };
const coinsOf = (n: number, ...gems: number[]) => [n, ...gems];

function random(seed = 1) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function lay(
  counts: number[],
  rock: (x: number, y: number) => boolean = open,
  taken: Taken[] = [],
  at = { x: 0, y: 0 },
  seed = 1,
) {
  return layPile(at, counts, KIND_RADIUS, rock, random(seed), taken);
}

/** How many of each kind a pile holds. */
function tally(spots: readonly Spot[]) {
  const out = [0, 0, 0, 0, 0, 0];
  for (const s of spots) out[s.kind]++;
  return out;
}

const layerOf = (s: Spot) => Math.round((s.z - R) / UP);

/** How far the worst two of a set of balls are into each other. */
function worstOverlap(balls: readonly { x: number; y: number; z: number; r: number }[]) {
  const cells = new Map<string, number[]>();
  let worst = 0;
  balls.forEach((a, i) => {
    const cx = Math.floor(a.x / 4),
      cy = Math.floor(a.y / 4);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const j of cells.get(`${cx + dx},${cy + dy}`) ?? []) {
          const b = balls[j];
          worst = Math.max(worst, a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
        }
    const k = `${cx},${cy}`;
    cells.set(k, [...(cells.get(k) ?? []), i]);
  });
  return worst;
}

const balls = (spots: readonly Spot[]) => spots.map((s) => ({ x: s.x, y: s.y, z: s.z, r: KIND_RADIUS[s.kind] }));

/** The coins above the floor that have not three under them to rest on. */
function unsupported(spots: readonly Spot[]) {
  const coins = spots.filter((s) => s.kind === 0);
  return coins.filter(
    (s) =>
      layerOf(s) > 0 &&
      coins.filter((o) => layerOf(o) === layerOf(s) - 1 && Math.hypot(o.x - s.x, o.y - s.y) < 0.57).length < 3,
  );
}

const AISLE = (_x: number, y: number) => Math.abs(y) > 8;
const CORNER = (x: number, y: number) => x > 3 || y > 3;

describe('a laid pile', () => {
  for (const [name, counts, rock] of [
    ['one coin', coinsOf(1), open],
    ['five coins', coinsOf(5), open],
    ['forty coins', coinsOf(40), open],
    ['a big heap with rubies', coinsOf(1920, 24), open],
    ['a heap in an aisle four tiles wide', coinsOf(950, 0, 0, 30, 10), AISLE],
    ['a heap in a corner', coinsOf(1300, 16), CORNER],
  ] as const) {
    describe(name, () => {
      const spots = lay([...counts], rock);
      const want = [0, 0, 0, 0, 0, 0];
      counts.forEach((n, k) => (want[k] = n));

      it('holds every coin and gem asked for, and none dropped from the air', () => {
        expect(tally(spots)).toEqual(want);
        expect(spots.filter((s) => s.loose)).toHaveLength(0);
      });
      it('stands no more than six layers', () => {
        const coins = spots.filter((s) => s.kind === 0);
        expect(Math.max(...coins.map(layerOf))).toBeLessThan(PILE_LAYERS);
        expect(Math.min(...coins.map((s) => s.z))).toBeCloseTo(R, 5);
      });
      it('has nothing in the rock', () => {
        const into = spots.filter((s) => {
          const r = KIND_RADIUS[s.kind];
          return [
            [r, 0],
            [-r, 0],
            [0, r],
            [0, -r],
          ].some(([dx, dy]) => rock(s.x + dx, s.y + dy));
        });
        expect(into).toHaveLength(0);
      });
      it('has no two into each other', () => expect(worstOverlap(balls(spots))).toBeLessThan(HAIR));
      it('has three under every coin off the floor', () => expect(unsupported(spots)).toHaveLength(0));
      it('has every gem resting on something', () => {
        const floating = spots.filter(
          (s) =>
            s.kind > 0 &&
            s.z > KIND_RADIUS[s.kind] + 0.1 &&
            !spots.some(
              (o) =>
                o !== s &&
                o.z < s.z &&
                Math.hypot(o.x - s.x, o.y - s.y, o.z - s.z) < KIND_RADIUS[s.kind] + KIND_RADIUS[o.kind] + HAIR,
            ),
        );
        expect(floating).toHaveLength(0);
      });
    });
  }

  it('is heaped, not spread: two thousand coins reach no further than their layers need', () => {
    const spots = lay(coinsOf(2000));
    expect(spots.filter((s) => layerOf(s) === PILE_LAYERS - 1).length).toBeGreaterThan(50);
    expect(Math.max(...spots.map((s) => Math.hypot(s.x, s.y)))).toBeLessThan(15);
  });

  it('is the same pile from the same heap and seed', () => {
    expect(lay(coinsOf(400, 8), AISLE)).toEqual(lay(coinsOf(400, 8), AISLE));
  });

  it('stays on its own side of a wall', () => {
    const wall = (x: number) => x > 4 && x < 8;
    const spots = lay(coinsOf(1200, 10), wall);
    expect(tally(spots).slice(0, 2)).toEqual([1200, 10]);
    expect(spots.filter((s) => s.x >= 4)).toHaveLength(0);
  });

  it('is laid round what is already there', () => {
    const taken = [
      { x: 0, y: 0, z: 1.05, r: 1.05 },
      { x: 4, y: 1, z: 1.6, r: 1.6 },
    ];
    const spots = lay(coinsOf(600, 12), open, taken);
    expect(tally(spots).slice(0, 2)).toEqual([600, 12]);
    expect(worstOverlap([...taken, ...balls(spots)])).toBeLessThan(HAIR);
  });

  it('still hands back every coin where there is no floor for them, the rest loose over it', () => {
    const cell = (x: number, y: number) => Math.abs(x) > 4 || Math.abs(y) > 4;
    const spots = lay(coinsOf(900, 6), cell);
    expect(tally(spots).slice(0, 2)).toEqual([900, 6]);
    const loose = spots.filter((s) => s.loose);
    expect(loose.length).toBeGreaterThan(0);
    expect(loose.length).toBeLessThan(906);
    expect(loose.filter((s) => cell(s.x, s.y))).toHaveLength(0);
  });
});

/** The coins of each cave's heaps before they were doubled, and its gems, rubies first. */
const WAS: Record<string, [number, number[]]> = {
  hollow: [2000, [50, 0, 0, 0, 0]],
  'south-gallery': [1920, [40, 28, 0, 0, 0]],
  'east-gallery': [1400, [40, 0, 50, 0, 0]],
  'north-vault': [2000, [0, 40, 30, 4, 0]],
  warrens: [1320, [0, 66, 42, 0, 0]],
  'west-gallery': [1400, [0, 0, 50, 21, 0]],
  deep: [3600, [0, 0, 96, 48, 0]],
};

describe('every cave’s heaps (criterion 1)', () => {
  it.each(RUN.map((c) => c.id))(
    '%s holds twice the coins it did and the same gems, in piles of 2,000 at most',
    (id) => {
      const { heaps } = specOf(id);
      const gems = [0, 0, 0, 0, 0];
      for (const h of heaps) for (const [k, n] of h.gems) gems[k - 1] += n;
      expect(heaps.reduce((n, h) => n + h.coins, 0)).toBe(WAS[id][0] * 2);
      expect(gems).toEqual(WAS[id][1]);
      expect(Math.max(...heaps.map((h) => h.coins))).toBeLessThanOrEqual(2000);
    },
  );
});

/** Every body of a world as a ball. */
function bodies(world: World) {
  const out: { x: number; y: number; z: number; r: number }[] = [];
  for (let i = 0; i < world.count; i++)
    if (world.alive[i]) out.push({ x: world.x[i], y: world.y[i], z: world.z[i], r: world.r[i] });
  return out;
}

/** The share of what was in a world that has moved more than a unit, or gone, while `act` ran. */
function movedBy(world: World, act: () => void) {
  const was: [number, number, number, number][] = [];
  for (let i = 0; i < world.count; i++) if (world.alive[i]) was.push([i, world.x[i], world.y[i], world.z[i]]);
  act();
  return (
    was.filter(([i, x, y, z]) => !world.alive[i] || Math.hypot(world.x[i] - x, world.y[i] - y, world.z[i] - z) > 1)
      .length / was.length
  );
}

describe('a cave left alone for five seconds (criterion 2)', () => {
  it.each(RUN.map((c) => c.id))('%s is laid in layers, none into another, and stays where it was laid', (id) => {
    const game = withSeed(1, () => gameIn(id));
    const { world } = game;
    expect(worstOverlap(bodies(world)), 'into each other as laid').toBeLessThan(0.15);
    let top = 0;
    for (let i = 0; i < world.count; i++) if (world.alive[i] && world.kind[i] === 0) top = Math.max(top, world.z[i]);
    expect(top, 'piles stand').toBeGreaterThan(3);
    expect(top, 'and no higher than six layers').toBeLessThan(R + PILE_LAYERS * UP);
    const moved = movedBy(world, () => wait(game, 5));
    expect(moved).toBeLessThan(0.03);
    expect(hanging(world)).toHaveLength(0);
    let awake = 0;
    for (let i = 0; i < world.count; i++) if (world.alive[i] && !world.asleep[i]) awake++;
    expect(awake, 'all of it at rest').toBeLessThan(world.live * 0.01);
  });
});

describe('a chamber opened in play', () => {
  // by its door, so that they are shoved out of it as it opens: where they were laid is looked at before a step is taken
  it('has its coins laid inside it, none into another, and they lie still once they have spilled', () => {
    const game = withSeed(1, () => gameIn('south-gallery'));
    wait(game, 1);
    const { world } = game;
    const before = world.live;
    withSeed(2, () => game.economy.reveal(0));
    const loot = specOf('south-gallery').secrets[0].loot;
    expect(world.live - before).toBe(loot.coins + loot.gems.reduce((n, [, m]) => n + m, 0));
    const fresh = [...Array(world.count).keys()].filter((i) => world.alive[i]).slice(before);
    expect(fresh.filter((i) => world.solid[game.nav.tileOf(world.x[i], world.y[i])])).toHaveLength(0);
    expect(worstOverlap(bodies(world))).toBeLessThan(0.15);
    wait(game, 5);
    expect(movedBy(world, () => wait(game, 3))).toBeLessThan(0.01);
    expect(hanging(world)).toHaveLength(0);
  });
});

/** The biggest heap of a cave, and the way from it to the first hole. */
function biggest(id: string, hole: { x: number; y: number }) {
  const heap = [...specOf(id).heaps].sort((a, b) => b.coins - a.coins)[0];
  return { heap, a: Math.atan2(hole.y - heap.y, hole.x - heap.x) };
}

/** What hangs in a game's cave, leaving out what has come to rest on top of the machine itself. */
function hangingClear(game: Game) {
  const { world, dozer } = game;
  return hanging(world).filter((i) => Math.hypot(world.x[i] - dozer.x, world.y[i] - dozer.y) > 11);
}

describe('a pile disturbed leaves nothing standing on nothing', () => {
  /** The barrel of a cave nearest a point, by its slot. */
  const barrelBy = (game: Game, at: { x: number; y: number }) => {
    const { world } = game;
    const off = (i: number) => Math.hypot(world.x[i] - at.x, world.y[i] - at.y);
    return [...Array(world.count).keys()]
      .filter((i) => world.alive[i] && world.kind[i] === BARREL_KIND)
      .sort((i, j) => off(i) - off(j))[0];
  };

  for (const [name, away, act] of [
    ['the horn sounded beside it', 9, (game: Game) => game.step(1 / 60, still, { horn: true })],
    [
      'the barrel behind it gone off',
      40,
      (game: Game, heap: { x: number; y: number }) => {
        expect(game.barrels.light(barrelBy(game, heap))).toBe(true);
        wait(game, 4);
      },
    ],
  ] as const)
    it.each(['south-gallery', 'north-vault'])(`${name}, in %s`, (id) => {
      const game = withSeed(1, () => gameIn(id, { bank: 1e6, horn: true }));
      const { heap, a } = biggest(id, game.cave.holes[0]);
      Object.assign(game.dozer, { x: heap.x - Math.cos(a) * away, y: heap.y - Math.sin(a) * away, yaw: a });
      withSeed(2, () => {
        wait(game, 2);
        act(game, heap);
        wait(game, 8);
      });
      // settling leaves one or so of a cave's thousands a hair over its pile
      expect(hangingClear(game).length).toBeLessThanOrEqual(1);
    });
});

describe('a cave loaded with its belt running', () => {
  // the piles are laid afresh across the belt, which carries them off during the steps a game settles for before it is
  // seen: what that takes the footing from has to be looked under then, or it is never looked at
  it('leaves nothing standing on nothing', () => {
    withSeed(3, () => {
      const game = gameIn('west-gallery', { belts: specOf('west-gallery').belts.map((b) => b.id) });
      wait(game, 5);
      expect(hanging(game.world)).toEqual([]);
    });
  }, 20_000);
});
