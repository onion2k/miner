/**
 * The help you can buy: conveyor belts that carry what lands on them to the
 * hole, and drones that go and fetch things.
 */
import { TILE, nearHole, nearestHole, type BeltSpec, type CaveSpec, type Grid, type HoleSpec } from './cave';
import { KIND_VALUE, type Belt, type World } from './physics';

/** A belt's physics strip, from its spec. */
export function beltOf(spec: BeltSpec): Belt {
  const dx = spec.x1 - spec.x0,
    dy = spec.y1 - spec.y0;
  const len = Math.hypot(dx, dy) || 1;
  return {
    cx: (spec.x0 + spec.x1) / 2,
    cy: (spec.y0 + spec.y1) / 2,
    half: len / 2,
    width: spec.width,
    dx: dx / len,
    dy: dy / len,
    speed: spec.speed,
  };
}

import { BLADE_AT, Dozer, type DozerSpec } from './dozer';
import type { Drive } from './input';
import type { Nav } from './nav';
import { offRoad, type Road } from './right-of-way';

/** What a robo-dozer is: smaller and slower than the player's, and tireless. */
export const BOT_SCALE = 0.68;
export const BOT_SPEC: DozerSpec = {
  maxSpeed: 7.5,
  accel: 12,
  turnRate: 1.9,
  bladeWidth: 7,
  magnetRadius: 0,
  magnetStrength: 0,
};
/** How far from a hole's centre a bot stops pushing and backs away. */
export const stopAt = (hole: HoleSpec) => hole.radius + 5;
/** Half the machine's width and a little, for whether it fits down a line; and with a load on the blade, wider. */
const CLEARANCE = 2.2,
  LOADED_CLEARANCE = 3.2;
/** Getting no nearer, down the way it is going, by half a tile in this long: it is stuck, however much it wriggles. */
const NO_HEADWAY = 3;
/** How far behind a coin, against the way it is to go, a machine sets up to push it. */
const SET_BACK = 5.5;
/** More coins than this on the tile where it would set up, and the coin is buried in a heap. */
const BURIED = 8;
/** Worth this much or more, and a thing is worth setting up in the middle of a heap to push: a diamond, a gold bar. */
const DEAR = 100;

/*
 * What the foreman weighs a load by. The figures are those of the prototype that was measured, in which three
 * drones banked a half as much again in the Deep and a third more in the Warrens, and no less elsewhere.
 */
/** How many coins are looked at for each pick. */
const TRIES = 64;
/** How many coins a blade holds: what lies beyond that is left where it is, and is not to be counted. */
const BLADE_HOLDS = 40;
/** How many tiles of the way the blade is taken to gather from: the coin's own, and the next four down the way. */
const GATHER = 5;
/** Seconds a trip costs however short: turning, setting up, and backing away after. */
const TRIP_SECONDS = 5;
/** How much further the drive to a coin is than the straight line to it, and the pace it is made at, turns and all. */
const ROUNDABOUT = 1.3,
  DRIVE_PACE = 6.5;
/** The pace of a drone with a load on its blade. */
const PUSH_PACE = 5;
/** More coins than this down the way is the thick of a heap, slow going to push through: it costs so many seconds. */
const THICK = 60,
  THICK_SECONDS = 4;
/** A coin this near the player is taken for the heap being worked, and counts for only this much of its worth. */
const PLAYERS_HEAP = 26,
  PLAYERS_HEAP_COUNTS = 0.4;

/*
 * The signal a drone gives that it is making way for the player, in seconds: how long it takes to come up, how
 * long it stays up after the drone last made way, and how long it takes to go out. A drone makes way in bursts of
 * a frame or two, so shown as it happens it would flicker: without the hold, nine signals in ten were over
 * inside a fifth of a second.
 */
export const SIGNAL_RISE = 0.1,
  SIGNAL_HOLD = 0.5,
  SIGNAL_FADE = 0.25;
/** A sum of frames comes short of a round figure by a hair, or over it, and a signal is to be all the way or nothing. */
const HAIR = 1e-9;

