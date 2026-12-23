/**
 * The machine as drawn: the player's dozer and the drones, assembled in
 * `machine.ts` from the parts in `machine-parts.ts`, which have tests of
 * their own. What is drawn has to agree with what the physics pushes
 * with, take paint on the right parts and not the others, carry its lights
 * and its pennant where the lighting and the scene put them, and stay
 * within a triangle budget so the hero object never becomes the frame's cost.
 */
import { describe, expect, it } from 'vitest';
import { LIGHT_STRIDE } from 'artshape-render/game/lights';
import { lookAt, multiply, perspective } from 'artshape-render/gpu/camera';
import type { Mesh } from 'artshape-render/mesh/types';
import { BOT_SCALE, BOT_SPEC } from '../src/tools';
import {
  BLADE_AT,
  BLADE_HEIGHT,
  BLADE_RISE,
  BUCKET_BACK,
  BUCKET_DEEP,
  Dozer,
  TRACK_GAUGE,
  WING_SWEEP,
  bladePieces,
  bucketPieces,
} from '../src/dozer';
import { SceneLights } from '../src/lighting';
import {
  ANCHORS,
  BUILDS,
  ENVELOPE,
  TRIANGLE_BUDGET,
  assemble,
  bladeMesh,
  machineMeshes,
  scoopMesh,
} from '../src/machine';
import { SHOES } from '../src/track-shoes';
import { GEODE_KIND, makeWorld } from '../src/physics';
import { cleatsOf } from '../src/conveyor';
import { DynamicScene } from '../src/scene-dynamic';
import { separate } from '../src/shapes';
import { PAINTS } from '../src/economy';
import { runCapacity } from '../src/stock';
import { holeLamps } from '../src/lamps';
import { MARKS, RUN, TEST_GRID, caveOf, gameIn, grid } from './helpers';

const machine = machineMeshes();
const tris = (m: Mesh) => m.indices.length / 3;
const vertices = function* (m: Mesh) {
  for (let i = 0; i < m.positions.length; i += 3)
    yield [m.positions[i], m.positions[i + 1], m.positions[i + 2]] as const;
};
const near = (m: Mesh, [x, y, z]: readonly number[], within: number) =>
  [...vertices(m)].some(([px, py, pz]) => Math.hypot(px - x, py - y, pz - z) <= within);

