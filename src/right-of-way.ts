/**
 * The player's right of way: the road its machine is on, and what a drone does about it. The drones clear the road
 * before the machine gets there, rather than stepping aside only once it is driving at them: in a corridor, and at a
 * machine's pace, by then there is no time left to step anywhere.
 *
 * Headless, and handed all it needs: where the machines are, the way to the hole, and how wide the two are.
 */
import type { Drive } from './input';
import type { Nav } from './nav';

/** Points from the player's machine on, the way it is taken to be going. */
export type Road = [number, number][];
/** A machine as this sees one: where it is, which way it faces and how fast it is going. */
export interface Going {
  x: number;
  y: number;
  yaw: number;
  speed: number;
}

/** Coins on the blade that make it a load, which is bound for the hole whichever way the machine faces just now. */
const LOAD = 4;
/** Backing up faster than this, a load is being left and not taken to the hole. */
const BACKING = -0.5;
/**
 * How far up the way to the hole a loaded machine's road goes. Twice as far kept drones out of the way no better, and
 * had each giving way a fifth longer.
 */
const ROAD_AHEAD = 18;
/** The most steps of the way it is made of, and how many tiles each may take. */
const STEPS = 4,
  TILES = 5;
/** Half the width a loaded blade wants clear of rock down the way, so that the road goes where the machine will. */
const WIDE = 3;
/** Faster than this, a machine without a load is going somewhere; and how far ahead in time it is taken to get. */
const UNDER_WAY = 1,
  SECONDS_AHEAD = 2;
/** No faster than this it is standing still, and after this long it has parked: the drones work round it, not for it. */
const STANDING = 0.5,
  PARKED = 2;
/** Further than this from the player, a drone has the whole of the road's length and more to get out of the way in. */
const NEAR_ENOUGH = 46;
/** How far past the lane's edge a drone goes, and how far on along the road as it does. */
const PAST = 1.5,
  ON = 2;
/** With no room at either side, how far along the road ahead of it a drone aims. */
const AHEAD = 8;
/** How far ahead in time a drone looks for whether it is about to be on the road. */
const FORESEE = 1;

/**
 * The road of a machine shoving `load` coins that has stood still for `still` seconds, or none: with a load, the way
 * to the hole, round whatever corners it has; without one, or backing up, the straight line to where it will be.
 */
export function roadOf(machine: Going, load: number, still: number, nav: Nav): Road | null {
  if (still > PARKED) return null;
  const { x, y, yaw, speed } = machine;
  const road: Road = [[x, y]];
  if (load >= LOAD && speed > BACKING) {
    for (let k = 0, covered = 0; k < STEPS && covered < ROAD_AHEAD; k++) {
      const [px, py] = road[road.length - 1];
      const next = nav.ahead(nav.toHole, px, py, WIDE, TILES);
      if (!next) break;
      const step = Math.hypot(next[0] - px, next[1] - py);
      // at the hole, where the way goes no further
      if (step < 1) break;
      covered += step;
      road.push(next);
    }
  } else if (Math.abs(speed) > UNDER_WAY) {
    const on = speed * SECONDS_AHEAD;
    road.push([x + Math.cos(yaw) * on, y + Math.sin(yaw) * on]);
  }
  return road.length > 1 ? road : null;
}

/** The road with the count of how long the machine has stood still, which one game or one run keeps for its player. */
export class RightOfWay {
  private still = 0;

  /** Once a frame, after the machine has moved. */
  step(dt: number, machine: Going, load: number, nav: Nav): Road | null {
    this.still = Math.abs(machine.speed) > STANDING ? 0 : this.still + dt;
    return roadOf(machine, load, this.still, nav);
  }
}

/** The nearest point of a road to (x, y): how far off it is, where it is, and which way the road runs there. */
function nearest(road: Road, x: number, y: number) {
  let d = Infinity,
    nx = 0,
    ny = 0,
    tx = 1,
    ty = 0;
  for (let k = 0; k + 1 < road.length; k++) {
    const [ax, ay] = road[k];
    const dx = road[k + 1][0] - ax,
      dy = road[k + 1][1] - ay,
      length = Math.hypot(dx, dy) || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (length * length)));
    const cx = ax + dx * t,
      cy = ay + dy * t;
    const off = Math.hypot(x - cx, y - cy);
    if (off >= d) continue;
    d = off;
    nx = cx;
    ny = cy;
    tx = dx / length;
    ty = dy / length;
  }
  return { d, x: nx, y: ny, tx, ty };
}

/** Toward a point nose first or tail first, whichever is the less turning. */
function either(me: Going, x: number, y: number): Drive {
  let turn = Math.atan2(y - me.y, x - me.x) - me.yaw;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  const way = Math.abs(turn) <= Math.PI / 2 ? 1 : -1;
  if (way < 0) turn -= Math.sign(turn) * Math.PI;
  return { throttle: way * (Math.abs(turn) < 1 ? 1 : 0.4), steer: Math.max(-1, Math.min(1, turn * 2.5)) };
}

/**
 * The drive that gets a drone off the player's road or keeps it off, or none if the road is none of its business.
 * `want` is what it was going to do and `pace` how fast that would have it going. `lane` is how near the middle of the
 * road its own middle may be, and `clearance` what it needs clear of rock.
 */
export function offRoad(
  road: Road,
  me: Going,
  want: Drive,
  pace: number,
  player: Going,
  nav: Nav,
  { lane, clearance }: { lane: number; clearance: number },
): Drive | null {
  if (Math.hypot(player.x - me.x, player.y - me.y) > NEAR_ENOUGH) return null;
  const here = nearest(road, me.x, me.y);
  if (here.d < lane) {
    const { tx, ty } = here;
    const side = -ty * (me.x - here.x) + tx * (me.y - here.y) >= 0 ? 1 : -1;
    for (const k of [side, -side]) {
      const x = here.x - ty * k * (lane + PAST) + tx * ON,
        y = here.y + tx * k * (lane + PAST) + ty * ON;
      if (nav.clear(me.x, me.y, x, y, clearance)) return either(me, x, y);
    }
    // no room at either side, a corridor say: on ahead of the player, if that is where it is, until there is
    if ((me.x - player.x) * tx + (me.y - player.y) * ty < 0) return null;
    return either(me, me.x + tx * AHEAD, me.y + ty * AHEAD);
  }
  // off it, but not for long: wait short of it
  const speed = Math.abs(me.speed) > STANDING ? me.speed : pace;
  const soon = nearest(road, me.x + Math.cos(me.yaw) * speed * FORESEE, me.y + Math.sin(me.yaw) * speed * FORESEE);
  return soon.d < lane && soon.d < here.d ? { throttle: 0, steer: want.steer } : null;
}
