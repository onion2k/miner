/**
 * Pushminer: a bulldozer in a cave full of coins, and a hole to push them
 * into. Drawn on the game path of artshape-render — a forward renderer that
 * redraws everything every frame and instances the thousands of coins as
 * one draw each.
 *
 * This is the page: the renderer, the sound, the controls, the camera and
 * the counters, round the game in `game.ts`, which knows none of them. What
 * the game says has happened is turned here into sparkle, dust, sound and
 * words on the screen. See "How it is put together" in the README.
 */
import { createContext } from 'artshape-render/gpu/context';
import { Orbit } from 'artshape-render/gpu/camera';
import { bakeEnvironment, type Environment } from 'artshape-render/render/env';
import { GameRenderer } from 'artshape-render/game/renderer';
import type { Emit } from 'artshape-render/game/particles';
import { buildCave, headingTurn, nearHole, type Cave, type CaveSpec } from './cave';
import { runCapacity } from './stock';
import { RUN } from './caves';
import { TRACK_GAUGE } from './dozer';
import { Input } from './input';
import { TouchControls, isTouchDevice } from './touch';
import { DRAUGHT } from './dressing';
import { Economy, MAX_DRONES, WALL_NAME, browserStore, renderShop } from './economy';
import { BOT_SCALE, BOT_SPEC } from './tools';
import { Sound } from './audio';
import { COIN_LADDER } from './treasure';
import { qualityLadder } from './quality';
import { surroundings } from './surroundings';
import { floorHeight, pitsOf } from './terrain';
import { TrackMarks } from './tracks';
import { SpiderGait } from './spider';
import { FUSE } from './barrels';
import { DRAIN_NOTE_RUN, EXIT_OPEN_NOTE, arrivalNote, drainNote, progressText } from './progress';
import { COLLAR_WIDTH } from './collar';
import { drainFlow } from './currents';
import { cardOf, ledgerOf, runLine, type Row } from './ledger';
import { cameraFacing, floorImage, minimapView, type MinimapView } from './minimap';
import { FALLOFF_HALF, holeLamps, lampOn, lampPower } from './lamps';
import { stashBehind, wallTiles } from './walls';
import { StaticScene } from './scene-static';
import { BUILDS, socketsOf } from './machine';
import { DynamicScene } from './scene-dynamic';
import { makeReliefs } from './surfaces';
import { SHOE_PITCH } from './track-shoes';
import { SceneLights } from './lighting';
import { sightOf } from './sight';
import { CameraRig, CAMERA_HOME } from './camera';
import { calibrate, frameCost } from './calibrate';
import { Hud, setupPad } from './hud';
import { WALL_COLOUR, kindColour, type Rgb } from './palette';
import * as fx from './effects';
import { Wake } from './wake';
import { airParticle, biomeAt, featureParticle, groundLook, lampColour } from './biomes';
import { pressed } from './ground';
import { Game, type GameEvents } from './game';
import { createApi, type PushminerApi } from './debug';

declare global {
  interface Window {
    pushminer?: PushminerApi;
  }
}

/** One world unit is ten centimetres: a coin two across is a big cartoon coin. */
const MM_PER_UNIT = 100;
const LIGHT_CAPACITY = 256;
const EFFECT_CAPACITY = 256;
/** The marks the tracks leave in the floor, the player's and the drones': pages of them, and how many a page. */
const TRACK_PAGES = 16,
  TRACK_PAGE = 1024;
/**
 * What drawing one frame may cost at load, CPU and GPU together, before the
 * picture steps down (`quality.ts`): half a 60 Hz frame, leaving the rest for the
 * physics and the browser. `?quality=0`…`6` skips the measuring and picks a step,
 * and `?coins=0`…`3` a rung of the coins with nothing else given up.
 */
const RENDER_BUDGET_MS = 8;
/** The dust in the air, low and thin: seen only where a light that casts a shadow shines through it. */
const DUST = {
  density: 0.005,
  base: 0,
  height: 10,
  colour: [0.92, 0.84, 0.72] as [number, number, number],
  ambient: 0,
  anisotropy: 0.35,
  reach: 160,
  steps: 16,
  cones: 0.3,
};
/** How much harder the engine works for each thing before the blade: flat out at about seventy. */
const WORK_A_BODY = 0.006;
/** How many places near the eye are tried each frame for something drifting in a biome's air. */
const AIR_TRIES = 4;
/** How often the map is worked out and drawn, in seconds of game time. */
const MAP_EVERY = 1 / 15;
/** How many of the game's events the test API keeps, before the oldest go. */
const EVENTS_KEPT = 500;
/** How long the note that the last cave is cleared is shown, in seconds: the ledger opens when it is gone. */
const DONE_NOTE_FOR = 6;
/** The least game time between one note that a bucket only dents brick and the next, in seconds. */
const GLANCE_NOTE_EVERY = 5;

const hud = new Hud();
const canvas = document.getElementById('view') as HTMLCanvasElement;

main().catch((err: unknown) => {
  hud.booting(err instanceof Error ? err.message : String(err));
  console.error(err);
});

