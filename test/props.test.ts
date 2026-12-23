/**
 * What stands in each cave, as it is drawn: that every kind of thing is made as a thing drawn a part at a time has to be,
 * reaches no further than the shape it took the place of, and is lit, bent and joined up as its cave says. Where each
 * stands is `biomes.test.ts`'s and `dressing.test.ts`'s.
 */
import { MATERIAL_STRIDE, PATTERN_STRIDE, type GameGroup } from 'artshape-render/game/renderer';
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { describe, expect, it } from 'vitest';
import { biomeStyle, decorate, type Prop, type PropKind } from '../src/biomes';
import { TILE, rockish } from '../src/cave';
import { DRAUGHT, PROP_LOOKS, dressing, strung } from '../src/dressing';
import { placePart } from '../src/matrix';
import { buildTerrain } from '../src/terrain';
import { IDS, caveOf } from './helpers';
import { between, closed, reach, tris } from './solid';

const KINDS = Object.keys(PROP_LOOKS) as PropKind[];
const MESHES = Object.fromEntries(KINDS.map((k) => [k, PROP_LOOKS[k].mesh()])) as Record<PropKind, Mesh>;
/** What is drawn round a pool, over and above the lava in it. */
const RIM = PROP_LOOKS.pool.rim!();

/** Every cave with anything standing in it, what does, and the groups it is drawn as. */
const DRESSED = IDS.slice(1).map((id) => {
  const cave = caveOf(id),
    hidden = cave.spec.secrets.map(() => false);
  const { props, lights } = decorate(cave.spec, buildTerrain(cave, hidden, biomeStyle(cave.spec)).samples);
  return { id, cave, hidden, props, lights, groups: dressing(props) };
});
const of = (id: string) => DRESSED.find((d) => d.id === id)!;
const colours = (g: GameGroup) =>
  Array.from({ length: g.count! }, (_, i) => [...g.materials!.subarray(i * MATERIAL_STRIDE, i * MATERIAL_STRIDE + 3)]);
/** What a finish says of every corner of a mesh, by its place in `SURFACE_VERTEX`. */
const said = (m: Mesh, k: number) =>
  Array.from({ length: m.positions.length / 3 }, (_, i) => m.surface![i * SURFACE_VERTEX + k]);

/** Sheets and not solid things, with nothing inside them to be out of; and what has a solid part with leaves on it, and how many parts. */
const SHEETS: PropKind[] = ['fern', 'tuft', 'seep'],
  LEAFY: Partial<Record<PropKind, number>> = { vine: 2, canopy: 1 };
/**
 * The most each may reach from its own middle along the floor, and from its foot up, as the shapes before these did, or
 * a little more where the thing is thin and has leaves on it or a root to stand by. The mesh's own units.
 */
const REACH: Record<PropKind, [out: number, low: number, high: number]> = {
  crystal: [1.05, -0.1, 2],
  snow: [1.2, -0.45, 1.1],
  icicle: [1, -0.05, 1],
  fern: [1.1, -0.05, 0.85],
  tuft: [0.35, -0.05, 0.6],
  vine: [3.2, 0, 1],
  trunk: [1.5, -0.05, 1],
  canopy: [1.2, -0.62, 1.05],
  stem: [1.15, -0.05, 1],
  cap: [1, -0.45, 0.5],
  column: [1, -0.05, 1],
  shard: [1.05, -0.12, 2],
  pool: [1, 0, 1],
  seep: [1.6, -0.5, 0.5],
  crate: [0.72, 0, 1],
  pylon: [0.72, 0, 1],
  neon: [0.6, -0.15, 0.11],
  shroomStem: [1.5, -0.05, 1],
  shroomCap: [1.05, -0.5, 0.55],
  shelf: [1, -0.3, 0.3],
  spores: [1, -0.3, 0.65],
  gills: [1, -0.05, 1],
  cluster: [2.1, -0.65, 1],
  spire: [1.05, -0.1, 2],
  glint: [1.05, -0.12, 2],
  grit: [1.12, -0.5, 1],
};
/** The most triangles each may be: those there are hundreds of, and are never near, the fewest. */
const MOST = 340;

