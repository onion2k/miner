/**
 * What lights the cave each frame, and the glows laid over it.
 *
 * The cave is pitch black: what is seen is what a lamp or a machine's lights
 * fall on. The dozer's headlights, which cast shadows, and a
 * small light over its cab; the lamps still standing in rooms in play that
 * are near enough the screen to show; the lamps over the hole; each drone's
 * lights and turning beacon; a cracking floor's glow; the red line that
 * seals the room behind; the magnet.
 *
 * The glows are screen-space layers: the hole as something goes down it, a
 * cracking floor, the sealing line, a lamp's glass, and the magnet's reach.
 *
 * Built into a pool of lights and a buffer of glows for whoever draws them;
 * nothing here draws.
 */
import { ANCHORS } from './machine';
import { EFFECT_STRIDE } from 'artshape-render/game/renderer';
import { LightPool } from 'artshape-render/game/lights';
import type { HoleSpec, Lamp } from './cave';
import { HOLE_LAMP_HEIGHT, LAMP_LIGHTS, lampPower, lampsInView, type View } from './lamps';
import { project } from './matrix';
import type { CastingLamp } from './sight';
import { beat, type FeatureLight } from './biomes';
import type { Rgb } from './palette';

/**
 * The headlights' beam, which begins past the blade's face and over its lip: shone from the lenses it falls on the back
 * of the machine's own blade, and throws the blade's shadow over all it is for. It is one beam for the two of them. Two
 * a hood's width apart cost a second shadow map, a sixth of the frame from high up, and each washed out the other's shadow.
 */
const BEAM = {
  at: [4.8, 0, 3.5] as [number, number, number],
  dip: -0.27,
  radius: 64,
  intensity: 24,
  inner: 14,
  outer: 38,
};
/** What a lens lights of itself: the nose it is in, and the back of the blade a little. */
const LENS = { radius: 4, intensity: 1.2 };
/** The light the lamps over a hole throw down between them, from a little above them. No shadow: nothing stands under it to cast one. */
/** What wells up out of a hole as something goes down it: a light down in the shaft, on the shaft's own walls. */
const WELL_LIGHT = { z: -6, reach: 3.4, intensity: 12, colour: [0.62, 1.0, 0.4] as Rgb };
const HOLE_LIGHT = { z: HOLE_LAMP_HEIGHT + 3, radius: 46, intensity: 9, cone: [22, 40] as [number, number] };
/** A headlight's glass, the player's or a drone's. */
const HEADLIGHT: Rgb = [1.0, 0.92, 0.7];
/** The lamps' warmth past their own colour: a flame's and not a bulb's. */
const LAMP_TINT: Rgb = [1.0, 0.82, 0.58];

/** Room kept in the pool past the lamps and the features, for the machines' own lights and the rest. */
const RESERVED = 24;
/** The most feature lights lit at once. */
const FEATURE_LIGHTS = 48;

/** A machine with lights: where it is and which way it faces. */
export interface Lit {
  x: number;
  y: number;
  yaw: number;
  /** The machine's size against the player's; left out, the player's. Its lights sit where its parts are, at that scale. */
  scale?: number;
}

/** A cracking floor, as it glows. */
export interface Glowing {
  x: number;
  y: number;
  /** 0 to 1. */
  glow: number;
  /** Whether it is about to go, when it flickers. */
  warning: boolean;
}

export interface LightState {
  t: number;
  view: View;
  dozer: Lit;
  bots: readonly Lit[];
  lamps: readonly Lamp[];
  lampOn: (k: number) => boolean;
  /** The colour of a lamp's light. */
  lampColour: (k: number) => Rgb;
  /** How far each carries, and how bright it is (`lampPower`): the usual, left out. */
  lampPower?: { reach: number; bright: number };
  /** The lights that are part of the biomes, and whether each is lit: its room open. */
  features: readonly FeatureLight[];
  featureOn: (k: number) => boolean;
  fountains: readonly Glowing[];
  /** The last room's vein, glowing once the cave is done. */
  vein: { x: number; y: number } | null;
  /** Where the line that seals the room behind is, while the player is at the next gate. */
  sealing: [number, number] | null;
  magnet: { x: number; y: number; radius: number; strength: number } | null;
  /** The barrels with their fuses lit, and whether each is in the bright half of a flash. */
  fuses: readonly { x: number; y: number; z: number; flash: boolean }[];
  /** Blasts still lighting the cave, and how much of their light is left, 1 to 0. */
  blasts: readonly { x: number; y: number; z: number; left: number }[];
  /** The holes, and the lamps hanging over each (`holeLamps`), in the same order. */
  holes: readonly HoleSpec[];
  holeLamps: readonly (readonly [number, number][])[];
  /** How bright each hole glows, 0 to 3. */
  holePulse: readonly number[];
  /** How much of a point the eye sees past the rock, 0 to 1 (`hidden.ts`), for the glows, which know of none: all of it, left out. */
  seen?: (x: number, y: number, z: number) => number;
}

