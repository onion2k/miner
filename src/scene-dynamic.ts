/**
 * The half of the scene that moves: the coins, gems, bars and bricks where
 * the physics has them, the dozer and the drones, the shoes of their tracks
 * running round their wheels, the ribs on the running belts, the pennant, and the
 * marks the tracks have left.
 *
 * The groups are fixed once, and each frame only where everything is written
 * into them. It is handed the few things it does to the renderer as
 * functions, and never the renderer.
 *
 * Of the loose things, only what the frame can show is written, if it is told
 * what that is (`sight.ts`).
 */
import type { Mesh } from 'artshape-render/mesh/types';
import type { GameGroup } from 'artshape-render/game/renderer';
import type { BeltSpec } from './cave';
import { BLADE_AT, BLADE_RISE, TRACK_GAUGE, type Dozer } from './dozer';
import {
  ANCHORS,
  BUILDS,
  assemble,
  bladeMesh,
  machineMeshes,
  scoopMesh,
  type MachineBody,
  type MachineMeshes,
} from './machine';
import { finished, shop, separate } from './shapes';
import { SHOES, SHOE_PITCH, shoeAt, shoeMesh } from './track-shoes';
import { bucketTilt } from './scoop';
import { box, square } from './meshes';
import { COIN_LADDER, COIN_RADIUS, COIN_THICKNESS, bar, coin, cutGem, rungAt, rungLimits } from './treasure';
import { place, placeAlong, placePart, placeQuat, placeRound, placeTipped } from './matrix';
import type { LegPose } from './spider';
import type { Pressed } from './ground';
import { GEM_ALBEDO, GEODE_CRYSTAL, WALL_COLOUR, type Rgb } from './palette';
import { BAR, BARREL_KIND, BRICK_KIND, GEODE_KIND, KINDS, KIND_RADIUS, type World } from './physics';
import { MATERIAL_STRIDE } from 'artshape-render/game/renderer';
import { inSight, type Sight } from './sight';
import { drum } from './drum';
import { CLEAT, cleat, cleatsOf } from './conveyor';
import { rubble } from './masonry';
import { nodule } from './nodule';
import {
  AMETHYST,
  BARE,
  BRICKWORK,
  DRUM_PAINT,
  DULL,
  EMBER,
  GLAZED,
  GOLD,
  RIBBED,
  RIND,
  STONE,
  made,
  paintwork,
  vivid,
} from './materials';

/** What the moving scene does to the renderer. */
export interface DynamicTarget {
  setDynamic(groups: GameGroup[]): void;
  move(group: number, matrices: Float32Array, count?: number): void;
  tint(group: number, materials: Float32Array): void;
}

export interface DynamicOptions {
  bodyCapacity: number;
  /** How many of each kind past the coins can be drawn at once; the last two are gold bars and bricks. */
  kindCapacity: readonly number[];
  /** The cave's belts that can be bought, by their place in its list. */
  belts: readonly BeltSpec[];
  bots: number;
  botScale: number;
  botBladeWidth: number;
  bladeWidth: number;
  /** Whether the workshop's scoop is fitted, which is drawn in the blade's place; left out, it is not. */
  scoop?: boolean;
  paint: { colour: Rgb; roughness: number };
  /** The track marks, a page of placements each. */
  trackPages: readonly Float32Array[];
  /** How a mark on this cave's floor is drawn. */
  marks: Pressed;
}

/** A drone as it is drawn: its machine. */
export interface DrawnBot {
  dozer: Dozer;
}

