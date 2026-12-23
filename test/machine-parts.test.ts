/**
 * The machine as a shelf of parts: the player's bulldozer, a drone and the Spiderdozer are three builds from it, and a
 * later game may let a player make a fourth. So what is held here is held of every part in every build that has a place
 * for it, and not only of the three there are: that it keeps to the footprint the physics keeps clear, has its lights
 * where it says they are, and does not cost more than a machine may.
 */
import { describe, expect, it } from 'vitest';
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { ANCHORS, BUILDS, DRONE_TRIANGLES, ENVELOPE, TRIANGLE_BUDGET, assemble, bladeMesh } from '../src/machine';
import { PARTS, SLOTS, type Build, type PartId } from '../src/machine-parts';
import { SHOES, SHOE_PITCH, TRACK_LOOP, shoeAt, shoeMesh } from '../src/track-shoes';
import { BLADE_HEIGHT, bladePieces } from '../src/dozer';
import { BOT_SPEC } from '../src/tools';
import { loose, reach, tris } from './solid';

const points = (m: Mesh) =>
  Array.from({ length: m.positions.length / 3 }, (_, i) => [...m.positions.subarray(i * 3, i * 3 + 3)]);
const cost = (build: Build) => Object.values(assemble(build).meshes).reduce((n, m) => n + tris(m), 0);
const tracks = SHOES * 2 * tris(shoeMesh());

/** Every build there is with each of its parts changed for each other that goes in the same place. */
const every: [string, Build][] = Object.entries(BUILDS).flatMap(([name, build]) =>
  (Object.keys(PARTS) as PartId[]).map((id): [string, Build] => [
    `${name} with ${id}`,
    { ...build, [PARTS[id].slot]: id },
  ]),
);