/** A point in a machine's frame, in the world: turned to its heading, at its scale, from where it stands. */
function onMachine(m: Lit, [ax, ay, az]: readonly number[]): [number, number, number] {
  const c = Math.cos(m.yaw),
    s = Math.sin(m.yaw),
    k = m.scale ?? 1;
  return [m.x + (c * ax - s * ay) * k, m.y + (s * ax + c * ay) * k, az * k];
}

export class SceneLights {
  readonly lights: LightPool;
  readonly quads: Float32Array<ArrayBuffer>;
  /** How many glows are in `quads`. */
  count = 0;
  /** The lights that cast a shadow, by index in the pool. */
  readonly shadowed: number[] = [];
  /** The same lamps as they stand, for working out what their shadows can reach: see `sight.ts`. */
  readonly casting: CastingLamp[] = [];
  /** The lamps lit near the eye this frame, nearest first. */
  readonly lampsLit: number[] = [];
  /** The biomes' lights lit near the eye this frame, nearest first. */
  readonly featuresLit: number[] = [];
  constructor(
    lightCapacity: number,
    private readonly effectCapacity: number,
  ) {
    this.lights = new LightPool(lightCapacity);
    this.quads = new Float32Array(effectCapacity * EFFECT_STRIDE);
  }

  /**
   * Which lamps and features were lit are numbers of the cave the lights were built for. A page that swaps
   * to another cave lets go of them, or what reads them before the next frame is built finds no such lamp.
   */
  forget() {
    this.lampsLit.length = 0;
    this.featuresLit.length = 0;
  }

  build(s: LightState): this {
    this.placeLights(s);
    this.placeGlows(s);
    return this;
  }

