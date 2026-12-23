/**
 * The half of the scene that does not move: the rock and floor and the
 * stones on them, the hole, the brick walls still standing, the lamps, and
 * the belts that run.
 *
 * Built as groups for the renderer from the cave and what has become of it,
 * and built again whenever any of that changes: a wall hit, a lamp knocked
 * over. The ground, which is slow to build, only when a chamber has been
 * broken into or the way out opened, which is all that changes it; the rest
 * is quick. The ground is handed over in spans, since there is far more of
 * it than is seen at once.
 */
import { FLOW_CRUST, FLOW_DRIFT, FLOW_RIPPLE, packFlow } from 'artshape-render/game/flow';
import { MATERIAL_STRIDE, PATTERN_STRIDE, type GameGroup } from 'artshape-render/game/renderer';
import type { Mesh } from 'artshape-render/mesh/types';
import { LAMP_HEIGHT, type Cave } from './cave';
import { FLOW_LOOK, LAVA_LIGHT, RIDE, flowLights } from './currents';
import { WALL_STRENGTH } from './economy';
import { HOLE_CORD, HOLE_LAMP_HEIGHT, holeLamps, lampPose } from './lamps';
import { GROUND, groundPaint, painted } from './ground';
import { box } from './meshes';
import { mouthOf } from './mouth';
import { hide, identity, place, placePart } from './matrix';
import { FLOOR_TONES, GEM_ALBEDO, ROCK_TONES, WALL_COLOUR, type Rgb } from './palette';
import { BAR } from './physics';
import { spanned } from './spans';
import { seenFrom } from './hidden';
import { buildTerrain, pitsOf, type Samples, type Terrain } from './terrain';
import {
  biomeStyle,
  decorate,
  groundLook,
  lampColour,
  runwayFeatures,
  tint,
  type Decor,
  type FeatureLight,
} from './biomes';
import { dressing } from './dressing';
import { conveyor } from './conveyor';
import { LAID, bedded, brick, ingot, mortar, type Grade } from './masonry';
import { hash } from './noise';
import { BRICK_SIZE, layBricks, standingBricks } from './walls';
import { hangingLamp, lampCage, lampGlass, lampPost, runwayStud } from './lanterns';
import {
  BRICKWORK,
  GIRDER,
  GIRDER_LIT,
  GOLD,
  LAMP_GLASS,
  LAMP_IRON,
  MORTAR,
  RUBBER,
  SKINS,
  STONE,
  made,
  vivid,
} from './materials';
import { join, separate } from './shapes';
import { boulder, spire } from './stones';
import { cutGem } from './treasure';

/**
 * How wide a square of the ground is that is drawn or left out whole: 16 tiles. Squares of 32 and 48 units timed
 * the same as this and cost more draws.
 */
const SPAN_SIDE = 64;

/** The renderer's kind of flowing surface for each of the game's. */
const FLOW_KIND = { ripple: FLOW_RIPPLE, crust: FLOW_CRUST, drift: FLOW_DRIFT } as const;
/** How thick a current's strip is, and how far its top stands over the level of the floor, which is never higher than nought. */
const STRIP_THICK = 0.2,
  STRIP_TOP = 0.08;

/** A stone this big across is a boulder, and is looked at; smaller, it is grit, and there are thousands. */
const BOULDER = 0.7;
/** What the stones are made of: the rock they fell from, its cracks finer for being near, and fixed to each and not the world. */
const BROKEN_STONE = { ...SKINS.rock, scale: 0.3, slope: 0.9, space: 'local' as const };

/** The glass of a lamp knocked over: black, or it would go on giving light. Roughness last. */
const DEAD_GLASS = [0.003, 0.003, 0.004, 0.2];

/** What has become of the cave, as the static scene is drawn from it. */
export interface StaticState {
  /** The way out is open. */
  open: boolean;
  secrets: readonly boolean[];
  walls: readonly boolean[];
  wallDamage: readonly number[];
  lampsBroken: readonly number[];
  /** The belts bought and running, by their place in the cave's list. */
  belts: readonly number[];
}