export interface DynamicFrame {
  world: World;
  brickGrade: Uint8Array;
  dozer: Dozer;
  bots: readonly DrawnBot[];
  /** The belts that run, by their place in the cave's list. */
  belts: readonly number[];
  flag: boolean;
  /** The track marks: each page's count, and which pages have changed. */
  tracks: { counts: readonly number[]; dirty: ReadonlySet<number> };
  /** The Spiderdozer's legs, where they are; null on tracks. */
  legs: readonly LegPose[] | null;
  /** How a barrel is, by slot: standing, its fuse lit, or lit and in the bright half of a flash. */
  barrel: (i: number) => 'idle' | 'lit' | 'flash';
  /** How far up the scoop's bucket is and how far through pouring, both 0 to 1; left out, down and level. */
  scoop?: { lift: number; dump: number };
  t: number;
  /** What the coins are looked at from, so that each is drawn with the detail it is big enough to show; left out, with all of it. */
  eye?: CoinEye;
  /** What the frame can show, so that loose things outside it are not drawn; left out, everything is. */
  sight?: Sight;
}

/** The camera as the coins need it: a unit of the world is `scale` pixels at a distance of one. */
export interface CoinEye {
  scale: number;
  /** Where it is, or how far off every coin is to be taken to be, for timing a frame as though each lay in front of it. */
  from: readonly [number, number, number] | number;
}

/** The ribs on every belt a cave can have running at once: two of the longest have a hundred between them. */
const CLEAT_CAPACITY = 160;
/** The pennant: a pole and this many slats waving behind it. */
const FLAG_SLATS = 5;

/** The groups, in the order they are handed to the renderer. */
const COINS = 0,
  GEMS = 1,
  HULL = 5,
  DARK = 6,
  METAL = 7,
  GLASS = 8,
  BLADE = 9,
  TREADS = 10,
  BOT_HULL = 11,
  BOT_DARK = 12,
  BOT_METAL = 13,
  BOT_GLASS = 14,
  BOT_BLADE = 15,
  CLEATS = 16,
  POLE = 17,
  FLAG = 18,
  BARS = 19,
  RUBBLE = 20,
  BARRELS = 23,
  SEALS = 24,
  GEODES = 25,
  LEGS_GROUP = 26,
  /** The crystal in the geodes, whose stone is `GEODES`. */
  HEARTS = 27,
  /** The coins at every rung of their detail after the first, which is `COINS`. */
  COINS_PLAINER = 28,
  TRACKS = COINS_PLAINER + COIN_LADDER.length - 1;
/** A leg is two bones, each a placement; eight legs. */
const LEG_PARTS = 2,
  LEG_COUNT = 8;
/** What every machine is made of besides its paint, and what it pushes with; and the drones' paint, which is nobody's choice. */
const DARK_STUFF = { albedo: [0.12, 0.12, 0.13] as Rgb, roughness: 0.72, surface: DULL },
  METALWORK = { albedo: [0.56, 0.55, 0.54] as Rgb, roughness: 0.32, surface: BARE },
  GLASSWORK = { albedo: [0.035, 0.06, 0.08] as Rgb, roughness: 0.08, surface: GLAZED },
  TOOLWORK = { albedo: [0.56, 0.55, 0.54] as Rgb, roughness: 0.36, surface: BARE },
  DRONE_PAINT = { colour: [0.82, 0.83, 0.82] as Rgb, roughness: 0.45 };
/** A machine's meshes, each with its triangles' corners their own. */
const parted = (of: MachineMeshes): MachineMeshes => ({
  paint: separate(of.paint),
  dark: separate(of.dark),
  metal: separate(of.metal),
  glass: separate(of.glass),
});

/**
 * How a barrel is drawn standing, with its fuse lit, and in a flash: what its paint is multiplied by, and the colour of
 * its seals, which is what light they give; roughness last.
 */
const BARREL_LOOK = {
  idle: { paint: [0.8, 0.72, 0.72, 0.55], seals: [0.004, 0.004, 0.005, 0.75] },
  lit: { paint: [1.35, 1.1, 1, 0.5], seals: [0.75, 0.085, 0.012, 0.75] },
  flash: { paint: [5.6, 8, 6, 0.35], seals: [2.6, 1.5, 0.45, 0.75] },
};