describe('the machine as drawn', () => {
  it('stays inside the footprint the physics keeps clear, and the blade inside its pieces', () => {
    for (const [name, mesh] of [...Object.entries(machine), ...Object.entries(machineMeshes('spider'))]) {
      for (const [x, y, z] of vertices(mesh)) {
        expect(x, `${name} ahead`).toBeLessThanOrEqual(ENVELOPE.front);
        expect(x, `${name} behind`).toBeGreaterThanOrEqual(-ENVELOPE.back);
        expect(Math.abs(y), `${name} across`).toBeLessThanOrEqual(ENVELOPE.y);
        expect(z, `${name} up`).toBeLessThanOrEqual(ENVELOPE.z);
        expect(z, `${name} down`).toBeGreaterThanOrEqual(-0.05);
      }
    }
    expect(ENVELOPE.y).toBeLessThanOrEqual(TRACK_GAUGE + 0.95);
    for (const width of [6.5, 12.5]) {
      const blade = bladeMesh(width);
      const pieces = bladePieces(width);
      for (const [x, y, z] of vertices(blade)) {
        expect(x).toBeLessThanOrEqual(BLADE_AT + WING_SWEEP * width + 0.6);
        expect(x).toBeGreaterThanOrEqual(BLADE_AT - 1.0);
        expect(Math.abs(y)).toBeLessThanOrEqual(Math.max(...pieces.map((p) => Math.abs(p.y) + p.length / 2)) + 0.3);
        expect(z).toBeLessThanOrEqual(BLADE_HEIGHT + 0.3);
      }
    }
  });

  it('follows the blade width bought, edge to edge', () => {
    const across = (width: number) => Math.max(...[...vertices(bladeMesh(width))].map(([, y]) => Math.abs(y))) * 2;
    expect(across(6.5)).toBeGreaterThan(6.5 * 0.95);
    expect(across(12.5)).toBeGreaterThan(12.5 * 0.95);
    expect(across(12.5)).toBeGreaterThan(across(6.5) * 1.8);
  });

  it('is more than boxes, and under budget', () => {
    const total = Object.values(machine).reduce((n, m) => n + tris(m), 0) + tris(bladeMesh(6.5));
    expect(total).toBeGreaterThan(6000);
    expect(total).toBeLessThan(TRIANGLE_BUDGET);
    for (const [name, mesh] of Object.entries(machine)) {
      expect(tris(mesh), `${name} has faces`).toBeGreaterThan(0);
      for (let i = 0; i < mesh.normals.length; i += 3)
        expect(Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2])).toBeCloseTo(1, 3);
    }
  });

  it('carries a lens at each headlamp, a roof under the pennant, and a beacon mount on a drone', () => {
    for (const lamp of ANCHORS.headlamps)
      expect(near(machine.glass, lamp, 0.5), `lens at ${lamp.join(',')}`).toBe(true);
    const [px, py, pz] = ANCHORS.pole;
    expect(
      [...vertices(machine.paint)].some(([x, y, z]) => Math.hypot(x - px, y - py) < 0.6 && z <= pz && z > pz - 1.5),
      'roof under the pole',
    ).toBe(true);
    const drone = assemble(BUILDS.drone).meshes;
    expect(near(drone.glass, ANCHORS.beacon, 0.6)).toBe(true);
    expect(near(drone.glass, ANCHORS.droneLamp, 0.5)).toBe(true);
  });

  it('is lit from its own headlamps and cab light, where the mesh puts them', () => {
    const dozer = { x: 5, y: -14, yaw: 1.1 };
    const cave = caveOf('hollow');
    const eye: [number, number, number] = [5, -14 - 78 * Math.sin(0.62), 78 * Math.cos(0.62)];
    const v = new Float32Array(16),
      p = new Float32Array(16),
      viewProjection = new Float32Array(16);
    lookAt(v, eye, [5, -14, 0], [0, 0, 1]);
    perspective(p, (42 * Math.PI) / 180, 1.6, 2, 700);
    multiply(viewProjection, p, v);
    const lights = new SceneLights(256, 256).build({
      t: 0,
      view: { viewProjection, fov: 42, aspect: 1.6, target: [dozer.x, dozer.y, 0] },
      dozer,
      bots: [{ x: 20, y: 0, yaw: 0.3, scale: BOT_SCALE }],
      lamps: cave.lamps,
      lampOn: () => false,
      lampColour: () => [1, 1, 1],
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
    });
    const c = Math.cos(dozer.yaw),
      s = Math.sin(dozer.yaw);
    const at = (a: readonly number[], m = { x: dozer.x, y: dozer.y }, k = 1) => [
      m.x + (c * a[0] - s * a[1]) * k,
      m.y + (s * a[0] + c * a[1]) * k,
      a[2] * k,
    ];
    const d = lights.lights.data;
    const positions = Array.from({ length: lights.lights.count }, (_, i) => [
      d[i * LIGHT_STRIDE],
      d[i * LIGHT_STRIDE + 1],
      d[i * LIGHT_STRIDE + 2],
    ]);
    const has = (p: number[]) => positions.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.05);
    for (const lamp of ANCHORS.headlamps) expect(has(at(lamp)), `headlamp at ${lamp.join(',')}`).toBe(true);
    expect(has(at(ANCHORS.cabLight)), 'cab light').toBe(true);
    // a drone's, at its scale
    const bc = Math.cos(0.3),
      bs = Math.sin(0.3);
    const botAt = (a: readonly number[]) => [
      20 + (bc * a[0] - bs * a[1]) * BOT_SCALE,
      (bs * a[0] + bc * a[1]) * BOT_SCALE,
      a[2] * BOT_SCALE,
    ];
    expect(has(botAt(ANCHORS.beacon)), 'beacon').toBe(true);
    expect(has(botAt(ANCHORS.droneLamp)), 'drone lamp').toBe(true);
  });
});

