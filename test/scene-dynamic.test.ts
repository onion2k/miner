import { describe, expect, it } from 'vitest';
import { lookAt, multiply, perspective } from 'artshape-render/gpu/camera';
import type { GameGroup } from 'artshape-render/game/renderer';
import { DynamicScene, type DynamicFrame, type DynamicOptions, type DynamicTarget } from '../src/scene-dynamic';
import { BAR, BARREL_KIND, BRICK_KIND, GEODE_KIND, KINDS } from '../src/physics';
import { sightOf, type CastingLamp, type Sight } from '../src/sight';
import { groundLook } from '../src/biomes';
import { pressed } from '../src/ground';
import { COIN_LADDER, COIN_RADIUS, rungAt } from '../src/treasure';
import { MARKS, caveOf } from './helpers';
import { closed } from './solid';

/** The groups the loose things are drawn in, in the renderer's order. */
const COINS = 0,
  GEMS = 1,
  BARS = 19,
  RUBBLE = 20,
  BARRELS = 23,
  SEALS = 24,
  GEODES = 25,
  HEARTS = 27;
/** The coins' own groups, a rung of their detail each. */
const RUNGS = [COINS, 28, 29, 30];
const LOOSE = [...RUNGS, 1, 2, 3, 4, BARS, RUBBLE, RUBBLE + 1, RUBBLE + 2, GEODES, HEARTS];

/** What `move` was last handed for each group: how many it was told to draw, and the places of what was written. */
function target() {
  const moved = new Map<number, { count: number | undefined; written: number; at: [number, number, number][] }>(),
    tinted = new Map<number, Float32Array>();
  const api: DynamicTarget = {
    setDynamic() {},
    tint(group, materials) {
      tinted.set(group, materials.slice());
    },
    move(group, matrices, count) {
      const at: [number, number, number][] = [];
      for (let i = 0; i < (count ?? 0); i++)
        at.push([matrices[i * 16 + 12], matrices[i * 16 + 13], matrices[i * 16 + 14]]);
      moved.set(group, { count, written: matrices.length / 16, at });
    },
  };
  return { api, moved, tinted };
}

const CAPACITY = 50;
const OPTIONS: DynamicOptions = {
  bodyCapacity: CAPACITY,
  kindCapacity: new Array<number>(KINDS).fill(CAPACITY),
  belts: [],
  bots: 0,
  botScale: 0.6,
  botBladeWidth: 3,
  bladeWidth: 5,
  paint: { colour: [0.9, 0.7, 0.1], roughness: 0.5 },
  marks: MARKS,
  trackPages: [],
};
const scene = (api: DynamicTarget, trackPages: Float32Array[] = []) =>
  new DynamicScene(api, { ...OPTIONS, trackPages });

interface Thing {
  kind: number;
  x: number;
  y?: number;
  grade?: number;
  asleep?: boolean;
  dead?: boolean;
}

function frame(things: readonly Thing[], sight?: Sight): DynamicFrame {
  const n = things.length;
  const q = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) q[i * 4 + 3] = 1;
  const world = {
    count: n,
    x: Float32Array.from(things, (t) => t.x),
    y: Float32Array.from(things, (t) => t.y ?? 0),
    z: new Float32Array(n),
    q,
    kind: Uint8Array.from(things, (t) => t.kind),
    alive: Uint8Array.from(things, (t) => (t.dead ? 0 : 1)),
    asleep: Uint8Array.from(things, (t) => (t.asleep ? 1 : 0)),
  } as unknown as DynamicFrame['world'];
  const dozer = {
    x: 0,
    y: 0,
    yaw: 0,
    speed: 0,
    trackLeft: 0,
    trackRight: 0,
    scale: 1,
  } as unknown as DynamicFrame['dozer'];
  return {
    world,
    brickGrade: Uint8Array.from(things, (t) => t.grade ?? 0),
    dozer,
    bots: [],
    belts: [],
    flag: false,
    tracks: { counts: [], dirty: new Set() },
    legs: null,
    barrel: () => 'idle',
    t: 0,
    sight,
  };
}

/** Looking straight down on the origin from 40 up: about 27 units of floor either side of it, one way, and 15 the other. */
function down(): { viewProjection: Float32Array } {
  const v = new Float32Array(16),
    p = new Float32Array(16),
    viewProjection = new Float32Array(16);
  lookAt(v, [0, -0.01, 40], [0, 0, 0], [0, 0, 1]);
  perspective(p, (42 * Math.PI) / 180, 16 / 9, 2, 700);
  multiply(viewProjection, p, v);
  return { viewProjection };
}

