import { describe, expect, it } from 'vitest';
import { lookAt, multiply, perspective } from 'artshape-render/gpu/camera';
import { DynamicScene, type DynamicFrame, type DynamicTarget } from '../src/scene-dynamic';
import { BAR, BRICK_KIND, GEODE_KIND, KINDS } from '../src/physics';
import { sightOf, type CastingLamp, type Sight } from '../src/sight';

/** The groups the loose things are drawn in, in the renderer's order. */
const COINS = 0,
  GEMS = 1,
  BARS = 19,
  RUBBLE = 20,
  GEODES = 25;
const LOOSE = [COINS, 1, 2, 3, 4, BARS, RUBBLE, RUBBLE + 1, RUBBLE + 2, GEODES];

/** What `move` was last handed for each group: how many it was told to draw, and the places of what was written. */
function target() {
  const moved = new Map<number, { count: number | undefined; written: number; at: [number, number, number][] }>();
  const api: DynamicTarget = {
    setDynamic() {},
    tint() {},
    move(group, matrices, count) {
      const at: [number, number, number][] = [];
      for (let i = 0; i < (count ?? 0); i++)
        at.push([matrices[i * 16 + 12], matrices[i * 16 + 13], matrices[i * 16 + 14]]);
      moved.set(group, { count, written: matrices.length / 16, at });
    },
  };
  return { api, moved };
}

const CAPACITY = 50;
function scene(api: DynamicTarget) {
  return new DynamicScene(api, {
    bodyCapacity: CAPACITY,
    kindCapacity: new Array<number>(KINDS).fill(CAPACITY),
    belts: [],
    bots: 0,
    botScale: 0.6,
    botBladeWidth: 3,
    bladeWidth: 5,
    paint: { colour: [0.9, 0.7, 0.1], roughness: 0.5 },
    trackPages: [],
  });
}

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

const xs = (m: { at: [number, number, number][] }) => m.at.map((p) => p[0]);

describe('the moving scene, by what is in sight', () => {
  it('writes every loose thing when no sight is given', () => {
    const { api, moved } = target();
    scene(api).write(frame(EACH.map(([kind, , grade]) => ({ kind, x: 500, grade }))));
    for (const [, group] of EACH) expect(moved.get(group)!.count, `group ${group}`).toBe(1);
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
