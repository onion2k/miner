/** The lamps as they are drawn: the light in the glass, the glass in its cage, and all of it standing, hanging or lying where the lighting and the lamps' own rules have it. */
import { describe, expect, it } from 'vitest';
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { lampColour } from '../src/biomes';
import { LAMP_HEIGHT } from '../src/cave';
import { HOLE_CORD, HOLE_LAMP_HEIGHT, lampPose } from '../src/lamps';
import { hangingLamp, lampCage, lampGlass, lampPost, runwayStud } from '../src/lanterns';
import { ENVELOPE } from '../src/machine';
import { LAMP_GLASS, LAMP_IRON } from '../src/materials';
import { RUNWAY_HEIGHT, RUNWAY_INSET } from '../src/runway';
import { StaticScene, type StaticState } from '../src/scene-static';
import { put } from '../src/shapes';
import { IDS, caveOf } from './helpers';
import { closed, loose, reach, tris } from './solid';

const post = lampPost(LAMP_HEIGHT),
  cage = lampCage(),
  glass = lampGlass(),
  hanging = hangingLamp(HOLE_CORD),
  stud = runwayStud();
/** Where the light is, from where a lamp's head is placed: `lighting.ts` puts it at the lamp's own height. */
const HEAD = lampPose({ x: 0, y: 0, height: LAMP_HEIGHT }, 0, false).head[2],
  LIGHT = LAMP_HEIGHT - HEAD;
/** How far the camera leans from straight down where the game starts it, in radians. */
const LEAN = 0.62;

const outs = (m: Mesh, from = -Infinity, to = Infinity) => {
  const out: number[] = [];
  for (let i = 0; i < m.positions.length; i += 3)
    if (m.positions[i + 2] >= from && m.positions[i + 2] <= to)
      out.push(Math.hypot(m.positions[i], m.positions[i + 1]));
  return out;
};
const glows = (m: Mesh) => Array.from({ length: m.positions.length / 3 }, (_, i) => m.surface![i * SURFACE_VERTEX + 7]);
/** A mesh where a placement puts it. */
function placed(m: Mesh, matrices: Float32Array, i: number): Mesh {
  const at = matrices.subarray(i * 16, i * 16 + 16),
    positions = new Float32Array(m.positions.length);
  for (let v = 0; v < positions.length; v += 3)
    for (let k = 0; k < 3; k++)
      positions[v + k] =
        at[k] * m.positions[v] + at[4 + k] * m.positions[v + 1] + at[8 + k] * m.positions[v + 2] + at[12 + k];
  return { ...m, positions };
}
const still = (cave: ReturnType<typeof caveOf>, lampsBroken: number[] = []): StaticState => ({
  open: false,
  secrets: cave.spec.secrets.map(() => false),
  walls: cave.spec.walls.map(() => false),
  wallDamage: cave.spec.walls.map(() => 0),
  lampsBroken,
  belts: [],
});

describe('the lamps', () => {
  it('are closed and face out, every part of every kind', () => {
    for (const [name, m] of Object.entries({ post, cage, glass, iron: hanging.iron, bulb: hanging.glass, stud })) {
      const { volume, open, insideOut } = closed(m);
      expect(open, name).toBe(0);
      expect(insideOut, `${name}: pieces inside out`).toBe(0);
      expect(volume, name).toBeGreaterThan(0);
    }
  });

  it('give light from their glass and nowhere else', () => {
    for (const m of [post, cage, hanging.iron]) expect(Math.max(...glows(m))).toBe(0);
    for (const m of [glass, hanging.glass]) expect(Math.min(...glows(m))).toBeGreaterThan(0);
    expect(new Set(glows(stud)), 'a stud is iron and lens').toEqual(new Set([0, 1]));
  });
});