export class StaticScene {
  private readonly meshes = {
    boulders: [1, 2, 3].map((seed) => separate(boulder(seed, true))),
    grit: [1, 2, 3].map((seed) => separate(boulder(seed, false))),
    spire: separate(spire()),
    bricks: { 1: brick(1), 2: brick(2), 3: brick(3) },
    ingot: ingot(),
    mortar: mortar(),
    studs: [1, 2, 3, 4].map(cutGem),
    stud: runwayStud(),
    post: lampPost(LAMP_HEIGHT),
    cage: lampCage(),
    glass: lampGlass(),
    hanging: hangingLamp(HOLE_CORD),
  };
  /**
   * Each current's strip, and a bank's for a stream: meshes of their real size, since a flowing surface is
   * drawn from the mesh's own units and one stretched to fit would have its ripples stretched with it.
   */
  private readonly strips: { bed: Mesh; bank: Mesh | null }[];
  /** Each belt that can be bought, whole, for the same reason: made when it first runs. */
  private readonly conveyors = new Map<number, ReturnType<typeof conveyor>>();
  /** The lights along the currents that give light, the same every time. */
  private readonly flowLit: FeatureLight[];
  /** The lamps hanging over the holes, all together. */
  private readonly overHoles: [number, number][];
  private terrain: {
    key: string;
    features: FeatureLight[];
    ground: GameGroup[];
    samples: Samples;
    indices: number;
  } | null = null;

  constructor(private readonly cave: Cave) {
    this.strips = cave.currents.map((c) => {
      const length = Math.hypot(c.x1 - c.x0, c.y1 - c.y0);
      return {
        bed: box(length, c.width, STRIP_THICK),
        bank: c.flow === 'water' ? box(length, FLOW_LOOK.water.foamWidth, STRIP_THICK) : null,
      };
    });
    this.flowLit = cave.currents.flatMap((c) =>
      flowLights(c).map(([x, y], k): FeatureLight => ({
        x,
        y,
        z: LAVA_LIGHT.z,
        colour: [...LAVA_LIGHT.colour],
        radius: LAVA_LIGHT.radius,
        intensity: LAVA_LIGHT.intensity,
        beat: 'flicker',
        // the flow glows of itself: a glow on the screen over each light would be a row of lamps down it
        glow: 0,
        phase: k * 0.37,
        biome: 'lava',
      })),
    );
    this.overHoles = holeLamps(cave.holes).flat();
  }

  /** The lights that are part of the biomes, and the runway's along the cuttings, as the terrain last built stands. */
  get features(): readonly FeatureLight[] {
    return this.terrain?.features ?? [];
  }

  /** How many indices the rock and the floor come to with none of them left out, as the terrain last built stands. */
  get rockIndices(): number {
    return this.terrain?.indices ?? 0;
  }

  /** How much of a point is seen from `eye` past the rock, 0 to 1, as the terrain last built stands. */
  seen(eye: readonly number[], x: number, y: number, z: number): number {
    return this.terrain ? seenFrom(this.terrain.samples, eye, x, y, z) : 1;
  }

  /**
   * Everything that does not move. `whole` gives the same groups in the same order without their spans, so that all
   * of it is drawn: for measuring the machine, and for comparing with what is culled.
   */
  groups(state: StaticState, whole = false): GameGroup[] {
    const ground = this.ground(state);
    const rest = [
      // the currents are always there, so they come before what comes and goes; the belts, which are bought, are last
      ...this.currents(),
      ...this.lamps(state),
      ...this.walls(state),
      ...this.belts(state),
    ];
    return [...(whole ? ground.map(({ spans: _, ...group }) => group) : ground), ...rest.map(made)];
  }

  /**
   * The rock and the floor, the stones and spires on them, what grows in the biomes and the runway's fittings.
   * Made with the terrain and handed over again as it is until the terrain is built again, so a wall hit places
   * no stone. All but the fittings, and what bends in the draught, are in spans.
   */
  private ground(state: StaticState): GameGroup[] {
    const key = state.secrets.map((r) => (r ? 1 : 0)).join('') + (state.open ? 'o' : '');
    if (this.terrain?.key !== key) {
      const { spec } = this.cave;
      const built = buildTerrain(this.cave, [...state.secrets], biomeStyle(spec), state.open);
      const decor = decorate(spec, built.samples),
        runway = runwayFeatures(this.cave, state.open);
      // put together here, once, so the lighting is not handed a new list every frame
      const features = [...decor.lights, ...runway, ...this.flowLit];
      const indices = built.groups.reduce((n, g) => n + g.mesh.indices.length, 0);
      this.terrain = { key, features, ground: this.laid(built, decor, runway), samples: built.samples, indices };
    }
    return this.terrain.ground;
  }

