/**
 * What stands in a cave, as groups for the renderer: each kind of thing the biomes put there (`biomes.ts` says what and
 * where), its shape, what it is made of, and whether it bends.
 *
 * Some of a kind are lit from inside and the rest are not, and a biome says so by a colour brighter than white. That is
 * a light and not a colour: those are a group of their own, their colour brought down to one, that glows; and how much of
 * each part of the thing the light comes through is the shape's own to say.
 *
 * Two kinds are not drawn as they are placed. A pool is lava, which flows, in a rim, which does not. The neon along the
 * walls is placed a strip to each point of the terrain, which do not line up; it is drawn as tubes, joined end to end.
 */
import { FLOW_CRUST, packFlow } from 'artshape-render/game/flow';
import { MATERIAL_STRIDE, PATTERN_STRIDE, type GameGroup } from 'artshape-render/game/renderer';
import type { GroupSurface } from 'artshape-render/game/surface';
import type { GroupSway } from 'artshape-render/game/sway';
import type { Mesh } from 'artshape-render/mesh/types';
import type { Prop, PropKind } from './biomes';
import { crate, pylon, tube } from './fixtures';
import { BARK, BASALT, CASED, CLEAR_ICE, CRYSTAL, FLESH, LEAF, OBSIDIAN, PLAIN, SNOW } from './materials';
import { placePart } from './matrix';
import {
  cluster,
  columns,
  crystalSpire,
  drift,
  glint,
  grit,
  iceCrystal,
  iceSpire,
  lavaPool,
  obsidian,
  poolRim,
  seep,
} from './minerals';
import type { Rgb } from './palette';
import { canopy, cap, coral, fern, puffballs, shelf, stem, trunk, tuft, vine } from './plants';
import type { V3 } from './shapes';

/** The air that moves through a cave, for what has leaves to feel it: slow, and in gusts a chamber wide. */
export const DRAUGHT = { direction: [0.8, 0.6] as [number, number], strength: 1, gustSize: 17, gustSpeed: 3.2 };

/** How a kind of thing is drawn. */
interface PropLook {
  /** Its shape at unit size, made the first time it is asked for: the same one every time after. */
  mesh: () => Mesh;
  surface: GroupSurface;
  /** How much light one that is lit gives out, where its shape says it comes through. */
  glow?: number;
  sway?: GroupSway;
  /**
   * Too low for its shadow to be seen, or flat, so it throws none: every lamp that throws shadows would draw it again, and
   * there are hundreds. It darkens the floor where it stands all the same, since that is not done with shadows.
   */
  low?: true;
  /** What is round a pool. */
  rim?: () => Mesh;
}

/** A thing made once, when it is first wanted. There is one for each kind and there will be no more. */
function once<T>(make: () => T): () => T {
  let made: T | undefined;
  return () => (made ??= make());
}

export const PROP_LOOKS: Record<PropKind, PropLook> = {
  fern: { mesh: once(fern), surface: LEAF, sway: { strength: 0.13, from: 0.05, height: 0.8 } },
  tuft: { mesh: once(tuft), surface: LEAF, sway: { strength: 0.08, height: 0.55 }, low: true },
  canopy: { mesh: once(canopy), surface: LEAF, sway: { strength: 0.08, height: 0.85 } },
  vine: { mesh: once(vine), surface: LEAF },
  trunk: { mesh: once(trunk), surface: BARK },
  stem: { mesh: once(() => stem(8, 1.05, false)), surface: FLESH, low: true },
  cap: { mesh: once(() => cap(9, 3, 0.45)), surface: FLESH, glow: 1.3, low: true },
  shroomStem: { mesh: once(() => stem(10, 1.35, true)), surface: FLESH },
  shroomCap: { mesh: once(() => cap(15, 9, 0.5)), surface: FLESH, glow: 1.4 },
  shelf: { mesh: once(shelf), surface: FLESH, low: true },
  spores: { mesh: once(puffballs), surface: PLAIN, low: true },
  gills: { mesh: once(coral), surface: FLESH, low: true },
  crystal: { mesh: once(iceCrystal), surface: CLEAR_ICE, glow: 1 },
  icicle: { mesh: once(iceSpire), surface: CLEAR_ICE },
  snow: { mesh: once(drift), surface: SNOW },
  column: { mesh: once(columns), surface: BASALT },
  shard: { mesh: once(obsidian), surface: OBSIDIAN },
  pool: { mesh: once(lavaPool), surface: { ...BASALT, glow: 3.2 }, rim: once(poolRim), low: true },
  seep: { mesh: once(seep), surface: PLAIN, glow: 4, low: true },
  cluster: { mesh: once(cluster), surface: CRYSTAL, glow: 1.3 },
  spire: { mesh: once(crystalSpire), surface: CRYSTAL, glow: 1.3 },
  glint: { mesh: once(glint), surface: CRYSTAL, glow: 1.2, low: true },
  grit: { mesh: once(grit), surface: CRYSTAL, low: true },
  crate: { mesh: once(crate), surface: CASED },
  // its lamp is always on, and red whatever it is painted, so the paint it is mixed from is made up for here
  pylon: { mesh: once(pylon), surface: { ...CASED, glow: 9 } },
  neon: { mesh: once(tube), surface: PLAIN, glow: 3.2, low: true },
};

