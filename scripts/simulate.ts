/**
 * One run of the drones without the picture, from a seed: what `npm run sim`
 * reports and what `npm run sim:check` holds to its baseline. See sim.ts.
 */
import { arrival, buildCave, chamberCentre, nearestHole, type Heap } from '../src/cave';
import { RUN } from '../src/caves';
import { BAR, KIND_VALUE, makeWorld, type Pusher } from '../src/physics';
import { Dozer, BLADE_AT, separate, touching as inEachOther } from '../src/dozer';
import { botHome } from '../src/game';
import { Bot, BOT_SCALE, BOT_SPEC, Foreman, beltOf, stopAt } from '../src/tools';
import { Nav } from '../src/nav';
import { RightOfWay } from '../src/right-of-way';
import type { Drive } from '../src/input';
import { capacityOf } from '../src/stock';
import { caveStock, sourcesOf } from '../src/economy';

export interface SimOptions {
  /** The cave, by its id. */
  cave: string;
  drones: number;
  seconds: number;
  /** The cave's belt bought and running. */
  belt: boolean;
  /**
   * A model player hauling loads from the heaps to the hole, taking no notice of the drones, rather than parked
   * out of the way: what the drones cost the player is the difference they make to it.
   */
  haul: boolean;
  /** The cave's hidden chamber broken into, its loot out on the floor. */
  secret: boolean;
}

export const SIM_DEFAULTS: SimOptions = {
  cave: 'south-gallery',
  drones: 3,
  seconds: 120,
  belt: false,
  haul: false,
  secret: false,
};

const PLAYER_SPEC = { maxSpeed: 11, accel: 14, turnRate: 1.6, bladeWidth: 6.5, magnetRadius: 4, magnetStrength: 5 };
const DT = 1 / 60;

/**
 * Whether the player is held up: asking to go, getting nowhere much, and a drone close ahead, the way it is asking
 * to go.
 */
export function heldUpBy(player: Dozer, drive: Drive, bots: readonly Bot[]): boolean {
  if (Math.abs(drive.throttle) <= 0.4 || Math.abs(player.speed) >= 3) return false;
  const way = Math.sign(drive.throttle),
    c = Math.cos(player.yaw) * way,
    s = Math.sin(player.yaw) * way;
  return bots.some((o) => {
    const dx = o.x - player.x,
      dy = o.y - player.y,
      along = c * dx + s * dy;
    return along > 0 && along < 8 && Math.abs(-s * dx + c * dy) < 6;
  });
}