  /** The groups of a ground just built. */
  private laid(terrain: Terrain, decor: Decor, runway: readonly FeatureLight[]): GameGroup[] {
    const { cave } = this,
      look = groundLook(cave.spec),
      pits = pitsOf(cave);
    const paint = groundPaint(look, pits);
    const [floor, rock] = painted(terrain, paint);
    // the holes and then the drains, as `pitsOf` has them
    const mouths = pits.map((p, k) => mouthOf(p, terrain.rims[k], paint, k >= cave.holes.length));
    const surface: GameGroup[] = [
      {
        mesh: join(floor, ...mouths.map((m) => m.brink)),
        matrices: identity(),
        ...GROUND,
        surface: SKINS[look.skin.floor],
      },
      { mesh: rock, matrices: identity(), ...GROUND, surface: SKINS[look.skin.rock] },
      { mesh: join(...mouths.map((m) => m.shaft)), matrices: identity(), ...GROUND, surface: SKINS.rock },
    ];
    const stones = [this.meshes.boulders, this.meshes.grit].flatMap((meshes, small) =>
      meshes.map((mesh, shape): GameGroup => {
        const mine = terrain.stones.filter((st) => st.shape === shape && st.size[0] < BOULDER === (small === 1));
        const [m, mat] = pool(mine.length);
        mine.forEach((st, i) => {
          placePart(m, i, st.x, st.y, st.z, st.yaw, 0, 0, 0, 0, st.tilt, st.size[0], st.size[1], st.size[2]);
          const base = tint(
            cave.spec,
            (st.rock ? ROCK_TONES[1] : FLOOR_TONES[0]).slice(0, 3) as Rgb,
            st.x,
            st.y,
            (b) => (st.rock ? b.stone.rock : b.stone.floor),
          );
          const k = 0.75 + st.shade * 0.5;
          mat.set([base[0] * k, base[1] * k, base[2] * k, 0.9], i * MATERIAL_STRIDE);
        });
        return { mesh, matrices: m, materials: mat, count: mine.length, surface: BROKEN_STONE };
      }),
    );
    const [spireM, spireMat] = pool(terrain.spires.length);
    terrain.spires.forEach((sp, i) => {
      placePart(spireM, i, sp.x, sp.y, sp.z, sp.yaw, 0, 0, 0, 0, sp.tilt, sp.radius, sp.radius, sp.height);
      const k = 0.8 + sp.shade * 0.4;
      const top = tint(
        this.cave.spec,
        ROCK_TONES[2].slice(0, 3) as Rgb,
        sp.x,
        sp.y,
        (b) => b.rock[2].slice(0, 3) as Rgb,
      );
      spireMat.set([top[0] * k, top[1] * k, top[2] * k, 0.85], i * MATERIAL_STRIDE);
    });
    const stood = dressing(decor.props);
    const standing: GameGroup[] = [
      ...stones,
      {
        mesh: this.meshes.spire,
        matrices: spireM,
        materials: spireMat,
        count: terrain.spires.length,
        surface: SKINS.rock,
      },
      ...stood.filter((g) => !g.sway),
    ];
    return [
      ...surface.map((g) => spanned({ ...g, mesh: separate(g.mesh) }, SPAN_SIDE, 'triangles')),
      ...standing.map((g) => spanned(g, SPAN_SIDE, 'placements')),
      // what bends would bend out of its box, so it is in none and is drawn whole
      ...stood.filter((g) => g.sway),
      ...this.fittings(runway),
    ].map(made);
  }

  /** The runway lights' fittings: a stud under each, its lens amber so it reads in the dark. */
  private fittings(runway: readonly FeatureLight[]): GameGroup[] {
    const [m, mat] = pool(runway.length);
    runway.forEach((l, i) => {
      placePart(m, i, l.x, l.y, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1);
      mat.set([1, 0.5, 0.12, 0.4], i * MATERIAL_STRIDE);
    });
    return [{ mesh: this.meshes.stud, matrices: m, materials: mat, count: runway.length, surface: LAMP_GLASS }];
  }