describe('the dynamic scene’s machines', () => {
  const build = () => {
    const tints: number[] = [];
    const target = {
      setDynamic: () => undefined,
      move: () => undefined,
      tint: (group: number) => tints.push(group),
    };
    const scene = new DynamicScene(target, {
      bodyCapacity: runCapacity(RUN).bodies,
      kindCapacity: runCapacity(RUN).kinds,
      belts: caveOf('south-gallery').spec.belts.map((b) => b.spec),
      bots: 3,
      botScale: BOT_SCALE,
      botBladeWidth: BOT_SPEC.bladeWidth,
      bladeWidth: 6.5,
      paint: PAINTS[0],
      marks: MARKS,
      trackPages: [],
    });
    return { scene, tints };
  };

  it('paints the hull and the pennant, and nothing that is glass, steel or rubber', () => {
    const { scene, tints } = build();
    scene.setPaint(PAINTS[1]);
    const painted = tints.map((g) => scene.groups[g].mesh);
    expect(painted).toHaveLength(2);
    expect(painted).toContain(machineMeshesOf(scene).paint);
    for (const other of ['dark', 'metal', 'glass'] as const)
      expect(painted).not.toContain(machineMeshesOf(scene)[other]);
  });

  it('draws each drone at its scale, from a build of its own', () => {
    const { scene } = build();
    const drone = assemble(BUILDS.drone).meshes;
    const drones = scene.groups.filter((g) => g.matrices.length === 3 * 16).map((g) => g.mesh);
    for (const part of ['paint', 'dark', 'metal', 'glass'] as const) {
      expect(
        drones.some((m) => m.indices.length === drone[part].indices.length),
        `drones carry their ${part}`,
      ).toBe(true);
      expect(drones, `and not the player's`).not.toContain(machineMeshesOf(scene)[part]);
    }
  });

  it('is metal where it is plated, and paint again where it is painted', () => {
    const { scene } = build();
    const hull = () => scene.groups.find((g) => g.mesh === machineMeshesOf(scene).paint)!;
    expect(hull().surface?.metal ?? 0).toBe(0);
    scene.setPaint(PAINTS.find((p) => p.id === 'chrome')!);
    expect(hull().surface?.metal).toBe(1);
    expect(hull().roughness).toBeLessThan(0.15);
    scene.setPaint(PAINTS[1]);
    expect(hull().surface?.metal ?? 0).toBe(0);
  });

  it('keeps the paint bought when the next thing is bought', () => {
    const { scene } = build();
    const hull = () => scene.groups.find((g) => g.mesh === machineMeshesOf(scene).paint)!;
    const yellow = hull().albedo;
    scene.setPaint(PAINTS[1]);
    const red = hull().albedo;
    expect(red).not.toEqual(yellow);
    scene.setBlade(10);
    expect(hull().albedo, 'handed over again with the blade').toEqual(red);
  });

  it('runs its shoes round the tracks so that those on the ground stay where they are as it drives over them', () => {
    const moved = new Map<number, { m: Float32Array; count: number }>();
    const scene = new DynamicScene(
      {
        setDynamic: () => undefined,
        move: (group, m, count) => moved.set(group, { m: Float32Array.from(m), count: count ?? -1 }),
        tint: () => undefined,
      },
      {
        bodyCapacity: runCapacity(RUN).bodies,
        kindCapacity: runCapacity(RUN).kinds,
        belts: [],
        bots: 3,
        botScale: BOT_SCALE,
        botBladeWidth: BOT_SPEC.bladeWidth,
        bladeWidth: 6.5,
        paint: PAINTS[0],
        marks: MARKS,
        trackPages: [],
      },
    );
    const solid = grid();
    const mine = new Dozer(solid, TEST_GRID),
      drone = new Dozer(solid, TEST_GRID, BOT_SCALE);
    Object.assign(mine, { x: 3, y: -5, yaw: 0.6 });
    Object.assign(drone, { x: -9, y: 4, yaw: 2.1 });
    const TREADS = 10;
    const shoes = () => {
      scene.write({
        world: makeWorld(10, solid, TEST_GRID, []),
        brickGrade: new Uint8Array(10),
        dozer: mine,
        bots: [{ dozer: drone }],
        belts: [],
        flag: false,
        tracks: { counts: [], dirty: new Set<number>() },
        legs: null,
        barrel: () => 'idle' as const,
        t: 0,
      });
      const { m, count } = moved.get(TREADS)!;
      return Array.from({ length: count }, (_, i) => [...m.subarray(i * 16, i * 16 + 16)]);
    };
    const before = shoes();
    expect(before, 'a shoe for every place round both tracks of both machines').toHaveLength(2 * 2 * SHOES);
    const by = 0.2;
    for (const d of [mine, drone]) {
      d.x += Math.cos(d.yaw) * by;
      d.y += Math.sin(d.yaw) * by;
      d.trackLeft += by;
      d.trackRight += by;
    }
    const after = shoes();
    let lying = 0,
      over = 0;
    before.forEach((was, i) => {
      const now = after[i];
      const went = Math.hypot(now[12] - was[12], now[13] - was[13]);
      // the shoe's own up is its third column: down, it is under the wheels; up, over them
      if (was[10] < 0 && Math.abs(now[14] - was[14]) < 1e-6 && Math.abs(was[8]) + Math.abs(was[9]) < 1e-6) {
        lying++;
        expect(went, `shoe ${i} slid`).toBeLessThan(1e-4);
      }
      if (was[10] > 0 && Math.abs(now[14] - was[14]) < 1e-6 && Math.abs(was[8]) + Math.abs(was[9]) < 1e-6) {
        over++;
        expect(went, `shoe ${i} goes on twice as far as the machine`).toBeCloseTo(2 * by, 4);
      }
    });
    expect(lying).toBeGreaterThan(15);
    expect(over).toBeGreaterThan(15);
  });
});