type BotState = 'seek' | 'approach' | 'push' | 'backUp' | 'retreat';

/** Another machine, as traffic: where it is and going, who goes first among the robo-dozers, and how wide it is. */
interface Mover {
  x: number;
  y: number;
  yaw: number;
  speed: number;
  priority: number;
  rank: number;
  width: number;
  player: boolean;
}
/** The machines a robo-dozer has to mind: the others, and the player's. */
export interface Traffic {
  bots: Bot[];
  player: Dozer;
  /** The road the player's machine is on, for the drones to clear: see `right-of-way.ts`. None with it parked. */
  road?: Road | null;
}
/** How far ahead a machine looks for traffic, and how wide each kind is, blade and all. */
const LOOK = 14,
  BOT_WIDTH = 5,
  PLAYER_WIDTH = 7.5;
/** How far ahead in time two machines' ways are compared, for whether they will meet. */
const FORESEE = 2.5;
/** How many times a push that has stuck backs up and tries again before it is given up. */
const RETRIES = 2;

/**
 * A robo-dozer: it picks a coin, finds its way round to the side of it away
 * from the hole — away along the way to the hole, round corners and down
 * corridors, not as the crow flies — pushes the load down that way, backs
 * off, and goes again. It steers like the player's machine, the same tank
 * model and the same boxes, so what it does to the coins is what the player
 * could have done.
 */
export class Bot {
  readonly dozer: Dozer;
  /** The machine's spec as it is now: a drone's is fixed; the player's changes as upgrades are bought. */
  private readonly spec: () => DozerSpec;
  /** How big the machine is against a drone, for how much room it needs and how far back it sets up. */
  private readonly size: number;
  state: BotState = 'seek';
  /** The coin it is after, and the hole that coin is for, which the foreman notes: the nearest along the floor, and the one the machine keeps to. */
  coin = -1;
  hole = -1;
  /** Where it sets up to push the coin. */
  private setUp: [number, number] = [0, 0];
  private way: Float32Array | null = null;
  private timer = 0;
  private empty = 0;
  private tries = 0;
  /** The nearest it has got, down the way, and how long since it got nearer. */
  private best = Infinity;
  private since = 0;
  /** Coins it got stuck going for, and until when it leaves them be. */
  private readonly shunned = new Map<number, number>();
  private clock = 0;

  /**
   * A drone of its own at (x, y); or, given `machine`, the same mind driving
   * another machine that already exists — the player's dozer, for the
   * autopilot — at that machine's size and to its spec. `grid` is the
   * cave's tiles, which `solid` is over.
   */
  constructor(
    solid: Uint8Array,
    grid: Grid,
    owner: number,
    x: number,
    y: number,
    machine?: { dozer: Dozer; spec: () => DozerSpec },
  ) {
    if (machine) {
      this.dozer = machine.dozer;
      this.spec = machine.spec;
    } else {
      this.dozer = new Dozer(solid, grid, BOT_SCALE, owner);
      this.dozer.x = x;
      this.dozer.y = y;
      this.dozer.yaw = Math.random() * Math.PI * 2;
      this.spec = () => BOT_SPEC;
    }
    this.size = this.dozer.scale / BOT_SCALE;
  }

  get x() {
    return this.dozer.x;
  }
  get y() {
    return this.dozer.y;
  }
  get yaw() {
    return this.dozer.yaw;
  }
  /** The machine's size against the player's, for whatever draws or lights it. */
  get scale() {
    return this.dozer.scale;
  }

  /** How many coins it is giving a miss just now, for anything watching that this does not grow without end. */
  get shunning(): number {
    return this.shunned.size;
  }

  /** Whether it has given up on a coin for now. */
  shuns(i: number): boolean {
    return (this.shunned.get(i) ?? 0) > this.clock;
  }

  /** Start again from nothing: after being moved, say. */
  reset() {
    this.state = 'seek';
    this.coin = -1;
    this.hole = -1;
    this.way = null;
    this.timer = 0;
    this.headway();
  }

