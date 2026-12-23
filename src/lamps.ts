/**
 * The lamps: which are lit, which a machine knocks over, which are worth
 * lighting this frame, and how one lies once it has gone over.
 *
 * The lamps themselves, where they stand, are the
 * cave's (`cave.ts`); what has become of them is the save's. This is only the
 * rules, handed both.
 */
import { LAMP_HEIGHT, LAMP_SPACING, hash, type HoleSpec, type Lamp } from './cave';
import { project } from './matrix';

/** How many lamps are lit at once near the eye, and how near a machine has to come to knock one over. */
export const LAMP_LIGHTS = 240,
  LAMP_KNOCK = 4.2;
/** How far a lamp's light carries, and how bright it is: a pool under each, with the dark between them. */
export const LAMP_REACH = 34,
  LAMP_BRIGHT = 8;
/** How near a light it is at half its brightness, in units, for the renderer's falloff. */
export const FALLOFF_HALF = 4.6;
/** How far apart lamps can stand with the usual pool under each, before what is between them is too dark to find a coin in. */
const POOLS_MEET = 20;

/**
 * How far the lamps of a cave carry, and how bright they are. Where they stand further apart, for a cave that is mostly
 * rock face and has few of them, each is as much stronger as it is further from the next: the Deep's floor was a third of
 * it black, and there are coins on it.
 */
export function lampPower({ lampSpacing = LAMP_SPACING }: { lampSpacing?: number }): { reach: number; bright: number } {
  const more = Math.max(1, lampSpacing / POOLS_MEET);
  return { reach: LAMP_REACH * more, bright: LAMP_BRIGHT * more };
}
/**
 * The lamps over a hole: three, hanging from the dark on cords, high enough to drive under, round
 * above its rim. How high they hang, and how far the cord goes up before it is lost in the dark.
 */
export const HOLE_LAMP_HEIGHT = 15,
  HOLE_CORD = 12;

/** How far out the foot of a lamp's post goes and the hat on its head, which are what it lies on once it is down. */
export const LAMP_FOOT = 0.31,
  LAMP_HAT = 0.46;
/** How far along the post its hat is. */
const HAT_AT = LAMP_HEIGHT + 0.19;
/** How far over one goes: past level by as much as its hat is wider than its foot. */
const FALLEN = Math.PI / 2 - Math.atan((LAMP_HAT - LAMP_FOOT) / HAT_AT);

/** Where the lamps over each hole hang: three round it, a list for each hole, in the holes' order. */
export function holeLamps(holes: readonly HoleSpec[]): [number, number][][] {
  return holes.map((hole) =>
    [90, 210, 330].map((deg): [number, number] => {
      const a = (deg * Math.PI) / 180;
      return [hole.x + Math.cos(a) * (hole.radius + 1.5), hole.y + Math.sin(a) * (hole.radius + 1.5)];
    }),
  );
}

/** What has become of the lamps: the part of the save a lamp's state hangs on. */
export interface LampState {
  lampsBroken: readonly number[];
}

/** Whether a lamp is lit: every one standing is, in the cave the player is in. */
export function lampOn(_lamps: readonly Lamp[], k: number, state: LampState): boolean {
  return !state.lampsBroken.includes(k);
}

/** The way a lamp fell, which is always the same way for the same lamp. */
export function fallYaw(k: number): number {
  return hash(k, 3, 17) * Math.PI * 2;
}

/** A plate the machine carries ahead of it, in its own frame: its middle, how far it is turned from lying across, and how long. */
export interface Plate {
  x: number;
  y: number;
  turn: number;
  length: number;
}

/** How near a plate's middle line a lamp's post has to be to be met by it: half the plate's thickness, the post's, and a little. */
const PLATE_KNOCK = 0.6;

/**
 * The lamps still standing that a machine is into, by its hull or its blade:
 * the machine at (x, y) facing `yaw`, its blade's face `bladeAt` ahead. And by
 * any of `plates`, the pieces of a scoop's bucket, which reach well past
 * where a blade's face is: a lamp anywhere along one is met by it, at
 * whatever height the bucket is, since a post stands taller than it rises.
 */
