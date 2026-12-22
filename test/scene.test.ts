import { describe, expect, it } from 'vitest';
import { checkSpans } from 'artshape-render/game/frustum';
import type { GameGroup } from 'artshape-render/game/renderer';
import { lookAt, multiply, perspective } from 'artshape-render/gpu/camera';
import { CAMERA_HOME, CameraRig } from '../src/camera';
import { SceneLights, type LightState } from '../src/lighting';
import { biomeStyle, decorate } from '../src/biomes';
import { StaticScene, type StaticState } from '../src/scene-static';
import { buildTerrain } from '../src/terrain';
import { holeLamps } from '../src/lamps';
import { layBricks } from '../src/walls';
import { IDS, caveOf } from './helpers';

/** The South Gallery: a wall, a chamber, a way out, and lamps. */
const cave = caveOf('south-gallery');
const SPEC = cave.spec;
const HOLE = cave.holes[0];
const WALLS = SPEC.walls;
const SECRETS = SPEC.secrets;
const scene = new StaticScene(cave);
const state = (over: Partial<StaticState> = {}): StaticState => ({
  open: false,
  secrets: SECRETS.map(() => false),
  walls: WALLS.map(() => false),
  wallDamage: WALLS.map(() => 0),
  lampsBroken: [],
  belts: [],
  ...over,
});
function camera(x: number, y: number, aspect = 16 / 9) {
  const eye: [number, number, number] = [x, y - 78 * Math.sin(0.62), 78 * Math.cos(0.62)];
  const v = new Float32Array(16),
    p = new Float32Array(16),
    viewProjection = new Float32Array(16);
  lookAt(v, eye, [x, y, 0], [0, 0, 1]);
  perspective(p, (42 * Math.PI) / 180, aspect, 2, 700);
  multiply(viewProjection, p, v);
  return { viewProjection, fov: 42, aspect, target: [x, y, 0] as [number, number, number] };
}

describe('the static scene', () => {
  it('draws a wall still standing, brick by brick, and none once it is down', () => {
    const bricks = WALLS.reduce((n, _, w) => n + layBricks(cave, w).length, 0);
    const brickGroup = (s: StaticState) => scene.groups(s).find((g) => g.materials && g.count === bricks);
    expect(brickGroup(state())).toBeDefined();
    const down = scene.groups(state({ walls: WALLS.map(() => true) }));
    expect(down.some((g) => g.materials && g.count === bricks)).toBe(false);
  });

  it('lays a lamp knocked over on the floor, its head dark', () => {
    const lamps = cave.lamps.length;
    const heads = (s: StaticState) => scene.groups(s).find((g) => g.materials && g.count === lamps)!;
    const up = heads(state()),
      down = heads(state({ lampsBroken: [0] }));
    expect(up.matrices[14]).toBeGreaterThan(4);
    expect(down.matrices[14]).toBeLessThan(1.5);
    expect(down.materials![0]).toBeLessThan(up.materials![0]);
  });

  it('rebuilds the rock only when a chamber is broken into or the way out opens', () => {
    const s = new StaticScene(cave);
    const first = s.groups(state())[0].mesh;
    expect(s.groups(state({ lampsBroken: [1] }))[0].mesh).toBe(first);
    expect(s.groups(state({ secrets: SECRETS.map((_, k) => k === 0) }))[0].mesh).not.toBe(first);
    const again = new StaticScene(cave);
    const shut = again.groups(state())[0].mesh;
    expect(again.groups(state({ open: true }))[0].mesh).not.toBe(shut);
  });

  it('draws the belts that run, and only those', () => {
    const count = (s: StaticState) => scene.groups(s).length;
    // a bed, a rail down either side, and the mark where it ends
    expect(count(state({ belts: [0] }))).toBe(count(state()) + 3);
  });

  it('marks the floor where each running belt ends, so it can be seen where it delivers, and only for belts bought', () => {
    const east = caveOf('east-gallery');
    const scene = new StaticScene(east);
    const at = (belts: number[]): StaticState => ({
      open: false,
      secrets: east.spec.secrets.map(() => false),
      walls: east.spec.walls.map(() => false),
      wallDamage: east.spec.walls.map(() => 0),
      lampsBroken: [],
      belts,
    });
    const none = scene.groups(at([])).length;
    expect(scene.groups(at([0])).length, 'one belt').toBe(none + 3);
    expect(scene.groups(at([0, 1])).length, 'two belts').toBe(none + 6);
    expect(scene.groups(at([])).length, 'gone with the belt not bought').toBe(none);
    // the mark is the last of each belt's three groups, at the belt's end and on the floor
    const both = scene.groups(at([0, 1]));
    east.spec.belts.forEach(({ spec: b }, k) => {
      const mark = both[none + k * 3 + 2];
      expect(mark.matrices[12], `belt ${k}'s mark, east`).toBeCloseTo(b.x1, 3);
      expect(mark.matrices[13], `belt ${k}'s mark, north`).toBeCloseTo(b.y1, 3);
      expect(mark.matrices[14], `belt ${k}'s mark on the floor`).toBeLessThan(1);
    });
    expect(both[none + 2].matrices[13], 'the two marks are in two places').not.toBeCloseTo(
      both[none + 5].matrices[13],
      0,
    );
  });
});

