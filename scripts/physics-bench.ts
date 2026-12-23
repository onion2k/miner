/**
 * How long the physics takes a frame, held to what it took before.
 *
 *   npm run bench              measure, and fail if any scenario has got slower by more than the tolerance
 *   npm run bench -- --update  write what it takes now as the new baseline
 *
 * Three scenarios, each from a seed, over the East Gallery with its heaps in
 * it, which is the cave whose belt runs through a heap: the cave at rest, which is what most frames are; blades and
 * belts churning the heaps, which is what a busy frame is; and a heap
 * falling into the hollow all at once, which is the worst a frame gets.
 *
 * And over every cave, the widest blade driven flat out through its biggest pile, held not to the baseline but to a
 * limit: no step of it may take more than `WORST_MS` on the machine the baseline was written on, or as much of the
 * reference on any other.
 *
 * A time on one machine is not a time on another, or on the same one with
 * something else running. So each scenario is run several times, fresh, in a
 * worker of its own, and the fastest run is the one that counts: noise only
 * ever makes a run slower. And it is held to the baseline as a multiple of a
 * fixed piece of arithmetic timed alongside it, which goes faster and slower
 * with the machine much as the physics does, so a baseline written on one
 * machine means something on another. The milliseconds are reported too.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { TILE, buildCave, type CaveSpec } from '../src/cave';
import { BLADE_AT, Dozer } from '../src/dozer';
import { BLADE, Economy, memoryStore } from '../src/economy';
import { capacityOf, layHeap } from '../src/stock';
import { RUN } from '../src/caves';
import { KINDS, makeWorld, type Pusher, type World } from '../src/physics';
import { pileReach } from '../src/pile';
import { reference } from './reference';

const BASELINE = 'scripts/bench-baseline.json';
/**
 * How much slower than the baseline before it fails: a share of it, and at
 * least an absolute amount, so a scenario that costs next to nothing is not
 * failed for a hundredth of a millisecond of noise.
 */
const TOLERANCE = 0.2,
  SLACK_MS = 0.05;
const RUNS = 4;
/** The most one step may take with a pile being driven through, in milliseconds, where the reference takes `WORST_REF`. */
const WORST_MS = 10,
  WORST_REF = 15.8;
/** The top grade of engine the workshop sells. */
const ENGINE_TOP = 5;
const DT = 1 / 60;

interface Result {
  /** Milliseconds a frame, the fastest run. */
  ms: number;
  /** That against the reference arithmetic. */
  relative: number;
  /** Milliseconds the reference took, the fastest time. */
  ref: number;
  /** How many bodies were awake at the end, to show the scenario did what it says. */
  awake: number;
  live: number;
}

interface Scenario {
  name: string;
  frames: number;
  /** The world as the timing starts, and what to do before each timed frame. */
  setup: () => { world: World; before: (frame: number) => void };
}

