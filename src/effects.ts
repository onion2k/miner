/**
 * The bursts of particles the game throws: glass, chips, dust, fire, sparkle.
 *
 * Each is the description of a burst and nothing more, handed back for
 * whoever draws them to emit, so this knows nothing of the renderer beyond
 * the shape of what it takes.
 *
 * What is solid, and what is smoke, is `lit`: its colour is what it is made of, and it is seen only as far as a lamp
 * reaches, as the ground it came off is. What burns is light of its own, and says so by being brighter than any
 * surface. A burst is drawn over the ones before it, so what hides goes first and what glows goes last.
 */
import type { Emit } from 'artshape-render/game/particles';
import type { Flow } from './cave';
import type { GroundLook } from './ground';
import type { Rgb } from './palette';
import { GEODE_KIND, KIND_RADIUS } from './physics';

/** How many particles the renderer keeps, and how many bursts it takes in a frame: the oldest go when the first is full, and the last asked for when the second is. */
export const POOL = 8192;
export const EMITTERS = 128;

/** What is raised when the ground is struck: dust off the floor, and bits of the rock. */
export interface Dust {
  floor: Rgb;
  rock: Rgb;
}

/** The dust of a cave, from what its ground is painted in: the mean of its shades, and paler, as anything ground fine is. */
export function dustOf(look: GroundLook): Dust {
  const mean = (tones: GroundLook['floor'], paler: number) =>
    [0, 1, 2].map((k) => Math.min(0.9, (tones.reduce((n, t) => n + t[k], 0) / tones.length) * paler + 0.02)) as Rgb;
  return { floor: mean(look.floor, 1.35), rock: mean(look.rock, 1.3) };
}

/** Stone or brick ground to dust: its own colour still, and a good deal paler, as chalk is off a dark board. */
const powdered = (c: Rgb): Rgb => c.map((v) => Math.min(0.9, v * 0.8 + 0.18)) as Rgb;

/** What every bit that is thrown and lands has in common: lit, tumbling, and lying a while where it comes to rest. */
const SOLID = { lit: true, alpha: 1, gravity: 1.5, floor: 0, bounce: 0.32, tumble: 2.2 } as const;
/** And every cloud: lit, turning slowly, and hanging. */
const CLOUD = { shape: 'puff', lit: true, floor: 0, tumble: 0.12 } as const;
/** And every spark: its own light, falling as a hot speck does. */
const SPARK = { shape: 'streak', alpha: 0 } as const;

/** A lamp knocked over: glass, and if it was lit, the last of its light going out of it as sparks. */
export function glass(x: number, y: number, z: number, dirX: number, dirY: number, lit: boolean): Emit[] {
  const out: Emit[] = [
    {
      ...SOLID,
      shape: 'shard',
      position: [x, y, z],
      velocity: [dirX * 4, dirY * 4, 4],
      spread: 7,
      count: 34,
      life: 2,
      lifeSpread: 0.3,
      size: 0.34,
      colour: [0.75, 0.86, 0.9],
      alpha: 0.9,
      tumble: 3.5,
    },
  ];
  if (lit)
    out.push(
      {
        ...CLOUD,
        position: [x, y, z],
        velocity: [dirX * 2, dirY * 2, 2.5],
        spread: 1.5,
        count: 3,
        life: 1.1,
        size: 0.5,
        growth: 0.9,
        colour: [0.5, 0.48, 0.45],
        alpha: 0.35,
        gravity: -0.05,
      },
      {
        ...SPARK,
        position: [x, y, z],
        velocity: [dirX * 3, dirY * 3, 3],
        spread: 11,
        count: 26,
        life: 0.6,
        lifeSpread: 0.4,
        size: 0.07,
        colour: [5, 3.2, 1.1],
        fade: [1.6, 0.35, 0.05],
        gravity: 0.8,
        floor: 0,
        bounce: 0.4,
      },
    );
  return out;
}

