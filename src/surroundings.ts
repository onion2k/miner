/**
 * What a cave's metal has round it to reflect: a dark place with its own lamps in it, painted here as a picture of
 * every way there is to look, a turn across and from straight up to straight down.
 *
 * The cave itself is not in it, and need not be: what is polished shows a smear of warm light, a dark gap and a hard
 * flash, and never a picture. The hard lights are what makes treasure glitter. They are small, so that of two coins
 * leaning a little differently one has a light in it and the other has not.
 *
 * Handed a cave's content and gives back numbers; nothing here draws.
 */
import type { EnvImage } from 'artshape-render/render/env';
import { lampColour } from './biomes';
import type { CaveSpec } from './cave';
import type { Rgb } from './palette';

const WIDTH = 128,
  HEIGHT = 64;

/** A light in the picture: how far round it is, in turns; how high, and how wide, in radians; and how bright. */
type Shone = readonly [round: number, up: number, wide: number, bright: number];

/** The lamps standing about, soft and low. */
const LAMPS: readonly Shone[] = [
  [0.08, 0.35, 0.22, 9],
  [0.3, 0.55, 0.16, 7],
  [0.47, 0.22, 0.3, 5],
  [0.66, 0.62, 0.2, 10],
  [0.86, 0.3, 0.18, 6],
];
/** The gap in the roof: cold, wide and dim, so that what faces up is not the colour of what faces out. */
const GAP: Shone = [0.2, 1.25, 0.42, 3.2],
  GAP_COLOUR: Rgb = [0.62, 0.78, 1];
/** The small hard ones, for a coin to flash with. */
const FLASHES: readonly Shone[] = [
  [0.03, 0.75, 0.055, 60],
  [0.21, 0.95, 0.05, 70],
  [0.38, 0.8, 0.055, 55],
  [0.55, 1.05, 0.05, 70],
  [0.72, 0.85, 0.055, 60],
  [0.92, 1.1, 0.05, 60],
];

/** A colour as bright as white is, so that a dim biome's lamps tint what is reflected and do not darken it. */
function levelled(c: Rgb): Rgb {
  const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  return c.map((x) => x / Math.max(l, 1e-3)) as Rgb;
}

export function surroundings(spec: CaveSpec): EnvImage {
  const warm = levelled(lampColour(spec, 0, 0));
  // a flash is nearly white: polish shows a lamp's glass, and not the light it throws
  const flash = warm.map((c) => 0.65 + 0.35 * c) as Rgb;
  const lights: (readonly [Shone, Rgb])[] = [
    ...LAMPS.map((l) => [l, warm] as const),
    [GAP, GAP_COLOUR],
    ...FLASHES.map((l) => [l, flash] as const),
  ];
  const data = new Float32Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    const up = Math.PI * (0.5 - (y + 0.5) / HEIGHT);
    for (let x = 0; x < WIDTH; x++) {
      const round = (x + 0.5) / WIDTH;
      // the floor gives back the lamps' own light, and the roof is far off and dark
      const base = up < 0 ? 0.3 + 0.1 * Math.cos(round * Math.PI * 6) : 0.14 + 0.1 * Math.exp(-up * 3);
      const c = [0, 1, 2].map((k) => base * (up < 0 ? 0.3 + 0.7 * warm[k] : 0.7 + 0.3 * GAP_COLOUR[k]));
      for (const [[at, high, wide, bright], colour] of lights) {
        const across = Math.abs(((round - at + 1.5) % 1) - 0.5) * Math.PI * 2 * Math.cos(up);
        const k = bright * Math.exp(-(across * across + (up - high) ** 2) / (wide * wide));
        for (let q = 0; q < 3; q++) c[q] += colour[q] * k;
      }
      data.set([c[0], c[1], c[2], 1], (y * WIDTH + x) * 4);
    }
  }
  return { width: WIDTH, height: HEIGHT, data, scale: 1 };
}