describe('the geode as drawn', () => {
  it('has crystal in its stone, violet and lit, in the same place as it on every one, so it is told from rubble and rock', () => {
    const moves = new Map<number, { m: Float32Array; count?: number }>();
    const scene = new DynamicScene(
      {
        setDynamic: () => undefined,
        move: (g, m, count) => moves.set(g, { m: m.slice(), count }),
        tint: () => undefined,
      },
      {
        bodyCapacity: runCapacity(RUN).bodies,
        kindCapacity: runCapacity(RUN).kinds,
        belts: [],
        bots: 0,
        botScale: BOT_SCALE,
        botBladeWidth: BOT_SPEC.bladeWidth,
        bladeWidth: 6.5,
        paint: PAINTS[0],
        marks: MARKS,
        trackPages: [],
      },
    );
    const stone = scene.groups[scene.geodesGroup],
      heart = scene.groups[scene.heartsGroup];
    for (const g of [stone, heart])
      expect(g.matrices.length / 16, 'room for every geode').toBeGreaterThanOrEqual(runCapacity(RUN).kinds[GEODE_KIND]);
    const [r, g, b] = heart.albedo!;
    expect(b, 'violet: more blue than red, and more red than green').toBeGreaterThan(r * 1.3);
    expect(r).toBeGreaterThan(g * 1.5);
    heart.albedo!.forEach((c, k) => k !== 1 && expect(c, 'brighter than the stone').toBeGreaterThan(stone.albedo![k]));
    expect(heart.surface!.glow, 'and lit').toBeGreaterThan(0);
    expect(stone.surface!.glow ?? 0).toBe(0);
  });
});

