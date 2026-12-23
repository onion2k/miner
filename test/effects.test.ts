/**
 * The bursts the game throws, held to what makes them belong in the cave: what is solid or smoky is seen by its lamps
 * and is the colour of what it came off, what burns is its own light, and the worst that can happen at once fits.
 */
import { describe, expect, it } from 'vitest';
import { EMITTERS, POOL } from '../src/effects';
import * as fx from '../src/effects';
import { groundLook } from '../src/biomes';
import { WALL_COLOUR, type Rgb } from '../src/palette';
import { exitFaces } from '../src/cave';
import { wallTiles } from '../src/walls';
import type { Emit } from 'artshape-render/game/particles';
import { IDS, RUN, caveOf, specOf } from './helpers';

const hollow = fx.dustOf(groundLook(specOf('hollow')));
const lava = fx.dustOf(groundLook(specOf('east-gallery')));
const brick = WALL_COLOUR[1].slice(0, 3) as Rgb;
const list = (e: Emit | Emit[]) => (Array.isArray(e) ? e : [e]);
const count = (e: Emit | Emit[]) => list(e).reduce((n, b) => n + b.count, 0);
const of = (e: Emit | Emit[], shape: Emit['shape']) => list(e).filter((b) => b.shape === shape);
const peak = (c: readonly number[]) => Math.max(...c);

const ALL: Record<string, Emit | Emit[]> = {
  'a lit lamp broken': fx.glass(1, 2, 5, 1, 0, true),
  'a dark lamp broken': fx.glass(1, 2, 5, 1, 0, false),
  'a coin banked': fx.sparkle(0, 0, [1.6, 1.2, 0.4], false, 0),
  'a gem banked in a run': fx.sparkle(0, 0, [2, 0.1, 0.2], true, 1),
  'down a drain of water': fx.splash(0, 0, 'water', false),
  'a gem down a drain of lava': fx.splash(0, 0, 'lava', true),
  'down a drain of ice': fx.splash(0, 0, 'ice', false),
  'rock bursting': fx.rockBurst(0, 0, 1, 0, hollow),
  'a wall down': fx.wallDust(0, 0, 1, 0, brick),
  'a wall hit': fx.wallHit(0, 0, 1, 0, 0.6, brick),
  'a floor cracking': fx.fountainDust(0, 0, false, hollow),
  'a floor spraying': fx.fountainDust(0, 0, true, hollow),
  'a barrel going off': fx.explosion(0, 0, 1, hollow),
  'a geode cracking': fx.geodeShards(0, 0, hollow),
  'a fuse': fx.fuseSparks(0, 0, 1),
};

describe('every burst', () => {
  for (const [name, burst] of Object.entries(ALL))
    describe(name, () => {
      it('is drawn as what it is, and not as a dot', () => {
        for (const b of list(burst)) expect(['puff', 'chip', 'shard', 'streak', 'drop']).toContain(b.shape);
      });

      it('is seen by the cave’s lamps, or burns by itself', () => {
        for (const b of list(burst)) {
          // what is lit is made of something, which gives back no more than comes to it
          if (b.lit) expect(peak(b.colour)).toBeLessThanOrEqual(1);
          // and what is not is light: brighter than any surface, or it is a grey thing glowing in the dark
          else expect(peak(b.colour)).toBeGreaterThan(1);
        }
      });

      it('starts and ends: it lives a few seconds at most, and is never turned inside out', () => {
        for (const b of list(burst)) {
          expect(b.count).toBeGreaterThan(0);
          const longest = b.life * (1 + (b.lifeSpread ?? 0));
          expect(longest).toBeLessThanOrEqual(5);
          // the smallest of a burst is seven tenths of its size, and one that shrinks must not come out the other side
          expect(b.size * 0.7 + (b.growth ?? 0) * longest).toBeGreaterThanOrEqual(0);
        }
      });
    });
});