  /**
   * `choose` names the coin to go for, or -1 with nothing worth it; the game
   * knows which cave is being worked and what the other machines are after.
   */
  update(dt: number, world: World, load: number, nav: Nav, choose: (bot: Bot) => number, traffic: Traffic) {
    this.madeWay = false;
    this.dozer.update(dt, this.decide(dt, world, load, nav, choose, traffic), this.spec(), load);
    this.showSignal(dt);
  }

  /** Move the signal on by a step of the game's own time, so that it stops when the game does. */
  private showSignal(dt: number) {
    this.sinceMadeWay = this.madeWay ? 0 : this.sinceMadeWay + dt;
    const lit = this.sinceMadeWay <= SIGNAL_HOLD + HAIR;
    const next = this.signal + (lit ? dt / SIGNAL_RISE : -dt / SIGNAL_FADE);
    this.signal = next >= 1 - HAIR ? 1 : next <= HAIR ? 0 : next;
  }

  /** What to do with the controls this step, without doing it: for a machine something else drives, the player's. */
  decide(dt: number, world: World, load: number, nav: Nav, choose: (bot: Bot) => number, traffic: Traffic): Drive {
    const d = this.dozer;
    const clearance = CLEARANCE * this.size,
      loadedClearance = LOADED_CLEARANCE * this.size;
    let drive: Drive = { throttle: 0, steer: 0 };
    this.timer -= dt;
    this.clock += dt;
    switch (this.state) {
      case 'seek': {
        if (this.timer > 0) break;
        const i = choose(this);
        if (i < 0) {
          this.timer = 1;
          break;
        }
        const setUp = this.setUpFor(world, nav, i);
        if (!setUp) {
          this.shun(i, 8);
          this.timer = 0.1;
          break;
        }
        this.coin = i;
        this.setUp = setUp;
        this.way = nav.toward(setUp[0], setUp[1]);
        this.state = 'approach';
        this.timer = 30;
        this.headway();
        break;
      }
      case 'approach': {
        // gone, or taken up by the player's scoop
        if (!world.alive[this.coin] || world.carried[this.coin]) {
          this.reset();
          break;
        }
        const [tx, ty] = this.setUp;
        const dist = Math.hypot(tx - d.x, ty - d.y);
        const aim =
          dist < 10 && nav.clear(d.x, d.y, tx, ty, clearance)
            ? this.setUp
            : nav.ahead(this.way!, d.x, d.y, clearance, 6);
        if (!aim) {
          this.shun(this.coin, 20);
          this.reset();
          break;
        }
        drive = this.toward(aim[0], aim[1], dist < 5 ? 0.5 : 1);
        if (dist < 3) {
          this.state = 'push';
          this.timer = 30;
          this.empty = 0;
          this.tries = 0;
          this.headway();
        }
        // the way's own measure, until the last few tiles, where a tile is too coarse to see it closing in
        else if (this.timer <= 0 || this.stalled(dt, dist < 12 ? dist / TILE : nav.distance(this.way!, d.x, d.y))) {
          // the way there is blocked, by a heap or another machine: that coin can wait
          this.shun(this.coin, 15);
          this.retreat();
        }
        break;
      }
      case 'push': {
        // to the hole it was sent to, or the nearest if it was sent to none, or a belt, whichever is nearer, as the
        // way goes; aimed from the machine's middle, clear by the width of a loaded blade, so its corners do not
        // catch a corridor's
        const hole = this.holeFrom(nav, d.x, d.y);
        const dist = Math.hypot(hole.x - d.x, hole.y - d.y);
        const toHole = nav.dropIsHole(d.x, d.y, this.hole) && nav.clear(d.x, d.y, hole.x, hole.y, loadedClearance);
        const aim = toHole ? [hole.x, hole.y] : nav.ahead(nav.dropField(this.hole), d.x, d.y, loadedClearance, 5);
        if (!aim) {
          this.retreat();
          break;
        }
        drive = this.toward(aim[0], aim[1], 1);
        // a full blade is slow going, which is fine; one empty a while has lost its load and should look again
        this.empty = load === 0 ? this.empty + dt : 0;
        // the blade over a belt, and the load with it: the belt has it now
        const c = Math.cos(d.yaw),
          s = Math.sin(d.yaw);
        const onBelt =
          this.timer < 29.2 && nav.onBelt(d.x + c * BLADE_AT * d.scale, d.y + s * BLADE_AT * d.scale, -1) !== null;
        if (dist < stopAt(hole) || onBelt || this.timer <= 0 || (this.timer < 28 && this.empty > 1.5)) this.retreat();
        else if (this.stalled(dt, nav.distance(nav.dropField(this.hole), d.x, d.y))) {
          // caught on a corner, most likely: a little way back and at it again, load and all
          if (this.tries++ < RETRIES) {
            this.state = 'backUp';
            this.timer = 0.7;
          } else this.retreat();
        }
        break;
      }
      case 'backUp':
        drive = { throttle: -0.6, steer: 0 };
        if (this.timer <= 0) {
          this.state = 'push';
          this.headway();
        }
        break;
      case 'retreat':
        drive = { throttle: -1, steer: 0 };
        if (this.timer <= 0) this.reset();
        break;
    }
    return this.giveWay(drive, traffic, nav);
  }

