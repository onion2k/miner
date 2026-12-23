/**
 * The game itself, without the picture, the page or the sound: the cave it
 * is handed and what is in it, the dozer and the drones, the bank and the way
 * out, walls, chambers, lamps, barrels, the vein, and what each does to the
 * others, a step at a time. One `Game` is one cave: driving out through its
 * way out ends it, and whoever owns it builds the next.
 *
 * What happens is told to `events`, for whoever shows it: the browser turns
 * it into sparkle, dust, sound and words on the screen; the fuzzer and the
 * tests leave it out, or keep a note of it. Nothing here waits on anything
 * there, so the same game runs in the page and in Node, and what the tests
 * try is what is played.
 */
import {
  SECRET,
  arrival,
  darkness,
  downWayOut,
  exitFaces,
  nearestHole,
  pastLeavingLine,
  tileCentre,
  TILE,
  type Cave,
} from './cave';
import { Barrels, type Blast } from './barrels';
import { cracked, scatter } from './geode-stones';
import { currentBelts } from './currents';
import { Footing } from './footing';
import { BLADE_AT, Dozer, bucketPieces, separate } from './dozer';
import { CLEAR_SHARE, Economy, WALL_STRENGTH } from './economy';
import { Impacts } from './impacts';
import { rowOf, type Row } from './ledger';
import type { Drive } from './input';
import { lampOn, lampsHit } from './lamps';
import { Nav } from './nav';
import { RightOfWay, type Road } from './right-of-way';
import { chamberDoor, spill, wallDoor } from './rooms';
import { Scoop } from './scoop';
import {
  BARREL_KIND,
  BRICK_KIND,
  GEODE_KIND,
  KIND_RADIUS,
  makeWorld,
  type Belt,
  type Pusher,
  type World,
} from './physics';
import { NO_SOURCE, Stock, capacityOf, type Capacity } from './stock';
import { Tally } from './tally';
import { BOT_SCALE, BOT_SPEC, Bot, Foreman, Fountain, beltOf } from './tools';
import { VeinTrickle } from './vein';
import { looseBricks, stashBehind } from './walls';

/**
 * How many steps a cave is played before anyone sees it. Its heaps are laid asleep; this is for what is not, the
 * barrels, geodes and bricks put down among them, and a body saved half way down a hole. One window of the physics'
 * own judging of sleep, and long enough for that fall to finish.
 */
export const SETTLE_STEPS = 40;
/**
 * How far past what has changed bodies are woken, in units: what leans on it, and the side of the heap over that. Over
 * every belt of the run on six seeds, 4 leaves as few coins hanging as waking the whole cave did, 0 leaves more, and 9
 * wakes twice as many for nothing.
 */
const WAKE_ROUND = 4;
/** How often where the bricks and barrels lie is written into the save, in seconds. */
const RECORD_EVERY = 1;

/** A way the dozer faced and the direction it was going: what flies off a hit flies on that way. */
export type Heading = [number, number];

