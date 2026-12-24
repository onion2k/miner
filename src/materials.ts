/**
 * What things are made of, as the renderer's surface material takes it: only numbers, so that the still scene and the
 * moving one dress what they draw from the same drawer.
 *
 * The cave has something for a metal to reflect (`surroundings.ts`), and all that is drawn is `lit`: it shows only as
 * far as a lamp reaches the place, or the whole cave would shine faintly in its own dark. The rock, the floor and the
 * machines are dull and worn. What is worth money is not: it keeps its colour and its polish, so it is found by eye.
 */
import type { GameGroup } from 'artshape-render/game/renderer';
import type { GroupSurface } from 'artshape-render/game/surface';
import type { Rgb } from './palette';
import { CAST, CRUST, ICED, PLATES, ROCK, SCRATCHED, TRODDEN } from './surfaces';

/** Anything with no more to say of itself: matte, or as glossy as its roughness makes it. */
export const PLAIN: GroupSurface = { lit: 1 };
/** Bare steel. */
export const STEEL: GroupSurface = { metal: 1, lit: 1 };
/** Lacquer over a colour: a machine's paint, a barrel's. */
export const PAINTED: GroupSurface = { coat: 0.12, coatRoughness: 0.12, lit: 1 };
/** The steel under a machine's paint and grime, where its edges are worn through to it. */
const UNDER = { colour: [0.42, 0.41, 0.4] as Rgb, metal: 1, roughness: 0.34 };
/** A machine's own: the dull dark stuff of it, and its bare metal, whose corners say how much of each is metal. */
export const DULL: GroupSurface = {
  lit: 1,
  relief: CAST,
  scale: 0.5,
  slope: 0.7,
  cavity: 0.55,
  space: 'local',
  worn: { ...UNDER, amount: 0.7 },
};
export const BARE: GroupSurface = {
  lit: 1,
  relief: SCRATCHED,
  scale: 0.42,
  slope: 0.9,
  cavity: 0.6,
  space: 'local',
  worn: { colour: [0.66, 0.65, 0.63], metal: 1, roughness: 0.26, amount: 0.6 },
};
/** A window, which is all gloss, and a lamp's lens, whose corners say it gives light. */
export const GLAZED: GroupSurface = { coat: 1, coatRoughness: 0.04, glow: 24, lit: 1 };

/** A barrel's paint: older than any machine's, and gone to rust and not to steel where it has gone. */
export const DRUM_PAINT: GroupSurface = {
  ...PAINTED,
  coat: 0.05,
  relief: CAST,
  scale: 0.36,
  slope: 0.6,
  cavity: 0.65,
  space: 'local',
  worn: { colour: [0.19, 0.08, 0.035], metal: 0, roughness: 0.92, amount: 1 },
};
/** What gives its own light, as far as its colour is bright: a barrel's seals, which are black until they are hot. */
export const EMBER: GroupSurface = { glow: 3, lit: 1 };
/** A lamp's iron, whose corners say what colour it is painted, and its glass, which is what is lit. */
export const LAMP_IRON: GroupSurface = { ...DULL, scale: 0.6 };
export const LAMP_GLASS: GroupSurface = { coat: 1, coatRoughness: 0.05, glow: 3, lit: 1 };

/**
 * A wall's bricks, by how hard they are: clay, gone pale at its edges; dressed stone; and stone bound in iron, whose straps
 * have rusted and are bright only where they are rubbed. Laid on each brick and not on the wall, so that one that is knocked
 * off it is the same brick.
 */
export const BRICKWORK: Record<1 | 2 | 3, GroupSurface> = {
  1: {
    lit: 1,
    relief: CAST,
    scale: 0.55,
    slope: 1.5,
    cavity: 0.9,
    space: 'local',
    worn: { colour: [0.4, 0.2, 0.12], metal: 0, roughness: 0.95, amount: 1 },
  },
  2: {
    lit: 1,
    relief: ROCK,
    scale: 0.42,
    slope: 0.9,
    cavity: 0.9,
    space: 'local',
    worn: { colour: [0.52, 0.51, 0.49], metal: 0, roughness: 0.95, amount: 0.9 },
  },
  3: {
    lit: 1,
    relief: CAST,
    scale: 0.6,
    slope: 1.2,
    cavity: 0.8,
    space: 'local',
    worn: { ...UNDER, amount: 0.8 },
  },
};
/** The mortar they are laid in. */
export const MORTAR: GroupSurface = { lit: 1, relief: TRODDEN, scale: 0.3, slope: 1.4, cavity: 0.8 };