/**
 * Something banked: a spray of sparks up out of the hole, in its colour made
 * bright, longer and more the hotter the run (`heat`, 0 to 1).
 */
export function sparkle(x: number, y: number, colour: Rgb, gem: boolean, heat: number): Emit {
  return {
    ...SPARK,
    position: [x, y, 0.5],
    velocity: [0, 0, 13 + heat * 10],
    spread: 7 + heat * 7,
    count: (gem ? 40 : 9) + Math.round(heat * 28),
    life: 0.95 + heat * 0.5,
    lifeSpread: 0.4,
    size: (gem ? 0.2 : 0.15) + heat * 0.05,
    colour: colour.map((c) => c * 2.2) as Rgb,
    fade: colour,
    gravity: 0.8,
    floor: -30,
  };
}

/**
 * Something gone down a drain: a splash of what flows into it, up out of it and back, low and short, and nothing like
 * the sparkle of a bank, which is gold and climbs. Water is clear and leaves a mist, lava is molten and smokes, ice
 * comes up in splinters. A gem throws more.
 */
export function splash(x: number, y: number, flow: Flow, gem: boolean): Emit[] {
  const much = gem ? 2.4 : 1;
  const thrown: Emit = {
    position: [x, y, 0],
    velocity: [0, 0, 11],
    spread: 6.5,
    count: Math.round(12 * much),
    life: 1,
    lifeSpread: 0.25,
    size: gem ? 0.2 : 0.17,
    colour: [0.28, 0.62, 0.85],
    alpha: 0.95,
    gravity: 1,
    floor: -30,
  };
  const cloud: Emit = {
    ...CLOUD,
    position: [x, y, 0.5],
    velocity: [0, 0, 3.5],
    spread: 4,
    count: Math.round(3 * much),
    life: 0.9,
    lifeSpread: 0.3,
    size: 0.7,
    growth: 2.4,
    colour: [0.6, 0.72, 0.78],
    alpha: 0.18,
    gravity: 0.05,
  };
  if (flow === 'water') return [cloud, { ...thrown, shape: 'drop', lit: true }];
  if (flow === 'ice')
    return [
      { ...cloud, colour: [0.8, 0.88, 0.95], alpha: 0.4 },
      { ...thrown, shape: 'shard', lit: true, tumble: 3, colour: [0.75, 0.88, 0.95] },
    ];
  return [
    { ...cloud, colour: [0.12, 0.1, 0.09], alpha: 0.55, growth: 2, life: 1.3 },
    { ...thrown, shape: 'drop', colour: [6, 1.7, 0.25], fade: [1.1, 0.12, 0.02], alpha: 1 },
  ];
}

/** Bits of something broken, in two sizes: the few that are seen to be stones, and the grit that goes with them. */
function bits(
  at: Emit['position'],
  velocity: Emit['velocity'],
  spread: number,
  count: number,
  size: number,
  colour: Rgb,
): Emit[] {
  const one: Emit = {
    ...SOLID,
    shape: 'chip',
    position: at,
    velocity,
    spread,
    count,
    life: 2.4,
    lifeSpread: 0.25,
    size,
    colour,
  };
  return [one, { ...one, spread: spread * 1.3, count: Math.round(count * 1.4), size: size * 0.42, life: 1.9 }];
}

/** The rock in front of a hidden chamber bursting: stones flying on the way the dozer was going, and a cloud of their dust. */
export function rockBurst(x: number, y: number, dirX: number, dirY: number, { rock }: Dust): Emit[] {
  return [
    ...bits([x, y, 2.4], [dirX * 13, dirY * 13, 9], 11, 14, 0.62, rock),
    {
      ...CLOUD,
      position: [x, y, 2],
      velocity: [dirX * 7, dirY * 7, 4],
      spread: 9,
      count: 12,
      life: 2.6,
      lifeSpread: 0.35,
      size: 1.7,
      growth: 1.9,
      colour: powdered(rock),
      alpha: 0.36,
      gravity: 0.03,
    },
  ];
}