describe('the ground in spans', () => {
  const still = (c: ReturnType<typeof caveOf>, over: Partial<StaticState> = {}): StaticState => ({
    open: false,
    secrets: c.spec.secrets.map(() => false),
    walls: c.spec.walls.map(() => false),
    wallDamage: c.spec.walls.map(() => 0),
    lampsBroken: [],
    belts: [],
    ...over,
  });
  const accepted = (g: GameGroup) => {
    const capacity = g.matrices.length / 16;
    checkSpans(g.spans!, {
      triangles: g.mesh.indices.length / 3,
      placements: Math.min(g.count ?? capacity, capacity),
      dynamic: false,
      sway: false,
      clear: false,
    });
  };

  it.each(IDS)('of %s: the surface, stones, spires and props, every one of them as the renderer takes it', (id) => {
    const c = caveOf(id);
    const built = buildTerrain(
      c,
      c.spec.secrets.map(() => false),
      biomeStyle(c.spec),
      false,
    );
    const kinds = new Set(decorate(c.spec, built.samples).props.map((p) => p.kind)).size;
    const groups = new StaticScene(c).groups(still(c));
    const inSpans = groups.filter((g) => g.spans);
    for (const g of inSpans) accepted(g);
    expect(inSpans.filter((g) => g.spans!.of === 'triangles')).toHaveLength(built.groups.length);
    // three shapes of stone, the spires, and a group for each kind of prop
    expect(inSpans.filter((g) => g.spans!.of === 'placements')).toHaveLength(3 + 1 + kinds);
    // and they are the first of the list: what stands on the ground is left whole after it
    expect(groups.slice(0, inSpans.length).every((g) => g.spans)).toBe(true);
  });

  /** The groups of the ground: the ones in spans, and the runway's fittings after them, which are kept with them. */
  const ground = (groups: GameGroup[]) => groups.slice(0, groups.filter((g) => g.spans).length + 1);

  it('hands over the same ground after a wall is hit, a lamp knocked over or a belt bought', () => {
    const c = caveOf('east-gallery');
    const s = new StaticScene(c);
    const first = ground(s.groups(still(c)));
    for (const over of [
      { wallDamage: c.spec.walls.map(() => 1) },
      { walls: c.spec.walls.map(() => true) },
      { lampsBroken: [0] },
      { belts: [0] },
    ]) {
      const after = ground(s.groups(still(c, over)));
      expect(after).toHaveLength(first.length);
      after.forEach((g, k) => expect(g, `group ${k}`).toBe(first[k]));
    }
  });

  it('makes the ground again when a chamber is broken into or the way out opens', () => {
    for (const over of [{ secrets: SECRETS.map((_, k) => k === 0) }, { open: true }]) {
      const s = new StaticScene(cave);
      const first = ground(s.groups(state()));
      const after = ground(s.groups(state(over)));
      after.forEach((g, k) => expect(g, `group ${k}`).not.toBe(first[k]));
    }
  });

  it.each(IDS)(
    'of %s: hands over the same groups in the same order with no spans when the whole is asked for',
    (id) => {
      const c = caveOf(id);
      const s = new StaticScene(c);
      const spans = s.groups(still(c)),
        whole = s.groups(still(c), true);
      expect(whole).toHaveLength(spans.length);
      expect(spans.some((g) => g.spans)).toBe(true);
      whole.forEach((g, k) => {
        expect(g.spans, `${id} group ${k}`).toBeUndefined();
        expect(g.mesh.indices).toEqual(spans[k].mesh.indices);
        expect(g.matrices).toEqual(spans[k].matrices);
        expect(g.materials).toEqual(spans[k].materials);
        expect(g.count).toBe(spans[k].count);
      });
    },
  );
});