export class DynamicScene {
  readonly groups: GameGroup[];
  /** The coins' placements, a list for each rung of their detail. */
  private readonly coinM: Float32Array[];
  private readonly gemM: Float32Array[];
  /** How many coins the last frame wrote at each rung, and how many rungs plainer than it might each is drawn. */
  private readonly coinN = new Array<number>(COIN_LADDER.length).fill(0);
  private plainer = 0;
  private readonly rubbleM: Float32Array[];
  /** The one matrix every part of the player's machine is placed by, and the drones' each. */
  private readonly machineM = new Float32Array(16);
  /** The blade's own, which rises and tips with the scoop's bucket; the rest of the machine stands still under it. */
  private readonly bladeM = new Float32Array(16);
  private bladeWidth: number;
  private scoopFitted: boolean;
  private readonly botM: Float32Array;
  private readonly shoeM: Float32Array;
  /** The machine's parts as it stands now, for whoever asks what is painted and what is not. */
  machineParts: MachineMeshes;
  /** The group the Spiderdozer's legs are drawn in. */
  readonly legsGroup = LEGS_GROUP;
  /** The group the geodes are drawn in. */
  readonly geodesGroup = GEODES;
  readonly heartsGroup = HEARTS;
  private readonly legM = new Float32Array(LEG_COUNT * LEG_PARTS * 16);
  private body: MachineBody = 'dozer';
  /** The cave's belts that can be bought, as drawn: the ones of the cave the page has swapped to. */
  private belts: readonly BeltSpec[];
  private readonly cleatM = new Float32Array(CLEAT_CAPACITY * 16);
  private readonly poleM = new Float32Array(16);
  private readonly flagM = new Float32Array(FLAG_SLATS * 16);
  private readonly counts = new Array<number>(KINDS).fill(0);
  private readonly rubble = [0, 0, 0];
  private readonly barrelM: Float32Array;
  private readonly geodeM: Float32Array;
  private readonly barrelMat: Float32Array<ArrayBuffer>;
  private readonly sealMat: Float32Array<ArrayBuffer>;
  /** How many coins, gems, bars, bricks and geodes the last frame wrote, for whoever asks what was drawn. */
  loose = 0;
  /** How far each loose kind's mesh reaches from where its body is, which is what it is in sight by. */
  private readonly reach = new Float32Array(KINDS);