  /** The lamps: a post each, standing or lying where it fell, a head on it, its glass dark on one knocked over; and those over the hole. */
  private lamps(state: StaticState): GameGroup[] {
    const { lamps } = this.cave;
    const [postM] = pool(lamps.length),
      [headM, glassMat] = pool(lamps.length);
    lamps.forEach((l, k) => {
      const down = state.lampsBroken.includes(k);
      const pose = lampPose(l, k, down);
      placePart(postM, k, ...pose.post, pose.yaw, 0, 0, 0, 0, pose.pitch, 1, 1, pose.postScale);
      placePart(headM, k, ...pose.head, pose.yaw, 0, 0, 0, 0, pose.pitch, 1, 1, 1);
      // the glass the colour of the lamp's light, which a biome's lamps change
      const light = lampColour(this.cave.spec, l.x, l.y),
        bright = Math.max(...light);
      glassMat.set(
        down ? DEAD_GLASS : [light[0] / bright, light[1] / bright, light[2] / bright, 0.2],
        k * MATERIAL_STRIDE,
      );
    });
    // the lamps over the hole, each on a cord that goes up into the dark
    const { overHoles } = this;
    const [hungM] = pool(overHoles.length);
    overHoles.forEach(([x, y], i) => placePart(hungM, i, x, y, HOLE_LAMP_HEIGHT, 0, 0, 0, 0));
    const { post, cage, glass, hanging } = this.meshes;
    // the iron is painted on the meshes themselves, over a white that is only there to be painted
    const iron = { albedo: [1, 1, 1] as Rgb, roughness: 0.55, surface: LAMP_IRON };
    return [
      { mesh: hanging.iron, matrices: hungM, count: overHoles.length, ...iron },
      {
        mesh: hanging.glass,
        matrices: hungM,
        count: overHoles.length,
        albedo: [0.7, 1, 0.62],
        roughness: 0.2,
        surface: LAMP_GLASS,
      },
      { mesh: post, matrices: postM, count: lamps.length, ...iron },
      { mesh: cage, matrices: headM, count: lamps.length, ...iron },
      { mesh: glass, matrices: headM, materials: glassMat, count: lamps.length, surface: LAMP_GLASS },
    ];
  }

  /**
   * The brick walls still standing, each brick a shade off the next and showing the beating the
   * wall has taken. A gold brick is gold, and a gem set in a wall sits in the top of its brick.
   */
  private walls(state: StaticState): GameGroup[] {
    const { walls } = this.cave.spec;
    const bricks: { b: ReturnType<typeof standingBricks>[number]; grade: Grade; lie: number }[] = [];
    const standing = walls.flatMap((_, w) => (state.walls[w] ? [] : [w]));
    for (const w of standing) {
      const { grade } = walls[w];
      const hurt = state.wallDamage[w] / WALL_STRENGTH[grade];
      // which way round each is laid is by its place in its wall, so that it is the same however it is knocked about
      standingBricks(this.cave, w, hurt).forEach((b, i) =>
        bricks.push({ b, grade: grade, lie: Math.floor(hash(w * 131 + i, 6, 5) * 4) }),
      );
    }
    /** One brick's place, laid one way or the other end first and either way up, which leaves it leaning as it was. */
    const lay = (m: Float32Array, i: number, { b, lie }: (typeof bricks)[number]) =>
      placePart(
        m,
        i,
        b.x,
        b.y,
        b.z,
        b.yaw + (lie & 1 ? Math.PI : 0),
        0,
        0,
        0,
        0,
        (lie & 1 ? -b.tilt : b.tilt) + (lie & 2 ? Math.PI : 0),
        b.length / LAID,
      );
    const gold = bricks.filter(({ b }) => b.treasure === BAR),
      plain = bricks.filter(({ b }) => b.treasure !== BAR);
    const [goldM] = pool(gold.length);
    gold.forEach((g, i) => lay(goldM, i, { ...g, lie: g.lie & 1 }));
    // each grade the cave has is bricks of its own shape and stuff, whether or not a wall of it still stands
    const laid = [...new Set(walls.map((w) => w.grade))].map((grade): GameGroup => {
      const mine = plain.filter((p) => p.grade === grade);
      const [m, mat] = pool(mine.length);
      const [r, g, bl, rough] = WALL_COLOUR[grade];
      mine.forEach((p, i) => {
        lay(m, i, p);
        const k = p.b.shade;
        mat.set([r * k, g * k, bl * k, rough], i * MATERIAL_STRIDE);
      });
      return {
        mesh: this.meshes.bricks[grade],
        matrices: m,
        materials: mat,
        count: mine.length,
        surface: BRICKWORK[grade],
      };
    });
    const [bedM] = pool(standing.length);
    standing.forEach((w, i) => {
      const { x, y, z, yaw, size } = bedded(
        layBricks(this.cave, w),
        state.wallDamage[w] / WALL_STRENGTH[walls[w].grade],
      );
      placePart(bedM, i, x, y, z, yaw, 0, 0, 0, 0, 0, ...size);
    });
    // each stone is cut its own way, so a kind of them is a group
    const studs = this.meshes.studs.map((mesh, k): GameGroup => {
      const mine = plain.filter(({ b }) => b.treasure === k + 1);
      const [m] = pool(mine.length);
      mine.forEach(({ b }, i) =>
        placePart(m, i, b.x, b.y, b.z + BRICK_SIZE[2] / 2, 0, 0, 0, 0, 0, 0, 0.45, 0.45, 0.45),
      );
      return { mesh, matrices: m, count: mine.length, albedo: vivid(GEM_ALBEDO[k + 1]), ...STONE };
    });
    return [
      ...laid,
      {
        mesh: this.meshes.mortar,
        matrices: bedM,
        count: standing.length,
        albedo: [0.15, 0.138, 0.122],
        roughness: 0.95,
        surface: MORTAR,
      },
      { mesh: this.meshes.ingot, matrices: goldM, count: gold.length, ...GOLD },
      ...studs,
    ];
  }

