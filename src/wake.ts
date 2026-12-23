/**
 * What a machine leaves in the air behind it: smoke from its stack, thicker the harder it works, and dust from where its
 * tracks leave the ground, more the faster it goes. A frame at a time, and as thick at any frame rate.
 *
 * It is handed where the machine is and what it is doing, and hands back what to throw. It knows of no machine, and
 * nothing in the game knows of it: nobody is slowed by dust.
 */
import type { Emit } from 'artshape-render/game/particles';
import type { Dust } from './effects';
import type { Rgb } from './palette';

/** A machine, as its wake is told of it. */
export interface Driven {
  x: number;
  y: number;
  yaw: number;
  /** Units a second, less than nought backing. */
  speed: number;
  /** How hard it is working, 0 ticking over to 1 flat out. */
  work: number;
  /** How big it is drawn, against the player's. */
  scale?: number;
}

/** What it has to raise a wake with: the top of its stack in its own frame, and whether it is on tracks. */
export interface WakeSource {
  stack: readonly [number, number, number] | null;
  tracks: boolean;
}

/** Puffs of smoke a second ticking over, and how many more flat out; puffs of dust a unit travelled. */
const IDLE = 3,
  WORKING = 15,
  DUST_A_UNIT = 1.1;
/** The longest a frame may be for what it raises, in seconds: a page come back to after a minute has no minute of dust to show. */
const LONGEST = 0.1;
/** Where the tracks leave the ground, ahead or behind and to either side, in the machine's frame. */
const TRACK = [2.9, 1.95] as const;
const SMOKE: [number, number, number] = [0.07, 0.065, 0.06];

export class Wake {
  /** Puffs owed, and which track is next. */
  private smoke = 0;
  private dust = 0;
  private left = false;

  constructor(private readonly source: WakeSource) {}

  step(dt: number, m: Driven, ground: Dust): Emit[] {
    const out: Emit[] = [];
    const t = Math.min(dt, LONGEST),
      k = m.scale ?? 1;
    const c = Math.cos(m.yaw),
      s = Math.sin(m.yaw);
    const { stack, tracks } = this.source;
    if (stack) {
      this.smoke += t * (IDLE + WORKING * m.work);
      for (; this.smoke >= 1; this.smoke--) {
        const [ax, ay, az] = stack.map((v) => v * k);
        out.push({
          shape: 'puff',
          lit: true,
          position: [m.x + ax * c - ay * s, m.y + ax * s + ay * c, az],
          // with the machine, and up: hot, so it goes on rising
          velocity: [c * m.speed * 0.6, s * m.speed * 0.6, 2.4 + m.work * 3],
          spread: 0.5,
          count: 1,
          life: 1.1 + m.work * 0.5,
          lifeSpread: 0.25,
          size: 0.42 * k,
          growth: 0.75 + m.work * 0.5,
          colour: SMOKE,
          alpha: 0.35 + m.work * 0.45,
          gravity: -0.05,
          tumble: 0.2,
        });
      }
    }
    if (tracks) {
      this.dust += Math.abs(m.speed) * t * DUST_A_UNIT;
      for (; this.dust >= 1; this.dust--) {
        this.left = !this.left;
        const side = this.left ? 1 : -1;
        const ahead = -Math.sign(m.speed) * TRACK[0] * k,
          off = side * TRACK[1] * k;
        out.push({
          shape: 'puff',
          lit: true,
          position: [m.x + ahead * c - off * s, m.y + ahead * s + off * c, 0.3],
          velocity: [-c * m.speed * 0.25, -s * m.speed * 0.25, 1.2],
          spread: 1.6,
          count: 1,
          life: 1.5,
          lifeSpread: 0.3,
          size: 0.8 * k,
          growth: 1.3 * k,
          // paler again than the dust of a blow, or it is floor over floor and not seen
          colour: ground.floor.map((v) => Math.min(0.95, v * 1.15 + 0.14)) as Rgb,
          alpha: 0.5,
          gravity: 0.02,
          floor: 0,
          tumble: 0.12,
        });
      }
    }
    return out;
  }
}