/** Where a brick wall stood as it comes down: bits of its bricks, and their dust, drifting on the way it was pushed. */
export function wallDust(x: number, y: number, dirX: number, dirY: number, brick: Rgb): Emit[] {
  return [
    ...bits([x, y, 3], [dirX * 5, dirY * 5, 4], 7, 6, 0.32, brick),
    {
      ...CLOUD,
      position: [x, y, 1.8],
      velocity: [dirX * 5, dirY * 5, 2.5],
      spread: 8,
      count: 9,
      life: 2.6,
      lifeSpread: 0.4,
      size: 1.6,
      growth: 1.8,
      colour: powdered(brick),
      alpha: 0.42,
      gravity: 0.03,
    },
  ];
}

/** A brick wall hit and still standing: bits of brick back toward the dozer, more the worse the wall (`gone`, 0 to 1), and dust. */
export function wallHit(x: number, y: number, dirX: number, dirY: number, gone: number, brick: Rgb): Emit[] {
  return [
    ...bits([x, y, 2.4], [-dirX * 6, -dirY * 6, 5], 6, Math.round(6 + gone * 14), 0.34, brick),
    {
      ...CLOUD,
      position: [x, y, 1.8],
      velocity: [-dirX * 3, -dirY * 3, 2],
      spread: 5,
      count: Math.round(6 + gone * 6),
      life: 1.5,
      lifeSpread: 0.35,
      size: 1,
      growth: 1.5,
      colour: powdered(brick),
      alpha: 0.45,
      gravity: 0.03,
    },
  ];
}

/** Dust off a cracking floor while it glows, or a plume while it sprays, with grit in it. */
export function fountainDust(x: number, y: number, spraying: boolean, { floor }: Dust): Emit[] {
  const dust: Emit = {
    ...CLOUD,
    position: [x, y, 0.3],
    velocity: [0, 0, spraying ? 9 : 2],
    spread: spraying ? 4 : 3,
    count: 2,
    life: 1.3,
    lifeSpread: 0.4,
    size: 0.9,
    growth: 1.5,
    colour: floor,
    alpha: 0.4,
    gravity: 0.03,
  };
  if (!spraying) return [dust];
  return [
    dust,
    {
      ...SOLID,
      shape: 'chip',
      position: [x, y, 0.4],
      velocity: [0, 0, 14],
      spread: 7,
      count: 2,
      life: 1.6,
      size: 0.17,
      colour: floor,
    },
  ];
}

/** How many ways round a blast its skirt of dust is thrown: a burst for each, so it is a ring and not a ball. */
const SKIRT = 7;

/**
 * A barrel going off: a skirt of dust along the floor, bits of drum, smoke, and the fire over it, with sparks out of the
 * lot. The fire is brightest where it is thickest and goes to a dull red at its edges and as it dies; it hides what is
 * behind it, since a hundred flames added together are only white.
 */