describe('a lamp on a post', () => {
  it('stands on the floor, no thicker than the post it was above its foot, and its head no wider than the box it was', () => {
    expect(reach(post).least[2]).toBeCloseTo(0, 5);
    expect(Math.max(...outs(post))).toBeLessThanOrEqual(0.6);
    // its foot and what is bolted to it aside
    expect(Math.max(...outs(post, 2.6))).toBeLessThanOrEqual(0.2);
    expect(Math.max(...outs(cage))).toBeLessThanOrEqual(0.4 * Math.SQRT2);
    expect(reach(cage).most[2]).toBeLessThanOrEqual(0.8);
  });

  it('has its light in the middle of its glass, and its glass inside its cage', () => {
    const { least, most } = reach(glass);
    expect(least[2]).toBeLessThan(LIGHT - 0.1);
    expect(most[2]).toBeGreaterThan(LIGHT + 0.1);
    const bars = outs(cage, least[2], most[2]);
    expect(bars.length).toBeGreaterThan(0);
    const inner = Math.min(...bars.filter((r) => r > 0.25));
    expect(Math.max(...outs(glass))).toBeLessThan(inner);
  });

  it('shows its glass from the camera, which looks down on its hat', () => {
    const brim = Math.max(...outs(cage, LIGHT)),
      under = reach(glass).least[2];
    // how far the hat hides, down from its brim, on the side the camera is on
    const top = reach(cage).most[2] - 0.3;
    const hidden = (brim - Math.max(...outs(glass))) / Math.tan(LEAN);
    expect(top - hidden - under, 'most of the glass is below what the hat hides').toBeGreaterThan(0.25);
  });

  it('is one piece, standing', () => {
    expect(loose([post, put(cage, [0, 0, HEAD]), put(glass, [0, 0, HEAD])], 0.02)).toEqual([]);
  });

  it('costs little: there are up to a hundred in a cave', () => {
    expect(tris(post) + tris(cage) + tris(glass)).toBeLessThanOrEqual(900);
  });

  it('is drawn in every cave where its lamps are, its glass the colour of the light it gives', () => {
    for (const id of IDS) {
      const cave = caveOf(id),
        n = cave.lamps.length;
      const lamps = new StaticScene(cave)
        .groups(still(cave))
        .filter((g) => g.count === n && g.matrices[12] === Math.fround(cave.lamps[0].x));
      expect(lamps, `${id}: a post, a cage and a glass`).toHaveLength(3);
      const lit = lamps.find((g) => g.materials)!;
      cave.lamps.forEach((l, k) => {
        for (const g of lamps) {
          expect(g.matrices[k * 16 + 12]).toBeCloseTo(l.x, 4);
          expect(g.matrices[k * 16 + 13]).toBeCloseTo(l.y, 4);
        }
        const want = lampColour(cave.spec, l.x, l.y),
          has = [...lit.materials!.subarray(k * 4, k * 4 + 3)];
        const share = (c: readonly number[]) => c.map((v) => v / Math.max(...c));
        share(has).forEach((v, c) => expect(v, `${id} lamp ${k}`).toBeCloseTo(share(want)[c], 1));
      });
    }
  });

  it('shares no corner between its triangles, nor does any light, or the picture goes by what else is in the frame', () => {
    // the GPU blends across a shared corner a hair differently as the frame grows, and with a hundred lamps it shows:
    // the Warrens had one view in sixty differ by it (`smoke/sight.spec.ts`)
    const cave = caveOf('warrens');
    const lights = new StaticScene(cave)
      .groups(still(cave))
      .filter((g) => g.surface === LAMP_IRON || g.surface === LAMP_GLASS);
    expect(lights, 'the iron and the glass over the hole, a post, a cage, a glass and the studs').toHaveLength(6);
    for (const { mesh } of lights) expect(mesh.positions.length / 3).toBe(mesh.indices.length);
  });

  it('lies where it was knocked over, dark, on the edge of its foot and the edge of its hat, all in one piece and none of it in the floor', () => {
    const cave = caveOf('south-gallery'),
      n = cave.lamps.length,
      down = cave.lamps.map((_, k) => k);
    const groups = new StaticScene(cave).groups(still(cave, down)).filter((g) => g.count === n && g.matrices[0] !== 1);
    expect(groups).toHaveLength(3);
    const lit = groups.find((g) => g.materials)!;
    for (const k of [0, 1, 2, 3, 4, 5]) {
      const parts = groups.map((g) => placed(g.mesh, g.matrices, k));
      const low = Math.min(...parts.map((m) => reach(m).least[2]));
      expect(low, 'in the floor').toBeGreaterThan(-0.03);
      const { x, y } = cave.lamps[k];
      /** The lowest of it nearer its foot than its head, and nearer its head. */
      const lowest = (near: boolean) =>
        Math.min(
          ...parts.flatMap((m) => {
            const zs: number[] = [];
            for (let v = 0; v < m.positions.length; v += 3)
              if (Math.hypot(m.positions[v] - x, m.positions[v + 1] - y) < LAMP_HEIGHT / 2 === near)
                zs.push(m.positions[v + 2]);
            return zs;
          }),
        );
      expect(lowest(true), 'its foot is down').toBeLessThan(0.08);
      expect(lowest(false), 'and its head').toBeLessThan(0.08);
      expect(loose(parts, 0.02)).toEqual([]);
      expect(Math.max(...lit.materials!.subarray(k * 4, k * 4 + 3)), 'out').toBeLessThan(0.01);
    }
  });
});