describe('the lights', () => {
  const base = (over: Partial<LightState> = {}): LightState => ({
    t: 0,
    view: camera(0, -14),
    dozer: { x: 0, y: -14, yaw: Math.PI / 2 },
    bots: [],
    lamps: cave.lamps,
    lampOn: () => true,
    lampColour: () => [1, 0.8, 0.55],
    fuses: [],
    blasts: [],
    features: [],
    featureOn: () => true,
    fountains: [],
    vein: null,
    sealing: null,
    magnet: null,
    holes: cave.holes,
    holeLamps: holeLamps(cave.holes),
    holePulse: [0],
    ...over,
  });

  it('light the dozer with two headlights, one shadowed, and a cab light, and the lamps in view', () => {
    const lights = new SceneLights(256, 256).build(base());
    expect(lights.shadowed).toHaveLength(1);
    expect(lights.lampsLit.length).toBeGreaterThan(0);
    // two headlights, the cab, the lamps, and the three over the hole, in view
    expect(lights.lights.count).toBe(3 + lights.lampsLit.length + 3);
  });

  it('list the lamps that cast a shadow, where they are and which way, afresh each time', () => {
    const lights = new SceneLights(256, 256);
    for (let i = 0; i < 2; i++) lights.build(base());
    expect(lights.casting).toHaveLength(lights.shadowed.length);
    const l = lights.lights.get(lights.shadowed[0])!,
      [cast] = lights.casting;
    for (let k = 0; k < 3; k++) {
      expect(cast.position[k]).toBeCloseTo(l.position[k], 4);
      // the pool holds a unit vector; the shadow's matrix makes its own of whatever it is handed
      expect(cast.direction[k] / Math.hypot(...cast.direction)).toBeCloseTo(l.direction![k], 4);
    }
    // the outer of the headlight's two cone angles, in degrees
    expect(cast.outer).toBe(36);
    expect(cast.radius).toBe(l.radius);
  });

  it('add a drone’s two lights, the sealing line, the vein and the magnet when there are any', () => {
    const plain = new SceneLights(256, 256).build(base()).lights.count;
    const busy = new SceneLights(256, 256).build(
      base({
        bots: [{ x: 10, y: 0, yaw: 0 }],
        sealing: [0, -30],
        vein: { x: 5, y: 5 },
        magnet: { x: 0, y: -8, radius: 4, strength: 5 },
      }),
    ).lights.count;
    expect(busy).toBe(plain + 2 + 1 + 1 + 1);
  });

  it('light a biome’s features in view when they are on, beating, and never crowd out the lamps', () => {
    const feature = (x: number, y: number, beat: 'steady' | 'blink') => ({
      x,
      y,
      z: 2,
      colour: [1, 0.4, 0.1] as [number, number, number],
      radius: 10,
      intensity: 5,
      beat,
      glow: 3,
      phase: 0,
      biome: 'lava' as const,
    });
    const features = [feature(5, -14, 'steady'), feature(-5, -10, 'blink'), feature(900, 900, 'steady')];
    const lamps = new SceneLights(256, 256).build(base()).lights.count;
    const lit = new SceneLights(256, 256).build(base({ features, featureOn: () => true }));
    expect(lit.featuresLit).toEqual([0, 1]);
    expect(lit.lights.count).toBe(lamps + 2);
    expect(new SceneLights(256, 256).build(base({ features, featureOn: () => false })).featuresLit).toEqual([]);
    // a crowd of features still leaves room for the machines' own lights past the lamps
    const crowd = Array.from({ length: 200 }, (_, k) => feature((k % 20) - 10, -14 + Math.floor(k / 20), 'steady'));
    const busy = new SceneLights(64, 256).build(
      base({ features: crowd, featureOn: () => true, bots: [{ x: 0, y: 0, yaw: 0 }] }),
    );
    expect(busy.lights.count).toBeLessThanOrEqual(64);
    expect(busy.featuresLit.length).toBeLessThanOrEqual(48);
  });

  it('forget which lamps and features were lit when the cave is swapped, since those numbers are of the old cave', () => {
    const feature = {
      x: 5,
      y: -14,
      z: 2,
      colour: [1, 0.4, 0.1] as [number, number, number],
      radius: 10,
      intensity: 5,
      beat: 'steady' as const,
      glow: 3,
      phase: 0,
      biome: 'lava' as const,
    };
    const lights = new SceneLights(256, 256).build(base({ features: [feature], featureOn: () => true }));
    expect(lights.featuresLit).toEqual([0]);
    expect(lights.lampsLit.length).toBeGreaterThan(0);
    lights.forget();
    expect(lights.featuresLit).toEqual([]);
    expect(lights.lampsLit).toEqual([]);
  });

  it('glow the hole only while something is going down it, and never past capacity', () => {
    const quiet = new SceneLights(256, 256).build(base()).count;
    expect(new SceneLights(256, 256).build(base({ holePulse: [1] })).count).toBe(quiet + 1);
    expect(new SceneLights(256, 4).build(base({ holePulse: [1] })).count).toBeLessThanOrEqual(4);
    expect(HOLE.radius).toBeGreaterThan(0);
  });
});