  constructor(
    private readonly target: DynamicTarget,
    private readonly options: DynamicOptions,
  ) {
    const { bodyCapacity, kindCapacity, bots } = options;
    this.belts = options.belts;
    this.bladeWidth = options.bladeWidth;
    this.scoopFitted = options.scoop ?? false;
    this.coinM = COIN_LADDER.map(() => new Float32Array(bodyCapacity * 16));
    this.gemM = kindCapacity.map((n) => new Float32Array(Math.max(1, n) * 16));
    this.rubbleM = [1, 2, 3].map(() => new Float32Array(kindCapacity[BRICK_KIND] * 16));
    this.barrelM = new Float32Array(Math.max(1, kindCapacity[BARREL_KIND]) * 16);
    this.barrelMat = new Float32Array(Math.max(1, kindCapacity[BARREL_KIND]) * MATERIAL_STRIDE);
    this.sealMat = new Float32Array(this.barrelMat.length);
    this.geodeM = new Float32Array(Math.max(1, kindCapacity[GEODE_KIND]) * 16);
    this.shoeM = new Float32Array((1 + bots) * SHOES * 2 * 16);
    this.botM = new Float32Array(bots * 16);

    const machine = parted(machineMeshes());
    this.machineParts = machine;
    const drone = assemble(BUILDS.drone).meshes;
    const barrel = drum(KIND_RADIUS[BARREL_KIND]),
      geode = nodule(KIND_RADIUS[GEODE_KIND]);
    const groups: GameGroup[] = [
      this.coins(0),
      { mesh: cutGem(1), matrices: this.gemM[1], count: 0, albedo: vivid(GEM_ALBEDO[1]), ...STONE },
      { mesh: cutGem(2), matrices: this.gemM[2], count: 0, albedo: vivid(GEM_ALBEDO[2]), ...STONE },
      { mesh: cutGem(3), matrices: this.gemM[3], count: 0, albedo: vivid(GEM_ALBEDO[3]), ...STONE },
      { mesh: cutGem(4), matrices: this.gemM[4], count: 0, albedo: vivid(GEM_ALBEDO[4]), ...STONE },
      { mesh: machine.paint, matrices: this.machineM, ...paintwork(options.paint) },
      { mesh: machine.dark, matrices: this.machineM, ...DARK_STUFF },
      { mesh: machine.metal, matrices: this.machineM, ...METALWORK },
      { mesh: machine.glass, matrices: this.machineM, ...GLASSWORK },
      { mesh: this.bladeOrScoop(), matrices: this.bladeM, ...TOOLWORK },
      { mesh: shoeMesh(), matrices: this.shoeM, count: SHOES * 2, ...DARK_STUFF },
      // the robo-dozers, each a build of the drones' own
      { mesh: drone.paint, matrices: this.botM, count: 0, ...paintwork(DRONE_PAINT) },
      { mesh: drone.dark, matrices: this.botM, count: 0, ...DARK_STUFF },
      { mesh: drone.metal, matrices: this.botM, count: 0, ...METALWORK },
      { mesh: drone.glass, matrices: this.botM, count: 0, ...GLASSWORK },
      { mesh: bladeMesh(options.botBladeWidth, true), matrices: this.botM, count: 0, ...TOOLWORK },
      { mesh: cleat(), matrices: this.cleatM, count: 0, albedo: [0.62, 0.42, 0.06], roughness: 0.6, surface: RIBBED },
      { mesh: poleMesh(ANCHORS.poleHeight), matrices: this.poleM, count: 0, ...METALWORK },
      {
        mesh: box(0.4, 0.06, 0.9, true),
        matrices: this.flagM,
        count: 0,
        albedo: flagColour(options.paint.colour),
        roughness: 0.6,
      },
      // a gold bar, lying on the floor where the physics holds its ball
      {
        mesh: bar(2.6, 1.3, 0.9, KIND_RADIUS[BAR]),
        matrices: this.gemM[BAR],
        count: 0,
        ...GOLD,
      },
      // bricks off the walls, lying where the physics holds their balls
      ...([1, 2, 3] as const).map((grade) => ({
        mesh: rubble(grade),
        matrices: this.rubbleM[grade - 1],
        count: 0,
        albedo: WALL_COLOUR[grade].slice(0, 3) as Rgb,
        roughness: WALL_COLOUR[grade][3],
        surface: BRICKWORK[grade],
      })),
      // the barrels, where the physics holds their balls: the drum, and its seals, which light up with its fuse
      { mesh: barrel.body, matrices: this.barrelM, materials: this.barrelMat, count: 0, surface: DRUM_PAINT },
      { mesh: barrel.seals, matrices: this.barrelM, materials: this.sealMat, count: 0, surface: EMBER },
      // the geodes, where the physics holds their balls. Every one is the same stone: a geode's place in its group moves
      // up when one before it cracks, and one cut by its place would change as it did
      {
        mesh: geode.rind,
        matrices: this.geodeM,
        count: 0,
        albedo: [0.125, 0.11, 0.14],
        roughness: 0.85,
        surface: RIND,
      },
      // the Spiderdozer's legs, a bone a placement, from one a unit long stood along each
      { mesh: boneMesh(), matrices: this.legM, count: 0, ...DARK_STUFF },
      { mesh: geode.heart, matrices: this.geodeM, count: 0, albedo: GEODE_CRYSTAL, roughness: 0.1, surface: AMETHYST },
      // the coins too far off to show all they are, a rung a group
      ...COIN_LADDER.slice(1).map((_, k) => this.coins(k + 1)),
      // the marks the tracks have left, a page a group, so a new mark writes one page and not all of them
      ...options.trackPages.map((matrices) => ({
        mesh: square(),
        matrices,
        count: 0,
        ...options.marks,
      })),
    ];
    // Each triangle's corners its own, or this GPU now and then blends across one a hair differently from one frame to the
    // next. Not the coins': there are thousands, and they would be too many corners.
    const coins = COIN_LADDER.map((_, rung) => coinGroup(rung));
    this.groups = groups.map((g, k) => made(coins.includes(k) ? g : { ...g, mesh: separate(g.mesh) }));
    // from the meshes themselves, so that a shape made bigger is culled as bigger; the coins' at whichever rung
    // of detail reaches furthest, since a coin is asked after before its rung is chosen
    this.reach[0] = Math.max(...COIN_LADDER.map((_, rung) => reachOf(this.groups[coinGroup(rung)].mesh)));
    for (let k = 1; k <= 4; k++) this.reach[k] = reachOf(this.groups[GEMS + k - 1].mesh);
    this.reach[BAR] = reachOf(this.groups[BARS].mesh);
    this.reach[BRICK_KIND] = reachOf(this.groups[RUBBLE].mesh);
    this.reach[GEODE_KIND] = reachOf(this.groups[GEODES].mesh);
    target.setDynamic(this.groups);
  }