describe('a lamp over a hole', () => {
  it('hangs where its light is, high over the tallest machine, from a cord that goes up into the dark', () => {
    const { least, most } = reach(hanging.glass);
    // `lighting.ts` has the light 0.6 under where the lamp is hung
    expect(least[2]).toBeLessThan(-0.7);
    expect(most[2]).toBeGreaterThan(-0.5);
    expect(HOLE_LAMP_HEIGHT + Math.min(least[2], reach(hanging.iron).least[2])).toBeGreaterThan(ENVELOPE.z + 5);
    expect(reach(hanging.iron).most[2]).toBeCloseTo(HOLE_CORD, 2);
    expect(Math.max(...outs(hanging.iron, 1.5)), 'a cord and not a pole').toBeLessThan(0.08);
    expect(loose([hanging.iron, hanging.glass], 0.02)).toEqual([]);
  });

  it('is hung round every hole of every cave', () => {
    for (const id of IDS) {
      const cave = caveOf(id);
      const groups = new StaticScene(cave).groups(still(cave)).filter((g) => g.matrices[14] === HOLE_LAMP_HEIGHT);
      expect(groups, `${id}: the iron and the glass`).toHaveLength(2);
      for (const g of groups) expect(g.count).toBe(cave.holes.length * 3);
      const up = Math.max(...groups.map((g) => reach(g.mesh).most[2]));
      expect(up, `${id}: its cord goes on up out of sight`).toBeCloseTo(HOLE_CORD, 2);
    }
  });
});

describe('a runway light', () => {
  it('is no taller or wider than the stud it was, clear of the rock, with its light in its lens', () => {
    const { least, most } = reach(stud);
    expect(least[2]).toBeCloseTo(0, 5);
    expect(most[2]).toBeLessThanOrEqual(0.6);
    expect(Math.max(...outs(stud))).toBeLessThanOrEqual(0.5);
    expect(0.5).toBeLessThan(RUNWAY_INSET);
    const lens = glows(stud).flatMap((g, i) => (g ? [stud.positions[i * 3 + 2]] : []));
    expect(Math.min(...lens)).toBeLessThan(RUNWAY_HEIGHT);
    expect(Math.max(...lens)).toBeGreaterThanOrEqual(RUNWAY_HEIGHT);
    expect(loose([stud], 0.02)).toEqual([]);
    expect(tris(stud)).toBeLessThanOrEqual(260);
  });
});