describe('every kind of thing that stands in a cave', () => {
  it.each(KINDS)('%s: finished at every corner, none of them shared, and no heavier than it may be', (kind) => {
    for (const m of kind === 'pool' ? [MESHES.pool, RIM] : [MESHES[kind]]) {
      expect(m.surface, 'a finish').toHaveLength((m.positions.length / 3) * SURFACE_VERTEX);
      expect(new Set(m.indices).size, 'no corner shared').toBe(m.indices.length);
      expect(tris(m)).toBeGreaterThan(0);
      expect(tris(m)).toBeLessThanOrEqual(MOST);
      for (let i = 0; i < m.normals.length; i += 3)
        expect(Math.hypot(...m.normals.subarray(i, i + 3)), 'a normal a unit long').toBeCloseTo(1, 3);
      expect(m.positions.every(Number.isFinite) && m.surface!.every(Number.isFinite)).toBe(true);
      const all = [0, 1, 2].flatMap((k) => said(m, k));
      expect(Math.min(...all), 'a colour').toBeGreaterThanOrEqual(0);
      expect(Math.max(...all), 'no more than its vertices hold').toBeLessThanOrEqual(2);
    }
  });

  it.each(KINDS)('%s: reaches no further than it did, and its foot is in the ground', (kind) => {
    const m = MESHES[kind],
      { least, most } = reach(m),
      [out, low, high] = REACH[kind];
    let far = 0;
    for (let i = 0; i < m.positions.length; i += 3) far = Math.max(far, Math.hypot(m.positions[i], m.positions[i + 1]));
    expect(far, 'out').toBeLessThanOrEqual(out + 1e-6);
    // and no shrunken thing either
    expect(far, 'out').toBeGreaterThan(out * 0.6);
    expect(least[2], 'low').toBeGreaterThanOrEqual(low - 1e-6);
    expect(least[2], 'its foot').toBeLessThanOrEqual(0.01);
    expect(most[2], 'high').toBeLessThanOrEqual(high + 1e-6);
    expect(most[2], 'high').toBeGreaterThan(high * 0.6);
  });

  it.each(KINDS.filter((k) => !SHEETS.includes(k)))('%s: no piece of it inside out', (kind) => {
    for (const m of kind === 'pool' ? [MESHES.pool, RIM] : [MESHES[kind]]) {
      const { volume, insideOut, shut, shutInsideOut } = closed(m);
      expect(kind in LEAFY ? shutInsideOut : insideOut).toBe(0);
      if (kind in LEAFY) expect(shut).toBe(LEAFY[kind]);
      else expect(volume).toBeGreaterThan(0);
    }
  });

  it('leans no further out over the floor, below a machine’s roof, than what stood there did', () => {
    // measured of the shapes before these, in world units: what is not named reached over none
    const WAS: Partial<Record<PropKind, number>> = {
      snow: 0.28,
      fern: 0.08,
      tuft: 0.6,
      cap: 0.19,
      shroomStem: 0.08,
      shroomCap: 2.06,
      spores: 1.11,
      gills: 0.31,
      cluster: 2.53,
    };
    const over: Partial<Record<PropKind, number>> = {};
    const m = new Float32Array(16);
    for (const { cave, hidden, props } of DRESSED) {
      const { cols, rows, originX, originY } = cave.grid;
      const solid = (i: number, j: number) =>
        i < 0 || j < 0 || i >= cols || j >= rows || rockish(cave.cells[j * cols + i], hidden);
      /** How far a point is out from the nearest rock. */
      const outBy = (x: number, y: number) => {
        const i = Math.floor((x - originX) / TILE),
          j = Math.floor((y - originY) / TILE);
        if (solid(i, j)) return 0;
        let best = Infinity;
        for (let b = j - 1; b <= j + 1; b++)
          for (let a = i - 1; a <= i + 1; a++) {
            if (!solid(a, b)) continue;
            const [x0, y0] = [originX + a * TILE, originY + b * TILE];
            best = Math.min(best, Math.hypot(Math.max(x0 - x, 0, x - x0 - TILE), Math.max(y0 - y, 0, y - y0 - TILE)));
          }
        return best;
      };
      for (const p of props) {
        placePart(m, 0, p.x, p.y, p.z, p.yaw, 0, 0, 0, 0, p.tilt, ...p.size);
        const mesh = p.kind === 'pool' ? RIM : MESHES[p.kind];
        for (const [x, y] of between(mesh, m, 0.3, 5)) over[p.kind] = Math.max(over[p.kind] ?? 0, outBy(x, y));
      }
    }
    // every one that does, and not the first of them, which would hide the rest
    expect(Object.entries(over).filter(([kind, by]) => by > (WAS[kind as PropKind] ?? 0) + 0.12)).toEqual([]);
  });
});