  /** The group of the coins at one rung of `COIN_LADDER`. */
  private coins(rung: number): GameGroup {
    return { mesh: coin(COIN_RADIUS, COIN_THICKNESS, rung), matrices: this.coinM[rung], count: 0, ...GOLD };
  }

  /** Every coin drawn so many rungs plainer than it is big enough to be. */
  setCoinDetail(less: number) {
    this.plainer = less;
  }

  /** The belts of the cave the page has come into, for the ribs on the ones that run. */
  setBelts(belts: readonly BeltSpec[]) {
    this.belts = belts;
  }

  /** Another cave's floor, for the tracks to mark: its own colour and grain. */
  setMarks(marks: Pressed) {
    for (let p = 0; p < this.options.trackPages.length; p++) Object.assign(this.groups[TRACKS + p], marks);
    this.target.setDynamic(this.groups);
  }

  /** The body the machine stands on: its tracks, or the Spiderdozer's legs. */
  setBody(body: MachineBody) {
    if (body === this.body) return;
    this.body = body;
    this.machineParts = parted(machineMeshes(body));
    this.groups[HULL].mesh = this.machineParts.paint;
    this.groups[DARK].mesh = this.machineParts.dark;
    this.groups[METAL].mesh = this.machineParts.metal;
    this.groups[GLASS].mesh = this.machineParts.glass;
    this.target.setDynamic(this.groups);
  }

  /** The player's blade as drawn: the scoop's bucket once it is fitted, else the blade. */
  private bladeOrScoop(): Mesh {
    return this.scoopFitted ? scoopMesh(this.bladeWidth) : bladeMesh(this.bladeWidth);
  }

  /** A wider blade bought. */
  setBlade(width: number) {
    this.bladeWidth = width;
    this.groups[BLADE].mesh = separate(this.bladeOrScoop());
    this.target.setDynamic(this.groups);
  }

  /** The scoop bought: its bucket is drawn where the blade was. */
  setScoop(fitted: boolean) {
    this.scoopFitted = fitted;
    this.groups[BLADE].mesh = separate(this.bladeOrScoop());
    this.target.setDynamic(this.groups);
  }

  /**
   * A new coat of paint, and a pennant that shows against it. It is kept on the groups as well as handed over, or the next
   * thing to be bought would set them again in the paint the machine came in with. From paint to plating is another
   * material altogether, and not only another colour, so for that they are set again now.
   */
  setPaint(paint: { colour: Rgb; roughness: number }) {
    const hull = this.groups[HULL],
      coat = paintwork(paint),
      another = (hull.surface?.metal ?? 0) !== (coat.surface.metal ?? 0);
    const flag = { albedo: flagColour(paint.colour), roughness: 0.6 };
    Object.assign(hull, coat);
    Object.assign(this.groups[FLAG], flag);
    if (another) this.target.setDynamic(this.groups);
    this.target.tint(HULL, new Float32Array([...coat.albedo, coat.roughness]));
    this.target.tint(FLAG, new Float32Array([...flag.albedo, flag.roughness]));
  }