/** Every loose kind, and its group. */
const EACH: [number, number, number?][] = [
  [0, COINS],
  [1, GEMS],
  [2, GEMS + 1],
  [3, GEMS + 2],
  [4, GEMS + 3],
  [BAR, BARS],
  [BRICK_KIND, RUBBLE, 1],
  [BRICK_KIND, RUBBLE + 1, 2],
  [BRICK_KIND, RUBBLE + 2, 3],
  [GEODE_KIND, GEODES],
];

/** What grew in a geode is drawn wherever its stone is. */
const grownIn = (moved: ReturnType<typeof target>['moved']) =>
  expect(moved.get(HEARTS), 'the crystal in the geodes').toEqual(moved.get(GEODES));

const xs = (m: { at: [number, number, number][] }) => m.at.map((p) => p[0]);

describe('the moving scene, by what is in sight', () => {
  it('writes every loose thing when no sight is given', () => {
    const { api, moved } = target();
    scene(api).write(frame(EACH.map(([kind, , grade]) => ({ kind, x: 500, grade }))));
    for (const [, group] of EACH) expect(moved.get(group)!.count, `group ${group}`).toBe(1);
    grownIn(moved);
  });

  it('leaves out each kind of thing that is out of sight, and writes each that is in it', () => {
    const things = EACH.flatMap(([kind, , grade]) => [
      { kind, x: 500, grade },
      { kind, x: 2, grade },
    ]);
    const { api, moved } = target();
    scene(api).write(frame(things, sightOf(down(), [])));
    for (const [, group] of EACH) {
      expect(moved.get(group)!.count, `group ${group}`).toBe(1);
      expect(xs(moved.get(group)!), `group ${group}`).toEqual([2]);
    }
    grownIn(moved);
  });

  it('keeps a thing just off the screen whose mesh still reaches onto it', () => {
    // at the floor the screen ends at this many units across; a bar is some 1.5 from its middle to its end
    const half = 40 * Math.tan((21 * Math.PI) / 180) * (16 / 9);
    const { api, moved } = target();
    scene(api).write(
      frame(
        [
          { kind: BAR, x: half + 1.2 },
          { kind: 0, x: half + 0.4 },
          { kind: 0, x: half + 1.5 },
        ],
        sightOf(down(), []),
      ),
    );
    expect(moved.get(BARS)!.count, 'the bar reaches in').toBe(1);
    expect(moved.get(COINS)!.count, 'the near coin reaches in, the far one does not').toBe(1);
  });

  it('keeps the order of what it writes, whether the screen or a lamp sees it', () => {
    const lamp: CastingLamp = { position: [200, 0, 2], direction: [1, 0, -0.2], outer: 36, radius: 64 };
    const things = [1, 220, 900, 2, 221, -900, 3, 222].map((x) => ({ kind: 0, x }));
    const { api, moved } = target();
    scene(api).write(frame(things, sightOf(down(), [lamp])));
    expect(xs(moved.get(COINS)!)).toEqual([1, 220, 2, 221, 3, 222]);
  });

  it('hands over only what it wrote, and nothing of a kind with none in sight', () => {
    const { api, moved } = target();
    scene(api).write(
      frame(
        [
          { kind: 0, x: 1 },
          { kind: 0, x: 500 },
          { kind: 0, x: 2 },
          { kind: GEODE_KIND, x: 500 },
        ],
        sightOf(down(), []),
      ),
    );
    expect(moved.get(COINS)!.written).toBe(2);
    for (const g of LOOSE.filter((g) => g !== COINS)) {
      expect(moved.get(g)!.written, `group ${g}`).toBe(0);
      expect(moved.get(g)!.count, `group ${g}`).toBe(0);
    }
  });

  it('counts every awake body, seen or not, and none that is gone', () => {
    const things = [
      { kind: 0, x: 1 },
      { kind: 0, x: 500 },
      { kind: BRICK_KIND, x: 500, grade: 1 },
      { kind: GEODE_KIND, x: 500 },
      { kind: 0, x: 1, asleep: true },
      { kind: 0, x: 1, dead: true },
    ];
    const s = scene(target().api);
    expect(s.write(frame(things))).toBe(4);
    expect(s.write(frame(things, sightOf(down(), [])))).toBe(4);
  });

  it('writes all that is in sight at capacity, and says how many it wrote', () => {
    const things = Array.from({ length: CAPACITY }, (_, i) => ({ kind: 0, x: i % 2 ? 500 : i / 10 }));
    const { api, moved } = target();
    const s = scene(api);
    s.write(frame(things));
    expect(moved.get(COINS)!.count).toBe(CAPACITY);
    expect(s.loose).toBe(CAPACITY);
    s.write(frame(things, sightOf(down(), [])));
    expect(moved.get(COINS)!.count).toBe(CAPACITY / 2);
    expect(s.loose).toBe(CAPACITY / 2);
  });
});