describe('what is solid', () => {
  it('lands and lies there a while, where the floor is', () => {
    for (const name of [
      'a lit lamp broken',
      'rock bursting',
      'a wall down',
      'a wall hit',
      'a barrel going off',
      'a geode cracking',
    ]) {
      const solid = [...of(ALL[name], 'chip'), ...of(ALL[name], 'shard')];
      expect(solid.length, name).toBeGreaterThan(0);
      for (const b of solid) {
        expect(b.floor, name).toBe(0);
        expect(b.bounce, name).toBeGreaterThan(0);
        expect(b.gravity, name).toBeGreaterThanOrEqual(1);
        // up and down again, at the game's own pull of 30, with time over
        const air = (2 * (b.velocity[2] + b.spread)) / (30 * b.gravity!);
        expect(b.life * (1 - (b.lifeSpread ?? 0)), name).toBeGreaterThan(air * 0.6);
      }
    }
  });

  it('is what it came off', () => {
    expect(of(fx.wallHit(0, 0, 1, 0, 0.5, brick), 'chip')[0].colour).toEqual(brick);
    const [stone] = of(fx.rockBurst(0, 0, 1, 0, lava), 'chip');
    expect(stone.colour).toEqual(lava.rock);
  });
});

describe('dust', () => {
  const dust = (e: Emit | Emit[]) => of(e, 'puff').filter((b) => b.lit);

  it('is the cave’s own ground, a little paler for being fine', () => {
    for (const id of IDS) {
      const look = groundLook(specOf(id)),
        d = fx.dustOf(look);
      for (const [mine, tones] of [
        [d.floor, look.floor],
        [d.rock, look.rock],
      ] as const) {
        const least = [0, 1, 2].map((k) => Math.min(...tones.map((t) => t[k])));
        for (let k = 0; k < 3; k++) {
          expect(mine[k], `${id} ${k}`).toBeGreaterThan(least[k]);
          expect(mine[k], `${id} ${k}`).toBeLessThan(1);
        }
      }
    }
    expect(hollow).not.toEqual(lava);
  });

  it('is raised by whatever strikes the ground, in its colour', () => {
    for (const burst of [
      (g: fx.Dust) => fx.rockBurst(0, 0, 1, 0, g),
      (g: fx.Dust) => fx.explosion(0, 0, 1, g),
      (g: fx.Dust) => fx.fountainDust(0, 0, true, g),
    ]) {
      const [a, b] = [dust(burst(hollow)), dust(burst(lava))];
      expect(a.length).toBeGreaterThan(0);
      expect(a.map((e) => e.colour)).not.toEqual(b.map((e) => e.colour));
    }
  });

  it('is brick from a brick wall', () => {
    for (const grade of [1, 2, 3]) {
      const c = WALL_COLOUR[grade].slice(0, 3) as Rgb;
      const [d] = dust(fx.wallDust(0, 0, 1, 0, c));
      // the same hue: whichever of the three is strongest in the brick is strongest in its dust
      expect(d.colour.indexOf(peak(d.colour))).toBe(c.indexOf(peak(c)));
    }
  });

  it('hangs, and thins into the floor it came off', () => {
    for (const burst of Object.values(ALL))
      for (const d of dust(burst)) expect(Math.abs(d.gravity ?? 1)).toBeLessThanOrEqual(0.2);
    expect(dust(ALL['rock bursting'])[0].floor).toBe(0);
  });
});

describe('a barrel going off', () => {
  const blast = fx.explosion(3, 4, 1.2, hollow);
  const at = (test: (b: Emit) => boolean) => blast.findIndex(test);

  it('is fire over smoke: a later burst is drawn over an earlier one', () => {
    const fire = at((b) => b.shape === 'puff' && !b.lit),
      smoke = at((b) => b.shape === 'puff' && !!b.lit && (b.gravity ?? 1) < 0);
    expect(smoke).toBeGreaterThanOrEqual(0);
    expect(fire).toBeGreaterThan(smoke);
    // the fire hides what is behind it, or a hundred flames laid over one another are a white hole in the picture
    expect(blast[fire].alpha).toBeGreaterThan(0.5);
    expect(blast[fire].fade).toBeDefined();
    // and is out before the smoke is
    expect(blast[fire].life).toBeLessThan(blast[smoke].life / 2);
  });

  it('throws a skirt of dust out along the floor, all the way round', () => {
    const ring = blast.filter((b) => b.shape === 'puff' && b.lit && Math.hypot(b.velocity[0], b.velocity[1]) > 5);
    expect(ring.length).toBeGreaterThanOrEqual(6);
    for (const k of [0, 1]) expect(Math.abs(ring.reduce((s, b) => s + b.velocity[k], 0))).toBeLessThan(1e-6);
  });

  it('throws sparks that fly, and bits of the drum', () => {
    expect(count(of(blast, 'streak'))).toBeGreaterThan(30);
    const [bits] = of(blast, 'chip');
    expect(bits.colour[0]).toBeGreaterThan(bits.colour[1] * 3);
  });
});