  /** Everything where it is this frame. How many bodies are awake, for the counters. */
  write(f: DynamicFrame): number {
    const awake = this.bodies(f);
    this.barrels(f.world, f.barrel);
    this.machines(f);
    this.cleats(f.belts, f.t);
    this.pennant(f.dozer, f.flag, f.t);
    // only the pages of track marks that changed; the count kept on the group too, for when the groups are set again
    for (const p of f.tracks.dirty) {
      this.groups[TRACKS + p].count = f.tracks.counts[p];
      this.target.move(TRACKS + p, this.options.trackPages[p], f.tracks.counts[p]);
    }
    return awake;
  }

  private bodies({ world, brickGrade, sight, eye }: DynamicFrame): number {
    const { counts, rubble, coinM, coinN, gemM, rubbleM, geodeM, reach, plainer } = this;
    const last = COIN_LADDER.length - 1;
    // how far off a coin is still drawn at each rung; with no eye, or one that takes them all to be as far, one rung does for all
    const from = eye && typeof eye.from !== 'number' ? eye.from : null;
    const limits = from ? rungLimits(eye!.scale) : null;
    const same =
      eye && !from ? rungAt((2 * COIN_RADIUS * eye.scale) / (eye.from as number), plainer) : Math.min(last, plainer);
    coinN.fill(0);
    counts.fill(0);
    rubble.fill(0);
    let geodes = 0;
    let awake = 0;
    const { x, y, z, q, kind, alive, asleep } = world;
    for (let i = 0; i < world.count; i++) {
      if (!alive[i]) continue;
      if (!asleep[i]) awake++;
      const k = kind[i];
      // the barrels are `barrels`'s to draw, all of them
      if (k === BARREL_KIND) continue;
      // What cannot be seen is not written. What is written stays in the order the bodies are in: two coins can tie
      // in depth, and which is drawn first then says which shows, so sorting or parting them would change the picture.
      if (sight && !inSight(sight, x[i], y[i], z[i], reach[k])) continue;
      if (k === BRICK_KIND) {
        const g = brickGrade[i] - 1;
        if (rubble[g] * 16 < rubbleM[g].length) placeQuat(rubbleM[g], rubble[g]++, x[i], y[i], z[i], q, i * 4);
        continue;
      }
      if (k === GEODE_KIND) {
        if (geodes * 16 < geodeM.length) placeQuat(geodeM, geodes++, x[i], y[i], z[i], q, i * 4);
        continue;
      }
      if (k === 0) {
        let rung = same;
        if (from && limits) {
          // by where the coin is and the camera is, and nothing else: whether a thing is seen must not change how it looks
          const d = (x[i] - from[0]) ** 2 + (y[i] - from[1]) ** 2 + (z[i] - from[2]) ** 2;
          rung = 0;
          while (rung < last && d > limits[rung]) rung++;
          rung = Math.min(last, rung + plainer);
        }
        if (coinN[rung] * 16 < coinM[rung].length) placeQuat(coinM[rung], coinN[rung]++, x[i], y[i], z[i], q, i * 4);
        continue;
      }
      if (counts[k] * 16 >= gemM[k].length) continue;
      placeQuat(gemM[k], counts[k]++, x[i], y[i], z[i], q, i * 4);
    }
    this.loose = 0;
    for (let r = 0; r <= last; r++) this.hand(coinGroup(r), coinM[r], coinN[r]);
    for (let k = 1; k <= 4; k++) this.hand(GEMS + k - 1, gemM[k], counts[k]);
    this.hand(BARS, gemM[BAR], counts[BAR]);
    for (let g = 0; g < 3; g++) this.hand(RUBBLE + g, rubbleM[g], rubble[g]);
    // the same places twice: a geode is its stone and what grew in it
    this.hand(GEODES, geodeM, geodes);
    this.hand(HEARTS, geodeM, geodes);
    return awake;
  }