describe('the marks the tracks leave', () => {
  it('are in the floor’s own colour, every page of them, and in the next cave’s once it is come into', () => {
    let handed = 0;
    const api = { ...target().api, setDynamic: () => void handed++ };
    const marked = scene(api, [new Float32Array(16), new Float32Array(16), new Float32Array(16)]);
    const pages = () =>
      marked.groups.slice(-3).map(({ albedo, roughness, surface }) => ({ albedo, roughness, surface }));
    expect(pages()).toEqual([MARKS, MARKS, MARKS]);
    const lava = pressed(groundLook(caveOf('east-gallery').spec)),
      before = handed;
    marked.setMarks(lava);
    expect(pages()).toEqual([lava, lava, lava]);
    expect(handed, 'and the renderer is told').toBe(before + 1);
  });
});

describe('the coins, by how big they are on the screen', () => {
  const scale = 1000;
  /** How far off a coin so many pixels across is. */
  const off = (pixels: number) => (2 * COIN_RADIUS * scale) / pixels;
  const eyed = (things: readonly Thing[], from: [number, number, number] | number = [0, 0, 0]) => ({
    ...frame(things),
    eye: { scale, from },
  });
  const sizes = [60, 30, 21, 19, 14, 10, 9, 6, 5.1, 4.9, 2];

  it('are each written once, at the rung its size is for', () => {
    expect(RUNGS).toHaveLength(COIN_LADDER.length);
    const { api, moved } = target();
    scene(api).write(eyed(sizes.map((px) => ({ kind: 0, x: off(px) }))));
    RUNGS.forEach((group, rung) =>
      expect(
        xs(moved.get(group)!).map((x) => Math.round(off(x) * 10) / 10),
        COIN_LADDER[rung].name,
      ).toEqual(sizes.filter((px) => rungAt(px, 0) === rung)),
    );
  });

  it('stay in the order the bodies are in at every rung, since two that tie in depth would swap', () => {
    const things = [10, 400, 12, 100, 390, 11, 95, 13, 380].map((x) => ({ kind: 0, x }));
    const { api, moved } = target();
    scene(api).write(eyed(things));
    const all = things.map((t) => t.x);
    for (const group of RUNGS) {
      const places = xs(moved.get(group)!).map((x) => all.indexOf(x));
      expect(places).toEqual([...places].sort((a, b) => a - b));
    }
  });

  it('are the same whether or not what is out of sight is left out', () => {
    const things = [2, 500, 3, 40, 1].map((x) => ({ kind: 0, x }));
    const whole = target(),
      seen = target();
    const eye = { scale: 1100, from: [0, -0.01, 40] as [number, number, number] };
    scene(whole.api).write({ ...frame(things), eye });
    scene(seen.api).write({ ...frame(things, sightOf(down(), [])), eye });
    for (const group of RUNGS) {
      const kept = xs(seen.moved.get(group)!);
      expect(xs(whole.moved.get(group)!).filter((x) => kept.includes(x))).toEqual(kept);
    }
    expect(RUNGS.flatMap((g) => xs(seen.moved.get(g)!)).sort()).toEqual([1, 2, 3]);
  });

  it('are plainer by as many rungs as a slower machine asks, and go back', () => {
    const { api, moved } = target();
    const s = scene(api);
    const counts = () => RUNGS.map((g) => moved.get(g)!.count);
    const f = eyed(sizes.map((px) => ({ kind: 0, x: off(px) })));
    s.write(f);
    const at = counts();
    for (const less of [1, 2, 3]) {
      s.setCoinDetail(less);
      s.write(f);
      expect(counts()).toEqual(RUNGS.map((_, r) => sizes.filter((px) => rungAt(px, less) === r).length));
    }
    s.setCoinDetail(0);
    s.write(f);
    expect(counts()).toEqual(at);
  });

  it('are all taken to be as far off as is said, for timing a frame', () => {
    const { api, moved } = target();
    scene(api).write(
      eyed(
        [
          { kind: 0, x: 1 },
          { kind: 0, x: 900 },
        ],
        off(14),
      ),
    );
    expect(moved.get(RUNGS[rungAt(14, 0)])!.count).toBe(2);
  });

  it('fit at capacity, whichever rung they are all at', () => {
    for (const px of [60, 14, 6, 2]) {
      const { api, moved } = target();
      const s = scene(api);
      s.write(eyed(Array.from({ length: CAPACITY }, () => ({ kind: 0, x: off(px) * 0.999 }))));
      expect(moved.get(RUNGS[rungAt(px, 0)])!.count).toBe(CAPACITY);
      expect(s.loose).toBe(CAPACITY);
    }
  });
});