describe('the rest', () => {
  it('breaks a lamp into glass, and sparks only if it was lit', () => {
    for (const lit of [true, false]) {
      const b = fx.glass(0, 0, 5, 0, 1, lit);
      expect(count(of(b, 'shard'))).toBeGreaterThan(15);
      expect(count(of(b, 'streak')) > 0).toBe(lit);
    }
  });

  it('splashes as what flows there: clear water, molten rock, splinters of ice; more for a gem', () => {
    const [water, molten, ice] = (['water', 'lava', 'ice'] as const).map((f) => fx.splash(0, 0, f, false));
    expect(of(water, 'drop')[0].lit).toBe(true);
    expect(of(molten, 'drop')[0].lit).toBeFalsy();
    expect(of(ice, 'shard')[0].lit).toBe(true);
    expect(of(ice, 'drop')).toEqual([]);
    for (const flow of ['water', 'lava', 'ice'] as const) {
      expect(count(fx.splash(0, 0, flow, true))).toBeGreaterThan(count(fx.splash(0, 0, flow, false)));
      // it falls back into the hole it came out of
      for (const b of of(fx.splash(0, 0, flow, false), 'drop')) expect(b.floor).toBeLessThan(-10);
    }
  });

  it('sparkles more for a gem, and for a hot run', () => {
    const one = (gem: boolean, heat: number) => count(fx.sparkle(0, 0, [2, 1, 0.2], gem, heat));
    expect(one(true, 0)).toBeGreaterThan(one(false, 0));
    expect(one(false, 1)).toBeGreaterThan(one(false, 0));
  });

  it('throws more of a wall the worse it is hurt', () => {
    expect(count(fx.wallHit(0, 0, 1, 0, 0.9, brick))).toBeGreaterThan(count(fx.wallHit(0, 0, 1, 0, 0.1, brick)));
  });

  it('cracks a geode into its stone and its crystal', () => {
    const b = fx.geodeShards(0, 0, hollow);
    const [crystal] = of(b, 'shard');
    expect(crystal.colour[2]).toBeGreaterThan(crystal.colour[1] * 3);
    expect(count(of(b, 'chip'))).toBeGreaterThan(10);
  });
});

describe('the worst at once', () => {
  it('every barrel of any cave going off in one frame loses none of its bursts, nor overwrites one still living', () => {
    for (const id of IDS) {
      const barrels = specOf(id).barrels.length,
        all = Array.from({ length: barrels }, () => fx.explosion(0, 0, 1, hollow)).flat();
      expect(all.length, id).toBeLessThanOrEqual(EMITTERS);
      expect(count(all), id).toBeLessThanOrEqual(POOL / 2);
    }
  });

  it('nor does the widest wall coming down, or a chamber opened along the whole of its front', () => {
    for (const spec of RUN) {
      const cave = caveOf(spec.id);
      expect(count(exitFaces(cave).flatMap(([x, y]) => fx.rockBurst(x, y, 1, 0, hollow))), spec.id).toBeLessThanOrEqual(
        POOL / 2,
      );
      for (let w = 0; w < spec.walls.length; w++) {
        const all = wallTiles(cave, w).flatMap(([x, y]) => fx.wallDust(x, y, 1, 0, brick));
        expect(all.length, `${spec.id} wall ${w}`).toBeLessThanOrEqual(EMITTERS);
        expect(count(all), `${spec.id} wall ${w}`).toBeLessThanOrEqual(POOL / 2);
      }
      for (const {
        wall: [x0, y0, x1, y1],
      } of spec.secrets) {
        // a burst for each tile of the rock in front of it, at the most
        const all = Array.from({ length: (x1 - x0 + 1) * (y1 - y0 + 1) }, () =>
          fx.rockBurst(0, 0, 1, 0, hollow),
        ).flat();
        expect(all.length, `${spec.id} chamber`).toBeLessThanOrEqual(EMITTERS);
        expect(count(all), `${spec.id} chamber`).toBeLessThanOrEqual(POOL / 2);
      }
    }
  });
});