  /** A group of loose things handed to the renderer: only what was written this frame, which may be none. */
  private hand(group: number, matrices: Float32Array, n: number) {
    this.loose += n;
    this.target.move(group, matrices.subarray(0, n * 16), n);
  }

  /** The barrels where they are, each coloured for how it is. */
  private barrels(world: World, state: DynamicFrame['barrel']) {
    const { barrelM, barrelMat, sealMat } = this;
    const { x, y, z, q, kind, alive } = world;
    let n = 0;
    for (let i = 0; i < world.count && n * 16 < barrelM.length; i++) {
      if (!alive[i] || kind[i] !== BARREL_KIND) continue;
      placeQuat(barrelM, n, x[i], y[i], z[i], q, i * 4);
      const { paint, seals } = BARREL_LOOK[state(i)];
      barrelMat.set(paint, n * MATERIAL_STRIDE);
      sealMat.set(seals, n * MATERIAL_STRIDE);
      n++;
    }
    this.target.move(BARRELS, barrelM, n);
    this.target.move(SEALS, barrelM, n);
    if (!n) return;
    this.target.tint(BARRELS, barrelMat);
    this.target.tint(SEALS, sealMat);
  }

  private machines(f: DynamicFrame) {
    const { dozer, bots } = f;
    const { target, shoeM } = this;
    place(this.machineM, 0, dozer.x, dozer.y, 0, dozer.yaw);
    for (const g of [HULL, DARK, METAL, GLASS]) target.move(g, this.machineM);
    // the blade is at rest where the machine is; a scoop's bucket rises and tips about its lip
    const lift = f.scoop?.lift ?? 0;
    placeTipped(
      this.bladeM,
      0,
      dozer.x,
      dozer.y,
      0,
      dozer.yaw,
      BLADE_AT,
      lift * BLADE_RISE,
      bucketTilt(lift, f.scoop?.dump ?? 0),
    );
    target.move(BLADE, this.bladeM);
    // each track's shoes, gone round with how far the track has run; a drone's at its scale, its run measured in the
    // player's lengths, so that a shoe on the ground is as still under a small machine as under a big one
    const tracked = [dozer, ...bots.map((b) => b.dozer)].slice(this.body === 'spider' ? 1 : 0);
    let n = 0;
    for (const d of tracked)
      for (const [side, run] of [
        [1, d.trackLeft],
        [-1, d.trackRight],
      ])
        for (let k = 0; k < SHOES; k++) {
          const [x, z, turn] = shoeAt(k * SHOE_PITCH + run / d.scale);
          placeRound(shoeM, n++, d.x, d.y, d.yaw, x, side * TRACK_GAUGE, z, turn, d.scale);
        }
    target.move(TREADS, shoeM, n);
    // the legs: a femur from each hip to its knee, a tibia on to the foot
    const legs = this.body === 'spider' ? f.legs : null;
    const bones = legs ? Math.min(legs.length, LEG_COUNT) * LEG_PARTS : 0;
    legs?.slice(0, LEG_COUNT).forEach((l, k) => {
      placeAlong(this.legM, k * LEG_PARTS, l.hip, l.knee, 0.32);
      placeAlong(this.legM, k * LEG_PARTS + 1, l.knee, l.foot, 0.21);
    });
    this.groups[LEGS_GROUP].count = bones;
    target.move(LEGS_GROUP, this.legM, bones);
    const s = this.options.botScale;
    bots.forEach(({ dozer: b }, i) => placePart(this.botM, i, b.x, b.y, 0, b.yaw, 0, 0, 0, 0, 0, s, s, s));
    for (const g of [BOT_HULL, BOT_DARK, BOT_METAL, BOT_GLASS, BOT_BLADE]) target.move(g, this.botM, bots.length);
  }