/** What happens, for whoever shows it. Every one may be left out. */
export interface GameEvents {
  /** Something banked, worth `value`, at (x, y), with the run this hot (0 to 1). */
  banked?(kind: number, value: number, x: number, y: number, heat: number): void;
  /** The cave cleared and its way out opened: the rock at its mouth, at `faces`, is down. */
  exitOpened?(faces: readonly [number, number][], heading: Heading): void;
  /**
   * The player has driven out through the way out of the cave `from`, leaving `lost` in coins still in it. `row` is what
   * the ledger says of the cave, as it was written. The game is finished with.
   */
  caveLeft?(from: string, lost: number, row: Row): void;
  /** The toll of the cave paid, by the coin just banked: the way out opens with it. Raised once. */
  tollPaid?(): void;
  /** Something gone down a drain, worth `value` (nothing for a brick or a barrel), at (x, y): lost, and nothing banked. */
  drained?(kind: number, value: number, x: number, y: number): void;
  /** A hidden chamber smashed open, the rock in front of it at `faces`. */
  chamberOpened?(chamber: number, faces: readonly [number, number][], heading: Heading): void;
  /** A brick wall hit and still standing, at the tile (x, y): how much of it is gone, and how many hits like it are left in it. */
  wallHit?(wall: number, x: number, y: number, gone: number, hitsLeft: number, heading: Heading): void;
  /** A brick wall knocked down, its bricks loose. */
  wallDown?(wall: number, heading: Heading): void;
  /** The rock in front of a chamber knocked, not hard enough: it sounds hollow. */
  knock?(): void;
  /** A wall or a chamber's rock driven into by a bucket, which only dents them: said as often as a knock is. */
  glanced?(what: 'wall' | 'chamber'): void;
  /** A lamp knocked over, lit or not. */
  lampBroken?(lamp: number, lit: boolean, heading: Heading): void;
  /** A barrel's fuse lit by the player. */
  fuseLit?(barrel: number): void;
  /** A barrel gone off. */
  blast?(blast: Blast): void;
  /** The scoop's bucket went up, with `count` bodies in it. */
  scooped?(count: number): void;
  /** The bucket came down and set `count` bodies down inside it. */
  setDown?(count: number): void;
  /** The bucket tipped out `count` bodies. */
  tipped?(count: number): void;
  /** A geode cracked open by a blast, at (x, y), and the number of gems thrown out of it. */
  geodeCracked?(x: number, y: number, gems: number): void;
  /** A crack in the last cave's floor, before it sprays. */
  crack?(): void;
  /** The last cave cleared: the game is done. */
  done?(): void;
  /** Something bought, by its id in the workshop. */
  bought?(id: string): void;
  /** The rock, a wall, a lamp or the belts are not as they were: the static half of the scene wants building again. */
  staticChanged?(): void;
  /** The machines have moved this step, before the coins: for the marks their tracks leave. */
  machinesMoved?(): void;
}

/** The player's controls, beyond driving, for a step. */
export interface Controls {
  horn?: boolean;
  /**
   * What the scoop was told this step: `lift` sends its bucket up if it is down, with what is in it, and down
   * if it is up; `tip` pours out what it holds.
   */
  scoop?: 'lift' | 'tip';
}

/** How long, in game seconds, the screen takes to come up from black once the machine has come into a cave. */
export const RISE_SECONDS = 0.4;

export class Game {
  readonly cave: Cave;
  /** What the cave can hold at once, worked out from its content. */
  readonly capacity: Capacity;
  readonly world: World;
  readonly dozer: Dozer;
  readonly nav: Nav;
  readonly bots: Bot[] = [];
  readonly fountains: Fountain[] = [];
  readonly stock: Stock;
  readonly barrels: Barrels;
  readonly tally: Tally;
  /** The scoop's bucket, where it is and what it holds; down and empty until the workshop's scoop is bought and worked. */
  readonly scoop: Scoop;
  /** The road the player's machine is on, as of the last step, which the drones clear; none with it parked. */
  road: Road | null = null;
  /** Game time, in seconds. */
  t = 0;
  /** Driven out through the way out: this game is finished with, and stands still. */
  left = false;
  private readonly impacts: Impacts;
  private readonly vein: VeinTrickle;
  private readonly foreman: Foreman;
  /** What a pile disturbed has left standing on nothing, woken. */
  private readonly footing: Footing;
  private readonly rightOfWay = new RightOfWay();
  private readonly pushers: Pusher[] = [];
  private readonly botPushers: Pusher[] = [];
  private lastBanked = -1;
  /** What had been banked in all when this game began, to tell whether anything has been banked in it since. */
  private readonly haulAtStart: number;
  /** The toll was owed when this game began and has not been paid since: said once, on the step it is. */
  private owing: boolean;
  /** Something has gone down a drain since the cave's share was last looked at: the bank has not moved, but the share has. */
  private drainedSince = false;
  private recordAt = 0;
  private readonly unlisten: () => void;
  /** Made by driving in from another cave, so the screen comes up from black at the start. */
  private readonly arrived: boolean;