/** A geode's stone, and the crystal in it, which has a little light of its own so that it is found in the dark. */
export const RIND: GroupSurface = {
  lit: 1,
  relief: ROCK,
  scale: 0.24,
  slope: 1.3,
  cavity: 0.9,
  space: 'local',
  worn: { colour: [0.36, 0.34, 0.37], metal: 0, roughness: 0.9, amount: 0.8 },
};
export const AMETHYST: GroupSurface = { metal: 0.55, coat: 0.85, coatRoughness: 0.04, glow: 0.4, lit: 0.9 };

/** A belt's rubber, which has nothing on it to show that it stands still; the steel it runs in; and that with lamps on it. */
export const RUBBER: GroupSurface = { coat: 0.12, coatRoughness: 0.5, lit: 1 };
/** The paint on a belt's ribs, worn through to the rubber, and just bright enough of itself that a belt is seen to run where no lamp reaches. */
export const RIBBED: GroupSurface = {
  lit: 1,
  glow: 0.05,
  worn: { colour: [0.045, 0.043, 0.04], metal: 0, roughness: 0.8, amount: 1 },
};

/**
 * What the ground is made of, by name, for a cave to ask for. They are fixed to the world and not to what wears them, so
 * that a floor, the mouth of a hole in it and a track's mark on it are one field with no line where they meet.
 */
export const SKINS = {
  rock: { lit: 1, relief: ROCK, scale: 0.105, slope: 1.35, cavity: 0.9 },
  /** Rock worn to a floor: the same, its cracks further apart. */
  bedrock: { lit: 1, relief: ROCK, scale: 0.07, slope: 1, cavity: 0.85 },
  trodden: { lit: 1, relief: TRODDEN, scale: 0.13, slope: 2.2, cavity: 1 },
  crust: { lit: 1, relief: CRUST, scale: 0.05, slope: 1.7, cavity: 0.95 },
  ice: { lit: 1, relief: ICED, scale: 0.05, slope: 1.2, cavity: 0.7, coat: 0.35, coatRoughness: 0.16 },
  // a panel to a tile of the cave, which is four across: two of them are eight
  panels: { lit: 1, relief: PLATES, scale: 0.125, slope: 1.1, cavity: 0.85 },
  /** The same bolted over rock, which has pulled it out of true: less is made of it, or it looks crumpled. */
  hull: { lit: 1, relief: PLATES, scale: 0.125, slope: 0.6, cavity: 0.7 },
} satisfies Record<string, GroupSurface>;
export type SkinName = keyof typeof SKINS;

/** Gold, for the coins and the bars: a metal's colour is what it reflects, so it is deeper than the paint it was. */
export const GOLD: { albedo: Rgb; roughness: number; surface: GroupSurface } = {
  albedo: [1.0, 0.53, 0.085],
  roughness: 0.2,
  // a little of its shine is kept where no lamp reaches, as the gems' is, or a coin left in the dark is a brown spot
  surface: { metal: 1, lit: 0.8 },
};
/** A cut stone: it reflects in its own colour with a clear face over it, and is never quite out. */
export const STONE: { roughness: number; surface: GroupSurface } = {
  roughness: 0.05,
  surface: { metal: 0.9, coat: 0.5, coatRoughness: 0.03, glow: 0.07, lit: 0.8 },
};