describe('the shelf of parts', () => {
  it('has more than one part for every place', () => {
    for (const slot of SLOTS) {
      const fit = Object.values(PARTS).filter((p) => p.slot === slot);
      expect(fit.length, slot).toBeGreaterThan(1);
    }
  });

  it('puts every part in every build that has a place for it, inside the footprint', () => {
    expect(every.length).toBeGreaterThan(30);
    for (const [name, build] of every) {
      for (const [made, mesh] of Object.entries(assemble(build).meshes)) {
        const { least, most } = reach(mesh);
        expect(most[0], `${name}: ${made} ahead`).toBeLessThanOrEqual(ENVELOPE.front);
        expect(least[0], `${name}: ${made} behind`).toBeGreaterThanOrEqual(-ENVELOPE.back);
        expect(Math.max(-least[1], most[1]), `${name}: ${made} across`).toBeLessThanOrEqual(ENVELOPE.y);
        expect(most[2], `${name}: ${made} up`).toBeLessThanOrEqual(ENVELOPE.z);
        expect(least[2], `${name}: ${made} down`).toBeGreaterThanOrEqual(-0.05);
      }
    }
  });

  it('puts each of its lights where a lens is', () => {
    for (const [name, build] of every) {
      const { meshes, sockets } = assemble(build);
      expect(sockets.lamps.length, `${name}: something to see by`).toBeGreaterThan(0);
      const glass = points(meshes.glass);
      for (const at of [...sockets.lamps, ...(sockets.beacon ? [sockets.beacon] : [])]) {
        const off = Math.min(...glass.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2])));
        expect(off, `${name}: a lens at ${at.join(', ')}`).toBeLessThan(0.5);
      }
    }
  });

  it('has nothing hanging in the air: every piece of a machine is fast to another, and all of them to one', () => {
    for (const [name, build] of every)
      expect(loose(Object.values(assemble(build).meshes), 0.03), `${name}: pieces fast to nothing`).toEqual([]);
  });

  it('keeps any build to what a machine may cost, and a drone to what three may', () => {
    for (const [name, build] of every) expect(cost(build) + tracks, name).toBeLessThan(TRIANGLE_BUDGET);
    expect(cost(BUILDS.drone) + tracks + tris(bladeMesh(BOT_SPEC.bladeWidth, true)), 'a drone').toBeLessThan(
      DRONE_TRIANGLES,
    );
  });

  it('says what every corner is made of, and how it is turned to the light', () => {
    for (const [name, build] of Object.entries(BUILDS))
      for (const [made, mesh] of Object.entries(assemble(build).meshes)) {
        expect(mesh.surface, `${name}: ${made}`).toHaveLength((mesh.positions.length / 3) * SURFACE_VERTEX);
        for (let i = 0; i < mesh.normals.length; i += 3)
          expect(Math.hypot(...mesh.normals.subarray(i, i + 3)), `${name}: ${made}`).toBeCloseTo(1, 3);
        expect(mesh.positions.every(Number.isFinite), `${name}: ${made}`).toBe(true);
      }
  });

  it('changes nothing but the part changed: what is not in that place is drawn as it was', () => {
    const before = assemble(BUILDS.dozer).meshes,
      after = assemble({ ...BUILDS.dozer, cab: 'sensor-head' }).meshes;
    expect(after.paint.positions).not.toEqual(before.paint.positions);
    const without = (cab: PartId, material: 'paint' | 'metal' | 'dark') => {
      const alone = PARTS[cab].make()[material];
      const all = assemble({ ...BUILDS.dozer, cab }).meshes[material];
      return tris(all) - (alone ? tris(alone) : 0);
    };
    for (const material of ['paint', 'metal', 'dark'] as const)
      expect(without('cab', material), material).toBe(without('sensor-head', material));
  });

  it('refuses, by name, a part put where it does not go', () => {
    expect(() => assemble({ ...BUILDS.dozer, cab: 'beacon' })).toThrow(/beacon.*cab/);
    expect(() => assemble({ ...BUILDS.dozer, engine: 'warp-drive' as PartId })).toThrow(/warp-drive/);
  });

  it('smoke from the mouth of the exhaust, and only where there is one', () => {
    expect(assemble(BUILDS.dozer).sockets.stack).toEqual(ANCHORS.stack);
    expect(assemble(BUILDS.drone).sockets.stack, 'a drone is electric').toBeUndefined();
    const [x, y, z] = ANCHORS.stack;
    // the pipe is drawn round it, and ends there
    let top = -Infinity,
      round = 0;
    for (const { positions: p } of Object.values(PARTS.diesel.make()).flat())
      for (let i = 0; i < p.length; i += 3) {
        if (Math.hypot(p[i] - x, p[i + 1] - y) > 0.45) continue;
        top = Math.max(top, p[i + 2]);
        if (Math.abs(p[i + 2] - z) < 0.4) round++;
      }
    expect(Math.abs(top - z)).toBeLessThan(0.4);
    expect(round).toBeGreaterThan(12);
  });

  it('has its lights where the lighting has always had them', () => {
    expect(ANCHORS.headlamps).toEqual([
      [2.62, 0.95, 3.0],
      [2.62, -0.95, 3.0],
    ]);
    expect(ANCHORS.droneLamp).toEqual([2.62, 0, 3.0]);
    expect(ANCHORS.beacon).toEqual([-1.5, 0, 5.55]);
    expect(ANCHORS.pole.slice(0, 2)).toEqual([-2.15, -1.15]);
    expect(assemble(BUILDS.dozer).sockets.lamps).toEqual(ANCHORS.headlamps);
    expect(assemble(BUILDS.drone).sockets).toMatchObject({ lamps: [ANCHORS.droneLamp], beacon: ANCHORS.beacon });
  });

  it('tells a drone from the player’s machine by more than its size: a head of its own and no driver’s cab', () => {
    const { dozer, drone } = BUILDS;
    expect(drone.cab).not.toBe(dozer.cab);
    expect(drone.engine).not.toBe(dozer.engine);
    expect(drone.topknot).not.toBe(dozer.topknot);
    expect(drone.running, 'on the same tracks').toBe(dozer.running);
  });
});