  private placeLights(s: LightState) {
    const { lights, shadowed } = this;
    const { t, dozer } = s;
    lights.clear();
    shadowed.length = 0;
    this.casting.length = 0;
    const c = Math.cos(dozer.yaw),
      sn = Math.sin(dozer.yaw);
    // the headlamps: a little light where each lens is, and the beam of the two of them, which casts the shadow
    for (const lamp of ANCHORS.headlamps) lights.add({ position: onMachine(dozer, lamp), colour: HEADLIGHT, ...LENS });
    const position = onMachine(dozer, BEAM.at),
      direction: [number, number, number] = [c, sn, BEAM.dip],
      { radius, intensity, inner, outer } = BEAM;
    shadowed.push(lights.add({ position, radius, colour: HEADLIGHT, intensity, direction, cone: [inner, outer] }));
    this.casting.push({ position, direction, outer, radius });
    // a small light over the cab, so the machine can be seen in the dark: it lights the dozer, not the floor
    lights.add({
      position: onMachine(dozer, ANCHORS.cabLight),
      radius: 7,
      colour: [1.0, 0.9, 0.75],
      intensity: 1.2,
    });
    // the biomes' lights near enough the screen to show, the nearest first, as many as are allowed
    this.featuresLit.length = 0;
    lampsInView(s.features, s.featureOn, { ...s.view, reach: 20 }, this.featuresLit);
    this.featuresLit.length = Math.min(this.featuresLit.length, FEATURE_LIGHTS);
    for (const k of this.featuresLit) {
      const f = s.features[k];
      lights.add({
        position: [f.x, f.y, f.z],
        radius: f.radius,
        colour: f.colour,
        intensity: f.intensity * beat(f, t),
      });
    }
    // the lamps whose light reaches the screen, the nearest the eye first, as many as fit
    const room = Math.max(0, lights.capacity - RESERVED - lights.count);
    const { reach, bright } = s.lampPower ?? lampPower({});
    for (const k of lampsInView(s.lamps, s.lampOn, { ...s.view, reach }, this.lampsLit).slice(
      0,
      Math.min(LAMP_LIGHTS, room),
    )) {
      const l = s.lamps[k];
      const flicker = 0.92 + 0.08 * Math.sin(t * 13 + k * 7) * Math.sin(t * 3.1 + k);
      lights.add({
        position: [l.x, l.y, l.height],
        radius: reach,
        colour: s.lampColour(k).map((c, q) => c * LAMP_TINT[q]) as Rgb,
        intensity: bright * flicker,
      });
    }
    // The lamps hanging over each hole, green-white: they light the hole, its rim and what goes down
    // it from above, so it can be found in the dark. Only while the hole is near enough the screen
    // for their light to show.
    for (let k = 0; k < s.holes.length; k++) {
      const hole = project(s.view.viewProjection, s.holes[k].x, s.holes[k].y, 0);
      if (!hole || Math.abs(hole[0]) >= 1.5 || Math.abs(hole[1]) >= 1.5) continue;
      const { x, y } = s.holes[k],
        { z, ...light } = HOLE_LIGHT;
      lights.add({ position: [x, y, z], direction: [0, 0, -1], colour: [0.72, 1.0, 0.66], ...light });
      const pulse = s.holePulse[k];
      if (pulse > 0.02)
        lights.add({
          position: [x, y, WELL_LIGHT.z],
          radius: s.holes[k].radius * WELL_LIGHT.reach,
          colour: WELL_LIGHT.colour,
          intensity: WELL_LIGHT.intensity * pulse,
        });
      for (const [x, y] of s.holeLamps[k])
        lights.add({ position: [x, y, HOLE_LAMP_HEIGHT - 0.6], radius: 36, colour: [0.7, 1.0, 0.6], intensity: 1.4 });
    }
    if (s.vein)
      lights.add({
        position: [s.vein.x, s.vein.y, 5.5],
        radius: 12,
        colour: [1.0, 0.7, 0.3],
        intensity: 1.6 + 0.4 * Math.sin(t * 7),
      });
    for (const b of s.bots) {
      const bc = Math.cos(b.yaw),
        bs = Math.sin(b.yaw);
      lights.add({ position: onMachine(b, ANCHORS.droneLamp), colour: HEADLIGHT, ...LENS });
      lights.add({
        position: onMachine(b, BEAM.at),
        radius: 44,
        colour: [1.0, 0.92, 0.7],
        intensity: 10,
        direction: [bc, bs, -0.24],
        cone: [20, 36],
      });
      // the beacon, turning
      const beat = 0.5 + 0.5 * Math.sin(t * 6 + b.x);
      lights.add({
        position: onMachine(b, ANCHORS.beacon),
        radius: 9,
        colour: [1.0, 0.45, 0.1],
        intensity: 1 + 2 * beat,
      });
    }
    for (const f of s.fountains) {
      if (f.glow <= 0) continue;
      const flicker = f.warning ? 0.7 + 0.3 * Math.sin(t * 30) : 1;
      lights.add({
        position: [f.x, f.y, 2],
        radius: 10 + f.glow * 14,
        colour: [1.0, 0.55, 0.2],
        intensity: f.glow * 5 * flicker,
      });
    }
    if (s.sealing) {
      // the line that seals the room behind, down the corridor ahead: a red light on it, pulsing
      const [sx, sy] = s.sealing;
      lights.add({ position: [sx, sy, 3], radius: 20, colour: [1.0, 0.25, 0.1], intensity: 3 + 2.5 * Math.sin(t * 8) });
    }
    // a barrel going off lights up everything round it for a moment, and a lit one flashes red
    for (const b of s.blasts)
      lights.add({
        position: [b.x, b.y, b.z + 3],
        radius: 40,
        colour: [1.0, 0.6, 0.25],
        intensity: 60 * b.left * b.left,
      });
    for (const f of s.fuses)
      lights.add({
        position: [f.x, f.y, f.z + 1.5],
        radius: 9,
        colour: [1.0, 0.2, 0.08],
        intensity: f.flash ? 6 : 1.5,
      });
    const m = s.magnet;
    if (m)
      lights.add({
        position: [m.x, m.y, 1.2],
        radius: m.radius * 0.8,
        colour: [0.45, 0.7, 1.0],
        intensity: 0.6 + m.strength * 0.03,
      });
  }