describe('the Spiderdozer as drawn', () => {
  it('is the same hull on legs: no tracks, no tread bars, and the legs drawn only when it is worn', () => {
    const tints: number[] = [];
    const moves = new Map<number, number>();
    const target = {
      setDynamic: () => undefined,
      move: (group: number, _m: Float32Array, count?: number) => moves.set(group, count ?? -1),
      tint: (group: number) => tints.push(group),
    };
    const scene = new DynamicScene(target, {
      bodyCapacity: runCapacity(RUN).bodies,
      kindCapacity: runCapacity(RUN).kinds,
      belts: caveOf('south-gallery').spec.belts.map((b) => b.spec),
      bots: 3,
      botScale: BOT_SCALE,
      botBladeWidth: BOT_SPEC.bladeWidth,
      bladeWidth: 6.5,
      paint: PAINTS[0],
      marks: MARKS,
      trackPages: [],
    });
    const tracked = scene.machineParts;
    scene.setBody('spider');
    const spider = scene.machineParts;
    // a body of its own, in two parts, and eyes of its own; the cab's glass and the headlamps kept
    expect(spider.paint.positions).not.toEqual(tracked.paint.positions);
    expect(spider.glass.indices.length).toBeGreaterThan(tracked.glass.indices.length);
    for (const lamp of ANCHORS.headlamps) expect(near(spider.glass, lamp, 0.5), `lens at ${lamp.join(',')}`).toBe(true);
    // nothing of it touches the floor: the tracks are gone, and the wheels with them
    for (const mesh of [spider.dark, spider.metal, spider.paint])
      for (let i = 2; i < mesh.positions.length; i += 3) expect(mesh.positions[i]).toBeGreaterThan(0.3);
    expect(spider.metal.indices.length).toBeLessThan(tracked.metal.indices.length);
    expect(scene.groups[scene.legsGroup].count).toBe(0);
    // and it is the legged parts the player's groups now draw, not the tracked ones
    const drawn = () => scene.groups.map((g) => g.mesh);
    // the tracked parts stay drawn only by the drones, which keep their tracks
    const drones = (mesh: Mesh) =>
      scene.groups.filter((g) => g.mesh === mesh).every((g) => g.matrices.length === 3 * 16);
    for (const part of ['paint', 'dark', 'metal', 'glass'] as const) {
      expect(drawn(), `the spider's ${part} drawn`).toContain(spider[part]);
      expect(drones(tracked[part]), `the tracked ${part} left to the drones`).toBe(true);
    }
    scene.setBody('dozer');
    expect(scene.machineParts.dark.positions).toEqual(tracked.dark.positions);
    expect(drawn()).not.toContain(spider.dark);
  });
});

describe('the belts of the cave being played', () => {
  it('are drawn from the cave the page has swapped to, and the old cave’s are let go', () => {
    const moves = new Map<number, number>();
    const target = {
      setDynamic: () => undefined,
      move: (group: number, _m: Float32Array, count?: number) => moves.set(group, count ?? -1),
      tint: () => undefined,
    };
    const scene = new DynamicScene(target, {
      bodyCapacity: runCapacity(RUN).bodies,
      kindCapacity: runCapacity(RUN).kinds,
      belts: caveOf('south-gallery').spec.belts.map((b) => b.spec),
      bots: 3,
      botScale: BOT_SCALE,
      botBladeWidth: BOT_SPEC.bladeWidth,
      bladeWidth: 6.5,
      paint: PAINTS[0],
      marks: MARKS,
      trackPages: [],
    });
    const cave = caveOf('south-gallery');
    const game = gameIn('south-gallery');
    const length = (b: { spec: { x0: number; y0: number; x1: number; y1: number; speed: number } }) =>
      Math.hypot(b.spec.x1 - b.spec.x0, b.spec.y1 - b.spec.y0);
    const frame = (belts: number[]) =>
      scene.write({
        world: game.world,
        brickGrade: game.stock.brickGrade,
        dozer: game.dozer,
        bots: [],
        belts,
        flag: false,
        legs: null,
        tracks: { counts: [], dirty: new Set() },
        barrel: () => 'idle',
        t: 0,
      });
    const ribs = (b: Parameters<typeof length>[0]) => [...cleatsOf(length(b), b.spec.speed, 0)].length;
    // the group the bars on the running belts are drawn in
    const CLEATS = 16;
    frame([0]);
    const south = moves.get(CLEATS)!;
    expect(south, 'the south gallery’s belt running, with its bars').toBe(ribs(cave.spec.belts[0]));
    // the east gallery's belt is longer, so it carries more bars: they are its bars that are drawn after the swap
    const east = caveOf('east-gallery');
    expect(length(east.spec.belts[0])).not.toBeCloseTo(length(cave.spec.belts[0]), 0);
    scene.setBelts(east.spec.belts.map((b) => b.spec));
    frame([0]);
    const after = moves.get(CLEATS)!;
    expect(after).toBe(ribs(east.spec.belts[0]));
    expect(after).not.toBe(south);
  });
});