  /**
   * Each running belt: its bed, what it stands in, and what it delivers over. With two belts in a cave, the last is
   * what says where each one delivers, and it is taller than the bed so it shows on both sides.
   */
  private belts(state: StaticState): GameGroup[] {
    const out: GameGroup[] = [];
    for (const a of state.belts) {
      const s = this.cave.spec.belts[a].spec;
      if (!this.conveyors.has(a)) this.conveyors.set(a, conveyor(Math.hypot(s.x1 - s.x0, s.y1 - s.y0), s.width));
      const { bed, frame, mark } = this.conveyors.get(a)!;
      const yaw = Math.atan2(s.y1 - s.y0, s.x1 - s.x0);
      const middle = new Float32Array(16),
        end = new Float32Array(16);
      place(middle, 0, (s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, 0, yaw);
      place(end, 0, s.x1, s.y1, 0, yaw);
      out.push({ mesh: bed, matrices: middle, albedo: [0.05, 0.048, 0.045], roughness: 0.75, surface: RUBBER });
      out.push({ mesh: frame, matrices: middle, albedo: [0.5, 0.5, 0.5], roughness: 0.5, surface: GIRDER });
      out.push({ mesh: mark, matrices: end, albedo: [0.5, 0.5, 0.5], roughness: 0.5, surface: GIRDER_LIT });
    }
    return out;
  }

  /**
   * Each current, as what flows: a strip its own size laid along it, level with the floor, drawn as the
   * renderer's flowing surface, whose pattern runs along the strip's own length at the pace of what the
   * current carries. A stream has foam along each bank, a narrow strip of its own, so its edge shows where no
   * light falls on the water. Drawn for as long as the cave stands, since a current is never switched off.
   */
  private currents(): GameGroup[] {
    const out: GameGroup[] = [];
    this.cave.currents.forEach((c, k) => {
      const { bed, bank } = this.strips[k];
      const yaw = Math.atan2(c.y1 - c.y0, c.x1 - c.x0);
      const cx = (c.x0 + c.x1) / 2,
        cy = (c.y0 + c.y1) / 2;
      const look = FLOW_LOOK[c.flow];
      const speed = c.speed * RIDE;
      const laid = (across: number, lift: number) => {
        const m = new Float32Array(16);
        // across is to the left of the flow; the strip is turned to lie along it and is not scaled
        const x = cx - Math.sin(yaw) * across,
          y = cy + Math.cos(yaw) * across;
        placePart(m, 0, x, y, STRIP_TOP - STRIP_THICK + lift, yaw, 0, 0, 0, 0, 0, 1, 1, 1);
        return m;
      };
      const flowing = (scale: number, second: Rgb) =>
        packFlow(new Float32Array(PATTERN_STRIDE), 0, {
          kind: FLOW_KIND[look.kind],
          scale,
          speed,
          glow: look.glow,
          second,
        });
      out.push({
        mesh: bed,
        matrices: laid(0, 0),
        patterns: flowing(look.scale, [...look.second]),
        albedo: [...look.albedo],
        roughness: look.roughness,
      });
      if (bank && c.flow === 'water') {
        const water = FLOW_LOOK.water;
        // foam with the water showing through it at the ripples' crests, a hair above the stream so the two do not fight
        for (const side of [-1, 1])
          out.push({
            mesh: bank,
            matrices: laid((side * c.width) / 2, 0.01),
            patterns: flowing(water.foamScale, [...water.second]),
            albedo: [...water.foam],
            roughness: 0.6,
          });
      }
    });
    return out;
  }
}

/** Placements and materials for `n` of something, at least one of each, the one hidden if there are none. */
function pool(n: number): [Float32Array, Float32Array] {
  const m = new Float32Array(Math.max(1, n) * 16);
  if (!n) hide(m, 0);
  return [m, new Float32Array(Math.max(1, n) * MATERIAL_STRIDE)];
}