  private placeGlows(s: LightState) {
    const { quads, effectCapacity } = this;
    const { t } = s;
    const seen = s.seen ?? (() => 1);
    const vp = s.view.viewProjection;
    let n = 0;
    const put = (values: number[]) => {
      quads.set(values, n * EFFECT_STRIDE);
      n++;
    };
    for (let k = 0; k < s.holes.length; k++) {
      const h = s.holes[k],
        pulse = s.holePulse[k];
      const p = pulse > 0.02 ? project(vp, h.x, h.y, 0) : null;
      if (!p) continue;
      // a hole is dark like the rest, and flares only as something goes down it
      const size = ((h.radius * 2.2) / p[2]) * (1 + pulse * 0.5);
      put([p[0], p[1], size * 0.9, pulse * 0.05, 0.5, 1.0, 0.35, 1.8]);
    }
    for (const f of s.fountains) {
      if (f.glow <= 0) continue;
      const q = project(vp, f.x, f.y, 0.2);
      if (!q || n >= effectCapacity) continue;
      put([
        q[0],
        q[1],
        (6 / q[2]) * (0.6 + f.glow * 0.6),
        f.glow * (f.warning ? 0.5 + 0.3 * Math.sin(t * 30) : 1.2),
        1.0,
        0.5,
        0.15,
        2.2,
      ]);
    }
    if (s.sealing && n < effectCapacity) {
      const q = project(vp, s.sealing[0], s.sealing[1], 0.2);
      if (q) put([q[0], q[1], 14 / q[2], 0.5 + 0.3 * Math.sin(t * 8), 1.0, 0.25, 0.1, 1.6]);
    }
    // each lamp lit near the eye, a glow round its head: the light is in the glass, not on it
    for (const k of this.lampsLit) {
      if (n >= effectCapacity - 1) break;
      const l = s.lamps[k];
      const q = project(vp, l.x, l.y, l.height);
      if (!q || Math.abs(q[0]) > 1.2 || Math.abs(q[1]) > 1.2) continue;
      const clear = seen(l.x, l.y, l.height);
      if (clear) put([q[0], q[1], 3.2 / q[2], (0.4 + 0.1 * Math.sin(t * 13 + k * 7)) * clear, 1.0, 0.75, 0.4, 2.0]);
    }
    // each biome light that glows, a glow round it: a crystal's, a mushroom's, a pool's, a beacon's
    for (const k of this.featuresLit) {
      const f = s.features[k];
      if (!f.glow || n >= effectCapacity - 1) continue;
      const q = project(vp, f.x, f.y, f.z);
      if (!q || Math.abs(q[0]) > 1.2 || Math.abs(q[1]) > 1.2) continue;
      const clear = seen(f.x, f.y, f.z);
      if (!clear) continue;
      const b = beat(f, t);
      put([q[0], q[1], (f.glow / q[2]) * (0.7 + 0.3 * b), 0.6 * b * clear, f.colour[0], f.colour[1], f.colour[2], 1.8]);
    }
    for (const round of s.holeLamps) {
      for (const [x, y] of round) {
        if (n >= effectCapacity - 1) break;
        const q = project(vp, x, y, HOLE_LAMP_HEIGHT - 0.6);
        if (!q || Math.abs(q[0]) > 1.2 || Math.abs(q[1]) > 1.2) continue;
        const clear = seen(x, y, HOLE_LAMP_HEIGHT - 0.6);
        if (clear) put([q[0], q[1], 3.5 / q[2], 0.4 * clear, 0.7, 1.0, 0.6, 2.0]);
      }
    }
    for (const f of s.fuses) {
      if (!f.flash || n >= effectCapacity) continue;
      const q = project(vp, f.x, f.y, f.z + 1.2);
      const clear = seen(f.x, f.y, f.z + 1.2);
      if (q && clear) put([q[0], q[1], 4 / q[2], 0.9 * clear, 1.0, 0.3, 0.1, 2.0]);
    }
    for (const b of s.blasts) {
      if (n >= effectCapacity) break;
      const q = project(vp, b.x, b.y, b.z + 1);
      // the flash of it, and gone while the fire is still there to be seen
      const flash = Math.max(0, b.left * 2 - 1);
      if (q && flash) put([q[0], q[1], (26 / q[2]) * (1.5 - flash * 0.5), flash * flash * 1.6, 1.0, 0.62, 0.28, 1.6]);
    }
    const m = s.magnet;
    if (m && n < effectCapacity) {
      const q = project(vp, m.x, m.y, 0.2);
      if (q)
        put([
          q[0],
          q[1],
          (m.radius * 1.1) / q[2],
          0.08 + m.strength * 0.004 + 0.03 * Math.sin(t * 5),
          0.45,
          0.7,
          1.0,
          1.0,
        ]);
    }
    this.count = n;
  }
}