describe('everything that moves', () => {
  it('is right side out, every piece of it, with the blade on and with the scoop, or it is lit from behind', () => {
    for (const scoop of [false, true]) {
      const { api } = target();
      const { groups } = new DynamicScene(api, { ...OPTIONS, bots: 1, scoop });
      expect(groups.length).toBeGreaterThan(25);
      groups.forEach((g, i) =>
        expect(closed(g.mesh).insideOut, `group ${i}${scoop ? ', with the scoop' : ''}`).toBe(0),
      );
    }
  });
});

describe('the barrels', () => {
  it('are drawn drum and seals together, wherever they are, and how each is shows at a glance', () => {
    const { api, moved, tinted } = target();
    const how = ['idle', 'lit', 'flash'] as const;
    const built = scene(api);
    built.write({
      ...frame(
        how.map((_, i) => ({ kind: BARREL_KIND, x: 400 + i })),
        sightOf(down(), []),
      ),
      barrel: (i) => how[i],
    });
    for (const group of [BARRELS, SEALS]) {
      expect(moved.get(group)!.count).toBe(3);
      expect(xs(moved.get(group)!)).toEqual([400, 401, 402]);
    }
    for (const group of [BARRELS, SEALS]) {
      const { mesh } = built.groups[group];
      expect(mesh.positions.length / 3, 'no corner shared: see the lamps').toBe(mesh.indices.length);
    }
    /** What a barrel's seals give off by themselves, in the dark: their colour by how much of it they glow with. */
    const glow = built.groups[SEALS].surface!.glow!;
    const light = (i: number) => Math.max(...tinted.get(SEALS)!.subarray(i * 4, i * 4 + 3)) * glow;
    expect(light(0), 'out, standing').toBeLessThan(0.02);
    expect(light(1), 'red hot, lit').toBeGreaterThan(0.5);
    expect(light(2), 'and hotter in a flash').toBeGreaterThan(light(1) * 2.5);
    const paint = (i: number) =>
      tinted
        .get(BARRELS)!
        .subarray(i * 4, i * 4 + 3)
        .reduce((a, b) => a + b);
    expect(paint(1)).toBeGreaterThan(paint(0));
    expect(paint(2)).toBeGreaterThan(paint(1) * 2);
  });
});

describe('the shapes of what moves', () => {
  it('give every triangle its own corners, whatever body and tool are fitted: all but the coins’', () => {
    let last: readonly GameGroup[] = [];
    const s = new DynamicScene(
      { ...target().api, setDynamic: (groups) => void (last = groups) },
      { ...OPTIONS, bots: 1, trackPages: [new Float32Array(16)] },
    );
    // where triangles share corners, this GPU now and then blends across one of them a hair differently from one frame to
    // the next; the coins are the exception, there being thousands, and far too many corners if none were shared
    const shared = () =>
      last.flatMap(({ mesh }, g) =>
        !RUNGS.includes(g) && new Set(mesh.indices).size < mesh.indices.length ? [g] : [],
      );
    expect(last.length).toBeGreaterThan(30);
    expect(shared(), 'as it starts').toEqual([]);
    s.setBody('spider');
    expect(shared(), 'on legs').toEqual([]);
    s.setBlade(7);
    expect(shared(), 'a wider blade').toEqual([]);
    s.setScoop(true);
    expect(shared(), 'the scoop').toEqual([]);
  });
});