  /**
   * `cave` is the one being played, and `economy` holds the save of it. `arrival` is how the machine comes
   * in: the speed it had in the cave it left.
   */
  constructor(
    readonly economy: Economy,
    cave: Cave,
    private readonly events: GameEvents = {},
    arrived?: { speed: number },
  ) {
    this.arrived = !!arrived;
    this.owing = economy.owed() > 0;
    this.haulAtStart = economy.save.banked;
    const save = economy.save;
    this.cave = cave;
    this.capacity = capacityOf(cave.spec);
    this.tally = new Tally(cave.holes.length);
    const { originX, originY, cols, rows } = cave.grid;
    this.footing = new Footing(this.capacity.bodies, originX, originY, cols * TILE, rows * TILE);
    this.world = makeWorld(
      this.capacity.bodies,
      cave.solid(save.open, save.secrets, save.walls),
      cave.grid,
      cave.holes,
      cave.drains,
    );
    this.dozer = new Dozer(this.world.solid, cave.grid);
    this.scoop = new Scoop(this.world, (x, y) => this.rockAt(x, y));
    const at = arrival(cave);
    Object.assign(this.dozer, { x: at.x, y: at.y, yaw: at.yaw, speed: arrived?.speed ?? 0 });
    this.nav = new Nav(this.world.solid, cave.grid, cave.holes);
    if (save.done) this.fountains.push(new Fountain(cave.spec));
    this.vein = new VeinTrickle(cave.spec.vein);
    for (let i = 0; i < save.drones; i++)
      this.bots.push(new Bot(this.world.solid, cave.grid, i + 1, ...botHome(cave, i)));
    this.runBelts();

    this.stock = new Stock(cave, this.world, this.capacity.kinds, cave.barrels);
    this.barrels = new Barrels(this.world);
    const saved = { ...save, left: save.left };
    // the save keeps the live counts from here on, so it is never behind
    save.left = this.stock.left;
    this.stock.restore(saved);
    // a moment of settling before anyone sees it, for what was not laid at rest. A body saved half way down a hole
    // finishes its fall here, and is collected as it would have been, only unseen: left out, the world would free
    // it and the stock would go on counting it.
    // Footing looks on as it does in play: a belt carries a pile off as soon as it is laid across it, and what was on
    // it would be left in the air, asleep, with nothing near it moving ever after.
    for (let i = 0; i < SETTLE_STEPS; i++) {
      this.world.step(1 / 60, (kind, x, y, i, hole) => this.collect(kind, x, y, i, hole, true));
      this.footing.step(this.world);
    }
    economy.persist();

    this.impacts = new Impacts(cave.cells, cave.grid, cave.spec);
    this.dozer.onRock = (tx, ty, square) => this.onRock(tx, ty, square);
    // what the drones go for: the cave being cleared, and any chamber broken into off it, with the heap the player
    // is by left mostly to the player
    this.foreman = new Foreman(
      this.world,
      this.nav,
      this.bots,
      this.stock.origin,
      (from) => from !== NO_SOURCE,
      this.dozer,
    );
    this.unlisten = economy.onChange((id) => this.changed(id));
  }

  /** Whether anything has been banked since this game began: what the toll's opening of the way out waits for. */
  get banking(): boolean {
    return this.economy.save.banked !== this.haulAtStart;
  }

  /** Let go of the economy: a game that is finished with no longer hears of what is bought. */
  dispose() {
    this.unlisten();
  }

  /** The belts of this cave that run: bought, by their place in its list. */
  running(): number[] {
    const { belts } = this.cave.spec;
    return belts.map((_, b) => b).filter((b) => this.economy.save.belts.includes(belts[b].id));
  }

  /**
   * How dark it is where the dozer is, 0 to 1. Down the way out it is black only for the last of the cutting,
   * and black while this game waits to be swapped for the next, which is built behind the black. In a game
   * made by arriving it comes up from black over RISE_SECONDS, to what the place on the way in says.
   */
  darkness(): number {
    if (this.left) return 1;
    const here = darkness(this.cave, this.economy.save.open, this.dozer.x, this.dozer.y);
    return Math.max(here, this.rise());
  }