describe('the camera rig', () => {
  function rig(saved: string | null, canFree = true) {
    const cam = {
      target: [0, 0, 0] as [number, number, number],
      position: [0, 0, 0] as [number, number, number],
    };
    const orbit = {
      currentAzimuth: CAMERA_HOME.azimuth,
      currentPolar: CAMERA_HOME.polar,
      distance: 78,
      set: [] as { azimuth?: number }[],
      forced: 0,
      setSpherical(s: { azimuth?: number }) {
        this.set.push(s);
        if (s.azimuth !== undefined) this.currentAzimuth = s.azimuth;
      },
      // as the orbit does: the angles are read back from where the camera stands, with no easing
      forcePosition() {
        this.forced++;
        const [x, y, z] = cam.position,
          [tx, ty, tz] = cam.target;
        this.currentAzimuth = Math.atan2(y - ty, x - tx);
        this.distance = Math.hypot(x - tx, y - ty, z - tz);
        this.currentPolar = Math.acos((z - tz) / this.distance);
      },
      update() {},
    };
    let stored = saved;
    const r = new CameraRig(orbit, cam, { x: 0, y: 0 }, { get: () => stored, set: (m) => (stored = m) }, canFree);
    return { r, orbit, cam, stored: () => stored };
  }

  it('remembers its mode, cycles through them, and leaves free out where nothing can drag it', () => {
    expect(rig('chase').r.mode).toBe('chase');
    expect(rig('free', false).r.mode).toBe('fixed');
    const { r, stored } = rig(null);
    expect([r.cycle(), r.cycle(), r.cycle()]).toEqual(['chase', 'free', 'fixed']);
    expect(stored()).toBe('fixed');
    const phone = rig(null, false).r;
    expect([phone.cycle(), phone.cycle()]).toEqual(['chase', 'fixed']);
  });

  it('aims ahead of a machine on the move, and holds still while it shuffles in the window', () => {
    const { r, cam } = rig(null);
    for (let f = 0; f < 60; f++) r.update(1 / 60, f / 60, { x: 1, y: 0, yaw: 0, speed: 0 });
    expect(cam.target[0]).toBeCloseTo(0, 5);
    for (let f = 0; f < 240; f++) r.update(1 / 60, 1 + f / 60, { x: 20, y: 0, yaw: 0, speed: 10 });
    expect(cam.target[0]).toBeGreaterThan(20);
  });

  it('swings round behind the machine when chasing, unless the player has the camera', () => {
    const { r, orbit } = rig('chase');
    r.grab(0);
    for (let f = 0; f < 60; f++) r.update(1 / 60, f / 60, { x: 0, y: 0, yaw: 0, speed: 5 });
    expect(orbit.currentAzimuth).toBeCloseTo(CAMERA_HOME.azimuth, 5);
    for (let f = 0; f < 600; f++) r.update(1 / 60, 10 + f / 60, { x: 0, y: 0, yaw: 0, speed: 5 });
    expect(Math.abs(Math.cos(orbit.currentAzimuth) + 1)).toBeLessThan(0.01);
  });

  it('jumps to a machine in a new cave at once, with no easing from where it was and no lead left over', () => {
    const { r, cam } = rig(null);
    for (let f = 0; f < 240; f++) r.update(1 / 60, f / 60, { x: 300, y: 40, yaw: 0, speed: 10 });
    expect(cam.target[0]).toBeGreaterThan(300);
    // the next cave's coordinates are its own: the machine comes in at the edge of a grid about the origin
    r.snapTo(-120, 8);
    expect([r.follow[0], r.follow[1]]).toEqual([-120, 8]);
    // a frame later, stood still, it is still there and not drifting back to the lead or the aim of the old one
    r.update(1 / 60, 10, { x: -120, y: 8, yaw: 0, speed: 0 });
    expect(cam.target[0]).toBeCloseTo(-120, 5);
    expect(cam.target[1]).toBeCloseTo(8, 5);
  });

  it('turns at once for a change of cave: the heading shifts by the turn, the tilt and distance stay, and nothing is left to ease', () => {
    const { r, orbit, cam } = rig(null);
    r.snapTo(-120, 8);
    const before = { polar: orbit.currentPolar, distance: orbit.distance, easings: orbit.set.length };
    r.turn(-Math.PI / 2);
    // a quarter round from home, one way or the other being the same angle
    const gap = orbit.currentAzimuth - (CAMERA_HOME.azimuth - Math.PI / 2);
    expect(Math.atan2(Math.sin(gap), Math.cos(gap))).toBeCloseTo(0, 9);
    expect(orbit.currentPolar).toBeCloseTo(before.polar, 9);
    expect(orbit.distance).toBeCloseTo(before.distance, 9);
    expect(orbit.set.length, 'no azimuth sent to be eased').toBe(before.easings);
    expect(orbit.forced).toBe(1);
    // it stands about the new target, not the old one
    expect(Math.hypot(cam.position[0] + 120, cam.position[1] - 8)).toBeGreaterThan(30);
    expect(Math.hypot(cam.position[0] + 120, cam.position[1] - 8)).toBeLessThan(80);
  });

  it('turns the chase heading with the camera, so a chasing camera does not swing back', () => {
    const { r, orbit } = rig('chase');
    // settled behind a machine heading east
    for (let f = 0; f < 900; f++) r.update(1 / 60, 10 + f / 60, { x: 0, y: 0, yaw: Math.PI / 2, speed: 5 });
    const settled = orbit.currentAzimuth;
    // the cave changes, and the machine arrives heading a quarter round
    r.turn(-Math.PI / 2);
    const turned = orbit.currentAzimuth;
    expect(
      Math.abs(Math.atan2(Math.sin(turned - settled + Math.PI / 2), Math.cos(turned - settled + Math.PI / 2))),
    ).toBeLessThan(1e-9);
    for (let f = 0; f < 120; f++) {
      r.update(1 / 60, 30 + f / 60, { x: 0, y: 0, yaw: 0, speed: 5 });
      const drift = Math.atan2(Math.sin(orbit.currentAzimuth - turned), Math.cos(orbit.currentAzimuth - turned));
      expect(Math.abs(drift), `frame ${f}`).toBeLessThan(1e-6);
    }
  });
});
