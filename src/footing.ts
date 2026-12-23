/**
 * Waking what has been left standing on nothing. The physics never wakes a body for losing what it lay on, which did
 * not matter while the heaps were a layer deep. In a pile of six, a coin taken from the bottom by a blade, a bucket or
 * a horn leaves those on it asleep in the air. So every few steps, what sleeps off the floor near anything that has
 * been moving is looked under, and woken if there is nothing there. What it wakes falls, is moving, and so what it held
 * up is looked under the next time.
 *
 * It is handed the world's own arrays and knows nothing of the game.
 */

/** What is looked at of a world. */
export interface Bodies {
  readonly count: number;
  readonly capacity: number;
  readonly alive: ArrayLike<number>;
  readonly asleep: ArrayLike<number>;
  readonly carried: ArrayLike<number>;
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  readonly z: ArrayLike<number>;
  readonly r: ArrayLike<number>;
  wake(i: number): void;
}

/** How many steps between looks. */
const EVERY = 10;
/** How wide a cell is, in world units. */
const CELL = 2;
/** How far off the floor a body must be to need anything under it, and how near that must be. */
const OFF = 0.15,
  NEAR = 0.1;
/** The widest body there is. */
const WIDEST = 1.6;

export class Footing {
  private steps = 0;
  private readonly cols: number;
  private readonly rows: number;
  /** The cells something has moved in or by since the last look. */
  private readonly stirred: Uint8Array;
  private any = false;
  private readonly head: Int32Array;
  private readonly next: Int32Array;
  /** How high each body was, and where, when last woken for want of footing: one that lies there again is let be. */
  private readonly woken: Float32Array;

  /** `capacity` is the world's, and the rest is the ground it stands on: its corner and its size in world units. */
  constructor(
    capacity: number,
    private readonly originX: number,
    private readonly originY: number,
    width: number,
    height: number,
  ) {
    this.cols = Math.ceil(width / CELL);
    this.rows = Math.ceil(height / CELL);
    this.stirred = new Uint8Array(this.cols * this.rows);
    this.head = new Int32Array(this.cols * this.rows);
    this.next = new Int32Array(capacity);
    this.woken = new Float32Array(capacity * 3).fill(NaN);
  }

  private cellX(x: number): number {
    return Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.originX) / CELL)));
  }
  private cellY(y: number): number {
    return Math.max(0, Math.min(this.rows - 1, Math.floor((y - this.originY) / CELL)));
  }

  /** After a step of the world: notes where things are moving, and every few steps wakes what has nothing under it. */
  step(world: Bodies) {
    const { alive, asleep, x, y } = world;
    for (let i = 0; i < world.count; i++) {
      if (!alive[i] || asleep[i]) continue;
      const cx = this.cellX(x[i]),
        cy = this.cellY(y[i]);
      for (let oy = Math.max(0, cy - 1); oy <= Math.min(this.rows - 1, cy + 1); oy++)
        for (let ox = Math.max(0, cx - 1); ox <= Math.min(this.cols - 1, cx + 1); ox++)
          this.stirred[oy * this.cols + ox] = 1;
      this.any = true;
    }
    if (++this.steps % EVERY || !this.any) return;
    this.look(world);
    this.stirred.fill(0);
    this.any = false;
  }

  private look(world: Bodies) {
    const { alive, asleep, carried, x, y, z, r } = world;
    const { head, next, cols, woken } = this;
    head.fill(-1);
    for (let i = 0; i < world.count; i++) {
      if (!alive[i] || carried[i]) continue;
      const c = this.cellY(y[i]) * cols + this.cellX(x[i]);
      next[i] = head[c];
      head[c] = i;
    }
    for (let i = 0; i < world.count; i++) {
      if (!alive[i] || !asleep[i] || carried[i] || z[i] <= r[i] + OFF) continue;
      if (!this.stirred[this.cellY(y[i]) * cols + this.cellX(x[i])]) continue;
      // held up by a body, it is not lying on something else: if it was let be here once, that is over
      if (this.borne(world, i)) {
        woken[i * 3] = NaN;
        continue;
      }
      // woken here before and back where it was: something holds it that is not a body, and it is let lie
      if (
        Math.abs(woken[i * 3] - x[i]) < NEAR &&
        Math.abs(woken[i * 3 + 1] - y[i]) < NEAR &&
        Math.abs(woken[i * 3 + 2] - z[i]) < NEAR
      )
        continue;
      woken[i * 3] = x[i];
      woken[i * 3 + 1] = y[i];
      woken[i * 3 + 2] = z[i];
      world.wake(i);
    }
  }

  /** Whether anything lower than a body is near enough to be holding it up. */
  private borne(world: Bodies, i: number): boolean {
    const { x, y, z, r } = world;
    const reach = r[i] + WIDEST + NEAR;
    for (let cy = this.cellY(y[i] - reach); cy <= this.cellY(y[i] + reach); cy++) {
      for (let cx = this.cellX(x[i] - reach); cx <= this.cellX(x[i] + reach); cx++) {
        for (let j = this.head[cy * this.cols + cx]; j >= 0; j = this.next[j]) {
          if (j === i || z[j] >= z[i]) continue;
          const near = r[i] + r[j] + NEAR;
          if ((x[j] - x[i]) ** 2 + (y[j] - y[i]) ** 2 + (z[j] - z[i]) ** 2 < near * near) return true;
        }
      }
    }
    return false;
  }
}