  /**
   * How strongly "Keep going" shows, 0 to 1: it comes up with the darkness down the way out, so the player
   * drives on into the dark and not to a stop in it; it is full while the next cave is built; and on
   * arriving it fades with the rise. It shows nowhere else, the arrival in the way in included.
   */
  keepGoing(): number {
    if (this.left) return 1;
    const { open } = this.economy.save;
    const down = open && downWayOut(this.cave, this.dozer.x, this.dozer.y);
    const ahead = down ? Math.min(1, 2 * darkness(this.cave, open, this.dozer.x, this.dozer.y)) : 0;
    return Math.max(ahead, this.rise());
  }

  /** How far the screen is still down from the black the machine arrived in: 1 at the start, 0 after RISE_SECONDS. */
  private rise(): number {
    return this.arrived ? Math.max(0, 1 - this.t / RISE_SECONDS) : 0;
  }

  /**
   * A step of `dt` seconds with the player driving as `drive` says: the
   * machines, the drones, the barrels' fuses, the vein and the cracking
   * floors, the coins, the bank, and driving out through the way out. A game
   * that has been left stands still.
   */
  step(dt: number, drive: Drive, controls: Controls = {}) {
    if (this.left) return;
    const { world, dozer, economy } = this;
    const save = economy.save;
    this.t += dt;
    if (controls.horn && save.horn) this.honk();

    const spec = economy.spec();
    if (controls.scoop && economy.bucketFitted()) {
      const { scoop } = this;
      if (controls.scoop === 'tip') {
        const tipped = scoop.tip(dozer);
        if (tipped) this.events.tipped?.(tipped);
      } else {
        const took = scoop.toggle(dozer, spec.bladeWidth);
        if (scoop.up) this.events.scooped?.(took);
      }
    }
    dozer.update(dt, drive, spec, world.load);
    this.knockLamps();
    const choose = (bot: Bot) => this.foreman.choose(bot, this.t);
    // what the scoop holds is carried and not on the blade, and is as much a load bound for the hole
    this.road = this.rightOfWay.step(dt, dozer, world.load + this.scoop.held.length, this.nav);
    const traffic = { bots: this.bots, player: dozer, road: this.road };
    for (const b of this.bots) b.update(dt, world, world.loads[b.dozer.owner] ?? 0, this.nav, choose, traffic);
    // no machine drives through another: every pair, twice, so a push out of one
    // that shoves into a third is settled in the same step
    const machines = [dozer, ...this.bots.map((b) => b.dozer)];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < machines.length; i++)
        for (let j = i + 1; j < machines.length; j++) separate(machines[i], machines[j]);
    }
    this.events.machinesMoved?.();
    // what is held goes where the bucket is, before the world steps, which leaves it be; and a bucket off
    // the ground pushes nothing. Landed, it sets its load down inside it.
    const setDown = this.scoop.carry(dt, dozer);
    if (setDown) this.events.setDown?.(setDown);
    const pushers = dozer.pushers(spec, this.pushers, this.scoop.lift);
    for (const b of this.bots) {
      b.dozer.pushers(BOT_SPEC, this.botPushers);
      pushers.push(...this.botPushers);
      if (Math.abs(b.dozer.speed) > 0.5)
        world.wakeNear(
          b.x + Math.cos(b.yaw) * BLADE_AT * BOT_SCALE,
          b.y + Math.sin(b.yaw) * BLADE_AT * BOT_SCALE,
          BOT_SPEC.bladeWidth * BOT_SCALE * 0.75 + 1.5,
        );
    }
    world.pushers = pushers;
    // the player's machine on the move into a barrel lights its fuse; a drone's does not
    if (Math.abs(dozer.speed) > 0.3 || Math.abs(dozer.yawRate) > 0.3) {
      for (const i of this.barrels.hitBy(pushers, dozer.owner)) this.events.fuseLit?.(i);
    }
    // the heap ahead of the blade wakes before the blade arrives
    const c = Math.cos(dozer.yaw),
      s = Math.sin(dozer.yaw);
    if (Math.abs(dozer.speed) > 0.5 || Math.abs(dozer.yawRate) > 0.2)
      world.wakeNear(dozer.x + c * BLADE_AT, dozer.y + s * BLADE_AT, spec.bladeWidth * 0.75 + 1.5);
    // the magnet sits a little ahead of the blade's face, and reaches out from there
    const mx = dozer.x + c * (BLADE_AT + 1.2),
      my = dozer.y + s * (BLADE_AT + 1.2);
    world.magnet = { x: mx, y: my, radius: spec.magnetRadius, strength: spec.magnetStrength };
    world.wakeNear(mx, my, spec.magnetRadius);

    // the vein and the cracking floors, once the game is done
    if (save.done && world.live <= this.capacity.bodies - 60)
      this.vein.update(dt, (kind, x, y, z, vx, vy, vz) => this.stock.spawn(kind, x, y, z, vx, vy, vz));
    for (const f of this.fountains) {
      f.update(
        dt,
        (kind, x, y, z, vx, vy, vz) => this.stock.spawn(kind, x, y, z, vx, vy, vz),
        () => this.events.crack?.(),
      );
    }

    // the coins, and the barrels going off among them
    world.step(dt, (kind, x, y, i, hole) => this.collect(kind, x, y, i, hole));
    this.tally.fade(dt);
    for (const blast of this.barrels.update(dt, (i) => this.stock.removeBarrel(i), this.wayOut)) {
      this.events.blast?.(blast);
      // after the blast has thrown what it threw, so the gems that come out of a geode are thrown by the geode alone
      this.crackGeodes(blast);
    }
    // and what any of that has left standing on nothing
    this.footing.step(world);

    // enough of the cave banked, its way out opens; through the way out, the cave is left behind. What goes down a
    // drain raises the share without the bank, so it is looked at then too, or the last coins of a cave lost that way
    // would leave it cleared and shut
    // the toll takes half of a coin, so the bank may not move with it, and it is the lifetime haul that says a coin was banked
    if (save.banked !== this.lastBanked || this.drainedSince) {
      this.lastBanked = save.banked;
      this.drainedSince = false;
      if (this.owing && economy.owed() === 0) {
        this.owing = false;
        this.events.tollPaid?.();
      }
      if (!save.done && !save.open) {
        // the last cave has no toll to pay: it is cleared at the share alone. A save that arrives with its toll paid and
        // the way out shut (paid by what was gone from the heaps before there was a toll) is as it says until a coin is
        // banked, which settles it at once
        const paid = !economy.isLast() && this.banking && economy.owed() === 0;
        if (paid || this.stock.banked() >= CLEAR_SHARE) economy.open();
      }
    }
    if (save.open && pastLeavingLine(this.cave, dozer.x, dozer.y)) {
      this.leave();
      return;
    }

    if (this.t >= this.recordAt) {
      this.recordAt = this.t + RECORD_EVERY;
      this.record();
    }
  }

  /**
   * Which way is out from a point: along the floor toward the nearest hole, round what is in the way, and never to a
   * belt, which may be off to one side and is there only once bought.
   */
  private readonly wayOut = (x: number, y: number): [number, number] | null => {
    const aim = this.nav.ahead(this.nav.toHole, x, y, 1, 8);
    if (!aim) return null;
    const len = Math.hypot(aim[0] - x, aim[1] - y);
    return len > 1e-3 ? [(aim[0] - x) / len, (aim[1] - y) / len] : null;
  };

  /**
   * Driven out through the way out: the economy moves on to the next cave, and whatever is left in this
   * one is lost with it. The owner is told, and builds the next game; this one stands still from now.
   */
  private leave() {
    const from = this.economy.save.cave;
    // what lay in it, and what went down its drains: both are gone with it
    const lost = this.stock.lyingAll() + this.economy.save.drained;
    // the row is read while the cave is still its own: what lies, what is open and what was cracked
    const row = rowOf(this);
    this.left = true;
    this.economy.moveOn(row);
    this.events.caveLeft?.(from, lost, row);
  }

  /** The horn: everything near enough the dozer hops, which is what a horn is for. */
  honk() {
    const { world, dozer } = this;
    const { x, y, z, vz, alive, asleep } = world;
    for (let i = 0; i < world.count; i++) {
      // what the scoop holds is not on the floor to be startled
      if (!alive[i] || world.carried[i]) continue;
      const d = Math.hypot(x[i] - dozer.x, y[i] - dozer.y);
      if (d > 14 || z[i] > 3) continue;
      if (asleep[i]) world.wake(i);
      vz[i] += 5 * (1 - d / 14) + Math.random() * 2;
      world.wx[i] += (Math.random() - 0.5) * 6;
      world.wy[i] += (Math.random() - 0.5) * 6;
    }
  }

  /**
   * The geodes a blast reaches cracked open: each removed, and the gems it held spawned where it stood, thrown
   * out, from the cave's geodes' source so they pay but never count toward clearing the cave. How many cracked.
   */
  crackGeodes(blast: { x: number; y: number; z: number }): number {
    const { world, stock, cave } = this;
    const from = this.economy.sources.geodes();
    const holds = cave.spec.geodes?.holds ?? [];
    const slots = cracked(blast, world);
    for (const i of slots) {
      const x = world.x[i],
        y = world.y[i],
        z = world.z[i];
      stock.removeGeode(i);
      let thrown = 0;
      if (from >= 0) {
        for (const p of scatter(holds, x, y, z, Math.round(x * 10) + Math.round(y * 10) * 977)) {
          if (stock.spawn(p.kind, p.x, p.y, p.z, p.vx, p.vy, p.vz, from)) thrown++;
        }
      }
      this.events.geodeCracked?.(x, y, thrown);
    }
    // the ledger counts the stones cracked: one lost whole down a hole never was
    this.economy.save.cracked += slots.length;
    return slots.length;
  }

  /** Where every brick, barrel and geode lies, into the save; it goes out with the next thing banked, or `persist`. */
  record() {
    if (this.left) return;
    const save = this.economy.save;
    save.rubble = this.stock.rubble();
    save.barrels = this.stock.barrelRecord();
    save.geodes = this.stock.geodeRecord();
  }

  /** The save written now, with everything where it is: not from a game that has been left, whose bodies are of a cave the save is no longer in. */
  persist() {
    if (!this.left) this.record();
    this.economy.persist();
  }

  // ---- what happens ----

  /**
   * A body gone down hole number `hole` of the world's list: the cave's holes come first and the drains after,
   * so a number past the holes is a drain. `unseen` for one that went while the cave was being built, which
   * nobody is told of.
   */
  private collect(kind: number, x: number, y: number, i: number, hole: number, unseen = false) {
    if (kind === BARREL_KIND) this.barrels.forget(i);
    const value = this.stock.collect(kind, i);
    if (hole >= this.cave.holes.length) {
      this.economy.drain(value);
      this.drainedSince = true;
      if (!unseen) this.events.drained?.(kind, value, x, y);
      return;
    }
    // a brick, a barrel or a whole geode down the hole is only gone: nothing banked, and nothing to show for it
    if (kind === BRICK_KIND || kind === BARREL_KIND || kind === GEODE_KIND) return;
    this.economy.deposit(value);
    if (unseen) return;
    const glow = this.cave.holes.indexOf(nearestHole(this.cave.holes, x, y));
    const heat = this.tally.add(kind, glow);
    this.events.banked?.(kind, value, x, y, heat);
  }

  private heading(): Heading {
    return [Math.cos(this.dozer.yaw), Math.sin(this.dozer.yaw)];
  }

  /** Whether a point is in the rock, or off the cave's tiles. */
  private rockAt(x: number, y: number): boolean {
    const t = this.nav.tileOf(x, y);
    return t < 0 || this.world.solid[t] === 1;
  }

  /** The rock where it stands now: the way out, chambers and walls as they are. Everything that goes by the rock is told. */
  private reshape() {
    const { world, economy } = this;
    const save = economy.save;
    const was = world.solid;
    world.solid = this.cave.solid(save.open, save.secrets, save.walls);
    this.dozer.solid = world.solid;
    for (const b of this.bots) {
      b.dozer.solid = world.solid;
      b.reset();
    }
    this.nav.rebuild(world.solid);
    this.runBelts();
    // what leaned on rock that has gone is woken, or it would lean on nothing
    const { grid } = this.cave;
    for (let t = 0; t < was.length; t++) {
      if (was[t] === world.solid[t]) continue;
      const [x, y] = tileCentre(grid, t % grid.cols, (t / grid.cols) | 0);
      world.wakeNear(x, y, TILE / 2 + WAKE_ROUND);
    }
    this.events.staticChanged?.();
  }

  /** Wakes what lies along a belt that has just started: the belt wakes what is on it, but not the pile over that. */
  private wakeAlong(belt: Belt) {
    const beads = Math.ceil((belt.half * 2) / TILE);
    for (let k = 0; k <= beads; k++) {
      const along = -belt.half + (k / beads) * belt.half * 2;
      this.world.wakeNear(belt.cx + belt.dx * along, belt.cy + belt.dy * along, belt.width / 2 + WAKE_ROUND);
    }
  }

  /** Wakes what lies by the player's machine, for when what it pushes with has changed shape and may have held something up. */
  private wakeRound() {
    for (const p of this.pushers)
      if (p.owner === this.dozer.owner) this.world.wakeNear(p.x, p.y, Math.hypot(p.hx, p.hy) + WAKE_ROUND);
  }

  /**
   * The belts the physics runs: those bought, and every current of the cave, which runs from the start. The nav is
   * told which are somewhere to leave a load (a belt, and a current to a hole) and which are a drain's, which
   * nothing is to be pushed onto.
   */
  private runBelts() {
    const bought = this.running().map((b) => beltOf(this.cave.spec.belts[b].spec));
    const helping = this.cave.currents.filter((c) => !c.drain).flatMap(currentBelts);
    const draining = this.cave.currents.filter((c) => c.drain).flatMap(currentBelts);
    this.world.belts = [...bought, ...helping, ...draining];
    this.nav.setBelts([...bought, ...helping], draining);
  }

  /** Knock over any lamp the player's machine is into: its hull, or its blade. */
  private knockLamps() {
    const { cave, dozer, economy } = this;
    // a scoop's bucket reaches well past where a blade's face is, and its walls meet what the blade's point misses
    const spec = economy.spec();
    const plates = spec.bucket ? bucketPieces(spec.bladeWidth) : [];
    const hits = lampsHit(cave.lamps, economy.save.lampsBroken, dozer.x, dozer.y, dozer.yaw, BLADE_AT, plates);
    for (const k of hits) {
      const lit = lampOn(cave.lamps, k, economy.save);
      economy.breakLamp(k);
      this.events.lampBroken?.(k, lit, this.heading());
    }
    if (hits.length) this.events.staticChanged?.();
  }

  /** The dozer up against rock that may not be only rock: a brick wall, or the rock in front of a chamber. */
  private onRock(tx: number, ty: number, square: number) {
    const { economy } = this;
    const save = economy.save;
    const hit = this.impacts.hit(tx, ty, square, this.dozer.speed, this.t, {
      wallsDown: save.walls,
      secretsOpen: save.secrets,
      ram: (speed) => economy.ram(speed),
      breaks: !economy.bucketFitted(),
    });
    if (!hit) return;
    if (hit.type === 'reveal') economy.reveal(hit.chamber);
    else if (hit.type === 'knock') this.events.knock?.();
    else if (hit.type === 'glance') this.events.glanced?.(hit.what);
    else {
      const wall = this.cave.spec.walls[hit.wall];
      const gone = economy.hitWall(hit.wall, hit.damage);
      // one that comes down says so itself, through the economy's change
      if (gone >= 1) return;
      const left = Math.ceil((WALL_STRENGTH[wall.grade] - save.wallDamage[hit.wall]) / hit.damage);
      this.events.wallHit?.(hit.wall, hit.x, hit.y, gone, left, this.heading());
      this.events.staticChanged?.();
    }
  }

  /**
   * Something in the economy changed: the way out, a chamber, a wall, the end, or something bought. A game that has
   * been left hears nothing. Only what the change could have moved is woken: the whole cave woken is a stutter, for
   * every body in it is stepped until it lies down again.
   */
  private changed(id: string) {
    if (this.left) return;
    const { stock, world } = this;
    if (id === 'exit') {
      // nothing lies in the rock, so nothing is in the way of its coming down
      this.persist();
      this.reshape();
      this.events.exitOpened?.(exitFaces(this.cave), this.heading());
    } else if (id.startsWith('secret')) {
      const k = +id.slice(6);
      // the rock down first, so that the loot is laid over the chamber's floor, and asleep after what leaned on it woke
      this.reshape();
      stock.spawnChamber(this.economy.sources.chamber(k), k);
      spill(this.world, chamberDoor(this.cave, k));
      this.persist();
      this.events.chamberOpened?.(k, this.chamberFaces(k), this.heading());
    } else if (id.startsWith('wall')) {
      const w = +id.slice(4);
      this.knockOver(w);
      this.persist();
      this.reshape();
      // what is banked against it comes out, its own bricks with it
      const room = this.cave.spec.stashes.findIndex((st) => st === stashBehind(this.cave, w));
      if (room >= 0) spill(world, wallDoor(this.cave, w, room));
      this.events.wallDown?.(w, this.heading());
    } else if (id === 'done') {
      this.fountains.push(new Fountain(this.cave.spec));
      this.events.done?.();
    } else {
      if (id.startsWith('fit:')) {
        // a bucket taken off sets down what it holds where it is, and is empty and down when it is put back
        const setDown = this.scoop.setDown();
        if (setDown) this.events.setDown?.(setDown);
        this.wakeRound();
      } else if (id === 'blade' || id === 'scoop') {
        this.wakeRound();
      } else if (id.startsWith('belt:')) {
        this.runBelts();
        this.wakeAlong(beltOf(this.cave.spec.belts.find((b) => `belt:${b.id}` === id)!.spec));
        this.events.staticChanged?.();
      } else if (id === 'drone') {
        this.bots.push(new Bot(world.solid, this.cave.grid, this.bots.length + 1, ...botHome(this.cave, 0)));
      }
      this.events.bought?.(id);
    }
  }

  /** The rock in front of a hidden chamber, as the world centres of its tiles. */
  private chamberFaces(k: number): [number, number][] {
    const { cells, grid } = this.cave;
    const [w0x, w0y, w1x, w1y] = this.cave.spec.secrets[k].wall;
    const out: [number, number][] = [];
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] !== SECRET + k) continue;
      const tx = i % grid.cols,
        ty = (i / grid.cols) | 0;
      if (tx >= w0x && tx <= w1x && ty >= w0y && ty <= w1y) out.push(tileCentre(grid, tx, ty));
    }
    return out;
  }

  /** A brick wall knocked down: every brick in it loose and tumbling, and what was set in it with them. */
  private knockOver(w: number) {
    const { grade } = this.cave.spec.walls[w];
    for (const piece of looseBricks(this.cave, w, this.dozer, KIND_RADIUS[BRICK_KIND])) {
      const { x, y, z, vx, vy, vz } = piece;
      if (piece.treasure !== undefined) {
        this.stock.spawn(piece.treasure, x, y, z, vx, vy, vz, this.economy.sources.wall(w));
        continue;
      }
      const i = this.stock.spawnBrick(grade, x, y, z, vx, vy, vz);
      if (i >= 0) [this.world.wx[i], this.world.wy[i], this.world.wz[i]] = piece.spin;
    }
  }
}

/** Where a drone is put back to, out of the way by the first hole. */
export function botHome(cave: Cave, j: number): [number, number] {
  const hole = cave.holes[0];
  return [hole.x + 14 + j * 6, hole.y + 10];
}