async function main() {
  // ---- the renderer ----

  const ctx = await createContext(canvas);
  hud.booting('compiling shaders…');
  const renderer = new GameRenderer(ctx, LIGHT_CAPACITY, EFFECT_CAPACITY, fx.POOL, MM_PER_UNIT);
  // smoke, chips and sparks are drawn by a build of their own, asked for now so that the first of them is drawn right
  renderer.askMotes();
  // the particles' fall, in world units: slower than the earth's, for sparkles that hang
  renderer.gravity = 30;
  renderer.setRelief(makeReliefs());
  renderer.wind = { ...DRAUGHT };
  renderer.look = {
    ...renderer.look,
    albedo: [0.8, 0.8, 0.8],
    roughness: 0.6,
    // Pitch black: no daylight, no fill. What is seen is what a lamp or a machine's
    // lights fall on, and nothing else.
    sunDir: [0.3, -0.22, 0.93],
    sunColour: [0, 0, 0],
    exposure: 1.3,
    // how near a lamp its light is down to half: near, so that each stands in a pool of its own with the dark between
    falloffHalf: FALLOFF_HALF,
    // what the cave gives back. It is on nothing where no lamp reaches: see `lit` in `materials.ts`
    ambient: 1.25,
    occlusion: 3,
    occlusionRadius: 2.5,
    occlusionDirect: 0.4,
    spotSoftness: 0.012,
    // edges smoothed over the finished picture: four samples a pixel cost six times the frame
    antialias: 'fxaa',
    background: [0, 0, 0],
  };
  // bloom on what is past white, so lamps, the hole and coin glints spill light; any
  // lower and a run of coins into the hole, each throwing gold sparkles, is a white blob
  renderer.post = { bloom: 0.3, threshold: 1.3, knee: 0.5, vignette: 0.55, grain: 0.05 };
  // For finding which stage a fault seen on one machine is in, from that machine:
  // ?off=shadows,occlusion,relief,post,effects,particles,points turns stages of the renderer
  // off, and ?day lights the cave from the sky, so it can be seen with the lamps off.
  const asked = new URLSearchParams(location.search);
  const off = new Set((asked.get('off') ?? '').split(',').filter(Boolean));
  if (off.size)
    renderer.economy = {
      ...renderer.economy,
      shadows: !off.has('shadows'),
      occlusion: !off.has('occlusion'),
      post: !off.has('post'),
      particles: !off.has('particles'),
      points: !off.has('points'),
      effects: off.has('effects') ? 0 : 1,
    };
  const daylight = asked.has('day');
  if (daylight) renderer.look = { ...renderer.look, ambient: 1, sunColour: [1, 0.97, 0.92] };
  renderer.camera.fov = 42;
  renderer.camera.near = 2;
  renderer.camera.far = 700;
  const emit = (bursts: Emit | Emit[]) => {
    for (const e of Array.isArray(bursts) ? bursts : [bursts]) renderer.emit(e);
  };

  hud.booting('digging the cave…');
  await new Promise((r) => {
    requestAnimationFrame(r);
    setTimeout(r, 50);
  });

  // ---- the game, and what it says has happened ----

  // The cave the save is in, carved from its content and handed to everything that needs it. They are
  // let, since the player drives out of each cave into the next and all of them are made again then.
  const economy = new Economy(browserStore, RUN);
  let spec: CaveSpec = economy.cave();
  let cave: Cave = buildCave(spec);
  /** What is raised off the cave's ground when it is struck, or driven over. */
  let ground = fx.dustOf(groundLook(spec));
  let around: Environment | null = null;
  /** What there is to be seen in the cave's metal, painted for it, and the last cave's let go. */
  const surround = () => {
    const last = around;
    around = bakeEnvironment(ctx, 'studio', { size: 128, mips: 6, image: surroundings(spec) });
    renderer.setEnvironment(around.specular, around.brdf, around.mips);
    last?.dispose();
  };
  surround();
  // the economy keeps the one save object for good, moving it on from cave to cave
  const save = economy.save;
  const input = new Input();
  const sound = new Sound();
  /** What has happened, a line each, for the test API. */
  const eventLog: string[] = [];
  const log = (line: string) => {
    eventLog.push(line);
    if (eventLog.length > EVENTS_KEPT) eventLog.splice(0, eventLog.length - EVENTS_KEPT);
  };
  /** Blasts still lighting the cave, fading. */
  const blasts: { x: number; y: number; z: number; left: number }[] = [];
  /** How hard the last blast shook the ground, fading. */
  let blastShake = 0;
  /** What has gone down the drains in the run just now, and when (game time): for the one note that adds it up. */
  let drainRun = { total: 0, at: -Infinity };
  /** When the note that a bucket only dents brick was last shown, in the game's seconds. */
  let glancedAt = -Infinity;
  const events: GameEvents = {
    banked(kind, value, x, y, heat) {
      if (kind > 0) sound.thunk(value);
      else sound.clink(game.tally.count);
      const colour: Rgb = kind === 0 ? [1.6, 1.2, 0.4] : (kindColour(kind).map((c) => c * 2) as Rgb);
      emit(fx.sparkle(x, y, colour, kind > 0, heat));
    },
    drained(kind, value, x, y) {
      log(`drained ${kind} ${value}`);
      sound.plop(value);
      emit(fx.splash(x, y, drainFlow(cave.currents, x, y), kind > 0));
      // what goes down a drain in a run is said once and added up, so a heap lost at a go reads as one figure
      if (value > 0) {
        const total = (game.t - drainRun.at < DRAIN_NOTE_RUN ? drainRun.total : 0) + value;
        drainRun = { total, at: game.t };
        hud.note(drainNote(total), DRAIN_NOTE_RUN);
      }
    },
    tollPaid() {
      log('tollPaid');
    },
    exitOpened(faces, [c, s]) {
      log('exitOpened');
      sound.chime();
      for (const [x, y] of faces) emit(fx.rockBurst(x, y, c, s, ground));
      sound.smash();
      hud.note(EXIT_OPEN_NOTE, 4);
    },
    caveLeft(from, lost, row) {
      log(`caveLeft ${from} ${lost}`);
      // the game that told of it is still in the middle of its step, and its darkness is now black: that frame is
      // drawn, and the browser gets to paint it, before the next cave is built, so the build is spent behind black
      // and not behind a picture that has frozen
      const pending = (left = { row });
      log('blackout');
      requestAnimationFrame(() => {
        if (left !== pending) return;
        left = null;
        enter(game.dozer.speed, row);
      });
    },
    chamberOpened(k, faces, [c, s]) {
      log(`chamberOpened ${k}`);
      sound.chime();
      for (const [x, y] of faces) emit(fx.rockBurst(x, y, c, s, ground));
      sound.smash();
      hud.note('a hidden chamber', 3);
    },
    wallHit(w, x, y, gone, left, [c, s]) {
      log(`wallHit ${w} ${gone.toFixed(2)}`);
      const { grade } = spec.walls[w];
      sound.clunk();
      if (gone > 0.5) sound.crack();
      emit(fx.wallHit(x, y, c, s, gone, WALL_COLOUR[grade].slice(0, 3) as Rgb));
      hud.note(
        `${WALL_NAME[grade]} wall · ${Math.round(gone * 100)}% · ${left === 1 ? 'one more like that' : `about ${left} more like that`}`,
        2.5,
      );
    },
    wallDown(w, [c, s]) {
      log(`wallDown ${w}`);
      const { grade, treasure } = spec.walls[w];
      sound.chime();
      const brick = WALL_COLOUR[grade].slice(0, 3) as Rgb;
      emit(wallTiles(cave, w).flatMap(([x, y]) => fx.wallDust(x, y, c, s, brick)));
      sound.smash();
      const behind = stashBehind(cave, w);
      hud.note(
        `${WALL_NAME[grade]} wall down${treasure.length ? ' · something glints in the rubble' : behind ? ` · ${behind.name}` : ''}`,
        3,
      );
    },
    knock() {
      log('knock');
      sound.knock();
    },
    glanced(what) {
      log(`glanced ${what}`);
      sound.knock();
      // said now and then: a bucket held against a wall is told of every moment, and the words would never leave the screen
      if (game.t - glancedAt >= GLANCE_NOTE_EVERY || game.t < glancedAt) {
        glancedAt = game.t;
        hud.note('a bucket only dents it · fit the blade (B)', 3);
      }
    },
    lampBroken(k, lit, [c, s]) {
      log(`lampBroken ${k}`);
      const l = cave.lamps[k];
      sound.shatter();
      emit(fx.glass(l.x, l.y, l.height, c, s, lit));
    },
    fuseLit(i) {
      log(`fuseLit ${i}`);
      sound.fuse(0);
      hud.note('the fuse is lit · get clear', 2);
    },
    blast(b) {
      log(`blast ${b.x.toFixed(1)},${b.y.toFixed(1)} ${b.thrown}`);
      emit(fx.explosion(b.x, b.y, b.z, ground));
      sound.boom();
      blasts.push({ x: b.x, y: b.y, z: b.z, left: 1 });
      const near = Math.max(0, 1 - Math.hypot(b.x - game.dozer.x, b.y - game.dozer.y) / 80);
      blastShake = Math.max(blastShake, near);
    },
    geodeCracked(x, y, gems) {
      log(`geodeCracked ${x.toFixed(1)},${y.toFixed(1)} ${gems}`);
      emit(fx.geodeShards(x, y, ground));
      sound.geode();
      hud.note(
        gems ? `a geode cracks open · ${gems} ${gems === 1 ? 'gem' : 'gems'}` : 'a geode cracks open · empty',
        3,
      );
    },
    crack: () => sound.crack(),
    done() {
      log('done');
      sound.chime();
      hud.note('the cave is cleared · its vein runs on', DONE_NOTE_FOR);
      // the whole ledger opens by itself once, after the note
      ledgerIn = DONE_NOTE_FOR;
    },
    bought(id) {
      log(`bought ${id}`);
      sound.chime();
      if (id === 'blade') scene.setBlade(economy.spec().bladeWidth);
      else if (id.startsWith('fit:')) showFitted();
      else if (id.startsWith('paint:')) scene.setPaint(economy.paint());
      else if (id.startsWith('body:')) standOn();
      else if (id === 'horn') pad?.showHorn(true);
      else if (id === 'scoop') showFitted();
    },
    scooped(count) {
      log(`scooped ${count}`);
      sound.clunk();
    },
    setDown(count) {
      log(`set down ${count}`);
      sound.clunk();
    },
    tipped(count) {
      log(`tipped ${count}`);
      sound.clunk();
    },
    staticChanged: () => buildStatic(),
    machinesMoved() {
      // the Spiderdozer leaves footprints where its feet land, not the tracks' marks
      if (save.body !== 'spider') tracks.update(game.dozer, game.dozer);
      for (const b of game.bots) tracks.update(b, b.dozer);
    },
  };
  let game = new Game(economy, cave, events);
  /** The game has been driven out of its cave, with this much still in it: the page swaps to the next a frame after the black is drawn. */
  let left: { row: Row } | null = null;
  /** Seconds, of game time, until the ledger opens by itself after the last cave is cleared; 0 when it is not waiting. */
  let ledgerIn = 0;
  addEventListener('pagehide', () => game.persist());
  addEventListener('visibilitychange', () => {
    if (document.hidden) game.persist();
  });

  // ---- the scene ----

  /** The map as last worked out, for the test API; and when, in game time, it is next. */
  let mapView: MinimapView | null = null;
  let mapAt = 0;
  let staticScene = new StaticScene(cave);
  /** Whether what the renderer holds of it is the whole, with no spans, so that all of it is drawn. */
  let laidWhole = false;
  const lay = (whole: boolean) => {
    renderer.setStatic(staticScene.groups({ ...save, belts: game.running() }, whole));
    laidWhole = whole;
  };
  /** Laid whole or in spans, as asked: it costs a few milliseconds, so only when it is not so already. */
  const layAs = (whole: boolean) => {
    if (whole !== laidWhole) lay(whole);
  };
  const buildStatic = () => {
    lay(false);
    // the map's floor follows the rock: a wall down, a chamber open, the way out open, a new cave
    hud.map.setFloor(floorImage(cave, game.world.solid));
    mapAt = 0;
  };
  buildStatic();

  // A mark a grouser apart, the width of a track, on the floor wherever there is floor: not over the
  // steel round a hole or down a drain, and not on rock, where a machine pushed into it for a moment is not really standing.
  const tracks = new TrackMarks({
    pageSize: TRACK_PAGE,
    pages: TRACK_PAGES,
    gauge: TRACK_GAUGE,
    spacing: SHOE_PITCH,
    length: 0.32,
    width: 1.6,
    ground: (x, y) => {
      if (nearHole(cave.holes, x, y, COLLAR_WIDTH) || nearHole(cave.drains, x, y, 0.6)) return null;
      const tile = game.nav.tileOf(x, y);
      return tile < 0 || game.world.solid[tile] ? null : floorHeight(pitsOf(cave), x, y);
    },
  });
  const capacity = runCapacity(RUN);
  const scene = new DynamicScene(renderer, {
    // the renderer is sized to the biggest cave of the run, so that it draws any of them
    bodyCapacity: capacity.bodies,
    kindCapacity: capacity.kinds,
    belts: spec.belts.map((b) => b.spec),
    bots: MAX_DRONES,
    botScale: BOT_SCALE,
    botBladeWidth: BOT_SPEC.bladeWidth,
    bladeWidth: economy.spec().bladeWidth,
    scoop: economy.bucketFitted(),
    paint: economy.paint(),
    trackPages: tracks.matrices,
    marks: pressed(groundLook(spec)),
  });
  // the Spiderdozer's legs, walked from where the dozer is; a foot landing prints the floor
  const gait = new SpiderGait();
  gait.onStep = (_, x, y) => tracks.mark(x, y, game.dozer.yaw + Math.PI / 4, 0.55);
  /** What the save says is on the machine's front, drawn and offered: the bucket or the blade, at its width, and the scoop's buttons if it is the bucket. */
  function showFitted() {
    const bucket = economy.bucketFitted();
    scene.setScoop(bucket);
    scene.setBlade(economy.spec().bladeWidth);
    pad?.showScoop(bucket);
    hud.scoopKey(bucket);
  }
  /** What the machine leaves in the air behind it, and each of the drones. */
  let wake: Wake;
  const wakes: Wake[] = [];
  /** The body the save says the machine stands on, drawn: the feet set down afresh, the tracks' run forgotten. */
  function standOn() {
    scene.setBody(save.body);
    gait.reset();
    tracks.forget(game.dozer);
    wake = new Wake({ stack: socketsOf(BUILDS[save.body]).stack ?? null, tracks: save.body !== 'spider' });
  }
  standOn();
  let coinDetail = 0;
  const setCoinDetail = (level: number) => {
    coinDetail = Math.max(0, Math.min(COIN_LADDER.length - 1, level));
    scene.setCoinDetail(coinDetail);
  };
  const steps = qualityLadder(COIN_LADDER.length);
  let quality = 0;
  /** The frame drawn with what a step of the ladder leaves it, and all that a higher one had put back. */
  const setQuality = (level: number) => {
    quality = Math.max(0, Math.min(steps.length - 1, Math.round(level)));
    const { shafts, contact, relief, coins } = steps[quality];
    renderer.fog = { ...renderer.fog, ...DUST, density: shafts ? DUST.density : 0 };
    renderer.economy = {
      ...renderer.economy,
      occlusion: contact && !off.has('occlusion'),
      relief: relief && !off.has('relief'),
    };
    setCoinDetail(coins);
  };

  // ---- the camera ----

  const cam = renderer.camera;
  cam.target = [game.dozer.x, game.dozer.y, 0];
  cam.position = [
    game.dozer.x,
    game.dozer.y - CAMERA_HOME.radius * Math.sin(CAMERA_HOME.polar),
    CAMERA_HOME.radius * Math.cos(CAMERA_HOME.polar),
  ];
  // On a phone a finger on the screen is a finger on a slider or the shop, and a stray
  // touch on the cave must not swing the camera: the canvas takes no pointers at all.
  // The orbit stays enabled, because enabled is also what moves the camera after the dozer.
  const touch = isTouchDevice();
  if (touch) {
    document.body.classList.add('touch');
    canvas.style.pointerEvents = 'none';
  }
  const orbit = new Orbit(cam, {
    element: canvas,
    minPolar: 0.1,
    maxPolar: 1.25,
    minDistance: 28,
    maxDistance: 170,
    rotateSpeed: 0.4,
    zoomSpeed: 0.8,
    panSpeed: 0,
    inertia: 0.5,
  });
  const rig = new CameraRig(
    orbit,
    cam,
    game.dozer,
    {
      get: () => {
        try {
          return localStorage.getItem('pushminer-camera');
        } catch {
          return null;
        }
      },
      set: (mode) => {
        try {
          localStorage.setItem('pushminer-camera', mode);
        } catch {
          /* fine */
        }
      },
    },
    !touch,
  );
  canvas.addEventListener('pointerdown', () => rig.grab(performance.now() / 1000));

  let width = 1,
    height = 1;
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    canvas.width = width;
    canvas.height = height;
    renderer.resize(width, height);
  };
  addEventListener('resize', resize);
  resize();

  // ---- each frame's lights and placements ----

  const lights = new SceneLights(LIGHT_CAPACITY, EFFECT_CAPACITY);
  /** What is of the cave as the lights see it: each lamp's colour, how strong they are, and the lamps over the holes. */
  const lightsOf = (c: Cave, s: CaveSpec) => ({
    lampColours: c.lamps.map((l) => lampColour(s, l.x, l.y)),
    power: lampPower(s),
    overHoles: holeLamps(c.holes),
  });
  let { lampColours, power, overHoles } = lightsOf(cave, spec);
  function lightUp() {
    const { world, dozer, bots, barrels, tally } = game;
    // the currents flow by the game's own clock, so a game stopped stands still and a picture is the same every run
    renderer.time = game.t;
    lights.build({
      t: game.t,
      view: cam,
      dozer,
      bots,
      lamps: cave.lamps,
      lampOn: (k) => lampOn(cave.lamps, k, save),
      lampColour: (k) => lampColours[k],
      lampPower: power,
      features: staticScene.features,
      featureOn: () => true,
      fountains: game.fountains.map((f) => ({ x: f.x, y: f.y, glow: f.glow, warning: f.state === 'warn' })),
      vein: save.done ? spec.vein : null,
      sealing: null,
      magnet: world.magnet,
      fuses: barrels.lit.map((i) => ({ x: world.x[i], y: world.y[i], z: world.z[i], flash: barrels.flashing(i) })),
      blasts,
      holes: cave.holes,
      holeLamps: overHoles,
      holePulse: tally.holePulse,
      seen: (x, y, z) => staticScene.seen(cam.position, x, y, z),
    });
    renderer.setLights(lights.lights, lights.shadowed);
    renderer.setEffects(lights.quads, lights.count);
  }
  let awake = 0;
  /** Everything where it is, written. `whole` draws all of it, and not only what the frame can show. */
  function upload(whole = false, asPlayed = false) {
    const { world, stock, dozer, bots, barrels } = game;
    awake = scene.write({
      world,
      brickGrade: stock.brickGrade,
      dozer,
      bots,
      belts: game.running(),
      flag: save.flag,
      legs: save.body === 'spider' ? gait.poses() : null,
      tracks,
      barrel: (i) => (barrels.flashing(i) ? 'flash' : barrels.fuseLeft(i) !== null ? 'lit' : 'idle'),
      scoop: game.scoop,
      t: game.t,
      eye: {
        scale: height / (2 * Math.tan((cam.fov * Math.PI) / 360)),
        from: asPlayed ? CAMERA_HOME.radius : cam.position,
      },
      // the sun's map wants what is off the screen, so in daylight everything is drawn; the lights are built first
      sight: whole || daylight ? undefined : sightOf(cam, lights.casting),
    });
    tracks.clean();
  }

  // ---- how much coin this machine can draw ----

  /**
   * The frame as it stands, drawn into `view` and not onto the page, the clock moved on by `dt`. Whether it drew. `asPlayed`
   * takes every coin to be as far off as the camera is kept in play, whatever the camera is looking at now.
   */
  function drawInto(view: GPUTextureView, dt: number, whole = false, asPlayed = false): boolean {
    // asked for every time, since a wall hit or a change of cave between two frames lays it in spans again
    layAs(whole);
    // outside `draw` the camera may have been moved and not yet worked out
    cam.update();
    lightUp();
    upload(whole, asPlayed);
    return renderer.frame(view, 'redraw', dt);
  }

  /**
   * What a frame of the scene as it stands costs, drawn to a texture of our own rather than the canvas, so no wait
   * to be shown is counted. `whole` draws all of it, seen or not and as though in front of the camera, and leaves the
   * scene in spans again after.
   */
  async function measureFrame(whole = false): Promise<number> {
    const target = ctx.device.createTexture({
      label: 'calibration target',
      size: [width, height],
      format: ctx.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    const view = target.createView();
    // laid before the timing starts, so that the laying is in none of it
    layAs(whole);
    const cost = await frameCost(
      () => drawInto(view, 1 / 60, whole, whole),
      () => ctx.device.queue.onSubmittedWorkDone(),
    );
    target.destroy();
    layAs(false);
    return cost;
  }
  const forced = new URLSearchParams(location.search).get('coins');
  let calibration: number[] = [];
  // The builds a flowing surface is drawn through are made when the first one is handed in, which the cave's
  // currents just were. Waited for here, so the machine is measured drawing them and the first frame shown has them.
  await renderer.prepare();
  const step = asked.get('quality');
  if (step !== null && Number.isFinite(+step)) setQuality(+step);
  else if (forced !== null && Number.isFinite(+forced)) {
    setQuality(0);
    setCoinDetail(+forced);
  } else {
    hud.booting('measuring this machine…');
    await renderer.ready;
    // Measured with everything drawn, the rock too: at the way in hardly a coin is in sight, and a rung chosen by that
    // view would be finer than the machine can draw at a heap.
    calibration = await calibrate(steps.length, RENDER_BUDGET_MS, setQuality, () => measureFrame(true));
  }
  console.info(
    `quality: step ${quality} of ${steps.length - 1}, coins: ${COIN_LADDER[coinDetail].name}`,
    calibration.length
      ? `(frame cost per step, ms: ${calibration.map((ms) => ms.toFixed(1)).join(', ')}; budget ${RENDER_BUDGET_MS})`
      : '(chosen by the address)',
  );

  // ---- the page round the cave ----

  hud.booted();
  hud.scoopKey(economy.bucketFitted());
  hud.onReset(() => economy.reset());
  hud.onLedger(() => setLedger(!ledgerOpen));
  /** A phone's buttons, when there are any. */
  let pad: ReturnType<typeof setupPad> | null = null;
  /** Whether the pad was last told the scoop's bucket is up. */
  let bucketShown = false;
  if (touch) {
    const controls = new TouchControls(
      document.getElementById('trackLeft')!,
      document.getElementById('trackRight')!,
      document.getElementById('steer')!,
    );
    input.touch = controls;
    pad = setupPad(
      {
        shop: () => input.toggleShop(),
        camera: () => input.pressCamera(),
        horn: () => input.pressHorn(),
        scoop: () => input.pressScoop(),
        tip: () => input.pressTip(),
        mute: () => sound.toggleMute(),
        controls: () => {
          const scheme = controls.cycle();
          hud.note(scheme === 'tracks' ? 'controls: a lever each track' : 'controls: throttle and steering');
          return scheme;
        },
      },
      sound.muted,
      controls.scheme,
    );
    pad.showHorn(save.horn);
    pad.showScoop(economy.bucketFitted());
  }

  /**
   * What drifts in the air of the biome near the eye: snow, fireflies, embers, motes; and
   * now and then something off a feature in view.
   */
  function biomeAir() {
    const [cx, cy] = rig.follow;
    for (let n = 0; n < AIR_TRIES; n++) {
      const a = Math.random() * Math.PI * 2,
        out = Math.sqrt(Math.random()) * 50;
      const x = cx + Math.cos(a) * out,
        y = cy + Math.sin(a) * out;
      const { biome, weight } = biomeAt(spec, x, y);
      if (!biome || Math.random() > weight) continue;
      const e = airParticle(spec, x, y, Math.random);
      if (e) renderer.emit(e);
    }
    const lit = lights.featuresLit;
    if (lit.length && Math.random() < 0.3) {
      const e = featureParticle(staticScene.features[lit[Math.floor(Math.random() * lit.length)]]);
      if (e) renderer.emit(e);
    }
  }

  /** The smoke and dust of every machine. The drones are electric: dust is all of theirs. */
  function machineAir(dt: number, throttle: number) {
    const { dozer, bots, world } = game;
    const work = Math.min(1, Math.abs(throttle) * 0.6 + world.load * WORK_A_BODY);
    emit(wake.step(dt, { x: dozer.x, y: dozer.y, yaw: dozer.yaw, speed: dozer.speed, work }, ground));
    bots.forEach(({ dozer: { x, y, yaw, speed, scale } }, k) => {
      wakes[k] ??= new Wake({ stack: null, tracks: true });
      emit(wakes[k].step(dt, { x, y, yaw, speed, scale, work: 0 }, ground));
    });
  }

  /** The lit barrels in the bright half of a flash last frame, for a beep and a spit of sparks as each flash starts. */
  const flashed = new Set<number>();
  function fuses(dt: number) {
    const { world, barrels } = game;
    for (const i of barrels.lit) {
      const flash = barrels.flashing(i);
      if (flash && !flashed.has(i)) {
        sound.fuse(1 - Math.max(0, Math.min(1, (barrels.fuseLeft(i) ?? 0) / FUSE)));
        emit(fx.fuseSparks(world.x[i], world.y[i], world.z[i]));
      }
      if (flash) flashed.add(i);
      else flashed.delete(i);
    }
    for (const i of [...flashed]) if (barrels.fuseLeft(i) === null) flashed.delete(i);
    for (let k = blasts.length - 1; k >= 0; k--) if ((blasts[k].left -= dt * 1.2) <= 0) blasts.splice(k, 1);
    blastShake = Math.max(0, blastShake - dt * 1.5);
  }

  let shopOpen = false;
  let ledgerOpen = false;
  /** The whole ledger open or shut, its rows read off the game as it stands. */
  const setLedger = (open: boolean) => {
    ledgerOpen = open;
    hud.ledger(open);
    if (open) renderLedger();
  };
  const renderLedger = () => hud.ledgerView(ledgerOf(economy, game));
  const renderShops = () => {
    renderShop(hud.shopRows, economy);
    renderShop(hud.shopCosmetics, economy, economy.cosmetics());
  };
  let smoothed = 16.7;
  let statsIn = 0,
    shopIn = 0,
    ledgerSince = 0;
  let lastBank = -1,
    lastHaul = -1,
    lastOpen = false;
  let frames = 0;

  /**
   * Into the cave the economy has moved on to, or made again if it is the same: its game, its rock and
   * belts, the lights of its lamps, and the camera at the dozer. What was of the last cave is let go, so
   * that twenty changes leave no more behind than one. It is timed, and logged for the test API, since it
   * is made with the screen black and has a second to do it in. `row` is what the ledger says of the cave just
   * left: its card is shown under the note of the one come into.
   */
  function enter(speed: number, row?: Row) {
    const leaving = row !== undefined;
    const began = performance.now();
    // whatever swap was waiting on a frame is this one
    left = null;
    game.persist();
    game.dispose();
    const cutFrom = cave;
    spec = economy.cave();
    cave = buildCave(spec);
    surround();
    game = new Game(economy, cave, events, { speed });
    ({ lampColours, power, overHoles } = lightsOf(cave, spec));
    ground = fx.dustOf(groundLook(spec));
    staticScene = new StaticScene(cave);
    scene.setBelts(spec.belts.map((b) => b.spec));
    scene.setMarks(pressed(groundLook(spec)));
    buildStatic();
    tracks.clear();
    // the smoke of the last cave would hang where it was in this one
    renderer.clearParticles();
    blasts.length = 0;
    blastShake = 0;
    drainRun = { total: 0, at: -Infinity };
    flashed.clear();
    gait.reset();
    lights.forget();
    rig.snapTo(game.dozer.x, game.dozer.y);
    // driven out of the last cave, the camera turns with the change so the machine keeps its heading on the screen
    if (leaving) rig.turn(headingTurn(cutFrom, cave));
    lastBank = -1;
    lastHaul = -1;
    // a workshop left open sells this cave's belts now, and not the last one's
    if (shopOpen) renderShops();
    const note = arrivalNote(spec);
    hud.note(note.text, note.seconds);
    if (row) hud.ledgerCard(cardOf(row, economy.run.find((c) => c.id === row.cave)?.name ?? row.cave), note.seconds);
    if (ledgerOpen) renderLedger();
    const ms = performance.now() - began;
    log(`swap ${spec.id} ${ms.toFixed(0)}`);
    console.info(`into ${spec.id}: ${ms.toFixed(0)} ms`);
  }

  /** A frame of the game, and of everything round it but the picture. */
  function simulate(dt: number) {
    frames++;
    // the keys
    if (input.takeShop()) {
      shopOpen = !shopOpen;
      hud.shop(shopOpen);
      if (shopOpen) renderShops();
      // the workshop's key, or opening the workshop, shuts the ledger
      if (ledgerOpen) setLedger(false);
    }
    if (ledgerIn > 0 && (ledgerIn -= dt) <= 0) setLedger(true);
    const horn = input.takeHorn() && save.horn;
    if (horn) sound.horn();
    // tipping wins a frame both are pressed in: it is the one that cannot be taken back
    const bucket = economy.bucketFitted();
    const lifted = input.takeScoop() && bucket,
      tipped = input.takeTip() && bucket;
    const scoop = tipped ? ('tip' as const) : lifted ? ('lift' as const) : undefined;
    if (input.takeRecentre()) rig.recentre();
    if (input.takeCamera()) hud.note(`camera: ${rig.cycle()}`);
    if (input.takeMute()) {
      // the toggle first, on its own: written as pad?.showMute(sound.toggleMute()) it never ran
      // without a pad, since an optional call skips its arguments too
      const muted = sound.toggleMute();
      pad?.showMute(muted);
    }

    const drive = input.read();
    game.step(dt, drive, { horn, scoop });
    // the pad's tip button is there while the bucket is up, and gone when it is sent down
    if (pad && bucketShown !== game.scoop.up) pad.showBucket((bucketShown = game.scoop.up));
    const { world, dozer, stock, tally } = game;
    if (save.body === 'spider') gait.update(dt, dozer);

    // what goes with it: the fuses beeping, the cracking floors' dust, the air, the rumble and the engine
    fuses(dt);
    let shaking = 0;
    for (const f of game.fountains) {
      if (f.state === 'idle') continue;
      const near = Math.max(0, 1 - Math.hypot(f.x - rig.follow[0], f.y - rig.follow[1]) / 90);
      shaking = Math.max(shaking, f.glow * near * (f.state === 'spray' ? 1 : 0.5));
      if (Math.random() < (f.state === 'spray' ? 0.9 : 0.35))
        emit(fx.fountainDust(f.x, f.y, f.state === 'spray', ground));
    }
    sound.shake(Math.max(shaking, blastShake));
    biomeAir();
    machineAir(dt, drive.throttle);
    sound.drive(drive.throttle, dozer.speed, world.load);

    // the counters
    if (tally.tick(dt)) {
      // the run is over: the tally fades, and the next coin starts a new one
      hud.run(tally.summary());
      tally.reset();
    }
    // the toll takes half of a coin and may leave the bank where it was, so a coin is seen by the haul, and not by the bank
    if (economy.bank !== lastBank || save.banked !== lastHaul || save.open !== lastOpen) {
      if (save.banked !== lastHaul) hud.run(tally.summary());
      lastBank = economy.bank;
      lastHaul = save.banked;
      lastOpen = save.open;
      hud.bank(economy.bank);
      hud.progress(progressText(economy, stock.banked()), runLine(economy, game));
      if (ledgerOpen) renderLedger();
    }
    hud.tick(dt);
    smoothed += (dt * 1000 - smoothed) * 0.08;
    if ((statsIn -= dt) <= 0) {
      statsIn = 0.25;
      hud.stats({ ms: smoothed, live: world.live, awake, load: world.load, coins: COIN_LADDER[coinDetail].name });
    }
    if (shopOpen && (shopIn -= dt) <= 0) {
      shopIn = 0.3;
      renderShops();
    }
    // what has gone down a drain moves the cave's row without the haul, so the open ledger is read again as the workshop is
    if (ledgerOpen && (ledgerSince -= dt) <= 0) {
      ledgerSince = 0.3;
      renderLedger();
    }
  }

  /** The picture of the frame: the camera after the dozer, the lights, everything where it is, drawn. */
  function draw(dt: number) {
    const { dozer } = game;
    rig.update(dt, performance.now() / 1000, dozer);
    // a sun as black as the cave's casts nothing that can be seen, and its map is the whole cave drawn over again: only
    // where there is daylight is there one to draw
    if (daylight) {
      const reach = orbit.distance * 1.1 + 20;
      renderer.setSunShadow({
        min: [rig.follow[0] - reach, rig.follow[1] - reach, -16],
        max: [rig.follow[0] + reach, rig.follow[1] + reach, 14],
      });
    }
    lightUp();
    upload();
    renderer.frame(ctx.context.getCurrentTexture().createView(), 'redraw', dt);
    // the black of the cutting, as dark as the game says it is where the dozer is, and the words in it
    hud.fade(game.darkness());
    hud.keepGoing(game.keepGoing());
    // the map, a few times a second and not every frame: it turns with the camera, which has just moved
    if (game.t >= mapAt) {
      mapAt = game.t + MAP_EVERY;
      updateMap();
    }
  }

  /** The map worked out for the game as it stands and the camera as it looks, and drawn. */
  function updateMap() {
    mapView = minimapView({
      cave,
      open: save.open,
      dozer: game.dozer,
      facing: cameraFacing(orbit.currentAzimuth),
      bots: game.bots,
      belts: game.running().map((b) => cave.spec.belts[b].spec),
      bodies: game.world,
    });
    hud.map.draw(mapView);
  }

  /** What one update of the map costs, in milliseconds, over `runs` of them: for the budget that holds it to half of one. */
  function measureMap(runs: number): number {
    updateMap();
    const began = performance.now();
    for (let i = 0; i < runs; i++) updateMap();
    // taken to the end, since the browser would otherwise queue the drawing and the cost be somebody else's
    hud.map.finish();
    return (performance.now() - began) / runs;
  }

  // ---- the test API, and the frame loop ----

  // ?paused=1 starts the game stopped where it was built, so a test sees the
  // same cave every run: no frame of its own has run, and every one after is
  // the test's, of a length it chose
  let paused = new URLSearchParams(location.search).has('paused');
  let ready = false;
  window.pushminer = createApi({
    game: () => game,
    cave: () => cave,
    rebuild: () => enter(0),
    camera: () => ({ azimuth: orbit.currentAzimuth, polar: orbit.currentPolar, distance: orbit.distance }),
    project(x, y, z) {
      // clip space by the camera's own matrix, out to the pixels of the canvas as it is on the page
      const m = cam.viewProjection;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      const nx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
      const ny = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
      return { x: ((nx + 1) / 2) * canvas.clientWidth, y: ((1 - ny) / 2) * canvas.clientHeight };
    },
    ready: () => ready,
    paused: () => paused,
    setPaused: (p) => {
      paused = p;
    },
    ledger: setLedger,
    simulate,
    draw,
    frame: () => frames,
    setDrive: (d) => {
      input.override = d;
    },
    pressScoop: () => input.pressScoop(),
    pressTip: () => input.pressTip(),
    look(x, y, view) {
      orbit.setSpherical(view);
      mapAt = 0;
      cam.target = [x, y, 1.5];
      rig.follow[0] = x;
      rig.follow[1] = y;
      for (let i = 0; i < 400; i++) orbit.update();
    },
    measureFrame: () => measureFrame(),
    gpu: () => ({ device: ctx.device, format: ctx.format, width, height }),
    drawInto(view, whole, dt) {
      drawInto(view, dt, whole);
      return scene.loose;
    },
    rockIndices: () => staticScene.rockIndices,
    measureMap,
    inTheAir: () => renderer.particles.live,
    calibration: () => calibration,
    setCoinDetail,
    setQuality,
    quality: () => quality,
    qualitySteps: () => steps,
    lampsLit: () => lights.lampsLit,
    flowClock: () => renderer.time,
    runway: () => {
      const lit = staticScene.features.filter((f) => f.beat === 'runway');
      return { in: lit.filter((f) => f.cutting === 'in').length, out: lit.filter((f) => f.cutting === 'out').length };
    },
    trackMarks: () => tracks.size,
    minimap: () => mapView,
    muted: () => sound.muted,
    events: eventLog,
  });

  let last = performance.now();
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    if (paused) {
      draw(0);
      return;
    }
    simulate(dt);
    draw(dt);
  };
  ready = true;
  requestAnimationFrame(frame);
}