/** The machine's parts as the scene holds them, by the groups the player's dozer is drawn with. */
function machineMeshesOf(scene: DynamicScene) {
  return scene.machineParts;
}

describe('the scoop as drawn', () => {
  const [lo, hi] = [9, 14];

  it('is drawn where the physics feels it: a back and two flared walls as tall as the blade, where its pieces are', () => {
    for (const width of [lo, 11.5, hi]) {
      const bucket = scoopMesh(width);
      const points = [...vertices(bucket)];
      for (const [x, y, z] of points) {
        expect(x, `${width}: not behind the back, but for its ribs`).toBeGreaterThanOrEqual(BLADE_AT - 1.0);
        expect(x, `${width}: no further than the mouth`).toBeLessThanOrEqual(BLADE_AT + BUCKET_DEEP + 0.4);
        expect(Math.abs(y), `${width}: no wider than the mouth`).toBeLessThanOrEqual(width / 2 + 0.5);
        expect(z, `${width}: no higher than the blade`).toBeLessThanOrEqual(BLADE_HEIGHT + 0.3);
        expect(z, `${width}: on the ground and not under it`).toBeGreaterThanOrEqual(-0.001);
      }
      // each piece the physics pushes with has its plate there, bottom to top, at both of its ends
      for (const p of bucketPieces(width)) {
        for (const end of [-1, 1]) {
          const ex = p.x - Math.sin(p.turn) * (p.length / 2) * end,
            ey = p.y + Math.cos(p.turn) * (p.length / 2) * end;
          const there = points.filter(([x, y]) => Math.hypot(x - ex, y - ey) < 0.45);
          expect(there.length, `${width}: a plate at ${ex.toFixed(1)}, ${ey.toFixed(1)}`).toBeGreaterThan(0);
          expect(Math.max(...there.map(([, , z]) => z)), 'as tall as the blade').toBeGreaterThanOrEqual(
            BLADE_HEIGHT - 0.01,
          );
          expect(Math.min(...there.map(([, , z]) => z)), 'down to the ground').toBeLessThan(0.2);
          // one plate from the ground to the top: a shorter one under a rail would have an edge part way up
          for (const [, , z] of there)
            expect(z < 0.3 || z > BLADE_HEIGHT - 0.4, `${width}: an edge at ${z.toFixed(2)}, part way up a wall`).toBe(
              true,
            );
        }
      }
      const across = Math.max(...points.map(([, y]) => Math.abs(y)));
      expect(across * 2, `${width}: the mouth is the bucket's width`).toBeGreaterThanOrEqual(width);
    }
  });

  it('has a floor lying on the ground, from the back out to the mouth, as wide as the walls stand apart', () => {
    for (const width of [lo, 11.5, hi]) {
      // what is drawn low is the floor and the cutting edge: nothing a coin could not ride over
      const low = [...vertices(scoopMesh(width))].filter(([x, , z]) => z > 0.001 && z < 0.5 && x > BLADE_AT + 0.4);
      expect(Math.max(...low.map(([, , z]) => z)), `${width}: flat on the ground`).toBeLessThanOrEqual(0.15);
      const at = (x: number) => low.filter(([lx]) => Math.abs(lx - x) < 0.2).map(([, y]) => Math.abs(y));
      expect(Math.max(...at(BLADE_AT + BUCKET_DEEP)), 'as wide as the bucket at the mouth').toBeCloseTo(width / 2, 1);
      const underside = [...vertices(scoopMesh(width))].filter(
        ([x, , z]) => z <= 0.001 && Math.abs(x - BLADE_AT) < 0.01,
      );
      expect(Math.max(...underside.map(([, y]) => Math.abs(y))), 'and as the back at the back').toBeGreaterThanOrEqual(
        (width * BUCKET_BACK) / 2 - 0.01,
      );
    }
  });

  it('is under the triangle budget in the blade’s place, and not a box', () => {
    const total =
      Object.values(machine).reduce((n, m) => n + tris(m), 0) +
      tris(scoopMesh(hi)) +
      tris(bladeMesh(BOT_SPEC.bladeWidth));
    expect(total).toBeLessThan(TRIANGLE_BUDGET);
    expect(tris(scoopMesh(lo))).toBeGreaterThan(60);
    for (let i = 0; i < scoopMesh(lo).normals.length; i += 3) {
      const m = scoopMesh(lo);
      expect(Math.hypot(m.normals[i], m.normals[i + 1], m.normals[i + 2])).toBeCloseTo(1, 3);
    }
  });

  it('takes the blade’s place once fitted, whatever width is bought after, and rises and tips with what it holds', () => {
    const moved = new Map<number, Float32Array>();
    const target = {
      setDynamic: () => undefined,
      move: (group: number, m: Float32Array) => moved.set(group, Float32Array.from(m)),
      tint: () => undefined,
    };
    const scene = new DynamicScene(target, {
      bodyCapacity: runCapacity(RUN).bodies,
      kindCapacity: runCapacity(RUN).kinds,
      belts: [],
      bots: 3,
      botScale: BOT_SCALE,
      botBladeWidth: BOT_SPEC.bladeWidth,
      bladeWidth: 6.5,
      paint: PAINTS[0],
      marks: MARKS,
      trackPages: [],
    });
    const BLADE_GROUP = 9;
    const plain = scene.groups[BLADE_GROUP].mesh;
    expect(plain.positions).toEqual(separate(bladeMesh(6.5)).positions);
    scene.setScoop(true);
    expect(scene.groups[BLADE_GROUP].mesh.positions, 'the bucket, in the blade’s group').toEqual(
      separate(scoopMesh(6.5)).positions,
    );
    scene.setBlade(10);
    expect(scene.groups[BLADE_GROUP].mesh.positions, 'a wider blade bought: a wider bucket').toEqual(
      separate(scoopMesh(10)).positions,
    );
    expect(scene.groups[BLADE_GROUP].matrices, 'a matrix of its own').not.toBe(scene.groups[5].matrices);

    const solid = grid();
    const dozer = new Dozer(solid, TEST_GRID);
    Object.assign(dozer, { x: 3, y: -5, yaw: 0.6 });
    const frame = (scoop?: { lift: number; dump: number }) => ({
      world: makeWorld(10, solid, TEST_GRID, []),
      brickGrade: new Uint8Array(10),
      dozer,
      bots: [],
      belts: [],
      flag: false,
      tracks: { counts: [], dirty: new Set<number>() },
      legs: null,
      barrel: () => 'idle' as const,
      scoop,
      t: 0,
    });
    scene.write(frame());
    const down = moved.get(BLADE_GROUP)!;
    const hull = moved.get(5)!;
    down.forEach((v, k) => expect(v, 'at rest it is placed as the machine is').toBeCloseTo(hull[k], 6));
    scene.write(frame({ lift: 1, dump: 0 }));
    const up = moved.get(BLADE_GROUP)!;
    expect(up[2] * BLADE_AT + up[14], 'the lip raised by the blade’s rise').toBeCloseTo(BLADE_RISE, 5);
    expect(moved.get(5)![14], 'the hull stays on the floor').toBe(0);
    expect(up[2], 'tipped back about its lip').not.toBeCloseTo(0, 3);
  });
});