function seeded(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  Math.random = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The cave the bench plays in: the East Gallery, whose belt runs down the length of a heap's way to the hole. */
const SPEC = RUN.find((c) => c.id === 'east-gallery')!;
const HOLE = SPEC.holes[0];

/** A world over the cave with its way out open. */
function inCave(): World {
  const cave = buildCave(SPEC);
  return makeWorld(capacityOf(SPEC).bodies, cave.solid(true), cave.grid, cave.holes);
}

/** A cave's heaps laid into a world as the game lays them. */
function lay(world: World, spec: CaveSpec) {
  const { grid } = buildCave(spec);
  for (const h of spec.heaps) {
    const counts = new Array<number>(KINDS).fill(0);
    counts[0] = h.coins;
    for (const [kind, n] of h.gems) counts[kind] += n;
    layHeap(world, grid, h, counts, Math.random, (kind, x, y, z) => world.spawn(kind, x, y, z));
  }
}

/** The East Gallery with its heaps in it, played until what is loose lies still. */
function cave(): World {
  seeded(1);
  const world = inCave();
  lay(world, SPEC);
  for (let f = 0; f < 420; f++) world.step(DT, () => {});
  return world;
}

/**
 * The way the machine is driven through a cave's biggest pile: of sixteen ways, the one with the most floor along it,
 * and of those as open as each other the one nearest to heading for the hole, as a player would push it.
 */
function through(spec: CaveSpec, world: World) {
  const { grid, holes } = buildCave(spec);
  const heap = [...spec.heaps].sort((p, q) => q.coins - p.coins)[0];
  const open = (x: number, y: number) => {
    const tx = Math.floor((x - grid.originX) / TILE),
      ty = Math.floor((y - grid.originY) / TILE);
    return tx >= 0 && ty >= 0 && tx < grid.cols && ty < grid.rows && !world.solid[ty * grid.cols + tx];
  };
  const reach = pileReach(heap.coins) + 9;
  const toHole = Math.atan2(holes[0].y - heap.y, holes[0].x - heap.x);
  let best = { yaw: toHole, from: 0, score: -Infinity };
  for (let k = 0; k < 16; k++) {
    const yaw = toHole + (k * Math.PI) / 8;
    // how far back along this way there is floor to start from, and how far on there is to go
    let from = 0,
      to = 0;
    while (from < reach && open(heap.x - Math.cos(yaw) * (from + 1), heap.y - Math.sin(yaw) * (from + 1))) from++;
    while (to < reach && open(heap.x + Math.cos(yaw) * (to + 1), heap.y + Math.sin(yaw) * (to + 1))) to++;
    const score = from + to - Math.abs(Math.atan2(Math.sin(yaw - toHole), Math.cos(yaw - toHole))) * 0.1;
    if (score > best.score) best = { yaw, from, score };
  }
  return {
    heap,
    yaw: best.yaw,
    x: heap.x - Math.cos(best.yaw) * best.from,
    y: heap.y - Math.sin(best.yaw) * best.from,
  };
}

/** The milliseconds of the worst step of the widest blade driven flat out through a cave's biggest pile. */
function worstThrough(spec: CaveSpec): Result {
  const random = Math.random;
  let ref = Infinity;
  for (let k = 0; k < 3; k++) reference();
  for (let k = 0; k < RUNS * 3; k++) ref = Math.min(ref, reference());
  const economy = new Economy(memoryStore(), RUN);
  economy.save.blade = BLADE.length - 1;
  economy.save.engine = ENGINE_TOP;
  const machine = economy.spec();
  // each step's fastest over the runs, which are the same run, and then the slowest step of those
  const steps: number[] = [];
  let awake = 0,
    live = 0;
  for (let run = 0; run < RUNS; run++) {
    seeded(1);
    const built = buildCave(spec);
    const world = makeWorld(capacityOf(spec).bodies, built.solid(true), built.grid, built.holes);
    lay(world, spec);
    for (let f = 0; f < 60; f++) world.step(DT, () => {});
    const start = through(spec, world);
    const dozer = new Dozer(world.solid, built.grid);
    Object.assign(dozer, { x: start.x, y: start.y, yaw: start.yaw, speed: machine.maxSpeed });
    const pushers: Pusher[] = [];
    const frames = Math.ceil((pileReach(start.heap.coins) * 2 + 18) / (machine.maxSpeed * DT));
    for (let f = 0; f < frames; f++) {
      // held at full speed whatever the load, which is harder on the physics than any player can be
      dozer.x += Math.cos(dozer.yaw) * dozer.speed * DT;
      dozer.y += Math.sin(dozer.yaw) * dozer.speed * DT;
      dozer.pushers(machine, pushers);
      world.pushers = pushers;
      world.wakeNear(
        dozer.x + Math.cos(dozer.yaw) * BLADE_AT,
        dozer.y + Math.sin(dozer.yaw) * BLADE_AT,
        machine.bladeWidth * 0.75 + 1.5,
      );
      const t = performance.now();
      world.step(DT, () => {});
      steps[f] = Math.min(steps[f] ?? Infinity, performance.now() - t);
    }
    awake = 0;
    for (let i = 0; i < world.count; i++) if (world.alive[i] && !world.asleep[i]) awake++;
    live = world.live;
  }
  Math.random = random;
  const ms = Math.max(...steps);
  return { ms, relative: ms / ref, ref, awake, live };
}

const SCENARIOS: Scenario[] = [
  {
    name: 'cave at rest',
    frames: 600,
    setup: () => ({ world: cave(), before: () => {} }),
  },
  {
    name: 'blades and belts through the heaps',
    frames: 600,
    setup: () => {
      const world = cave();
      // a blade and a hull on a circle through each heap, as two machines would push
      const heaps = SPEC.heaps;
      const pushers: Pusher[] = heaps.flatMap((_, owner) => [0, 1].map(() => pusher(owner)));
      world.belts = SPEC.belts.map((b) => {
        const s = b.spec;
        const len = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
        return {
          cx: (s.x0 + s.x1) / 2,
          cy: (s.y0 + s.y1) / 2,
          half: len / 2,
          width: s.width,
          dx: (s.x1 - s.x0) / len,
          dy: (s.y1 - s.y0) / len,
          speed: 9,
        };
      });
      world.pushers = pushers;
      return {
        world,
        before: (frame) => {
          heaps.forEach((h, owner) => {
            const a = frame * DT * (0.5 + owner * 0.1),
              radius = 6 + owner;
            const x = h.x + Math.cos(a) * radius,
              y = h.y + Math.sin(a) * radius,
              yaw = a + Math.PI / 2;
            for (let k = 0; k < 2; k++) {
              const p = pushers[owner * 2 + k];
              const off = k === 0 ? 3.5 : 0;
              const nx = x + Math.cos(yaw) * off,
                ny = y + Math.sin(yaw) * off;
              p.px = frame ? p.x : nx;
              p.py = frame ? p.y : ny;
              p.vx = frame ? (nx - p.x) / DT : 0;
              p.vy = frame ? (ny - p.y) / DT : 0;
              p.x = nx;
              p.y = ny;
              p.yaw = yaw;
              p.spin = 0.5 + owner * 0.1;
              p.hy = k === 0 ? 4 : 2.5;
            }
            world.wakeNear(x + Math.cos(yaw) * 5, y + Math.sin(yaw) * 5, 6);
          });
        },
      };
    },
  },
  {
    name: 'a heap falling all at once',
    frames: 240,
    setup: () => {
      seeded(2);
      const world = inCave();
      for (let k = 0; k < 4000; k++) {
        const r = Math.sqrt(Math.random()) * 14,
          a = Math.random() * Math.PI * 2;
        world.spawn(0, HOLE.x + 24 + Math.cos(a) * r, HOLE.y + 40 + Math.sin(a) * r, 2 + Math.random() * 18);
      }
      return { world, before: () => {} };
    },
  },
];

function pusher(owner: number): Pusher {
  return { x: 0, y: 0, z: 1.2, yaw: 0, hx: 0.4, hy: 4, hz: 1.2, vx: 0, vy: 0, spin: 0, px: 0, py: 0, owner };
}

function measure(s: Scenario): Result {
  const random = Math.random;
  let best = Infinity,
    ref = Infinity,
    awake = 0,
    live = 0;
  // the reference warmed up first, and timed more often than the physics: it is the shorter, and the noisier
  for (let k = 0; k < 3; k++) reference();
  for (let k = 0; k < RUNS * 3; k++) ref = Math.min(ref, reference());
  for (let run = 0; run < RUNS; run++) {
    const { world, before } = s.setup();
    const t = performance.now();
    for (let f = 0; f < s.frames; f++) {
      before(f);
      world.step(DT, () => {});
    }
    best = Math.min(best, (performance.now() - t) / s.frames);
    awake = 0;
    for (let i = 0; i < world.count; i++) if (world.alive[i] && !world.asleep[i]) awake++;
    live = world.live;
  }
  Math.random = random;
  return { ms: best, relative: best / ref, ref, awake, live };
}

if (!isMainThread) {
  const { index, pile } = workerData as { index?: number; pile?: string };
  parentPort!.postMessage(pile ? worstThrough(RUN.find((c) => c.id === pile)!) : measure(SCENARIOS[index!]));
} else {
  await main();
}

function inWorker(data: { index?: number; pile?: string }): Promise<Result> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(`file://${process.argv[1]}`), { workerData: data });
    worker.once('message', resolve);
    worker.once('error', reject);
  });
}