/** Lava in a pool: hotter than what runs along the floor, its crust thinner and in smaller pieces, turning over slowly. World units. */
const POOL_LAVA = {
  albedo: [0.03, 0.017, 0.015] as Rgb,
  second: [1, 0.25, 0.03] as Rgb,
  glow: 6,
  scale: 1.5,
  speed: 0.14,
};
/** The colour of the lava, which the rim round it is when it is hot. */
const HOT: Rgb = [1, 0.3, 0.045];

const brightest = (c: Rgb) => Math.max(...c);
/** A colour brought down to no more than white. */
const held = (c: Rgb): Rgb => {
  const most = Math.max(1, brightest(c));
  return [c[0] / most, c[1] / most, c[2] / most];
};
/** What one that is lit is coloured: the same, but stronger, since a light washes out the colour of what it is in. */
const deep = (c: Rgb): Rgb => held(c).map((v) => v ** 1.7) as Rgb;

/** Everything that stands in a cave, as it is drawn: what bends and what does not each in groups of one kind. */
export function dressing(props: readonly Prop[]): GameGroup[] {
  const kinds = new Map<PropKind, Prop[]>();
  for (const p of props) {
    const list = kinds.get(p.kind);
    if (list) list.push(p);
    else kinds.set(p.kind, [p]);
  }
  const out: GameGroup[] = [];
  for (const [kind, list] of kinds) {
    if (kind === 'pool') out.push(...pools(list));
    else if (kind === 'neon') out.push(tubes(list));
    else {
      const { mesh, surface, glow, sway, low } = PROP_LOOKS[kind];
      const how = { ...(sway && { sway }), ...(low && { shadow: false }) };
      const lit = list.filter((p) => brightest(p.colour) > 1),
        dull = list.filter((p) => brightest(p.colour) <= 1);
      if (dull.length) out.push({ ...standing(mesh(), dull), surface, ...how });
      if (lit.length) out.push({ ...standing(mesh(), lit), surface: { ...surface, glow }, ...how });
    }
  }
  return out;
}

/** A shape at every place some things stand, each the colour and the roughness it is. */
function standing(mesh: Mesh, props: readonly Prop[]) {
  const matrices = new Float32Array(props.length * 16),
    materials = new Float32Array(props.length * MATERIAL_STRIDE);
  props.forEach((p, i) => {
    placePart(matrices, i, p.x, p.y, p.z, p.yaw, 0, 0, 0, 0, p.tilt, ...p.size);
    materials.set([...(brightest(p.colour) > 1 ? deep : held)(p.colour), p.roughness], i * MATERIAL_STRIDE);
  });
  return { mesh, matrices, materials, count: props.length };
}

/** The lava in the pools, and their rims. */
function pools(props: readonly Prop[]): GameGroup[] {
  const { mesh, rim, surface } = PROP_LOOKS.pool;
  const { matrices, count } = standing(mesh(), props);
  const patterns = new Float32Array(props.length * PATTERN_STRIDE),
    clinker = new Float32Array(props.length * MATERIAL_STRIDE);
  props.forEach((p, i) => {
    // a flow is drawn in the shape's own units, so what is to be alike in the world is not in a pool twice as wide
    const wide = p.size[0];
    packFlow(patterns, i * PATTERN_STRIDE, {
      kind: FLOW_CRUST,
      scale: POOL_LAVA.scale * wide,
      speed: POOL_LAVA.speed / wide,
      glow: POOL_LAVA.glow,
      second: [...POOL_LAVA.second],
    });
    clinker.set([...HOT, 0.85], i * MATERIAL_STRIDE);
  });
  return [
    { mesh: mesh(), matrices, patterns, albedo: [...POOL_LAVA.albedo], roughness: 0.8, count, shadow: false },
    { mesh: rim!(), matrices: matrices.slice(), materials: clinker, count, surface, shadow: false },
  ];
}