  /** Where to set up to push a coin: behind it, against the way it is to go, to the hole or a belt. Null if that is rock, or there is no way. */
  setUpFor(world: World, nav: Nav, i: number): [number, number] | null {
    const cx = world.x[i],
      cy = world.y[i];
    if (!Number.isFinite(nav.distance(nav.dropField(this.hole), cx, cy))) return null;
    const hole = this.holeFrom(nav, cx, cy);
    const on =
      nav.dropIsHole(cx, cy, this.hole) && nav.clear(cx, cy, hole.x, hole.y, 0.5)
        ? [hole.x, hole.y]
        : nav.ahead(nav.dropField(this.hole), cx, cy, 0.5, 3);
    if (!on) return null;
    let ux = on[0] - cx,
      uy = on[1] - cy;
    const len = Math.hypot(ux, uy) || 1;
    ux /= len;
    uy /= len;
    // Straight behind it, and then nearer. Not in the rock, and not in the middle of a heap, where
    // behind a coin is more heap. A dear enough thing is worth more trouble: set up in a heap for it,
    // or at a slant, where straight behind is rock — a hidden chamber, a corner — since a push from
    // the side still moves it out to where it can be pushed again.
    const dear = KIND_VALUE[world.kind[i]] >= DEAR;
    for (const back of [SET_BACK * this.size, SET_BACK * 0.6 * this.size]) {
      for (const turn of dear ? [0, 0.5, -0.5, 1, -1] : [0]) {
        const c = Math.cos(turn),
          s = Math.sin(turn);
        const sx = cx - (ux * c - uy * s) * back,
          sy = cy - (ux * s + uy * c) * back;
        const t = nav.tileOf(sx, sy);
        if (nav.clear(sx, sy, sx, sy, CLEARANCE * 0.8 * this.size) && t >= 0 && (dear || nav.crowd[t] <= BURIED))
          return [sx, sy];
      }
    }
    return null;
  }

  /** The hole it is working to: the one the foreman sent it to with its coin, and with none, the nearest to a point. */
  private holeFrom(nav: Nav, x: number, y: number): HoleSpec {
    return this.hole >= 0 ? nav.holes[this.hole] : nearestHole(nav.holes, x, y);
  }

  /** Whether it is out of another machine's way this moment, rather than about its own business. */
  yielding = false;

  /**
   * How strongly it shows that it is making way for the player, 0 to 1: for whoever draws it, and read by nothing
   * that decides what a drone does.
   */
  signal = 0;
  /** Whether this step it made way for the player, and how long ago it last did. */
  private madeWay = false;
  private sinceMadeWay = Infinity;

  /** Who goes first among the robo-dozers: one bringing a load back to the hole, then the rest. */
  get priority(): number {
    return this.state === 'push' ? 1 : 0;
  }