  /** The ribs across each running belt, carried along it. */
  private cleats(belts: readonly number[], t: number) {
    let n = 0;
    for (const a of belts) {
      const s = this.belts[a];
      const yaw = Math.atan2(s.y1 - s.y0, s.x1 - s.x0),
        cx = (s.x0 + s.x1) / 2,
        cy = (s.y0 + s.y1) / 2;
      for (const along of cleatsOf(Math.hypot(s.x1 - s.x0, s.y1 - s.y0), s.speed, t)) {
        if (n === CLEAT_CAPACITY) break;
        placePart(this.cleatM, n++, cx, cy, CLEAT.at, yaw, along, 0, 0, 0, 0, 1, s.width * 0.9, 1);
      }
    }
    this.target.move(CLEATS, this.cleatM, n);
  }

  /** The pennant: a pole on the cab's roof, and slats that wave behind it, harder the faster the dozer goes. */
  private pennant(dozer: Dozer, flag: boolean, t: number) {
    if (flag) {
      const [px, py, pz] = ANCHORS.pole;
      placePart(this.poleM, 0, dozer.x, dozer.y, 0, dozer.yaw, px, py, pz);
      const wind = 0.5 + Math.min(1, Math.abs(dozer.speed) / 10);
      for (let k = 0; k < FLAG_SLATS; k++) {
        const wave = Math.sin(t * 9 * wind - k * 1.1) * 0.12 * (k + 1);
        const x = px - 0.2 - k * 0.38,
          sway = Math.cos(t * 9 * wind - k * 1.1) * 0.3;
        placePart(
          this.flagM,
          k,
          dozer.x,
          dozer.y,
          0,
          dozer.yaw,
          x,
          py + wave,
          pz + ANCHORS.poleHeight - 0.5 - k * 0.03,
          sway,
          0,
          1,
          1,
          1 - k * 0.12,
        );
      }
    }
    this.target.move(POLE, this.poleM, flag ? 1 : 0);
    this.target.move(FLAG, this.flagM, flag ? FLAG_SLATS : 0);
  }
}

/** The group the coins at a rung are drawn in. */
function coinGroup(rung: number): number {
  return rung === 0 ? COINS : COINS_PLAINER + rung - 1;
}

/** How far the furthest vertex of a mesh is from its origin. */
function reachOf({ positions }: Mesh): number {
  let far = 0;
  for (let i = 0; i < positions.length; i += 3)
    far = Math.max(far, Math.hypot(positions[i], positions[i + 1], positions[i + 2]));
  return far;
}

/** The pennant's pole, `height` tall, with a knob on the end of it. */
function poleMesh(height: number): Mesh {
  const steel = { metal: 1, tint: 0.55 };
  return finished(
    shop().turned(
      [
        [0.08, 0],
        [0.055, height - 0.12],
        [0.13, height - 0.08],
        [0.13, height],
        [0, height + 0.1],
      ],
      10,
    ),
    steel,
  );
}

/** One bone of a Spiderdozer's leg, a unit long and about a unit across: a knuckle, a shin that thins, and a ring at the far end. */
function boneMesh(): Mesh {
  return finished(
    shop().turned(
      [
        [0, -0.04],
        [0.8, -0.03],
        [1.2, 0.03],
        [1.2, 0.1],
        [0.8, 0.16],
        [0.95, 0.3],
        [0.62, 0.88],
        [0.86, 0.9],
        [0.86, 0.95],
        [0.55, 0.98],
        [0, 1],
      ],
      12,
    ),
    { metal: 0.85, tint: 1.7, rough: 0.75 },
  );
}

/** The pennant is red, unless the hull is: then it is white, so it shows. */
export function flagColour([r, g, b]: Rgb): Rgb {
  return r > 0.6 && g < 0.5 && b < 0.75 ? [0.95, 0.95, 0.95] : [0.9, 0.15, 0.15];
}