/** Every cave's biggest pile driven through, each held to the limit. */
async function drivenThrough() {
  let over = 0;
  for (const spec of RUN) {
    const r = await inWorker({ pile: spec.id });
    const limit = (WORST_MS / WORST_REF) * r.ref;
    if (r.ms > limit) over++;
    console.log(
      `through ${spec.id}’s biggest pile: worst step ${r.ms.toFixed(2)} ms (${r.relative.toPrecision(3)} of the reference, limit ${limit.toFixed(2)} ms), ${r.awake} of ${r.live} awake${r.ms > limit ? ' (OVER)' : ''}`,
    );
  }
  if (over) {
    console.error(`\n${over} cave${over === 1 ? '' : 's'} with a step over the limit`);
    process.exitCode = 1;
  }
}

async function main() {
  const update = process.argv.includes('--update');
  const results: Result[] = [];
  // one at a time, so no scenario is timed while another runs beside it
  for (let index = 0; index < SCENARIOS.length; index++) {
    results.push(await inWorker({ index }));
  }

  if (update) {
    const out = Object.fromEntries(
      SCENARIOS.map((s, k) => [
        s.name,
        { relative: results[k].relative, ms: round(results[k].ms), ref: round(results[k].ref) },
      ]),
    );
    writeFileSync(BASELINE, `${JSON.stringify(out, null, 2)}\n`);
    SCENARIOS.forEach((s, k) => console.log(`${s.name}: ${line(results[k])}`));
    console.log('baseline written');
    await drivenThrough();
    return;
  }

  let baseline: Partial<Record<string, { relative: number; ms: number }>>;
  try {
    baseline = JSON.parse(readFileSync(BASELINE, 'utf8')) as typeof baseline;
  } catch {
    console.error('no baseline: run npm run bench -- --update first');
    process.exitCode = 1;
    return;
  }
  let slower = 0;
  SCENARIOS.forEach((s, k) => {
    const now = results[k],
      was = baseline[s.name];
    if (!was) {
      console.log(`${s.name}: ${line(now)}, not in the baseline`);
      slower++;
      return;
    }
    const change = now.relative / was.relative - 1;
    // what the baseline's time comes to on this machine as it is now, for the absolute allowance
    const expected = was.relative * now.ref;
    const verdict =
      change > TOLERANCE && now.ms - expected > SLACK_MS
        ? 'SLOWER'
        : change < -TOLERANCE && expected - now.ms > SLACK_MS
          ? 'faster'
          : 'within tolerance';
    if (verdict === 'SLOWER') slower++;
    console.log(
      `${s.name}: ${line(now)}, ${change >= 0 ? '+' : ''}${(change * 100).toFixed(0)}% on the baseline (${verdict})`,
    );
  });
  await drivenThrough();
  if (slower) {
    console.error(
      `\n${slower} scenario${slower === 1 ? '' : 's'} slower than the baseline by more than ${TOLERANCE * 100}% and ${SLACK_MS} ms`,
    );
    process.exitCode = 1;
  }
}

function line(r: Result): string {
  return `${r.ms.toFixed(3)} ms a frame (${r.relative.toPrecision(3)} of the reference), ${r.awake} of ${r.live} awake`;
}

function round(n: number): number {
  return Math.round(n * 10000) / 10000;
}