  /**
   * The drive it wanted, changed for the other machines about. One that goes
   * first and is coming at this one, with this one in the path it and its
   * load will take, has the way made for it: this one goes off to the side
   * of that path, or, with no room at the side, on ahead of it or back out
   * of the way, whichever way the other is going. One in this one's own path
   * that does not have to make way — the player, or a loaded machine ahead
   * going the same way — is steered round if there is room and followed if
   * not; one that does have to is left to do it, and not waited on. Two
   * empty machines settle it by number, so they do not both step the same way.
   *
   * Before any of that comes the player's road (`right-of-way.ts`), which is
   * cleared before the player gets there. Stepping aside only once the player
   * drove at it was tried first, and took the player from 33 coins a minute to
   * 35 in four caves; clearing the road ahead took it to 42. Off the road,
   * the player is one more machine to be steered round.
   */
  private giveWay(want: Drive, traffic: Traffic, nav: Nav): Drive {
    this.yielding = false;
    const mine = this.priority;
    let yieldTo: Mover | null = null,
      yieldAt = Infinity;
    let blocker: Mover | null = null,
      blockerAt = Infinity;
    const myC = Math.cos(this.yaw),
      myS = Math.sin(this.yaw);
    // where this one is going: its speed now, or, setting off, the pace its drive asks for
    const mySpeed = Math.abs(this.dozer.speed) > 0.5 ? this.dozer.speed : want.throttle * this.spec().maxSpeed * 0.5;
    const myWidth = BOT_WIDTH * this.size,
      clearance = CLEARANCE * this.size;
    // not for the autopilot's mind, which is driving the very machine whose road it is
    if (traffic.road && traffic.player !== this.dozer) {
      const lane = (PLAYER_WIDTH + myWidth) / 2 + 1;
      const off = offRoad(traffic.road, this.dozer, want, mySpeed, traffic.player, nav, { lane, clearance });
      if (off) {
        // having made way is no reason to give a push up, neither for getting no nearer nor for a blade it took
        // empty out of the way
        this.headway();
        this.empty = 0;
        this.yielding = true;
        this.madeWay = true;
        return off;
      }
    }
    const movers: Mover[] = [
      ...(traffic.player === this.dozer
        ? []
        : [
            {
              x: traffic.player.x,
              y: traffic.player.y,
              yaw: traffic.player.yaw,
              speed: traffic.player.speed,
              priority: 0,
              rank: 0,
              width: PLAYER_WIDTH,
              player: true,
            },
          ]),
      ...traffic.bots
        .filter((b) => b !== this)
        .map((b) => ({
          x: b.x,
          y: b.y,
          yaw: b.yaw,
          speed: b.dozer.speed,
          priority: b.priority,
          rank: b.dozer.owner,
          width: BOT_WIDTH,
          player: false,
        })),
    ];
    for (const o of movers) {
      const dx = this.x - o.x,
        dy = this.y - o.y;
      const d = Math.hypot(dx, dy);
      if (d > LOOK + 4) continue;
      const lane = (o.width + myWidth) / 2 + 1;
      // a loaded machine that has stopped is about to go on, the way it faces
      const oSpeed = Math.abs(o.speed) > 0.5 ? o.speed : o.priority === 1 ? 3 : 0;
      // how near the two come in the next few seconds, each going on as it is
      const vx = myC * mySpeed - Math.cos(o.yaw) * oSpeed,
        vy = myS * mySpeed - Math.sin(o.yaw) * oSpeed;
      const v2 = vx * vx + vy * vy;
      const tNear = v2 > 1e-4 ? Math.max(0, Math.min(FORESEE, -(dx * vx + dy * vy) / v2)) : 0;
      const near = Math.hypot(dx + vx * tNear, dy + vy * tNear);
      if (near > lane) continue;
      // two loaded machines do not dodge each other, and lose their loads doing it: the one behind follows
      const first =
        !o.player && (o.priority > mine || (o.priority === mine && mine === 0 && o.rank < this.dozer.owner));
      if (first && oSpeed !== 0 && d < yieldAt) {
        yieldTo = { ...o, speed: oSpeed };
        yieldAt = d;
        continue;
      }
      // one that has to make way for this one is left to do it; only one that does not is steered round or followed
      const makesWay =
        !o.player && (mine > o.priority || (o.priority === mine && mine === 0 && this.dozer.owner < o.rank));
      const along = myC * -dx + myS * -dy;
      if (!makesWay && want.throttle !== 0 && along * Math.sign(want.throttle) > 0 && d < blockerAt) {
        blocker = o;
        blockerAt = d;
      }
    }
    if (yieldTo) {
      this.headway();
      this.yielding = true;
      const goes = Math.sign(yieldTo.speed) || 1;
      const c = Math.cos(yieldTo.yaw) * goes,
        s = Math.sin(yieldTo.yaw) * goes;
      const across = -s * (this.x - yieldTo.x) + c * (this.y - yieldTo.y);
      const side = across >= 0 ? 1 : -1;
      const lane = (yieldTo.width + myWidth) / 2 + 2;
      for (const k of [side, -side]) {
        // out to the side, far enough to clear it and its load, and a little on the way it is going
        const px = this.x - s * k * (lane - Math.abs(across) + 1) + c * 2,
          py = this.y + c * k * (lane - Math.abs(across) + 1) + s * 2;
        if (nav.clear(this.x, this.y, px, py, clearance)) return this.toward(px, py, 0.8);
      }
      // no room at the side, a corridor say: go the way it is going, ahead of it, until there is
      const ahead = nav.ahead(nav.toHole, this.x, this.y, clearance, 3);
      const alongMine = myC * c + myS * s;
      return {
        throttle: alongMine >= 0 ? 0.9 : -0.9,
        steer: ahead && alongMine >= 0 ? this.toward(ahead[0], ahead[1], 1).steer * 0.5 : 0,
      };
    }
    if (blocker) {
      this.headway();
      const c = myC,
        s = myS,
        dx = blocker.x - this.x,
        dy = blocker.y - this.y;
      const across = -s * dx + c * dy;
      const side = across >= 0 ? -1 : 1;
      const lane = (blocker.width + myWidth) / 2 + 2;
      const reach = Math.max(4, c * dx + s * dy);
      const px = this.x + c * reach - s * side * lane,
        py = this.y + s * reach + c * side * lane;
      if (want.throttle > 0 && nav.clear(this.x, this.y, px, py, clearance)) return this.toward(px, py, 0.7);
      // no way round: close up no nearer than a machine's length, at its pace
      return { throttle: blockerAt < 6 ? 0 : want.throttle * 0.4, steer: want.steer };
    }
    return want;
  }