export function lampsHit(
  lamps: readonly Lamp[],
  broken: readonly number[],
  x: number,
  y: number,
  yaw: number,
  bladeAt: number,
  plates: readonly Plate[] = [],
): number[] {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const bx = x + c * bladeAt,
    by = y + s * bladeAt;
  const out: number[] = [];
  lamps.forEach((l, k) => {
    if (broken.includes(k)) return;
    if (Math.hypot(l.x - x, l.y - y) <= LAMP_KNOCK || Math.hypot(l.x - bx, l.y - by) <= LAMP_KNOCK - 0.8) {
      out.push(k);
      return;
    }
    if (!plates.length) return;
    // the lamp in the machine's own frame, where the plates are
    const dx = l.x - x,
      dy = l.y - y;
    const lx = dx * c + dy * s,
      ly = -dx * s + dy * c;
    for (const p of plates) {
      // a plate lies along its own length, which is across the machine turned by `turn`
      const ux = -Math.sin(p.turn),
        uy = Math.cos(p.turn);
      const along = Math.max(-p.length / 2, Math.min(p.length / 2, (lx - p.x) * ux + (ly - p.y) * uy));
      if (Math.hypot(lx - (p.x + ux * along), ly - (p.y + uy * along)) <= PLATE_KNOCK) {
        out.push(k);
        return;
      }
    }
  });
  return out;
}

/** The camera as the lamp cull needs it. */
export interface View {
  viewProjection: Float32Array;
  /** Vertical field of view, in degrees. */
  fov: number;
  aspect: number;
  target: [number, number, number];
}

/**
 * The lamps lit whose light can reach the screen: the floor under one is in
 * view, or off the edge by less than its light carries (`reach`, a lamp's
 * unless said). The nearest the eye first. Into `out`, which is emptied
 * first. Anything else that lights the floor round it is culled the same way.
 */
export function lampsInView(
  lamps: readonly { x: number; y: number }[],
  lit: (k: number) => boolean,
  view: View & { reach?: number },
  out: number[],
): number[] {
  const reach = view.reach ?? LAMP_REACH;
  const [ex, ey] = view.target,
    lens = 1 / Math.tan((view.fov * Math.PI) / 360);
  out.length = 0;
  lamps.forEach((l, k) => {
    if (!lit(k)) return;
    const q = project(view.viewProjection, l.x, l.y, 0);
    // how much of the screen its light's reach is at that depth: up, by the lens, and across, by that over the frame's shape
    const up = q ? (reach * lens * 1.1) / q[2] : 0,
      across = up / view.aspect;
    if (q ? Math.abs(q[0]) < 1 + across && Math.abs(q[1]) < 1 + up : Math.hypot(l.x - ex, l.y - ey) < reach)
      out.push(k);
  });
  const dist = (k: number) => Math.hypot(lamps[k].x - ex, lamps[k].y - ey);
  out.sort((a, b) => dist(a) - dist(b));
  return out;
}

/** How a lamp stands, or lies where it fell: its post from its foot, and its head. */
export interface LampPose {
  yaw: number;
  pitch: number;
  post: [number, number, number];
  head: [number, number, number];
  /** The post's length against a standard post's. */
  postScale: number;
}

export function lampPose(l: Lamp, k: number, down: boolean): LampPose {
  const yaw = fallYaw(k),
    pitch = down ? FALLEN : 0,
    foot = down ? LAMP_FOOT : 0;
  const reach = l.height - 0.3;
  return {
    yaw,
    pitch,
    post: [l.x, l.y, foot],
    head: [
      l.x + Math.sin(yaw) * Math.sin(pitch) * reach,
      l.y - Math.cos(yaw) * Math.sin(pitch) * reach,
      foot + Math.cos(pitch) * reach,
    ],
    postScale: l.height / LAMP_HEIGHT,
  };
}