/** A small seeded generator in place of Math.random, so a seed is the same run every time. */
function seedRandom(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  Math.random = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function simulate(opts: SimOptions, seed: number) {
  const random = Math.random;
  try {
    return runSeeded(opts, seed);
  } finally {
    Math.random = random;
  }
}

function runSeeded(opts: SimOptions, seed: number) {
  seedRandom(seed);
  const spec = RUN.find((c) => c.id === opts.cave);
  if (!spec) throw new Error(`no cave called ${opts.cave}`);
  const cave = buildCave(spec);
  const sources = sourcesOf(spec);
  const secret = spec.secrets.length ? 0 : -1;
  const revealed = spec.secrets.map((_, k) => opts.secret && k === secret);
  // the way out shut, the walls standing: the drones work the cave, and go nowhere else
  const world = makeWorld(capacityOf(spec).bodies, cave.solid(false, revealed), cave.grid, cave.holes);
  // the cave's heaps, as the game drops them, and the chamber's loot if it is open
  const origin = new Uint8Array(world.capacity);
  const dropHeap = (h: Heap, from: number) => {
    const R = Math.sqrt(h.coins) * 0.36 + 1.5,
      H = Math.sqrt(h.coins) * 0.3 + 1.5;
    const drop = (kind: number) => {
      const z = 1 + Math.random() * H;
      const rr = R * (1 - z / (H + 2)) * Math.sqrt(Math.random()),
        a = Math.random() * Math.PI * 2;
      const i = world.spawn(kind, h.x + Math.cos(a) * rr, h.y + Math.sin(a) * rr, z);
      if (i >= 0) origin[i] = from;
    };
    for (let k = 0; k < h.coins; k++) drop(0);
    for (const [kind, n] of h.gems) for (let k = 0; k < n; k++) drop(kind);
  };
  for (const h of spec.heaps) dropHeap(h, 0);
  const loot =
    opts.secret && secret >= 0
      ? { ...spec.secrets[secret].loot, x: chamberCentre(cave, secret)[0], y: chamberCentre(cave, secret)[1] }
      : null;
  if (loot) dropHeap(loot, sources.chamber(secret));
  for (let i = 0; i < 90; i++) world.step(DT, () => {});
  if (opts.belt && spec.belts.length) world.belts = spec.belts.map((b) => beltOf(b.spec));

  const nav = new Nav(world.solid, cave.grid, cave.holes);
  nav.setBelts(world.belts);
  const player = new Dozer(world.solid, cave.grid);
  const bots: Bot[] = [];
  for (let i = 0; i < opts.drones; i++) bots.push(new Bot(world.solid, cave.grid, i + 1, ...botHome(cave, i)));
  const rightOfWay = new RightOfWay();
  let t = 0;
  const works = (from: number) => from === 0 || (secret >= 0 && from === sources.chamber(secret));
  const foreman = new Foreman(world, nav, bots, origin, works, player);
  const choose = (bot: Bot) => foreman.choose(bot, t);

  // the player starts where the machine arrives, and unless it is hauling stays there, out of the way
  const at = arrival(cave);
  player.x = at.x;
  player.y = at.y;
  // Hauling, it is the drones' own mind in the player's machine, as the autopilot's is, but blind to the drones:
  // handed none as traffic, it gives no way, and with a foreman of its own that knows of none, it goes for the
  // coins they are after too. Nor does theirs know of it. Their foreman is told where the player is, as the game's
  // is; this one is not, or it would be told to leave its own heap alone.
  let mind: Bot | null = null;
  if (opts.haul) {
    player.yaw = at.yaw;
    mind = new Bot(world.solid, cave.grid, 0, at.x, at.y, { dozer: player, spec: () => PLAYER_SPEC });
  }
  const own = new Foreman(world, nav, [], origin, works);
  const chooseOwn = (bot: Bot) => own.choose(bot, t);
  const nobody = { bots: [], player };

  let banked = 0;
  const atHole = cave.holes.map(() => 0);
  let fromChamber = 0,
    barsOut = 0;
  const ends = { hole: 0, belt: 0, lost: 0, backUp: 0 };
  let touching = 0,
    pushSamples = 0,
    held = 0,
    yielding = 0,
    samples = 0;
  let delivered = 0,
    beside = 0,
    heldUp = 0;
  const was = bots.map((b) => b.state);
  // how many signals the drones have begun, how many frames each drone's has been showing, and the fewest any took
  let signals = 0,
    briefest = Infinity;
  const showing = bots.map(() => 0);
  const pushers: Pusher[] = [],
    botPushers: Pusher[] = [];

  for (let f = 0; f < opts.seconds * 60; f++) {
    t += DT;
    let drive = { throttle: 0, steer: 0 };
    if (mind) {
      const load = world.loads[0] ?? 0,
        was = mind.state;
      drive = mind.decide(DT, world, load, nav, chooseOwn, nobody);
      // a push that ends by the hole delivers what was on the blade; one that ends anywhere else, nothing
      if (was === 'push' && mind.state !== 'push' && mind.state !== 'backUp') {
        if (cave.holes.some((h) => Math.hypot(player.x - h.x, player.y - h.y) < stopAt(h) + 1)) delivered += load;
      }
      player.update(DT, drive, PLAYER_SPEC, load);
    }
    const road = rightOfWay.step(DT, player, world.loads[0] ?? 0, nav);
    const traffic = { bots, player, road };
    for (const b of bots) b.update(DT, world, world.loads[b.dozer.owner] ?? 0, nav, choose, traffic);
    bots.forEach((b, i) => {
      if (b.signal > 0) {
        if (!showing[i]++) signals++;
      } else if (showing[i]) {
        briefest = Math.min(briefest, showing[i]);
        showing[i] = 0;
      }
    });

    // how each push ended, from the state it went to next
    bots.forEach((b, i) => {
      if (was[i] === 'push' && b.state !== 'push') {
        const c = Math.cos(b.yaw),
          s = Math.sin(b.yaw);
        if (b.state === 'backUp') ends.backUp++;
        else if (cave.holes.some((h) => Math.hypot(b.x - h.x, b.y - h.y) < 11)) ends.hole++;
        else if (nav.onBelt(b.x + c * BLADE_AT * BOT_SCALE, b.y + s * BLADE_AT * BOT_SCALE, 0)) ends.belt++;
        else ends.lost++;
      }
      was[i] = b.state;
    });

    // the rest of the game's frame, for the machines and the coins; whether a drone is against the player is
    // asked first, since pushed apart they never are
    if (mind && bots.some((b) => inEachOther(player, b.dozer))) beside += DT;
    const machines = [player, ...bots.map((b) => b.dozer)];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < machines.length; i++)
        for (let j = i + 1; j < machines.length; j++) separate(machines[i], machines[j]);
    }
    player.pushers(PLAYER_SPEC, pushers);
    for (const b of bots) {
      b.dozer.pushers(BOT_SPEC, botPushers);
      pushers.push(...botPushers);
      const c = Math.cos(b.yaw),
        s = Math.sin(b.yaw);
      if (Math.abs(b.dozer.speed) > 0.5)
        world.wakeNear(
          b.x + c * BLADE_AT * BOT_SCALE,
          b.y + s * BLADE_AT * BOT_SCALE,
          BOT_SPEC.bladeWidth * BOT_SCALE * 0.75 + 1.5,
        );
    }
    world.pushers = pushers;
    if (mind && Math.abs(player.speed) > 0.5) {
      const c = Math.cos(player.yaw),
        s = Math.sin(player.yaw);
      world.wakeNear(player.x + c * BLADE_AT, player.y + s * BLADE_AT, PLAYER_SPEC.bladeWidth * 0.75 + 1.5);
    }
    world.step(DT, (kind, x, y, i) => {
      banked += KIND_VALUE[kind];
      atHole[cave.holes.indexOf(nearestHole(cave.holes, x, y))] += KIND_VALUE[kind];
      if (secret >= 0 && origin[i] === sources.chamber(secret)) {
        fromChamber += KIND_VALUE[kind];
        if (kind === BAR) barsOut++;
      }
    });

    if (mind && heldUpBy(player, drive, bots)) heldUp += DT;

    if (f % 6 === 0) {
      samples++;
      for (let i = 0; i < bots.length; i++) {
        const a = bots[i];
        if (a.yielding) yielding++;
        for (let j = i + 1; j < bots.length; j++) if (Math.hypot(a.x - bots[j].x, a.y - bots[j].y) < 4.6) touching++;
        if (a.state === 'push') {
          pushSamples++;
          const inFront = bots.some(
            (o) =>
              o !== a &&
              Math.hypot(o.x - a.x, o.y - a.y) < 9 &&
              Math.cos(a.yaw) * (o.x - a.x) + Math.sin(a.yaw) * (o.y - a.y) > 0,
          );
          if (inFront && Math.abs(a.dozer.speed) < 2) held++;
        }
      }
    }
  }
  const pct = (n: number, of: number) => (of ? (100 * n) / of : 0);
  // by the minute of play, so that runs of different lengths compare
  const perMinute = (n: number) => (n * 60) / opts.seconds;
  return {
    seed,
    banked,
    share: pct(banked, caveStock(spec).value),
    // the smaller hole's share of what went down: nothing to say of a cave with one hole
    holeShare: cave.holes.length > 1 && banked ? Math.min(...atHole) / banked : 0,
    ...ends,
    touching,
    held: pct(held, pushSamples),
    yielding: pct(yielding, samples * Math.max(1, bots.length)),
    delivered: perMinute(delivered),
    beside: perMinute(beside),
    heldUp: perMinute(heldUp),
    // signals a drone a minute, and the seconds the shortest was showing; one still showing at the end is not
    // counted a short one, and with none finished there is no shortest
    signals: perMinute(signals) / Math.max(1, bots.length),
    shortest: briefest * DT,
    fromChamber,
    barsOut,
    bars: loot ? (loot.gems.find(([k]) => k === BAR)?.[1] ?? 0) : 0,
  };
}

export type SimRow = ReturnType<typeof simulate>;

/** The mean of each figure over some runs. */
export function meanOf(rows: SimRow[]): SimRow {
  return Object.fromEntries(
    Object.keys(rows[0]).map((k) => [k, rows.reduce((s, r) => s + r[k as keyof SimRow], 0) / rows.length]),
  ) as SimRow;
}