describe('the groups it is drawn as', () => {
  it('hold every thing there is, each kind made of what it is made of, and no cave more than a frame can spare', () => {
    for (const { id, props, groups } of DRESSED) {
      // a pool is two, the lava and what is round it, and the neon is as many tubes as join its strips up
      const drawn = groups.reduce((n, g) => n + g.count!, 0);
      const pools = props.filter((p) => p.kind === 'pool').length,
        neon = props.filter((p) => p.kind === 'neon');
      expect(drawn, id).toBe(props.length + pools - neon.length + strung(neon).length);
      for (const g of groups) expect(!!g.surface !== !!g.patterns, `${id}: made of something, or flowing`).toBe(true);
      const total = groups.reduce((n, g) => n + g.count! * tris(g.mesh), 0);
      expect(total, `${id}: triangles`).toBeLessThan(235_000);
    }
  });

  it('light what is lit from inside by its own glow, and hand over no colour brighter than white', () => {
    for (const { id, props, groups } of DRESSED) {
      const solid = groups.filter((g) => g.surface);
      for (const g of solid) expect(Math.max(...colours(g).flat()), id).toBeLessThanOrEqual(1);
      const lit = props.filter((p) => Math.max(...p.colour) > 1 && p.kind !== 'pool' && p.kind !== 'neon').length;
      const glowing = solid.filter((g) => (g.surface!.glow ?? 0) > 0.5);
      const theirs = glowing.filter((g) => g.mesh !== RIM_OF(groups) && !tubes(groups).includes(g));
      expect(
        theirs.filter((g) => !steady(g)).reduce((n, g) => n + g.count!, 0),
        `${id}: glowing`,
      ).toBe(lit);
      // and where it does not come from, it is not: some of each is darker than the rest, or it is a light and not a thing
      for (const g of glowing) {
        const share = said(g.mesh, 7);
        expect(Math.max(...share), id).toBeGreaterThan(0.6);
        expect(Math.min(...share), id).toBeLessThan(0.5);
      }
    }
  });
  it('throws no shadow of what is too low for one to be seen, and does of what stands up', () => {
    const LOW: PropKind[] = [
      'tuft',
      'spores',
      'gills',
      'seep',
      'glint',
      'grit',
      'neon',
      'pool',
      'shelf',
      'cap',
      'stem',
    ];
    for (const { id, props, groups } of DRESSED) {
      const cast = groups.filter((g) => g.shadow !== false).reduce((n, g) => n + g.count!, 0);
      expect(cast, id).toBe(props.filter((p) => !LOW.includes(p.kind)).length);
    }
    // none that is low is as high as a machine's cab
    for (const { id, props } of DRESSED)
      for (const p of props)
        if (LOW.includes(p.kind)) expect(reach(MESHES[p.kind]).most[2] * p.size[2], `${id}: ${p.kind}`).toBeLessThan(3);
  });
  /** The rim's group is the one after the lava's; a pylon's lamp is always on, whatever its colour. */
  const RIM_OF = (groups: GameGroup[]) => groups.find((g) => tris(g.mesh) === tris(RIM) && g.surface?.glow)?.mesh;
  const tubes = (groups: GameGroup[]) => groups.filter((g) => tris(g.mesh) === tris(MESHES.neon));
  const steady = (g: GameGroup) =>
    tris(g.mesh) === tris(MESHES.pylon) && g.mesh.positions[0] === MESHES.pylon.positions[0];

  it('bend what grows and has leaves, and nothing that is stone, ice or iron', () => {
    const bends = KINDS.filter((k) => PROP_LOOKS[k].sway);
    expect(new Set(bends)).toEqual(new Set(['fern', 'tuft', 'canopy']));
    expect(DRAUGHT.strength).toBeGreaterThan(0);
    for (const k of bends) {
      const { strength, height, from = 0 } = PROP_LOOKS[k].sway!;
      // a draught and not a gale: a tenth of its height or so, and its foot still
      expect(strength * DRAUGHT.strength, k).toBeLessThanOrEqual(0.16);
      expect(height, k).toBeLessThanOrEqual(reach(MESHES[k]).most[2] + 0.05);
      expect(from, k).toBeGreaterThanOrEqual(0);
    }
    for (const { groups } of DRESSED)
      for (const g of groups) if (g.sway) expect(KINDS.some((k) => PROP_LOOKS[k].sway === g.sway)).toBe(true);
    expect(of('south-gallery').groups.filter((g) => g.sway)).toHaveLength(3);
  });
});