  private retreat() {
    this.state = 'retreat';
    this.timer = 1.1;
  }

  private headway() {
    this.best = Infinity;
    this.since = 0;
  }

  /** Whether it has gone `NO_HEADWAY` seconds without getting a tile nearer, `left` being how far it has to go. */
  private stalled(dt: number, left: number): boolean {
    if (left < this.best - 0.5) {
      this.best = left;
      this.since = 0;
      return false;
    }
    return (this.since += dt) > NO_HEADWAY;
  }

  shun(i: number, seconds: number) {
    if (i < 0) return;
    this.shunned.set(i, this.clock + seconds);
    if (this.shunned.size > 64) for (const [k, until] of this.shunned) if (until <= this.clock) this.shunned.delete(k);
  }

  /** Steer to face a point and drive at it, turning on the spot when it is well off the nose. */
  private toward(tx: number, ty: number, pace: number): Drive {
    const d = this.dozer;
    let diff = Math.atan2(ty - d.y, tx - d.x) - d.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, diff * 2.5));
    const throttle = (Math.abs(diff) < 0.5 ? 1 : Math.abs(diff) < 1.3 ? 0.4 : 0) * pace;
    return { throttle, steer };
  }
}

/**
 * What the robo-dozers go for. They work the cave being cleared, and only
 * that. Its coins are listed now and then; a machine takes, of a fair few of
 * them, the load worth most for the time it takes: what the blade would gather
 * down the way from that coin, over the drive to it and the push to the hole.
 * It leaves alone what another machine is already after, and counts for less
 * what lies by the player, so that the heap the player is working is mostly
 * the player's.
 * In a cave with several holes each coin is for the hole it is nearest along
 * the floor, whichever machine takes it, and the machine keeps to that hole: in
 * a cave whose holes are a neck apart, it would otherwise turn for the nearer to where it stands.
 */