export function explosion(x: number, y: number, z: number, { floor }: Dust): Emit[] {
  const skirt = Array.from({ length: SKIRT }, (_, k): Emit => {
    const a = (k / SKIRT) * Math.PI * 2;
    return {
      ...CLOUD,
      position: [x + Math.cos(a) * 1.6, y + Math.sin(a) * 1.6, 0.7],
      velocity: [Math.cos(a) * 27, Math.sin(a) * 27, 1.5],
      spread: 6,
      count: 3,
      life: 1.9,
      lifeSpread: 0.35,
      size: 1.3,
      growth: 2.2,
      colour: floor,
      alpha: 0.45,
      gravity: 0.02,
    };
  });
  return [
    ...skirt,
    { ...SOLID, shape: 'chip', position: [x, y, z + 0.5], velocity: [0, 0, 13], spread: 19, count: 22, life: 2.6, lifeSpread: 0.25, size: 0.42, colour: [0.42, 0.07, 0.045], tumble: 3 }, // prettier-ignore
    {
      ...CLOUD,
      position: [x, y, z + 1.6],
      velocity: [0, 0, 10],
      spread: 11,
      count: 17,
      life: 2.4,
      lifeSpread: 0.35,
      size: 1.9,
      growth: 2.3,
      colour: [0.1, 0.09, 0.085],
      alpha: 0.75,
      gravity: -0.07,
    },
    {
      shape: 'puff',
      position: [x, y, z + 0.8],
      velocity: [0, 0, 7],
      spread: 15,
      count: 24,
      life: 0.62,
      lifeSpread: 0.35,
      size: 1.7,
      growth: 3.4,
      colour: [5.5, 1.9, 0.32],
      fade: [0.5, 0.05, 0.01],
      alpha: 0.95,
      gravity: -0.12,
      floor: 0,
      tumble: 0.3,
    },
    {
      ...SPARK,
      position: [x, y, z + 0.8],
      velocity: [0, 0, 11],
      spread: 36,
      count: 90,
      life: 1,
      lifeSpread: 0.5,
      size: 0.1,
      colour: [6, 3.2, 0.9],
      fade: [1.8, 0.3, 0.04],
      gravity: 1,
      floor: 0,
      bounce: 0.35,
    },
  ];
}

/** The rind of a geode, broken: the dull stone it is inside its colour. */
const RIND_CHIP: Rgb = [0.3, 0.25, 0.22];

/**
 * A geode cracking open: chips of its rind flung out, slivers of the crystal that lined it, a glitter of its light that
 * hangs a moment, and a puff of dust. It is all violet, since a geode is, and not any gem's colour, which the gems
 * themselves bring.
 */
export function geodeShards(x: number, y: number, { rock }: Dust): Emit[] {
  const z = KIND_RADIUS[GEODE_KIND];
  return [
    {
      ...CLOUD,
      position: [x, y, z + 0.5],
      velocity: [0, 0, 2.5],
      spread: 6,
      count: 10,
      life: 1.8,
      lifeSpread: 0.35,
      size: 1.2,
      growth: 1.6,
      colour: powdered(rock),
      alpha: 0.4,
      gravity: -0.02,
    },
    ...bits([x, y, z], [0, 0, 7], 11, 16, 0.4, RIND_CHIP),
    { ...SOLID, shape: 'shard', position: [x, y, z + 0.4], velocity: [0, 0, 8], spread: 10, count: 26, life: 2.4, lifeSpread: 0.25, size: 0.42, colour: [0.62, 0.12, 0.95], alpha: 0.95 }, // prettier-ignore
    {
      ...SPARK,
      position: [x, y, z + 0.5],
      velocity: [0, 0, 5],
      spread: 9,
      count: 40,
      life: 1.3,
      lifeSpread: 0.5,
      size: 0.08,
      colour: [3.6, 1.9, 5],
      fade: [0.9, 0.2, 1.6],
      gravity: 0.3,
      floor: 0,
    },
  ];
}

/** A lit fuse: a few sparks spitting off the top of the barrel, and a curl of smoke. */
export function fuseSparks(x: number, y: number, z: number): Emit[] {
  return [
    {
      ...CLOUD,
      position: [x, y, z + 1.3],
      velocity: [0, 0, 2.5],
      spread: 0.6,
      count: 1,
      life: 1,
      size: 0.3,
      growth: 0.7,
      colour: [0.4, 0.38, 0.36],
      alpha: 0.4,
      gravity: -0.05,
    },
    {
      ...SPARK,
      position: [x, y, z + 1.2],
      velocity: [0, 0, 5],
      spread: 7,
      count: 9,
      life: 0.4,
      lifeSpread: 0.4,
      size: 0.06,
      colour: [6, 3.4, 1],
      fade: [2, 0.4, 0.05],
      gravity: 1,
      floor: 0,
    },
  ];
}