describe('the tracks', () => {
  it('are a whole number of shoes round, as far apart as the marks they leave', () => {
    expect(SHOE_PITCH * SHOES).toBeCloseTo(TRACK_LOOP, 9);
    // the marks are laid a shoe apart, and as thickly as they ever were: more would be more pages of them to keep
    expect(SHOE_PITCH).toBeCloseTo(6.4 / 9, 2);
  });

  it('go right round the wheels, meeting where they began', () => {
    const step = 0.01;
    for (let s = 0; s < TRACK_LOOP; s += step) {
      const [x0, z0] = shoeAt(s),
        [x1, z1] = shoeAt(s + step);
      expect(Math.hypot(x1 - x0, z1 - z0), `at ${s.toFixed(2)}`).toBeCloseTo(step, 3);
    }
    for (const [s, same] of [
      [TRACK_LOOP + 1.3, 1.3],
      [-1, TRACK_LOOP - 1],
    ])
      shoeAt(s).forEach((v, k) => expect(v).toBeCloseTo(shoeAt(same)[k], 9));
  });

  it('lie on the ground underneath, run back there as the machine goes on, and bite outward all the way round', () => {
    const shoe = points(shoeMesh());
    let low = Infinity,
      lying = 0;
    for (let k = 0; k < SHOES; k++) {
      const s = k * SHOE_PITCH,
        [x, z, turn] = shoeAt(s);
      const c = Math.cos(turn),
        n = Math.sin(turn);
      // turned about Y: the shoe's own up is out from the wheels
      const lowest = Math.min(...shoe.map(([px, , pz]) => z - n * px + c * pz));
      low = Math.min(low, lowest);
      if (c < -0.999) {
        lying++;
        expect(lowest, 'on the ground').toBeCloseTo(0, 2);
        expect(shoeAt(s + 0.01)[0], 'run back').toBeLessThan(x);
      }
      if (c > 0.999) expect(shoeAt(s + 0.01)[0], 'run on over the top').toBeGreaterThan(x);
    }
    expect(low).toBeGreaterThanOrEqual(-0.05);
    expect(lying, 'a good few of them').toBeGreaterThan(5);
  });
});

describe('the blade', () => {
  /** Points all over a mesh's faces, close enough together that none of the physics' pieces falls between them. */
  const over = (m: Mesh) => {
    const p = points(m),
      out: number[][] = [];
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => p[m.indices[t + k]]);
      for (let i = 0; i <= 6; i++)
        for (let j = 0; j + i <= 6; j++) out.push(a.map((v, k) => v + ((b[k] - v) * i) / 6 + ((c[k] - v) * j) / 6));
    }
    return out;
  };

  it('is one plate along the very pieces the physics pushes with, ground to top', () => {
    for (const width of [BOT_SPEC.bladeWidth, 6.5, 12.5])
      for (const small of [false, true]) {
        const blade = over(bladeMesh(width, small));
        for (const p of bladePieces(width)) {
          // how far each point of it near the piece stands before that, along the way the piece faces
          const c = Math.cos(p.turn),
            s = Math.sin(p.turn);
          const near = blade
            .map(([x, y, z]) => ({
              ahead: (x - p.x) * c + (y - p.y) * s,
              along: Math.abs((p.x - x) * s + (y - p.y) * c),
              z,
            }))
            .filter((q) => q.along < p.length / 2 && Math.abs(q.ahead) < 1);
          const at = `${width}${small ? ', small' : ''}, at ${p.y.toFixed(1)}`;
          expect(near.length, at).toBeGreaterThan(4);
          expect(Math.min(...near.map((q) => q.z)), `${at}: down to the ground`).toBeLessThan(0.1);
          expect(Math.max(...near.map((q) => q.z)), `${at}: up to the top`).toBeGreaterThanOrEqual(BLADE_HEIGHT - 0.05);
          const face = Math.max(...near.filter((q) => q.z > 0.4 && q.z < 2.4).map((q) => q.ahead));
          expect(Math.abs(face), `${at}: its face where the coins meet it`).toBeLessThan(0.45);
        }
      }
  });
});