export class Foreman {
  private workable: number[] = [];
  private listedAt = -Infinity;
  /** What the listed coins on each tile are worth, as last listed. */
  private readonly worth: Float32Array;

  constructor(
    private readonly world: World,
    private readonly nav: Nav,
    private readonly bots: Bot[],
    /** Where each body came from, by slot: the cave, or a hidden chamber after it. */
    private readonly origin: Uint8Array,
    /** Whether bodies from a place are the drones' to work: the cave being cleared, and what is broken into off it. */
    private readonly works: (from: number) => boolean,
    /** Where the player is, if the drones are to leave its heap be. */
    private readonly player?: { readonly x: number; readonly y: number },
  ) {
    this.worth = new Float32Array(nav.crowd.length);
  }

  /** The coin for a machine to go for, or -1 with nothing worth it; `now` is the game's clock, in seconds. */
  choose(bot: Bot, now: number): number {
    const { world, nav, bots } = this;
    if (now - this.listedAt > 0.5) {
      this.listedAt = now;
      nav.count(world.count, world.alive, world.x, world.y);
      this.workable = [];
      this.worth.fill(0);
      for (let i = 0; i < world.count; i++) {
        // what the player's scoop holds is the player's, and is not lying for a drone to go after
        if (!world.alive[i] || world.carried[i] || !this.works(this.origin[i]) || world.z[i] < 0) continue;
        if (nearHole(nav.holes, world.x[i], world.y[i], 9)) continue;
        // on a belt, and on its way
        if (nav.onBelt(world.x[i], world.y[i]) || nav.onDrain(world.x[i], world.y[i])) continue;
        this.workable.push(i);
        const t = nav.tileOf(world.x[i], world.y[i]);
        if (t >= 0) this.worth[t] += KIND_VALUE[world.kind[i]];
      }
    }
    const { workable } = this;
    const n = workable.length;
    if (!n) return -1;
    const tried: { i: number; hole: number; rate: number }[] = [];
    for (let k = 0, m = Math.min(n, TRIES); k < m; k++) {
      const i = n <= TRIES ? workable[k] : workable[(Math.random() * n) | 0];
      // listed a moment ago, and taken up by the scoop since
      if (!world.alive[i] || world.carried[i] || bot.shuns(i)) continue;
      const x = world.x[i],
        y = world.y[i];
      const taken = bots.some(
        (o) =>
          o !== bot && o.coin >= 0 && world.alive[o.coin] && Math.hypot(world.x[o.coin] - x, world.y[o.coin] - y) < 6,
      );
      if (taken) continue;
      // with one hole a coin is for it, and the machine takes the nearest drop, hole or belt, as it always did
      const hole = nav.holes.length > 1 ? nav.holeOf(x, y) : -1;
      if (hole < 0 && nav.holes.length > 1) continue;
      const field = nav.dropField(hole);
      const toDrop = nav.distance(field, x, y);
      if (!Number.isFinite(toDrop)) continue;
      tried.push({ i, hole, rate: this.rate(bot, i, field, toDrop) });
    }
    if (!tried.length) {
      bot.hole = -1;
      return -1;
    }
    tried.sort((a, b) => b.rate - a.rate);
    // The best of them that can be got behind. All of them are asked if need be, since a heap's best loads are often
    // just inside it, with more heap where a machine would set up, and a dozen of those in a row is common.
    // Asking needs the hole on the machine, and nothing else of it.
    let pick = tried[0];
    for (const t of tried) {
      bot.hole = t.hole;
      if (bot.setUpFor(world, nav, t.i)) {
        pick = t;
        break;
      }
    }
    // with none that can be, the best is handed over all the same, for the machine to find that out and shun it
    bot.hole = pick.hole;
    return pick.i;
  }