/** What stands in a cave, by what it is made of (`dressing.ts`). A leaf is waxy, and all else that grows is not. */
export const LEAF: GroupSurface = { coat: 0.3, coatRoughness: 0.4, lit: 1 };
/** Laid on a trunk before it is stretched to its height, so that its cracks run up it. */
export const BARK: GroupSurface = { lit: 1, relief: ROCK, scale: 0.55, slope: 1.4, cavity: 0.9, space: 'local' };
export const FLESH: GroupSurface = { coat: 0.45, coatRoughness: 0.28, lit: 1 };
export const SNOW: GroupSurface = { lit: 1, relief: TRODDEN, scale: 0.22, slope: 0.6, cavity: 0.25 };
/** Clear ice, and the crystal of a geode: they reflect in their own colour, as a cut stone does, with a clear face over it. */
export const CLEAR_ICE: GroupSurface = { metal: 0.45, coat: 0.9, coatRoughness: 0.06, lit: 0.9 };
export const CRYSTAL: GroupSurface = { metal: 0.65, coat: 0.7, coatRoughness: 0.04, lit: 0.9 };
/** Black glass out of a flow, and the rock that cooled slower beside it. */
export const OBSIDIAN: GroupSurface = { coat: 1, coatRoughness: 0.05, lit: 1 };
export const BASALT: GroupSurface = { lit: 1, relief: CAST, scale: 0.35, slope: 0.9, cavity: 0.7 };
/** A crate or a mast that has been about: painted, and through to the steel at its edges. */
export const CASED: GroupSurface = {
  coat: 0.1,
  coatRoughness: 0.2,
  lit: 1,
  relief: CAST,
  scale: 0.9,
  slope: 0.5,
  cavity: 0.5,
  space: 'local',
  worn: { ...UNDER, amount: 0.9 },
};
export const GIRDER: GroupSurface = { ...CASED, relief: SCRATCHED, scale: 0.3, slope: 0.8, cavity: 0.7 };
export const GIRDER_LIT: GroupSurface = { ...GIRDER, glow: 5 };
/** The steel round a hole, which everything in the cave has been dragged over: rust where it is not rubbed, with its arrows and its lamps lit. */
export const COLLAR_STEEL: GroupSurface = {
  ...GIRDER,
  coat: 0.03,
  scale: 0.22,
  slope: 1.3,
  cavity: 0.9,
  glow: 5,
  worn: { colour: [0.16, 0.075, 0.035], metal: 0, roughness: 0.92, amount: 1 },
};

/** As smooth as this or smoother, a machine is not painted but plated. */
const PLATED = 0.1;

/**
 * A coat of paint from the shop, on a machine. Lacquer lightens what is under it, so it is laid on deeper than its swatch,
 * and not as glossy, since it works in a mine; its edges are worn to the steel. The smoothest is no paint at all: a plating
 * of metal, that shows the cave in itself.
 */
export function paintwork(paint: {
  colour: Rgb;
  roughness: number;
}): Required<Pick<GameGroup, 'roughness' | 'surface'>> & { albedo: Rgb } {
  if (paint.roughness <= PLATED)
    return { albedo: paint.colour.map((c) => c * 0.86) as Rgb, roughness: 0.09, surface: STEEL };
  return {
    albedo: paint.colour.map((c) => c ** 1.7 * 0.9) as Rgb,
    // a mine takes the shine off, and off the dull ones most
    roughness: Math.min(0.75, Math.max(0.2, paint.roughness * 2 - 0.25)),
    surface: {
      ...PAINTED,
      coat: 0.08,
      relief: CAST,
      scale: 0.3,
      slope: 0.45,
      cavity: 0.5,
      space: 'local',
      worn: { ...UNDER, amount: 1 },
    },
  };
}

/** A stone's colour, a third stronger than it is told apart by, since a reflection waters it down. */
export function vivid(c: Rgb): Rgb {
  const grey = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  return c.map((x) => Math.max(0, grey + (x - grey) * 1.35) * 0.85) as Rgb;
}

/** A group with something to be made of: what it says of itself, or plain. A pattern is drawn without: the renderer takes one or the other. */
export function made(group: GameGroup): GameGroup {
  return group.surface || group.patterns ? group : { ...group, surface: PLAIN };
}