/** One length of tube: from one place to another, and what colour it shines. */
export interface Tube {
  from: V3;
  to: V3;
  colour: Rgb;
}

/** Two strips this near each other are one place in the line, and two no further apart than this are next to each other in it. */
const SAME = 0.6,
  NEXT = 2.3;

/**
 * The strips of neon joined up. Those that are all but in one place are taken as one; then each is joined to the nearest
 * of its own colour that has an end free, the nearest pairs first, so that a line runs on and never branches; and the
 * line is drawn straight through its own small wanderings.
 */
export function strung(strips: readonly Prop[]): Tube[] {
  const places: { at: V3; n: number; colour: Rgb; next: number[] }[] = [];
  const between = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const alike = (a: Rgb, b: Rgb) => a[0] === b[0] && a[1] === b[1];
  for (const p of strips) {
    const at: V3 = [p.x, p.y, p.z];
    const same = places.find((q) => alike(q.colour, p.colour) && between(q.at, at) < SAME);
    if (same) {
      same.at = same.at.map((v, k) => (v * same.n + at[k]) / (same.n + 1)) as V3;
      same.n++;
    } else places.push({ at, n: 1, colour: p.colour, next: [] });
  }
  const pairs: [number, number, number][] = [];
  for (let a = 0; a < places.length; a++)
    for (let b = a + 1; b < places.length; b++) {
      const far = between(places[a].at, places[b].at);
      if (far < NEXT && alike(places[a].colour, places[b].colour)) pairs.push([far, a, b]);
    }
  pairs.sort((p, q) => p[0] - q[0]);
  // which run each place is in, so that none is closed on itself but a long one, round a block of the wall
  const run = places.map((_, i) => i),
    size = places.map(() => 1);
  const root = (i: number): number => (run[i] === i ? i : (run[i] = root(run[i])));
  const joined: [number, number][] = [];
  for (const [, a, b] of pairs) {
    if (places[a].next.length > 1 || places[b].next.length > 1) continue;
    const [p, q] = [root(a), root(b)];
    if (p === q && size[p] < 8) continue;
    if (p !== q) {
      run[p] = q;
      size[q] += size[p];
    }
    places[a].next.push(b);
    places[b].next.push(a);
    joined.push([a, b]);
  }
  for (let pass = 0; pass < 2; pass++) {
    const eased = places.map(({ at, next }) =>
      next.length < 2 ? at : (at.map((v, k) => v * 0.5 + (places[next[0]].at[k] + places[next[1]].at[k]) * 0.25) as V3),
    );
    places.forEach((p, i) => (p.at = eased[i]));
  }
  return joined.map(([a, b]) => ({ from: places[a].at, to: places[b].at, colour: places[a].colour }));
}

/** The neon, as lengths of tube laid from one place to the next. */
function tubes(strips: readonly Prop[]): GameGroup {
  const { mesh, surface, glow } = PROP_LOOKS.neon;
  const list = strung(strips);
  const matrices = new Float32Array(list.length * 16),
    materials = new Float32Array(list.length * MATERIAL_STRIDE);
  list.forEach(({ from, to, colour }, i) => {
    const [dx, dy, dz] = [0, 1, 2].map((k) => to[k] - from[k]),
      flat = Math.hypot(dx, dy);
    // its length is along its own Y, which is a quarter turn on from the way it is headed
    placePart(
      matrices,
      i,
      (from[0] + to[0]) / 2,
      (from[1] + to[1]) / 2,
      (from[2] + to[2]) / 2,
      Math.atan2(dy, dx) - Math.PI / 2,
      0,
      0,
      0,
      0,
      Math.atan2(dz, flat),
      1,
      Math.hypot(flat, dz),
      1,
    );
    materials.set([...held(colour), 0.3], i * MATERIAL_STRIDE);
  });
  return { mesh: mesh(), matrices, materials, count: list.length, surface: { ...surface, glow }, shadow: false };
}