  /**
   * What going for coin `i` is worth a second: what lies on the tiles the blade would go over down `field` from
   * it, no more than a blade holds, against the time to drive there and push it `toDrop` tiles.
   */
  private rate(bot: Bot, i: number, field: Float32Array, toDrop: number): number {
    const { world, nav } = this;
    const x = world.x[i],
      y = world.y[i];
    let coins = 0,
      worth = 0,
      px = x,
      py = y,
      last = -1;
    for (let k = 0; k < GATHER; k++) {
      const t = nav.tileOf(px, py);
      // where the way ends it goes no further, and that tile has been counted
      if (t < 0 || t === last) break;
      last = t;
      coins += nav.crowd[t];
      worth += this.worth[t];
      const next = nav.ahead(field, px, py, 0.5, 1);
      if (!next) break;
      [px, py] = next;
    }
    // Of more than the blade holds it brings away its share, and the coin it set up behind for certain, which is
    // what keeps a diamond in a heap of coins worth going for.
    const load = coins > BLADE_HOLDS ? (worth * BLADE_HOLDS) / coins + KIND_VALUE[world.kind[i]] : worth;
    const seconds =
      TRIP_SECONDS +
      (Math.hypot(x - bot.x, y - bot.y) * ROUNDABOUT) / DRIVE_PACE +
      (toDrop * TILE) / PUSH_PACE +
      (coins > THICK ? THICK_SECONDS : 0);
    const { player } = this;
    const theirs = player && Math.hypot(x - player.x, y - player.y) < PLAYERS_HEAP;
    return ((theirs ? PLAYERS_HEAP_COUNTS : 1) * load) / seconds;
  }
}

/**
 * A fountain: now and then the floor of the cave cracks, glows for a moment,
 * and throws up a spray of coins for a few seconds. Nothing to react to,
 * just somewhere to wander over to.
 */
export class Fountain {
  state: 'idle' | 'warn' | 'spray' = 'idle';
  x = 0;
  y = 0;
  /** How bright the crack is, 0 to 1, for the light and the glow. */
  glow = 0;
  private timer: number;
  private spill = 0;

  constructor(private cave: Pick<CaveSpec, 'cracks' | 'vein'>) {
    this.timer = 12 + Math.random() * 18;
  }

  /** Steps the fountain; `spawn` is asked for each coin, and `crack` once when the floor goes. */
  update(
    dt: number,
    spawn: (kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number) => boolean,
    crack: () => void,
  ) {
    this.timer -= dt;
    switch (this.state) {
      case 'idle':
        this.glow = Math.max(0, this.glow - dt);
        if (this.timer <= 0) {
          const [x, y] = this.cave.cracks[(Math.random() * this.cave.cracks.length) | 0];
          this.x = x;
          this.y = y;
          this.state = 'warn';
          this.timer = 2.6;
          crack();
        }
        return;
      case 'warn':
        this.glow = Math.min(1, this.glow + dt / 2);
        if (this.timer <= 0) {
          this.state = 'spray';
          this.timer = 3.5;
        }
        return;
      case 'spray': {
        this.glow = 1;
        this.spill += dt * 22;
        while (this.spill >= 1) {
          this.spill--;
          let kind = 0;
          const roll = Math.random();
          let acc = 0;
          for (const [k, p] of this.cave.vein.gems) {
            acc += p * 2;
            if (roll < acc) {
              kind = k;
              break;
            }
          }
          const a = Math.random() * Math.PI * 2,
            spread = 3 + Math.random() * 5;
          if (!spawn(kind, this.x, this.y, 0.8, Math.cos(a) * spread, Math.sin(a) * spread, 18 + Math.random() * 10)) {
            this.timer = 0;
            break;
          }
        }
        if (this.timer <= 0) {
          this.state = 'idle';
          this.timer = 28 + Math.random() * 22;
        }
        return;
      }
    }
  }
}