describe('a pool of lava', () => {
  const { groups, props } = of('east-gallery');
  const pools = props.filter((p) => p.kind === 'pool');
  const [lava] = groups.filter((g) => g.patterns);

  it('flows, its crust in pieces as big in a small pool as in a great one', () => {
    expect(lava.count).toBe(pools.length);
    const across = pools.map((p, i) => lava.patterns![i * PATTERN_STRIDE + 1] / p.size[0]);
    for (const a of across) expect(a).toBeCloseTo(across[0], 5);
    const pace = pools.map((p, i) => lava.patterns![i * PATTERN_STRIDE + 2] * p.size[0]);
    for (const a of pace) expect(a).toBeCloseTo(pace[0], 5);
  });

  it('lies in a rim that stands over it all the way round, and goes down past the slope it is on', () => {
    const { most: top } = reach(MESHES.pool),
      { least, most } = reach(RIM);
    // by its bearing from the middle: the rim's highest is over the lava, and it begins inside the lava's edge
    const highest = new Map<number, number>(),
      nearest = new Map<number, number>();
    for (let i = 0; i < RIM.positions.length; i += 3) {
      const [x, y, z] = RIM.positions.subarray(i, i + 3);
      const b = Math.floor((Math.atan2(y, x) / (Math.PI * 2) + 1) * 12) % 12;
      highest.set(b, Math.max(highest.get(b) ?? -Infinity, z));
      nearest.set(b, Math.min(nearest.get(b) ?? Infinity, Math.hypot(x, y)));
    }
    expect(highest.size).toBe(12);
    for (const z of highest.values()) expect(z).toBeGreaterThan(top[2] + 0.5);
    for (const r of nearest.values()) expect(r).toBeLessThan(top[0] - 0.02);
    // a pool's height is a tenth of a unit: this is more than a unit down
    expect(least[2]).toBeLessThan(-10);
    // and it is a bank and not a bucket: as wide again at its foot as half the lava
    expect(Math.min(-least[0], most[0], -least[1], most[1])).toBeGreaterThan(top[0] * 1.4);
  });
});

describe('the neon along the foot of the walls', () => {
  const neon = of('west-gallery').props.filter((p) => p.kind === 'neon');
  const tubes = strung(neon);

  it('is joined up: tubes from one strip’s place to the next, none of them long, and one colour to a run', () => {
    expect(tubes.length).toBeGreaterThan(neon.length * 0.8);
    expect(tubes.length).toBeLessThan(neon.length * 1.1);
    for (const t of tubes) expect(Math.hypot(...[0, 1, 2].map((k) => t.to[k] - t.from[k]))).toBeLessThan(2.4);
    const key = (p: readonly number[]) => p.map((v) => v.toFixed(4)).join();
    const met = new Map<string, Prop['colour'][]>();
    for (const t of tubes)
      for (const end of [t.from, t.to]) met.set(key(end), [...(met.get(key(end)) ?? []), t.colour]);
    const ends = [...met.values()];
    expect(Math.max(...ends.map((e) => e.length)), 'no three at one place').toBe(2);
    // most of it runs on: an end is where the wall turns a corner the strips do not, or the colour changes
    expect(ends.filter((e) => e.length === 1).length).toBeLessThan(ends.length * 0.12);
  });

  it('stays where the strips are: every one has a tube by it, and no tube is away from all of them', () => {
    const near = (x: number, y: number, z: number) =>
      Math.min(...neon.map((p) => Math.hypot(p.x - x, p.y - y, p.z - z)));
    for (const t of tubes) for (const end of [t.from, t.to]) expect(near(...end)).toBeLessThan(0.7);
    for (const p of neon) {
      const d = Math.min(
        ...tubes.map((t) =>
          Math.hypot((t.from[0] + t.to[0]) / 2 - p.x, (t.from[1] + t.to[1]) / 2 - p.y, (t.from[2] + t.to[2]) / 2 - p.z),
        ),
      );
      expect(d).toBeLessThan(1.6);
    }
  });
});

describe('a mushroom', () => {
  it('has its cap on the top of its stem, however that leans', () => {
    const { props } = of('warrens');
    const m = new Float32Array(16);
    let leaning = 0;
    props.forEach((p, i) => {
      if (p.kind !== 'shroomStem') return;
      const cap = props[i + 1];
      expect(cap.kind).toBe('shroomCap');
      placePart(m, 0, p.x, p.y, p.z, p.yaw, 0, 0, 0, 0, p.tilt, ...p.size);
      if (Math.abs(p.tilt) > 0.02) leaning++;
      expect(Math.hypot(m[8] + m[12] - cap.x, m[9] + m[13] - cap.y, m[10] + m[14] - cap.z)).toBeLessThan(0.02);
    });
    expect(leaning).toBeGreaterThan(5);
  });
});
